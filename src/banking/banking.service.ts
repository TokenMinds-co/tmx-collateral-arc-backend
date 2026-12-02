import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { round2 } from '../pools/pool-math';
import { LinkBankAccountDto } from './dto/banking.dto';
import {
  bankAccountUsage,
  inUseMessage,
  isInUse,
  walletUsage,
} from './account-usage';

export type MoneyMethod = 'bank' | 'wallet';

// Bank accounts for investors and sellers, and a simulated fiat-to-stablecoin
// provider for the demo. No external calls: a USD bank transfer is credited
// 1:1 as USDC, and back again on withdrawal.
//
// A user can connect several bank accounts. One is the default, offered first
// for a new invoice or pool deposit. Each invoice and pool position remembers
// the account it uses, and that account cannot be removed until the invoice is
// closed or the money is withdrawn (see account-usage.ts).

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

  /** A user's bank accounts, default first. */
  private accountsOf(userId: string) {
    return this.prisma.bankAccount.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  /**
   * The bank account to use: the given one, which must belong to the user, or
   * their default when none is given. Throws when there is none.
   */
  async resolveAccount(userId: string, accountId?: string | null) {
    const account = accountId
      ? await this.prisma.bankAccount.findFirst({
          where: { id: accountId, userId },
        })
      : (await this.accountsOf(userId))[0];
    if (!account || account.status !== 'Verified') {
      throw new BadRequestException(
        accountId
          ? 'That bank account is not connected'
          : 'Connect a bank account first',
      );
    }
    return account;
  }

  // ─── Money setup: what a user has connected, and what is in use ───────────

  /**
   * Everything the bank and payout screens need: the user's bank accounts and
   * wallet, what still depends on each, and for a seller the default way they
   * are paid for a new invoice.
   */
  async getSetup(userId: string) {
    const [user, accounts, wallet] = await Promise.all([
      this.prisma.appUser.findUnique({ where: { id: userId } }),
      this.accountsOf(userId),
      this.prisma.wallet.findFirst({ where: { userId } }),
    ]);
    if (!user) throw new NotFoundException(`User ${userId} not found`);
    const connectedWallet = wallet?.connectedAt ? wallet : null;
    const [bankUsage, walletInUse] = await Promise.all([
      Promise.all(accounts.map((a) => bankAccountUsage(this.prisma, a.id))),
      walletUsage(this.prisma, userId),
    ]);
    const banks = accounts.map((a, i) => ({ ...a, inUse: bankUsage[i] }));
    const defaultBank = banks[0] ?? null;
    // Only report a default method that can still be used.
    const method: MoneyMethod | null =
      user.payoutMethod === 'bank' && defaultBank
        ? 'bank'
        : user.payoutMethod === 'wallet' && connectedWallet
          ? 'wallet'
          : null;
    return {
      companyName: user.companyName,
      method,
      bank: defaultBank,
      banks,
      wallet: connectedWallet,
      walletInUse,
    };
  }

  /** Seller: pay new invoices to the default bank account or to the wallet. */
  async setPayoutMethod(userId: string, method: MoneyMethod) {
    const setup = await this.getSetup(userId);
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
    return this.getSetup(userId);
  }

  // ─── Bank accounts ────────────────────────────────────────────────────────

  /** Kept for callers that only need the default account. */
  async getAccount(userId: string) {
    const accounts = await this.accountsOf(userId);
    return { account: accounts[0] ?? null, accounts };
  }

  /** Connect another bank account. The first one becomes the default. */
  async link(userId: string, dto: LinkBankAccountDto) {
    const user = await this.requireBankUser(userId);
    const existing = await this.accountsOf(userId);
    // Keep only the last four digits. The full number is never stored or logged.
    const accountLast4 = dto.accountNumber.replace(/\s+/g, '').slice(-4);
    const bankName = dto.bankName.trim();
    if (
      existing.some(
        (a) =>
          a.accountLast4 === accountLast4 &&
          a.bankName.toLowerCase() === bankName.toLowerCase(),
      )
    ) {
      throw new BadRequestException('This bank account is already connected');
    }
    // The funding account at the provider belongs to the user, not to one
    // bank, so every bank account of a user shows the same one.
    const funding = existing[0] ?? {
      virtualBankName: 'Partner Settlement Bank',
      virtualAccountNumber: randomDigits(10),
      virtualReference: `TMX-${randomDigits(6)}`,
    };
    const account = await this.prisma.bankAccount.create({
      data: {
        userId,
        bankName,
        accountHolder: dto.accountHolder.trim(),
        accountLast4,
        country: dto.country?.trim() || null,
        status: 'Verified',
        isDefault: existing.length === 0,
        virtualBankName: funding.virtualBankName,
        virtualAccountNumber: funding.virtualAccountNumber,
        virtualReference: funding.virtualReference,
      },
    });
    // The first thing a seller connects becomes how they are paid.
    if (user.role === 'merchant' && !user.payoutMethod) {
      await this.prisma.appUser.update({
        where: { id: userId },
        data: { payoutMethod: 'bank' },
      });
    }
    this.logger.log(`[link] Bank account linked for user ${userId}`);
    return { account };
  }

  /** Offer this account first for new invoices and pool deposits. */
  async setDefault(userId: string, accountId: string) {
    const account = await this.resolveAccount(userId, accountId);
    await this.prisma.$transaction([
      this.prisma.bankAccount.updateMany({
        where: { userId },
        data: { isDefault: false },
      }),
      this.prisma.bankAccount.update({
        where: { id: account.id },
        data: { isDefault: true },
      }),
    ]);
    return this.getAccount(userId);
  }

  /**
   * Remove a bank account. Refused while an open invoice or a pool position
   * with money in it still uses it. Wallets and balances are not touched, and
   * past bank transfers stay on record.
   */
  async unlink(userId: string, accountId: string) {
    const user = await this.requireBankUser(userId);
    const account = await this.prisma.bankAccount.findFirst({
      where: { id: accountId, userId },
    });
    if (!account) {
      throw new NotFoundException('That bank account is not connected');
    }
    const usage = await bankAccountUsage(this.prisma, account.id);
    if (isInUse(usage)) {
      throw new BadRequestException(inUseMessage('bank account', usage));
    }
    await this.prisma.bankAccount.delete({ where: { id: account.id } });

    const left = await this.accountsOf(userId);
    if (account.isDefault && left.length > 0) {
      await this.prisma.bankAccount.update({
        where: { id: left[0].id },
        data: { isDefault: true },
      });
    }
    // A seller paid to a bank with no bank left falls back to their wallet.
    if (left.length === 0 && user.payoutMethod === 'bank') {
      const wallet = await this.prisma.wallet.findFirst({ where: { userId } });
      await this.prisma.appUser.update({
        where: { id: userId },
        data: { payoutMethod: wallet?.connectedAt ? 'wallet' : null },
      });
    }
    this.logger.log(`[unlink] Bank account removed for user ${userId}`);
    return { ok: true };
  }

  // ─── Simulated conversion ─────────────────────────────────────────────────

  /**
   * Throws unless this amount can move through the bank account. Callers use
   * it to check a bank payout before they change any balances.
   */
  async assertCanTransfer(
    userId: string,
    rawAmount: number,
    accountId?: string | null,
  ) {
    this.validateAmount(rawAmount);
    return this.resolveAccount(userId, accountId);
  }

  /** Simulated on-ramp: a USD bank transfer arrives and is credited 1:1 as USDC. */
  async onramp(userId: string, rawAmount: number, accountId?: string | null) {
    const amount = this.validateAmount(rawAmount);
    await this.requireInvestor(userId);
    const [account, wallet] = await Promise.all([
      this.resolveAccount(userId, accountId),
      this.prisma.wallet.findFirst({ where: { userId } }),
    ]);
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
  async offramp(userId: string, rawAmount: number, accountId?: string | null) {
    const amount = this.validateAmount(rawAmount);
    await this.requireInvestor(userId);
    const [account, wallet] = await Promise.all([
      this.resolveAccount(userId, accountId),
      this.prisma.wallet.findFirst({ where: { userId } }),
    ]);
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
