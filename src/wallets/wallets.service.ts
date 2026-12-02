import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { inUseMessage, isInUse, walletUsage } from '../banking/account-usage';

/** Test USDC an investor's mock-connected wallet starts with when it is empty. */
const MOCK_WALLET_FUNDS = 250_000;

const HEX = '0123456789abcdef';
function fakeWalletAddress() {
  return (
    '0x' +
    Array.from({ length: 40 }, () => HEX[Math.floor(Math.random() * 16)]).join(
      '',
    )
  );
}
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

export type WalletActionType =
  | 'Wallet Withdrawal'
  | 'Token Swap'
  | 'Wallet Transfer'
  | 'Yield Deposit';

@Injectable()
export class WalletsService {
  constructor(private readonly prisma: PrismaService) {}

  async getByUser(userId: string) {
    const wallet = await this.prisma.wallet.findFirst({ where: { userId } });
    if (!wallet)
      throw new NotFoundException(`Wallet for user ${userId} not found`);
    return wallet;
  }

  // ─── The user's own crypto wallet (mock connect) ─────────────────────────
  // Investors fund pools from their own wallet or a bank account, and sellers
  // are paid to their own wallet or a bank account. The platform does not
  // hold a wallet for them. In the demo "connecting" is simulated: no real
  // wallet is involved, and an investor's empty wallet is given some test
  // USDC so there is something to deposit.

  private async ownWallet(userId: string) {
    const user = await this.prisma.appUser.findUnique({
      where: { id: userId },
    });
    if (!user || (user.role !== 'investor' && user.role !== 'merchant')) {
      throw new BadRequestException(
        'Only investors and sellers can connect their own wallet',
      );
    }
    const wallet = await this.prisma.wallet.findFirst({ where: { userId } });
    if (!wallet)
      throw new NotFoundException(`Wallet for user ${userId} not found`);
    return { user, wallet };
  }

  async connectOwnWallet(userId: string) {
    const { user, wallet } = await this.ownWallet(userId);
    const giveTestFunds =
      user.role === 'investor' && Number(wallet.balance) <= 0;
    const updated = await this.prisma.wallet.update({
      where: { id: wallet.id },
      data: {
        connectedAt: wallet.connectedAt ?? new Date(),
        ...(giveTestFunds ? { balance: MOCK_WALLET_FUNDS } : {}),
      },
    });
    // The first thing a seller connects becomes their payout method.
    if (user.role === 'merchant' && !user.payoutMethod) {
      await this.prisma.appUser.update({
        where: { id: userId },
        data: { payoutMethod: 'wallet' },
      });
    }
    return updated;
  }

  /** The wallet keeps its USDC; it just can no longer be used on the platform. */
  async disconnectOwnWallet(userId: string) {
    const { user, wallet } = await this.ownWallet(userId);
    // An open invoice paid to this wallet, or a pool position funded from
    // it, still needs it.
    const usage = await walletUsage(this.prisma, userId);
    if (isInUse(usage)) {
      throw new BadRequestException(inUseMessage('wallet', usage));
    }
    const updated = await this.prisma.wallet.update({
      where: { id: wallet.id },
      data: { connectedAt: null },
    });
    // A seller paid to this wallet falls back to their bank, if one is linked.
    if (user.payoutMethod === 'wallet') {
      const bank = await this.prisma.bankAccount.findFirst({
        where: { userId },
      });
      await this.prisma.appUser.update({
        where: { id: userId },
        data: { payoutMethod: bank ? 'bank' : null },
      });
    }
    return updated;
  }

  async walletAction(
    userId: string,
    action: WalletActionType,
    amount: number,
    toAddress?: string,
    network?: string,
  ) {
    const wallet = await this.prisma.wallet.findFirst({ where: { userId } });
    if (wallet) {
      const delta = action === 'Yield Deposit' ? 0 : -amount;
      await this.prisma.wallet.update({
        where: { id: wallet.id },
        data: { balance: { increment: delta } },
      });
    }
    const tx = await this.prisma.transaction.create({
      data: {
        txNumber: nextNumber('TX'),
        txHash: fakeTxHash(),
        txType: action,
        amount,
        status: 'Confirmed',
        blockNumber: fakeBlockNumber(),
        network: network ?? wallet?.network ?? 'Arc Testnet',
        fromAddress: wallet?.walletAddress ?? fakeWalletAddress(),
        toAddress: toAddress ?? fakeWalletAddress(),
      },
    });
    return tx;
  }
}
