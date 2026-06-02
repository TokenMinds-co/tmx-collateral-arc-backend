import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

@Injectable()
export class PositionsService {
  constructor(private readonly prisma: PrismaService) {}

  async listAll() {
    const positions = await this.prisma.financingPosition.findMany({
      orderBy: { sentAt: 'desc' },
    });
    const arIds = [...new Set(positions.map((p) => p.arId))];
    const ars = await this.prisma.accountsReceivable.findMany({
      where: { id: { in: arIds } },
    });
    const arMap = new Map(ars.map((a) => [a.id, a]));
    return positions.map((p) => ({
      ...p,
      accounts_receivable: arMap.get(p.arId) ?? null,
    }));
  }

  async getDetail(positionNumber: string) {
    const pos = await this.prisma.financingPosition.findUnique({
      where: { positionNumber },
    });
    if (!pos)
      throw new NotFoundException(`Position ${positionNumber} not found`);

    const [ar, escrow, txs, events] = await Promise.all([
      this.prisma.accountsReceivable.findUnique({ where: { id: pos.arId } }),
      this.prisma.escrow.findFirst({ where: { arId: pos.arId } }),
      this.prisma.transaction.findMany({
        where: { arId: pos.arId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.stageEvent.findMany({
        where: { arId: pos.arId },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    return {
      ...pos,
      accounts_receivable: ar,
      escrow,
      transactions: txs,
      events,
    };
  }
}
