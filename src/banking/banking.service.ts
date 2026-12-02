import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { round2 } from '../pools/pool-math';
import { LinkBankAccountDto } from './dto/banking.dto';

export type PayoutMethod = 'bank' | 'wallet';

// Simulated fiat-to-stablecoin provider for the demo. No external calls:
// a USD bank transfer is credited 1:1 as USDC, and back again on withdrawal.

const MAX_TRANSFER = 1_000_000;
const HEX = '0123456789abcdef';
function fakeTxHash() {
  return (
    '0x' +
    Array.from({ length: 64 }, () => HEX[Math.floor(Math.random() * 16)]).join(
      '',
    )
  );
}
function fakeBlockNumber() {
  return String(52_000_000 + Math.floor(Math.random() * 1_000_000));
}
function nextNumber(prefix: string) {
  return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
}
function randomDigits(length: number) {
  return Array.from({ length }, () => Math.floor(Math.random() * 10)).join('');
}

@Injectable()
export class BankingService {
  private readonly logger = new Logger(BankingService.name);

  constructor(private readonly prisma: PrismaService) {}

  private async requireInvestor(userId: string) {
    const user = await this.prisma.appUser.findUnique({
      where: { id: userId },
    });
    if (!user || user.role !== 'investor') {
      throw new BadRequestException(
        'Bank funding is available to investors only',
      );
    }
    return user;
  }

  /** Investors pay in and out through a bank account; sellers are paid to one. */
  private async requireBankUser(userId: string) {
    const user = await this.prisma.appUser.findUnique({
      where: { id: userId },
    });
    if (!user || (user.role !== 'investor' && user.role !== 'merchant')) {
      throw new BadRequestException(
        'Bank accounts are available to investors and sellers only',
      );
    }
    return user;
  }

  // ─── Seller payout method ─────────────────────────────────────────────────
  // A seller is paid either to a bank account (USD) or to their own crypto
  // wallet (USDC). The platform does not hold a wallet for them.

  /** Everything the payout screens need: the method in use and what is connected. */
  async getPayoutSetup(userId: string) {
    const [user, bank, wallet] = await Promise.all([
      this.prisma.appUser.findUnique({ where: { id: userId } }),
      this.prisma.bankAccount.findUnique({ where: { userId } }),
      this.prisma.wallet.findFirst({ where: { userId } }),
    ]);
    if (!user) throw new NotFoundException(`User ${userId} not found`);
    const connectedWallet = wallet?.connectedAt ? wallet : null;
    // Only report a method that can still be used.
    const method: PayoutMethod | null =
      user.payoutMethod === 'bank' && bank
        ? 'bank'
        : user.payoutMethod === 'wallet' && connectedWallet
          ? 'wallet'
          : null;
    return {
      companyName: user.companyName,
      method,
      bank,
      wallet: connectedWallet,
    };
  }

  async setPayoutMethod(userId: string, method: PayoutMethod) {
    const setup = await this.getPayoutSetup(userId);
    if (method === 'bank' && !setup.bank) {
      throw new BadRequestException('Connect a bank account first');
    }
    if (method === 'wallet' && !setup.wallet) {
      throw new BadRequestException('Connect a wallet first');
    }
    await this.prisma.appUser.update({
      where: { id: userId },
      data: { payoutMethod: method },
    });
    return this.getPayoutSetup(userId);
  }

  private validateAmount(raw: number) {
    const amount = round2(raw);
    if (amount <= 0) {
      throw new BadRequestException('Amount must be greater than zero');
    }
    if (amount > MAX_TRANSFER) {
      throw new BadRequestException(
        'Amount is above the limit of 1,000,000 per bank transfer',
      );
    }
    return amount;
  }

  /**
   * Throws unless this amount can move through the user's bank account.
   * Callers use it to check a bank payout before they change any balances.
   */
  async assertCanTransfer(userId: string, rawAmount: number) {
    this.validateAmount(rawAmount);
    const account = await this.prisma.bankAccount.findUnique({
      where: { userId },
    });
    if (!account || account.status !== 'Verified') {
      throw new BadRequestException('Connect a bank account first');
    }
  }

  async getAccount(userId: string) {
    const account = await this.prisma.bankAccount.findUnique({
      where: { userId },
    });
    return { account };
  }

  async link(userId: string, dto: LinkBankAccountDto) {
    const user = await this.requireBankUser(userId);
    // Keep only the last four digits. The full number is never stored or logged.
    const accountLast4 = dto.accountNumber.replace(/\s+/g, '').slice(-4);
    const details = {
      bankName: dto.bankName.trim(),
      accountHolder: dto.accountHolder.trim(),
      accountLast4,
      country: dto.country?.trim() || null,
      status: 'Verified',
    };
    const account = await this.prisma.bankAccount.upsert({
      where: { userId },
      update: details,
      create: {
        userId,
        ...details,
        virtualBankName: 'Partner Settlement Bank',
        virtualAccountNumber: randomDigits(10),
        virtualReference: `TMX-${randomDigits(6)}`,
      },
    });
    // The first thing a seller connects becomes their payout method.
    if (user.role === 'merchant' && !user.payoutMethod) {
      await this.prisma.appUser.update({
        where: { id: userId },
        data: { payoutMethod: 'bank' },
      });
    }
    this.logger.log(`[link] Bank account linked for user ${userId}`);
    return { account };
  }

  /**
   * Disconnect the bank account so another one can be connected. The USDC
   * wallet and its balance are not touched; past bank transfers stay on record.
   */
  async unlink(userId: string) {
    const user = await this.requireBankUser(userId);
    const account = await this.prisma.bankAccount.findUnique({
      where: { userId },
    });
    if (!account) {
      throw new NotFoundException('No bank account is connected');
    }
    await this.prisma.bankAccount.delete({ where: { userId } });
    // A seller paid to this bank falls back to their wallet, if one is connected.
    if (user.payoutMethod === 'bank') {
      const wallet = await this.prisma.wallet.findFirst({ where: { userId } });
      await this.prisma.appUser.update({
        where: { id: userId },
        data: { payoutMethod: wallet?.connectedAt ? 'wallet' : null },
      });
    }
    this.logger.log(`[unlink] Bank account disconnected for user ${userId}`);
    return { ok: true };
  }

  /** Simulated on-ramp: a USD bank transfer arrives and is credited 1:1 as USDC. */
  async onramp(userId: string, rawAmount: number) {
    const amount = this.validateAmount(rawAmount);
    await this.requireInvestor(userId);
    const [account, wallet] = await Promise.all([
      this.prisma.bankAccount.findUnique({ where: { userId } }),
      this.prisma.wallet.findFirst({ where: { userId } }),
    ]);
    if (!account || account.status !== 'Verified') {
      throw new BadRequestException('Connect a bank account first');
    }
    if (!wallet) throw new NotFoundException('Investor wallet not found');

    const [, tx] = await this.prisma.$transaction([
      this.prisma.wallet.update({
        where: { id: wallet.id },
        data: { balance: { increment: amount } },
      }),
      this.prisma.transaction.create({
        data: {
          txNumber: nextNumber('TX'),
          txHash: fakeTxHash(),
          txType: 'Bank Deposit (USD to USDC)',
          amount,
          status: 'Confirmed',
          blockNumber: fakeBlockNumber(),
          network: wallet.network,
          fromAddress: `Bank ****${account.accountLast4}`,
          toAddress: wallet.walletAddress,
        },
      }),
    ]);
    this.logger.log(`[onramp] ${amount} USD converted to USDC for ${userId}`);
    return {
      ok: true,
      usdAmount: amount,
      usdcAmount: amount,
      rate: 1,
      txNumber: tx.txNumber,
      txHash: tx.txHash,
    };
  }

  /** Simulated off-ramp: USDC leaves the wallet and is paid out 1:1 as USD. */
  async offramp(userId: string, rawAmount: number) {
    const amount = this.validateAmount(rawAmount);
    await this.requireInvestor(userId);
    const [account, wallet] = await Promise.all([
      this.prisma.bankAccount.findUnique({ where: { userId } }),
      this.prisma.wallet.findFirst({ where: { userId } }),
    ]);
    if (!account || account.status !== 'Verified') {
      throw new BadRequestException('Connect a bank account first');
    }
    if (!wallet) throw new NotFoundException('Investor wallet not found');
    if (Number(wallet.balance) < amount) {
      throw new BadRequestException('Insufficient wallet balance');
    }

    const [, tx] = await this.prisma.$transaction([
      this.prisma.wallet.update({
        where: { id: wallet.id },
        data: { balance: { decrement: amount } },
      }),
      this.prisma.transaction.create({
        data: {
          txNumber: nextNumber('TX'),
          txHash: fakeTxHash(),
          txType: 'Bank Withdrawal (USDC to USD)',
          amount,
          status: 'Confirmed',
          blockNumber: fakeBlockNumber(),
          network: wallet.network,
          fromAddress: wallet.walletAddress,
          toAddress: `Bank ****${account.accountLast4}`,
        },
      }),
    ]);
    this.logger.log(`[offramp] ${amount} USDC converted to USD for ${userId}`);
    return {
      ok: true,
      usdcAmount: amount,
      usdAmount: amount,
      rate: 1,
      txNumber: tx.txNumber,
      txHash: tx.txHash,
    };
  }
}
