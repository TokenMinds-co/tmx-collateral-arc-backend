import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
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
  private readonly logger = new Logger(PublicService.name);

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

  // ─── Buyer confirmation pages ─────────────────────────────────────────────

  private confirmPageShell(title: string, body: string): string {
    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · TMX Collateral</title>
<style>
  *{box-sizing:border-box}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f4f4f5;margin:0;padding:32px 16px;color:#09090b}
  .card{background:#fff;border-radius:12px;max-width:520px;margin:0 auto;padding:40px 36px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
  .logo{font-size:16px;font-weight:700;color:#18181b;letter-spacing:-.5px;margin-bottom:32px}
  h1{font-size:20px;font-weight:600;margin:0 0 8px}
  p{font-size:14px;color:#52525b;line-height:1.6;margin:0 0 12px}
  .table{width:100%;border-collapse:collapse;margin:20px 0;font-size:14px}
  .table td{padding:8px 0;border-bottom:1px solid #f4f4f5;color:#3f3f46}
  .table td:last-child{text-align:right;font-weight:500;color:#18181b}
  .actions{display:flex;gap:12px;margin-top:24px;flex-wrap:wrap}
  .btn-primary{flex:1;text-align:center;padding:12px 20px;background:#18181b;color:#fff;border-radius:8px;text-decoration:none;font-size:14px;font-weight:500}
  .btn-secondary{flex:1;text-align:center;padding:12px 20px;background:#fff;color:#18181b;border-radius:8px;text-decoration:none;font-size:14px;font-weight:500;border:1px solid #e4e4e7}
  .badge{display:inline-block;padding:4px 10px;border-radius:100px;font-size:13px;font-weight:500}
  .badge-green{background:#dcfce7;color:#166534}
  .badge-red{background:#fee2e2;color:#991b1b}
  .icon{font-size:48px;margin-bottom:16px}
  .footer{font-size:12px;color:#a1a1aa;margin-top:28px}
</style>
</head>
<body><div class="card">${body}</div></body>
</html>`;
  }

  async getBuyerConfirmPage(token: string): Promise<string> {
    this.logger.log(`[getBuyerConfirmPage] token=${token.slice(0, 8)}…`);
    const ar = await this.prisma.accountsReceivable.findUnique({
      where: { buyerConfirmationToken: token },
    });

    if (!ar) {
      this.logger.warn(
        `[getBuyerConfirmPage] Token not found or expired: ${token.slice(0, 8)}…`,
      );
      return this.confirmPageShell(
        'Link Expired',
        `
        <div class="logo">TMX Collateral</div>
        <div class="icon">⚠️</div>
        <h1>Link Expired</h1>
        <p>This confirmation link is invalid or has already been used. Please contact your account manager for a new link.</p>
      `,
      );
    }

    this.logger.log(
      `[getBuyerConfirmPage] Showing confirm page for AR ${ar.arNumber} to buyer`,
    );
    const invoiceAmount = Number(ar.invoiceAmount).toLocaleString('en-US', {
      style: 'currency',
      currency: 'USD',
    });
    const dueDate = ar.dueDate.toISOString().slice(0, 10);
    const appUrl =
      process.env.APP_URL ?? `http://localhost:${process.env.PORT ?? 8000}`;

    return this.confirmPageShell(
      'Confirm Invoice',
      `
      <div class="logo">TMX Collateral</div>
      <h1>Invoice Confirmation</h1>
      <p>Please review the invoice details below and confirm or dispute.</p>
      <table class="table">
        <tr><td>Invoice number</td><td>${ar.arNumber}</td></tr>
        <tr><td>Buyer</td><td>${ar.buyerName}</td></tr>
        <tr><td>Invoice amount</td><td>${invoiceAmount}</td></tr>
        <tr><td>Due date</td><td>${dueDate}</td></tr>
      </table>
      <div class="actions">
        <a href="${appUrl}/api/public/buyer-confirm/${token}/confirm" class="btn-primary">✓ Confirm Invoice</a>
        <a href="${appUrl}/api/public/buyer-confirm/${token}/dispute" class="btn-secondary">✗ Raise Dispute</a>
      </div>
      <p class="footer">By confirming, you acknowledge the invoice details are correct. This action cannot be undone.</p>
    `,
    );
  }

  async processBuyerAction(
    token: string,
    action: 'confirm' | 'dispute',
    arService: import('../ar/ar.service').ARService,
  ): Promise<string> {
    this.logger.log(
      `[processBuyerAction] action=${action} token=${token.slice(0, 8)}…`,
    );
    try {
      const result = await arService.processBuyerConfirmToken(token, action);
      this.logger.log(
        `[processBuyerAction] Success — AR ${result.arNumber} action=${action}`,
      );

      if (action === 'confirm') {
        return this.confirmPageShell(
          'Invoice Confirmed',
          `
          <div class="logo">TMX Collateral</div>
          <div class="icon">✅</div>
          <h1>Invoice Confirmed</h1>
          <p>Thank you, <strong>${result.buyerName}</strong>. You have successfully confirmed invoice <strong>${result.arNumber}</strong>.</p>
          <p>The financing platform has been notified and will proceed with the next steps.</p>
          <p class="footer">You may close this window.</p>
        `,
        );
      } else {
        return this.confirmPageShell(
          'Dispute Raised',
          `
          <div class="logo">TMX Collateral</div>
          <div class="icon">⚠️</div>
          <h1>Dispute Raised</h1>
          <p>Your dispute for invoice <strong>${result.arNumber}</strong> has been recorded. Our team will review it and contact you shortly.</p>
          <p class="footer">You may close this window.</p>
        `,
        );
      }
    } catch (e) {
      this.logger.error(
        `[processBuyerAction] Failed for token=${token.slice(0, 8)}… action=${action}: ${(e as Error)?.message ?? e}`,
        (e as Error)?.stack,
      );
      return this.confirmPageShell(
        'Link Expired',
        `
        <div class="logo">TMX Collateral</div>
        <div class="icon">⚠️</div>
        <h1>Link Expired</h1>
        <p>This confirmation link is invalid or has already been used. Please contact your account manager for a new link.</p>
      `,
      );
    }
  }

  // ─── Buyer payment page ───────────────────────────────────────────────────

  async getBuyerConfirmDetails(token: string) {
    this.logger.log(`[getBuyerConfirmDetails] token=${token.slice(0, 8)}…`);
    const ar = await this.prisma.accountsReceivable.findUnique({
      where: { buyerConfirmationToken: token },
      include: { merchant: true, buyerKyc: true },
    });
    if (!ar) {
      throw new NotFoundException('Confirmation link is invalid.');
    }
    if (ar.buyerKyc) {
      throw new ConflictException({
        code: 'ALREADY_CONFIRMED',
        ar_number: ar.arNumber,
        buyer_name: ar.buyerName,
        message: 'This invoice has already been confirmed.',
      });
    }
    return {
      ar_number: ar.arNumber,
      buyer_name: ar.buyerName,
      invoice_amount: Number(ar.invoiceAmount),
      financing_amount: Number(ar.financingAmount),
      due_date: ar.dueDate.toISOString().slice(0, 10),
      merchant_name: ar.merchant?.companyName ?? null,
    };
  }

  async confirmWithKyc(
    token: string,
    dto: import('../ar/dto/ar.dto').ConfirmWithKycDto,
    arService: import('../ar/ar.service').ARService,
  ) {
    this.logger.log(
      `[confirmWithKyc] token=${token.slice(0, 8)}… action=${dto.action}`,
    );

    // Look up AR before consuming the token
    const ar = await this.prisma.accountsReceivable.findUnique({
      where: { buyerConfirmationToken: token },
      include: { buyerKyc: true },
    });
    if (!ar) {
      throw new NotFoundException('Confirmation link is invalid.');
    }
    if (ar.buyerKyc) {
      throw new ConflictException({
        code: 'ALREADY_CONFIRMED',
        ar_number: ar.arNumber,
        buyer_name: ar.buyerName,
        message: 'This invoice has already been confirmed.',
      });
    }

    // Save KYC data regardless of confirm/dispute
    await this.prisma.buyerKyc.upsert({
      where: { arId: ar.id },
      create: {
        arId: ar.id,
        fullName: dto.fullName,
        dateOfBirth: dto.dateOfBirth,
        documentType: dto.documentType,
        documentNumber: dto.documentNumber,
        nationality: dto.nationality,
        kycStatus: 'Passed',
        verifiedAt: new Date(),
      },
      update: {
        fullName: dto.fullName,
        dateOfBirth: dto.dateOfBirth,
        documentType: dto.documentType,
        documentNumber: dto.documentNumber,
        nationality: dto.nationality,
        kycStatus: 'Passed',
        verifiedAt: new Date(),
      },
    });

    // Process the confirmation / dispute (clears the token inside)
    const result = await arService.processBuyerConfirmToken(token, dto.action);

    // Add a richer stage note with KYC details
    const kycNote = `KYC verified — ${dto.fullName} (${dto.documentType}: ${dto.documentNumber}, ${dto.nationality})`;
    await this.prisma.stageEvent.create({
      data: {
        arId: ar.id,
        fromStage: null,
        toStage:
          dto.action === 'confirm'
            ? ArStage.Buyer_Confirmed
            : ArStage.Buyer_Not_Verified,
        actorRole: 'buyer',
        note: kycNote,
      },
    });

    return {
      ok: true,
      ar_number: result.arNumber,
      action: dto.action,
      kyc_status: 'Passed',
    };
  }

  async getPaymentDetails(token: string) {
    this.logger.log(`[getPaymentDetails] token=${token.slice(0, 8)}…`);

    const settlement = await this.prisma.settlementConfig.findUnique({
      where: { paymentToken: token },
      include: { ar: true },
    });

    if (!settlement) {
      this.logger.warn(
        `[getPaymentDetails] Token not found: ${token.slice(0, 8)}…`,
      );
      return null;
    }

    const ar = settlement.ar;

    // Sum all buyer repayment transactions
    const repayments = await this.prisma.transaction.findMany({
      where: { arId: ar.id, txType: 'buyer_repayment' },
      orderBy: { createdAt: 'asc' },
    });

    const totalPaid = repayments.reduce(
      (sum, tx) => sum + Number(tx.amount),
      0,
    );
    const remaining = Math.max(0, Number(ar.financingAmount) - totalPaid);

    return {
      ar_number: ar.arNumber,
      buyer_name: ar.buyerName,
      invoice_amount: Number(ar.invoiceAmount),
      financing_amount: Number(ar.financingAmount),
      due_date: ar.dueDate.toISOString().slice(0, 10),
      merchant_wallet: settlement.settlementWallet,
      total_paid: totalPaid,
      remaining,
      transactions: repayments.map((tx) => ({
        tx_hash: tx.txHash,
        amount: Number(tx.amount),
        from_address: tx.fromAddress,
        created_at: tx.createdAt.toISOString(),
        status: tx.status,
      })),
    };
  }

  async submitPayment(
    token: string,
    txHash: string,
    amount: number,
    fromAddress: string,
  ) {
    this.logger.log(
      `[submitPayment] token=${token.slice(0, 8)}… txHash=${txHash.slice(0, 12)}… amount=${amount}`,
    );

    const settlement = await this.prisma.settlementConfig.findUnique({
      where: { paymentToken: token },
      include: { ar: true },
    });

    if (!settlement) {
      throw new NotFoundException('Payment link not found');
    }

    const ar = settlement.ar;

    // Idempotency: skip if this txHash was already recorded
    const existing = await this.prisma.transaction.findFirst({
      where: { txHash, txType: 'buyer_repayment' },
    });
    if (existing) {
      this.logger.warn(
        `[submitPayment] txHash ${txHash.slice(0, 12)}… already recorded — skipping`,
      );
    } else {
      await this.prisma.transaction.create({
        data: {
          txNumber: nextNumber('TX'),
          txHash,
          arId: ar.id,
          txType: 'buyer_repayment',
          amount,
          status: 'Confirmed',
          blockNumber: fakeBlockNumber(),
          network: 'Polygon',
          fromAddress,
          toAddress: settlement.settlementWallet,
        },
      });
      this.logger.log(
        `[submitPayment] Recorded repayment ${amount} USDC for AR ${ar.arNumber}`,
      );
    }

    // Recalculate totals
    const repayments = await this.prisma.transaction.findMany({
      where: { arId: ar.id, txType: 'buyer_repayment' },
    });
    const totalPaid = repayments.reduce(
      (sum, tx) => sum + Number(tx.amount),
      0,
    );
    const remaining = Math.max(0, Number(ar.financingAmount) - totalPaid);
    const paidInFull = totalPaid >= Number(ar.financingAmount);

    // Auto-advance to Settlement Completed when buyer has repaid in full
    if (paidInFull) {
      const currentAR = await this.prisma.accountsReceivable.findUnique({
        where: { id: ar.id },
        select: { currentStage: true },
      });
      if (currentAR?.currentStage === ArStage.Financing_Sent) {
        await this.prisma.$transaction([
          this.prisma.accountsReceivable.update({
            where: { id: ar.id },
            data: { currentStage: ArStage.Settlement_Completed },
          }),
          this.prisma.stageEvent.create({
            data: {
              arId: ar.id,
              fromStage: ArStage.Financing_Sent,
              toStage: ArStage.Settlement_Completed,
              actorRole: 'buyer',
              note: `Buyer repayment received in full — ${totalPaid} USDC`,
            },
          }),
        ]);
        await this.prisma.settlementConfig.updateMany({
          where: { arId: ar.id },
          data: {
            repaymentStatus: 'Received',
            settlementStatus: 'Awaiting Distribution',
          },
        });
        this.logger.log(
          `[submitPayment] AR ${ar.arNumber} paid in full — advanced to Settlement Completed`,
        );
      }
    }

    return {
      ok: true,
      total_paid: totalPaid,
      remaining,
      paid_in_full: paidInFull,
    };
  }
}
