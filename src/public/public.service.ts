import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ArStage } from '@prisma/client';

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
export class PublicService {
  constructor(private readonly prisma: PrismaService) {}

  async escrowFunded(
    escrowNumber: string,
    amount: number,
    txHashInput?: string,
  ): Promise<{
    ok: boolean;
    escrow_number: string;
    tx_hash: string;
    idempotent?: boolean;
    status?: string;
  }> {
    const escrow = await this.prisma.escrow.findUnique({
      where: { escrowNumber },
    });
    if (!escrow) {
      throw new NotFoundException(`Escrow ${escrowNumber} not found`);
    }

    if (['Funded', 'Financed', 'Released'].includes(escrow.escrowStatus)) {
      return {
        ok: true,
        idempotent: true,
        status: escrow.escrowStatus,
        escrow_number: escrowNumber,
        tx_hash: '',
      };
    }

    const txHash = txHashInput ?? fakeTxHash();

    await this.prisma.escrow.update({
      where: { id: escrow.id },
      data: {
        escrowStatus: 'Funded',
        buyerFundedAmount: amount,
        buyerFundedAt: new Date(),
      },
    });

    await this.prisma.transaction.create({
      data: {
        txNumber: nextNumber('TX'),
        txHash,
        arId: escrow.arId,
        escrowId: escrow.id,
        txType: 'Escrow Funded by Buyer',
        amount,
        status: 'Confirmed',
        blockNumber: fakeBlockNumber(),
        network: 'Polygon',
        fromAddress: '0xBuyerWebhook',
        toAddress: escrow.walletAddress,
      },
    });

    await this.prisma.accountsReceivable.update({
      where: { id: escrow.arId },
      data: { currentStage: ArStage.Buyer_Funded_Escrow },
    });

    await this.prisma.stageEvent.create({
      data: {
        arId: escrow.arId,
        fromStage: ArStage.Escrow_Shared_With_Buyer,
        toStage: ArStage.Buyer_Funded_Escrow,
        actorRole: 'webhook',
        note: `Buyer funding confirmed via /api/public/escrow-funded (tx ${txHash.slice(0, 12)}…)`,
      },
    });

    return { ok: true, escrow_number: escrowNumber, tx_hash: txHash };
  }
}
