import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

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

@Injectable()
export class EscrowsService {
  constructor(private readonly prisma: PrismaService) {}

  async listAll() {
    const escrows = await this.prisma.escrow.findMany({
      orderBy: { createdAt: 'desc' },
    });
    const arIds = [...new Set(escrows.map((e) => e.arId))];
    const ars = await this.prisma.accountsReceivable.findMany({
      where: { id: { in: arIds } },
      select: {
        id: true,
        arNumber: true,
        buyerName: true,
        merchantId: true,
        financingAmount: true,
        invoiceAmount: true,
        apr: true,
        dueDate: true,
      },
    });
    const arMap = new Map(ars.map((a) => [a.id, a]));
    return escrows.map((e) => ({
      ...e,
      accounts_receivable: arMap.get(e.arId) ?? null,
    }));
  }

  async listByMerchant(merchantId: string) {
    const ars = await this.prisma.accountsReceivable.findMany({
      where: { merchantId },
      select: {
        id: true,
        arNumber: true,
        buyerName: true,
        financingAmount: true,
        invoiceAmount: true,
        currentStage: true,
      },
    });
    const arIds = ars.map((a) => a.id);
    if (arIds.length === 0) return [];
    const escrows = await this.prisma.escrow.findMany({
      where: { arId: { in: arIds } },
      orderBy: { createdAt: 'desc' },
    });
    const arMap = new Map(ars.map((a) => [a.id, a]));
    return escrows.map((e) => ({ ...e, ar: arMap.get(e.arId) ?? null }));
  }

  async getDetail(escrowNumber: string) {
    const escrow = await this.prisma.escrow.findUnique({
      where: { escrowNumber },
      include: { ar: true },
    });
    if (!escrow)
      throw new NotFoundException(`Escrow ${escrowNumber} not found`);

    const [txs, merchant] = await Promise.all([
      this.prisma.transaction.findMany({
        where: { escrowId: escrow.id },
        orderBy: { createdAt: 'desc' },
      }),
      escrow.ar.merchantId
        ? this.prisma.appUser.findUnique({
            where: { id: escrow.ar.merchantId },
          })
        : null,
    ]);
    return {
      ...escrow,
      accounts_receivable: escrow.ar,
      transactions: txs,
      merchant,
    };
  }

  async shareEscrow(escrowId: string, arId: string) {
    await this.prisma.escrow.update({
      where: { id: escrowId },
      data: { escrowStatus: 'Shared', sharedWithBuyerAt: new Date() },
    });
    await this.prisma.$transaction([
      this.prisma.accountsReceivable.update({
        where: { id: arId },
        data: { currentStage: 'Settlement_Setup' },
      }),
      this.prisma.stageEvent.create({
        data: {
          arId,
          fromStage: 'Escrow_Created',
          toStage: 'Settlement_Setup',
          actorRole: 'financier',
          note: 'Escrow shared with buyer',
        },
      }),
    ]);
  }

  async simulateBuyerFunding(
    escrowId: string,
    arId: string,
    escrowWallet: string,
    amount: number,
  ) {
    await this.prisma.escrow.update({
      where: { id: escrowId },
      data: {
        escrowStatus: 'Funded',
        buyerFundedAmount: amount,
        buyerFundedAt: new Date(),
      },
    });
    await this.prisma.transaction.create({
      data: {
        txNumber: nextNumber('TX'),
        txHash: fakeTxHash(),
        arId,
        escrowId,
        txType: 'Escrow Funded by Buyer',
        amount,
        status: 'Confirmed',
        blockNumber: fakeBlockNumber(),
        network: 'Arc Testnet',
        fromAddress: '0xBuyer',
        toAddress: escrowWallet,
      },
    });
  }
}
