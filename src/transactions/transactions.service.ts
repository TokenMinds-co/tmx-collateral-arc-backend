import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  async listAll(merchantId?: string) {
    if (!merchantId) {
      return this.prisma.transaction.findMany({
        orderBy: { createdAt: 'desc' },
      });
    }
    // merchant-scoped: get AR ids first, then transactions linked to them or wallet
    const ars = await this.prisma.accountsReceivable.findMany({
      where: { merchantId },
      select: { id: true, arNumber: true, buyerName: true, merchantId: true },
    });
    const arIds = ars.map((a) => a.id);
    const wallet = await this.prisma.wallet.findFirst({
      where: { userId: merchantId },
      select: { walletAddress: true },
    });
    const walletAddr = wallet?.walletAddress ?? null;

    const txsByAr =
      arIds.length > 0
        ? await this.prisma.transaction.findMany({
            where: { arId: { in: arIds } },
          })
        : [];
    const txsByWallet = walletAddr
      ? await this.prisma.transaction.findMany({
          where: {
            OR: [{ fromAddress: walletAddr }, { toAddress: walletAddr }],
          },
        })
      : [];

    const merged = new Map<string, (typeof txsByAr)[number]>();
    for (const t of [...txsByAr, ...txsByWallet]) merged.set(t.id, t);
    const arById = new Map(ars.map((a) => [a.id, a]));
    return Array.from(merged.values())
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
      .map((t) => ({ ...t, ar: t.arId ? (arById.get(t.arId) ?? null) : null }));
  }

  async getDetail(txNumber: string) {
    const tx = await this.prisma.transaction.findUnique({
      where: { txNumber },
    });
    if (!tx) throw new NotFoundException(`Transaction ${txNumber} not found`);

    const [ar, escrow, position] = await Promise.all([
      tx.arId
        ? this.prisma.accountsReceivable.findUnique({ where: { id: tx.arId } })
        : null,
      tx.escrowId
        ? this.prisma.escrow.findUnique({ where: { id: tx.escrowId } })
        : null,
      tx.arId
        ? this.prisma.financingPosition.findFirst({ where: { arId: tx.arId } })
        : null,
    ]);

    const merchant = ar?.merchantId
      ? await this.prisma.appUser.findUnique({ where: { id: ar.merchantId } })
      : null;

    return { ...tx, ar, escrow, position, merchant };
  }
}
