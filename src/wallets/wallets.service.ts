import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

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
