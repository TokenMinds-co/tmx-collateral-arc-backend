import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Resend } from 'resend';
import { PrismaService } from '../prisma.service';
import { ArStage, Pool, Prisma } from '@prisma/client';
import { round2 } from '../pools/pool-math';
import { quoteFee } from './fee-math';
import {
  CreateARDto,
  ApproveAndCreateRouteDto,
  RecordBuyerConfirmationDto,
  RecordAssignmentDto,
  SendFinancingDto,
  RecordRepaymentDto,
  ReleaseEscrowDto,
  DistributeSettlementDto,
  SetupPaymentRoutingDto,
  SetupEscrowSettlementDto,
} from './dto/ar.dto';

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

const DEMO_FINANCIER_ID = '11111111-1111-1111-1111-111111111111';

@Injectable()
export class ARService {
  private readonly logger = new Logger(ARService.name);
  private readonly resend = new Resend(process.env.RESEND_API_KEY);

  constructor(private readonly prisma: PrismaService) {}

  // ─── Private helpers ───────────────────────────────────────────────────────

  private toStageEnum(raw: string): ArStage {
    const map: Record<string, ArStage> = {
      Submitted: ArStage.Submitted,
      'Buyer Not Verified': ArStage.Buyer_Not_Verified,
      'Review Pending': ArStage.Review_Pending,
      'Under Review': ArStage.Under_Review,
      'Details Requested': ArStage.Details_Requested,
      Rejected: ArStage.Rejected,
      Verified: ArStage.Verified,
      'Buyer Confirmed': ArStage.Buyer_Confirmed,
      'Receivable Assigned': ArStage.Receivable_Assigned,
      Approved: ArStage.Approved,
      'Payment Route Ready': ArStage.Payment_Route_Ready,
      'Notice Sent': ArStage.Notice_Sent,
      'Buyer Acknowledged': ArStage.Buyer_Acknowledged,
      'Buyer Dispute': ArStage.Buyer_Dispute,
      'Settlement Setup': ArStage.Settlement_Setup,
      'Financing Sent': ArStage.Financing_Sent,
      'Awaiting Repayment': ArStage.Awaiting_Repayment,
      'Payment Overdue': ArStage.Payment_Overdue,
      'Settlement Completed': ArStage.Settlement_Completed,
      'Settlement Failed': ArStage.Settlement_Failed,
      Closed: ArStage.Closed,
      'Escrow Created': ArStage.Escrow_Created,
      'Escrow Shared With Buyer': ArStage.Escrow_Shared_With_Buyer,
      'Buyer Funded Escrow': ArStage.Buyer_Funded_Escrow,
      'Financing Sent To Merchant': ArStage.Financing_Sent_To_Merchant,
      'Awaiting Shipment Completion': ArStage.Awaiting_Shipment_Completion,
      'Escrow Released': ArStage.Escrow_Released,
    };
    return map[raw] ?? ArStage.Submitted;
  }

  private async advanceStage(
    arId: string,
    fromStage: string,
    toStage: string,
    note?: string,
    actorRole = 'financier',
  ) {
    const to = this.toStageEnum(toStage);
    const from = this.toStageEnum(fromStage);
    this.logger.log(
      `[advanceStage] ${fromStage} → ${toStage} (arId=${arId}, actor=${actorRole})`,
    );
    await this.prisma.$transaction([
      this.prisma.accountsReceivable.update({
        where: { id: arId },
        data: { currentStage: to },
      }),
      this.prisma.stageEvent.create({
        data: {
          arId,
          fromStage: from,
          toStage: to,
          actorRole,
          note: note ?? null,
        },
      }),
    ]);
    this.logger.log(`[advanceStage] Done — AR ${arId} is now "${toStage}"`);
  }

  private async getARById(id: string) {
    const ar = await this.prisma.accountsReceivable.findFirst({
      where: { id },
    });
    if (!ar) throw new NotFoundException(`AR with id "${id}" not found`);
    return ar;
  }

  // ─── Queries ──────────────────────────────────────────────────────────────

  async listARs(merchantId?: string) {
    return this.prisma.accountsReceivable.findMany({
      where: merchantId ? { merchantId } : undefined,
      orderBy: { createdAt: 'desc' },
    });
  }

  async getARDetail(arNumber: string) {
    const ar = await this.prisma.accountsReceivable.findUnique({
      where: { arNumber },
    });
    if (!ar) throw new NotFoundException(`AR ${arNumber} not found`);

    const [
      escrow,
      transactions,
      merchant,
      positions,
      events,
      settlementConfigs,
      buyerConfirmations,
      receivableAssignments,
      buyerKyc,
    ] = await Promise.all([
      this.prisma.escrow.findFirst({
        where: { arId: ar.id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.transaction.findMany({
        where: { arId: ar.id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.appUser.findUnique({ where: { id: ar.merchantId } }),
      this.prisma.financingPosition.findMany({ where: { arId: ar.id } }),
      this.prisma.stageEvent.findMany({
        where: { arId: ar.id },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.settlementConfig.findMany({
        where: { arId: ar.id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.buyerConfirmation.findMany({
        where: { arId: ar.id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.receivableAssignment.findMany({
        where: { arId: ar.id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.buyerKyc.findUnique({ where: { arId: ar.id } }),
    ]);

    const poolPosition = positions.find((p) => p.poolId);
    const pool = poolPosition?.poolId
      ? await this.prisma.pool.findUnique({
          where: { id: poolPosition.poolId },
        })
      : null;
    const payout = await this.sellerPayout(ar.merchantId, ar);

    return {
      ar,
      escrow: escrow ?? null,
      transactions,
      merchant: merchant ?? null,
      // How the seller is paid, for the financer's screens.
      merchantPayout: { method: payout.method, label: payout.label },
      positions,
      events,
      settlement: settlementConfigs[0] ?? null,
      confirmation: buyerConfirmations[0] ?? null,
      assignment: receivableAssignments[0] ?? null,
      kyc: buyerKyc ?? null,
      pool: pool ?? null,
    };
  }

  // ─── Pool pricing ─────────────────────────────────────────────────────────

  /**
   * Price an invoice from the pool the seller picked. Returns the columns to
   * store on the invoice: `apr` becomes the pool's yearly rate, and the fee is
   * split into the investors' yield and the platform fee.
   */
  private pricingFromPool(
    pool: Pool,
    invoiceAmount: number,
    financingAmount: number,
  ) {
    const quote = quoteFee({
      invoiceAmount,
      financingAmount,
      apyPct: Number(pool.targetApy),
      termDays: pool.lockDays,
    });
    if (financingAmount <= 0 || quote.sellerRemainder < 0) {
      throw new BadRequestException(
        'The amount paid upfront plus the fee is more than the invoice amount.',
      );
    }
    return {
      apr: Number(pool.targetApy),
      requestedPoolId: pool.id,
      feeTermDays: pool.lockDays,
      investorYield: quote.investorYield,
      platformFee: quote.platformFee,
    };
  }

  // ─── Seller payout ────────────────────────────────────────────────────────

  /**
   * Where a seller's money goes. 'bank': converted to USD and paid to a bank
   * account, so no wallet balance changes. 'wallet': USDC to the wallet they
   * connected.
   *
   * `fixed` is what an invoice stored when it was submitted, and it wins: both
   * payments of an invoice go to the same place even if the seller changes
   * their default later. Without it the seller's default is used. `method` is
   * null when nothing usable is set up; old-style invoices then still credit
   * the wallet record.
   */
  private async sellerPayout(
    merchantId: string,
    fixed?: {
      payoutMethod: string | null;
      payoutBankAccountId: string | null;
    } | null,
  ) {
    const [user, wallet] = await Promise.all([
      this.prisma.appUser.findUnique({ where: { id: merchantId } }),
      this.prisma.wallet.findFirst({ where: { userId: merchantId } }),
    ]);
    const method = fixed?.payoutMethod ?? user?.payoutMethod ?? null;
    if (method === 'bank') {
      const bank = await this.prisma.bankAccount.findFirst({
        where: {
          userId: merchantId,
          ...(fixed?.payoutBankAccountId
            ? { id: fixed.payoutBankAccountId }
            : {}),
        },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      });
      if (bank) {
        return {
          method: 'bank' as const,
          wallet,
          bankAccountId: bank.id,
          address: `Bank ****${bank.accountLast4}`,
          label: `${bank.bankName} •••• ${bank.accountLast4} (USD)`,
        };
      }
    }
    if (method === 'wallet' && wallet?.connectedAt) {
      return {
        method: 'wallet' as const,
        wallet,
        bankAccountId: null,
        address: wallet.walletAddress,
        label: `Wallet ${wallet.walletAddress} (USDC)`,
      };
    }
    return {
      method: null,
      wallet,
      bankAccountId: null,
      address: wallet?.walletAddress ?? '0xMerchant',
      label: null,
    };
  }

  /** Pay a seller. A bank payout leaves the wallet balance alone. */
  private async creditSeller(
    payout: Awaited<ReturnType<ARService['sellerPayout']>>,
    amount: number,
  ) {
    if (payout.method === 'bank' || !payout.wallet || amount <= 0) return;
    await this.prisma.wallet.update({
      where: { id: payout.wallet.id },
      data: { balance: { increment: amount } },
    });
  }

  // ─── Create AR ────────────────────────────────────────────────────────────

  async createAR(dto: CreateARDto) {
    this.logger.log(`[createAR] Creating AR for merchant ${dto.merchantId}`);
    let pricing: ReturnType<ARService['pricingFromPool']> | null = null;
    // Where the seller is paid for this invoice, fixed now for both payments.
    let payoutChoice: {
      payoutMethod: string;
      payoutBankAccountId: string | null;
    } | null = null;
    if (dto.poolId) {
      const pool = await this.prisma.pool.findUnique({
        where: { id: dto.poolId },
      });
      if (!pool) throw new NotFoundException('Financing pool not found');
      if (pool.status !== 'Open') {
        throw new BadRequestException(
          `${pool.name} is not open for new invoices`,
        );
      }
      const payout = await this.sellerPayout(
        dto.merchantId,
        dto.payoutMethod
          ? {
              payoutMethod: dto.payoutMethod,
              payoutBankAccountId: dto.payoutBankAccountId ?? null,
            }
          : null,
      );
      if (!payout.method) {
        throw new BadRequestException(
          dto.payoutMethod
            ? 'That payout account is not connected. Choose another one.'
            : 'Set up how you want to be paid (bank account or wallet) before submitting an invoice.',
        );
      }
      payoutChoice = {
        payoutMethod: payout.method,
        payoutBankAccountId: payout.bankAccountId,
      };
      pricing = this.pricingFromPool(
        pool,
        dto.invoiceAmount,
        dto.financingAmount,
      );
    }
    const arNumber = nextNumber('AR');
    const ar = await this.prisma.accountsReceivable.create({
      data: {
        arNumber,
        merchantId: dto.merchantId,
        buyerName: dto.buyerName,
        buyerWallet: dto.buyerWallet ?? null,
        buyerContact: dto.buyerContact ?? null,
        buyerJurisdiction: dto.buyerJurisdiction ?? null,
        buyerRegNo: dto.buyerRegNo ?? null,
        invoiceAmount: dto.invoiceAmount,
        financingAmount: dto.financingAmount,
        // Pool pricing when the seller picked a pool, the old flat fee otherwise.
        ...(pricing ?? { apr: dto.apr ?? 9.5 }),
        ...(payoutChoice ?? {}),
        dueDate: new Date(dto.dueDate),
        riskScore: dto.riskScore ?? 72,
        currentStage: ArStage.Submitted,
        cargoTradeRef: dto.cargoTradeRef ?? null,
        cargoBlNumber: dto.cargoBlNumber ?? null,
        cargoShipmentId: dto.cargoShipmentId ?? null,
        cargoCommodity: dto.cargoCommodity ?? null,
        cargoCarrier: dto.cargoCarrier ?? null,
        cargoOrigin: dto.cargoOrigin ?? null,
        cargoDestination: dto.cargoDestination ?? null,
        cargoDeliveryDate: dto.cargoDeliveryDate
          ? new Date(dto.cargoDeliveryDate)
          : null,
      },
    });
    await this.prisma.stageEvent.create({
      data: {
        arId: ar.id,
        fromStage: null,
        toStage: ArStage.Submitted,
        actorRole: 'merchant',
        note: 'Receivable submitted by merchant',
      },
    });
    this.logger.log(`[createAR] Created ${ar.arNumber} (id=${ar.id})`);
    return ar;
  }

  // ─── Stage transitions ────────────────────────────────────────────────────

  async startReview(arId: string) {
    this.logger.log(`[startReview] arId=${arId}`);
    await this.advanceStage(
      arId,
      'Submitted',
      'Review Pending',
      'Review opened',
    );
  }

  async runBuyerVerification(
    arId: string,
    currentStage: string,
    passed: boolean,
  ) {
    this.logger.log(`[runBuyerVerification] arId=${arId} passed=${passed}`);
    const target = passed ? 'Review Pending' : 'Buyer Not Verified';
    const note = passed
      ? 'Buyer, invoice, shipment, documents verified via external sources.'
      : 'External verification incomplete — missing or failed checks.';
    await this.advanceStage(arId, currentStage, target, note);
  }

  async simulateBuyerVerified(arId: string) {
    await this.advanceStage(
      arId,
      'Buyer Not Verified',
      'Review Pending',
      'Buyer verification completed (simulated)',
    );
  }

  async sendBuyerConfirmation(
    arId: string,
  ): Promise<{ sent: boolean; to: string }> {
    const ar = await this.getARById(arId);
    if (!ar.buyerContact) {
      throw new BadRequestException(
        'No buyer contact email on this receivable. Please add one before sending.',
      );
    }

    const token = randomBytes(32).toString('hex');
    const appUrl =
      process.env.APP_URL ?? `http://localhost:${process.env.PORT ?? 8000}`;
    const frontendUrl =
      process.env.FRONTEND_URL ?? appUrl.replace(':8000', ':8080');
    const confirmUrl = `${frontendUrl}/buyer-confirm/${token}`;

    await this.prisma.accountsReceivable.update({
      where: { id: arId },
      data: {
        buyerConfirmationToken: token,
        buyerConfirmationSentAt: new Date(),
      },
    });

    const invoiceAmount = Number(ar.invoiceAmount).toLocaleString('en-US', {
      style: 'currency',
      currency: 'USD',
    });
    const dueDate = ar.dueDate.toISOString().slice(0, 10);

    // Shipment / goods details for email context: real cargo data when the
    // merchant supplied it, otherwise the original mock values.
    const mockGoods =
      ar.cargoCommodity ?? 'Electronic Components (PCB Assemblies)';
    const mockShipmentRef =
      ar.cargoBlNumber ??
      ar.cargoShipmentId ??
      `SHP-${ar.arNumber.replace('AR-', '')}`;
    const mockOrigin = ar.cargoOrigin ?? 'Singapore';
    const mockDestination = ar.cargoDestination ?? 'Frankfurt, Germany';
    const mockIncoterms = 'CIF Frankfurt';
    const mockPaymentTerms = 'Net 30';

    await this.resend.emails.send({
      from: process.env.FROM_EMAIL ?? 'TMX Collateral <onboarding@resend.dev>',
      to: ar.buyerContact,
      subject: `Action required: Verify invoice ${ar.arNumber}`,
      html: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f4f4f5;margin:0;padding:32px 16px;color:#09090b}
  .card{background:#fff;border-radius:12px;max-width:560px;margin:0 auto;padding:40px 36px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
  .logo{font-size:18px;font-weight:700;color:#18181b;letter-spacing:-.5px;margin-bottom:32px}
  h1{font-size:20px;font-weight:600;margin:0 0 8px}
  p{font-size:14px;color:#52525b;line-height:1.6;margin:0 0 12px}
  .section-label{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#a1a1aa;font-weight:600;margin:24px 0 8px}
  .table{width:100%;border-collapse:collapse;font-size:14px}
  .table td{padding:8px 0;border-bottom:1px solid #f4f4f5;color:#3f3f46}
  .table td:last-child{text-align:right;font-weight:500;color:#18181b}
  .highlight-box{background:#f9fafb;border:1px solid #e4e4e7;border-radius:8px;padding:16px 20px;margin:16px 0;text-align:center}
  .amount{font-size:28px;font-weight:700;color:#18181b}
  .amount-label{font-size:12px;color:#71717a;margin-bottom:4px}
  .btn{display:block;width:100%;text-align:center;margin-top:24px;padding:14px 20px;background:#18181b;color:#fff;border-radius:8px;text-decoration:none;font-size:15px;font-weight:600}
  .footer{font-size:12px;color:#a1a1aa;margin-top:28px;line-height:1.5}
</style>
</head>
<body>
<div class="card">
  <div class="logo">TMX Collateral</div>
  <h1>Invoice Verification Request</h1>
  <p>You have been asked to verify the following invoice as part of a receivables financing process. Please review all details carefully before confirming.</p>

  <div class="highlight-box">
    <div class="amount-label">Invoice Amount Due</div>
    <div class="amount">${invoiceAmount}</div>
    <div style="font-size:13px;color:#71717a;margin-top:6px">Due by ${dueDate}</div>
  </div>

  <div class="section-label">Invoice Details</div>
  <table class="table">
    <tr><td>Invoice number</td><td>${ar.arNumber}</td></tr>
    <tr><td>Invoice amount</td><td>${invoiceAmount}</td></tr>
    <tr><td>Due date</td><td>${dueDate}</td></tr>
    <tr><td>Payment terms</td><td>${mockPaymentTerms}</td></tr>
    <tr><td>Currency</td><td>USD (USDC · Arc Testnet)</td></tr>
  </table>

  <div class="section-label">Parties</div>
  <table class="table">
    <tr><td>Buyer</td><td>${ar.buyerName}</td></tr>
    <tr><td>Seller / Merchant</td><td>Helios Exports Ltd.</td></tr>
    <tr><td>Financier</td><td>TMX Capital</td></tr>
  </table>

  <div class="section-label">Goods &amp; Shipment</div>
  <table class="table">
    <tr><td>Description of goods</td><td>${mockGoods}</td></tr>
    <tr><td>Shipment reference</td><td>${mockShipmentRef}</td></tr>
    <tr><td>Origin</td><td>${mockOrigin}</td></tr>
    <tr><td>Destination</td><td>${mockDestination}</td></tr>
    <tr><td>Incoterms</td><td>${mockIncoterms}</td></tr>
  </table>

  <p style="margin-top:20px">Please review the details above and confirm or dispute this invoice using the button below.</p>
  <a href="${confirmUrl}" class="btn">Review &amp; Verify Invoice →</a>
  <p class="footer">This link is valid for 7 days. If you did not expect this email or have questions, please contact your account manager.<br>TMX Collateral · https://tmx.collateral</p>
</div>
</body>
</html>`,
    });

    this.logger.log(
      `Buyer confirmation email sent to ${ar.buyerContact} for AR ${ar.arNumber}`,
    );
    return { sent: true, to: ar.buyerContact };
  }

  async processBuyerConfirmToken(
    token: string,
    action: 'confirm' | 'dispute',
  ): Promise<{ ok: boolean; arNumber: string; buyerName: string }> {
    this.logger.log(
      `[processBuyerConfirmToken] action=${action} token=${token.slice(0, 8)}…`,
    );
    const ar = await this.prisma.accountsReceivable.findUnique({
      where: { buyerConfirmationToken: token },
    });
    if (!ar) {
      this.logger.warn(
        `[processBuyerConfirmToken] Token not found or already used: ${token.slice(0, 8)}…`,
      );
      throw new NotFoundException(
        'Confirmation link is invalid or has already been used.',
      );
    }
    this.logger.log(
      `[processBuyerConfirmToken] Found AR ${ar.arNumber} at stage "${ar.currentStage}"`,
    );

    const currentStage = ar.currentStage.toString().replace(/_/g, ' ');
    if (action === 'confirm') {
      await this.advanceStage(
        ar.id,
        currentStage,
        'Buyer Confirmed',
        'Buyer confirmed invoice via email link',
        'buyer',
      );
    } else {
      await this.advanceStage(
        ar.id,
        currentStage,
        'Buyer Not Verified',
        'Buyer disputed invoice via email link',
        'buyer',
      );
    }

    this.logger.log(
      `[processBuyerConfirmToken] Success — AR ${ar.arNumber} action=${action}`,
    );
    return { ok: true, arNumber: ar.arNumber, buyerName: ar.buyerName };
  }

  async runVerification(arId: string) {
    this.logger.log(`[runVerification] arId=${arId}`);
    await this.advanceStage(
      arId,
      'Under Review',
      'Verified',
      'Trade data, invoice, shipment and buyer cross-checked',
    );
  }

  async recordBuyerConfirmation(arId: string, dto: RecordBuyerConfirmationDto) {
    this.logger.log(
      `[recordBuyerConfirmation] arId=${arId} dispute=${dto.dispute}`,
    );
    await this.prisma.buyerConfirmation.create({
      data: {
        arId,
        buyerName: dto.buyerName,
        confirmationStatus: dto.dispute ? 'Disputed' : 'Confirmed',
        confirmedAmount: dto.confirmedAmount,
        confirmedDueDate: new Date(dto.confirmedDueDate),
        disputeStatus: dto.dispute ? 'Open' : 'None',
        repaymentAcknowledged: dto.acknowledged,
        confirmedAt: new Date(),
      },
    });
    if (!dto.dispute) {
      await this.advanceStage(
        arId,
        'Verified',
        'Buyer Confirmed',
        'Buyer confirmed invoice and repayment instruction',
      );
    }
  }

  async recordAssignment(arId: string, dto: RecordAssignmentDto) {
    this.logger.log(
      `[recordAssignment] arId=${arId} type=${dto.assignmentType}`,
    );
    await this.prisma.receivableAssignment.create({
      data: {
        arId,
        assignmentType: dto.assignmentType,
        assignmentStatus: 'Active',
        noticeSent: dto.noticeSent,
        buyerAcknowledged: dto.buyerAcknowledged,
        repaymentRightsStatus: dto.buyerAcknowledged
          ? 'Acknowledged'
          : 'Pending',
        assignedAt: new Date(),
      },
    });
    await this.advanceStage(
      arId,
      'Buyer Confirmed',
      'Receivable Assigned',
      `${dto.assignmentType} recorded`,
    );
  }

  async approveAR(arId: string, fromStage?: string) {
    this.logger.log(`[approveAR] arId=${arId}`);
    await this.advanceStage(
      arId,
      fromStage ?? 'Under Review',
      'Approved',
      'Financing approved',
    );
  }

  async rejectAR(arId: string, currentStage: string, reason?: string) {
    this.logger.log(`[rejectAR] arId=${arId} reason=${reason}`);
    await this.advanceStage(
      arId,
      currentStage,
      'Rejected',
      reason ? `Rejected: ${reason}` : 'Rejected by financier',
    );
  }

  async requestDetails(arId: string, currentStage: string, note?: string) {
    this.logger.log(`[requestDetails] arId=${arId}`);
    await this.advanceStage(
      arId,
      currentStage,
      'Details Requested',
      note
        ? `Details requested: ${note}`
        : 'Additional details requested from merchant',
    );
  }

  // ─── Approve + create route ────────────────────────────────────────────────

  async approveAndCreateRoute(arId: string, dto: ApproveAndCreateRouteDto) {
    // Pool-priced invoice: reprice with the approved upfront amount before any
    // stage change, so a bad amount cannot leave the invoice half approved.
    const current = await this.prisma.accountsReceivable.findUnique({
      where: { id: arId },
    });
    if (!current) throw new NotFoundException(`AR ${arId} not found`);
    const requestedPool = current.requestedPoolId
      ? await this.prisma.pool.findUnique({
          where: { id: current.requestedPoolId },
        })
      : null;
    const pricing = requestedPool
      ? this.pricingFromPool(
          requestedPool,
          Number(current.invoiceAmount),
          dto.financingAmount,
        )
      : null;

    await this.advanceStage(
      arId,
      dto.fromStage,
      'Approved',
      'Financing approved',
    );

    const settlementWallet = fakeWalletAddress();
    const buyerWallet = fakeWalletAddress();
    // Use the provided merchant payout address as the effective settlement wallet
    const effectiveSettlementWallet =
      dto.merchantPayoutAccount || settlementWallet;
    const instruction = `Send ${dto.financingAmount} USDC to ${effectiveSettlementWallet} on or before ${dto.dueDate}. Reference: ${dto.arNumber}.`;
    const noa = `NOTICE OF ASSIGNMENT — Receivable ${dto.arNumber}. The merchant has assigned all rights to payment under this receivable to TMX Capital. All payments must be remitted to the address above on or before ${dto.dueDate}.`;

    let escrowId: string | null = null;
    if (dto.settlementMethod === 'escrow') {
      const esc = await this.prisma.escrow.create({
        data: {
          escrowNumber: nextNumber('ESC'),
          arId,
          walletAddress: settlementWallet,
          stablecoin: 'USDC',
          network: 'Arc Testnet',
          escrowStatus: 'Created',
          buyerFundedAmount: 0,
          financedAmount: 0,
          maturityDate: new Date(dto.dueDate),
        },
      });
      escrowId = esc.id;
    }

    const paymentToken = randomBytes(32).toString('hex');

    await this.prisma.settlementConfig.create({
      data: {
        arId,
        settlementMethod:
          dto.settlementMethod === 'escrow' ? 'escrow' : 'payment_routing',
        settlementWallet: dto.merchantPayoutAccount || settlementWallet,
        repaymentAccount: buyerWallet,
        buyerPaymentInstruction: instruction,
        noticeOfAssignment: noa,
        buyerEmail: dto.buyerEmail,
        assignmentStatus: 'Linked',
        repaymentStatus: 'Pending',
        settlementStatus:
          dto.settlementMethod === 'escrow'
            ? 'Escrow Created'
            : 'Routing Active',
        dueDate: new Date(dto.dueDate),
        routingRules: 'Sweep to financier on receipt; residual to merchant.',
        paymentToken,
        paymentEmailSentAt: dto.buyerEmail ? new Date() : null,
      },
    });

    await this.prisma.accountsReceivable.update({
      where: { id: arId },
      data: {
        financingAmount: dto.financingAmount,
        ...(pricing ?? { apr: dto.apr }),
        dueDate: new Date(dto.dueDate),
      },
    });

    await this.advanceStage(
      arId,
      'Approved',
      'Payment Route Ready',
      'Payment route created automatically',
    );

    // Email is NOT sent here — admin triggers it via Send Buyer Confirmation step.

    return { settlementWallet, escrowId };
  }

  // ─── Shared email helper ──────────────────────────────────────────────────

  private async sendPaymentInstructionsEmail(params: {
    email: string;
    arNumber: string;
    amountFormatted: string;
    dueDate: string;
    paymentLink: string;
    logContext: string;
  }): Promise<void> {
    const {
      email,
      arNumber,
      amountFormatted,
      dueDate,
      paymentLink,
      logContext,
    } = params;
    this.logger.log(
      `[${logContext}] Sending payment email to ${email} for AR ${arNumber}`,
    );
    await this.resend.emails.send({
      from: process.env.FROM_EMAIL ?? 'TMX Collateral <onboarding@resend.dev>',
      to: email,
      subject: `Payment instructions for ${arNumber}`,
      html: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Payment Instructions · TMX Collateral</title>
<style>
  *{box-sizing:border-box}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f4f4f5;margin:0;padding:32px 16px;color:#09090b}
  .card{background:#fff;border-radius:12px;max-width:560px;margin:0 auto;padding:40px 36px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
  .logo{font-size:16px;font-weight:700;color:#18181b;letter-spacing:-.5px;margin-bottom:32px}
  h1{font-size:20px;font-weight:600;margin:0 0 8px}
  p{font-size:14px;color:#52525b;line-height:1.6;margin:0 0 12px}
  .table{width:100%;border-collapse:collapse;margin:20px 0;font-size:14px}
  .table td{padding:8px 0;border-bottom:1px solid #f4f4f5;color:#3f3f46}
  .table td:last-child{text-align:right;font-weight:500;color:#18181b}
  .btn{display:block;width:100%;text-align:center;padding:14px 20px;background:#18181b;color:#fff;border-radius:8px;text-decoration:none;font-size:15px;font-weight:600;margin:24px 0}
  .note{font-size:12px;color:#a1a1aa;margin-top:24px;line-height:1.6}
  .highlight{font-size:24px;font-weight:700;color:#18181b}
</style>
</head>
<body>
<div class="card">
  <div class="logo">TMX Collateral</div>
  <h1>Payment Instructions</h1>
  <p>You have an outstanding payment due under receivable <strong>${arNumber}</strong>. Please use the link below to pay via USDC on Arc Testnet.</p>
  <div style="text-align:center;padding:20px 0">
    <div style="font-size:13px;color:#71717a;margin-bottom:4px">Amount due</div>
    <div class="highlight">${amountFormatted}</div>
    <div style="font-size:13px;color:#71717a;margin-top:8px">Due by ${dueDate}</div>
  </div>
  <table class="table">
    <tr><td>Receivable</td><td>${arNumber}</td></tr>
    <tr><td>Amount</td><td>${amountFormatted}</td></tr>
    <tr><td>Due date</td><td>${dueDate}</td></tr>
    <tr><td>Token / Network</td><td>USDC · Arc Testnet</td></tr>
  </table>
  <a href="${paymentLink}" class="btn">Pay Now →</a>
  <p class="note">
    This link allows you to connect your wallet and pay in USDC directly on Arc Testnet.
    You can also view your payment history at any time using this link.
    If you have any questions, please contact your account manager.
  </p>
</div>
</body>
</html>`,
    });
    this.logger.log(`[${logContext}] Payment email sent to ${email}`);
  }

  // ─── Buyer notice & acknowledgement ──────────────────────────────────────

  async sendBuyerNotice(arId: string) {
    const ar = await this.prisma.accountsReceivable.findUnique({
      where: { id: arId },
    });
    if (!ar) throw new NotFoundException(`AR ${arId} not found`);

    const settlement = await this.prisma.settlementConfig.findFirst({
      where: { arId },
      orderBy: { createdAt: 'desc' },
    });

    if (settlement?.buyerEmail && settlement.paymentToken) {
      const appUrl =
        process.env.APP_URL ?? `http://localhost:${process.env.PORT ?? 8000}`;
      const frontendUrl =
        process.env.FRONTEND_URL ?? appUrl.replace(':8000', ':8080');
      const paymentLink = `${frontendUrl}/pay/${settlement.paymentToken}`;
      const amountFormatted = Number(ar.invoiceAmount).toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
      });
      const dueDate =
        settlement.dueDate?.toISOString().slice(0, 10) ??
        ar.dueDate.toISOString().slice(0, 10);

      try {
        await this.sendPaymentInstructionsEmail({
          email: settlement.buyerEmail,
          arNumber: ar.arNumber,
          amountFormatted,
          dueDate,
          paymentLink,
          logContext: 'sendBuyerNotice',
        });
        await this.prisma.settlementConfig.update({
          where: { id: settlement.id },
          data: { paymentEmailSentAt: new Date() },
        });
      } catch (emailErr: unknown) {
        const msg =
          emailErr instanceof Error ? emailErr.message : String(emailErr);
        this.logger.error(
          `[sendBuyerNotice] Failed to send payment email: ${msg}`,
        );
        // Non-fatal — stage still advances
      }
    }

    await this.prisma.settlementConfig.updateMany({
      where: { arId },
      data: { noticeSentAt: new Date() },
    });
    await this.advanceStage(
      arId,
      'Payment Route Ready',
      'Notice Sent',
      'Buyer notice and payment instructions sent',
    );
  }

  async buyerAcknowledge(arId: string) {
    await this.prisma.settlementConfig.updateMany({
      where: { arId },
      data: {
        buyerAcknowledgedAt: new Date(),
        assignmentStatus: 'Acknowledged',
      },
    });
    await this.advanceStage(
      arId,
      'Notice Sent',
      'Buyer Acknowledged',
      'Buyer acknowledged receivable and repayment destination',
    );
  }

  async buyerDispute(arId: string, reason?: string, fromStage?: string) {
    await this.prisma.settlementConfig.updateMany({
      where: { arId },
      data: { buyerDisputeReason: reason ?? 'Buyer disputed' },
    });
    await this.advanceStage(
      arId,
      fromStage ?? 'Payment Route Ready',
      'Buyer Dispute',
      reason ? `Buyer dispute: ${reason}` : 'Buyer raised a dispute',
    );
  }

  // ─── Legacy settlement setup ──────────────────────────────────────────────

  async setupPaymentRouting(arId: string, dto: SetupPaymentRoutingDto) {
    await this.prisma.settlementConfig.create({
      data: {
        arId,
        settlementMethod: 'payment_routing',
        settlementWallet: dto.settlementWallet,
        repaymentAccount: dto.repaymentAccount,
        buyerPaymentInstruction: dto.buyerPaymentInstruction,
        assignmentStatus: 'Linked',
        repaymentStatus: 'Pending',
        settlementStatus: 'Routing Active',
        dueDate: new Date(dto.dueDate),
        routingRules: dto.routingRules,
      },
    });
    await this.advanceStage(
      arId,
      'Approved',
      'Settlement Setup',
      'Payment routing instruction created',
    );
  }

  async setupEscrowSettlement(arId: string, dto: SetupEscrowSettlementDto) {
    const escrowNumber = nextNumber('ESC');
    const wallet = fakeWalletAddress();
    const esc = await this.prisma.escrow.create({
      data: {
        escrowNumber,
        arId,
        walletAddress: wallet,
        stablecoin: dto.stablecoin,
        network: dto.network,
        escrowStatus: 'Created',
        buyerFundedAmount: 0,
        financedAmount: 0,
        maturityDate: new Date(dto.maturityDate),
      },
    });
    await this.prisma.settlementConfig.create({
      data: {
        arId,
        settlementMethod: 'escrow',
        settlementWallet: wallet,
        assignmentStatus: 'Linked',
        repaymentStatus: 'Pending',
        settlementStatus: 'Escrow Created',
        dueDate: new Date(dto.maturityDate),
      },
    });
    await this.prisma.accountsReceivable.update({
      where: { id: arId },
      data: { apr: dto.apr },
    });
    await this.advanceStage(
      arId,
      'Approved',
      'Settlement Setup',
      `Escrow ${escrowNumber} deployed at ${wallet}`,
    );
    return esc;
  }

  // ─── Send financing ────────────────────────────────────────────────────────

  async sendFinancing(arId: string, dto: SendFinancingDto) {
    const pool = dto.poolId
      ? await this.prisma.pool.findUnique({ where: { id: dto.poolId } })
      : null;
    if (dto.poolId && !pool) {
      throw new NotFoundException('Pool not found');
    }
    // A pool-priced invoice carries that pool's rate, so it must be funded
    // from the pool the seller picked.
    const priced = await this.prisma.accountsReceivable.findUnique({
      where: { id: arId },
      select: {
        requestedPoolId: true,
        payoutMethod: true,
        payoutBankAccountId: true,
      },
    });
    if (priced?.requestedPoolId && priced.requestedPoolId !== pool?.id) {
      throw new BadRequestException(
        'This invoice was priced for a specific pool. Fund it from that pool.',
      );
    }
    if (pool && Number(pool.availableLiquidity) < dto.amount) {
      throw new BadRequestException(
        `Pool ${pool.name} does not have enough idle liquidity for this invoice.`,
      );
    }

    const [financierWallet, payout] = await Promise.all([
      this.prisma.wallet.findFirst({ where: { userId: DEMO_FINANCIER_ID } }),
      this.sellerPayout(dto.merchantId, priced),
    ]);
    if (priced?.requestedPoolId && !payout.method) {
      throw new BadRequestException(
        'The seller has no payout method. Ask them to connect a bank account or a wallet.',
      );
    }

    if (pool) {
      // Pool-funded: capital moves from idle liquidity to deployed capital.
      await this.prisma.pool.update({
        where: { id: pool.id },
        data: {
          availableLiquidity: { decrement: dto.amount },
          deployedCapital: { increment: dto.amount },
        },
      });
    } else if (financierWallet) {
      await this.prisma.wallet.update({
        where: { id: financierWallet.id },
        data: { balance: { decrement: dto.amount } },
      });
    }
    await this.creditSeller(payout, dto.amount);

    await this.prisma.financingPosition.create({
      data: {
        positionNumber: nextNumber('POS'),
        arId,
        financierId: DEMO_FINANCIER_ID,
        poolId: pool?.id ?? null,
        principalAmount: dto.amount,
        apr: dto.apr,
        financingStatus: 'Active',
      },
    });

    if (dto.escrowId) {
      await this.prisma.escrow.update({
        where: { id: dto.escrowId },
        data: { escrowStatus: 'Financed', financedAmount: dto.amount },
      });
    }

    await this.prisma.transaction.create({
      data: {
        txNumber: nextNumber('TX'),
        txHash: dto.txHash ?? fakeTxHash(),
        arId,
        escrowId: dto.escrowId ?? null,
        poolId: pool?.id ?? null,
        txType: 'Financing Sent to Merchant',
        amount: dto.amount,
        status: 'Confirmed',
        blockNumber: fakeBlockNumber(),
        network: 'Arc Testnet',
        fromAddress:
          pool?.contractAddress ??
          financierWallet?.walletAddress ??
          '0xFinancier',
        toAddress: payout.address,
      },
    });

    await this.prisma.settlementConfig.updateMany({
      where: { arId },
      data: { repaymentStatus: 'Awaiting Repayment' },
    });

    await this.advanceStage(
      arId,
      dto.fromStage ?? 'Buyer Acknowledged',
      'Financing Sent',
      pool
        ? `Funded from ${pool.name} · awaiting buyer repayment`
        : 'Capital transferred to merchant · awaiting buyer repayment',
    );
  }

  // ─── Resend buyer payment instructions ────────────────────────────────────

  async resendBuyerInstructions(
    arId: string,
  ): Promise<{ sent: boolean; to: string }> {
    const ar = await this.prisma.accountsReceivable.findUnique({
      where: { id: arId },
    });
    if (!ar) throw new NotFoundException(`AR ${arId} not found`);

    const settlement = await this.prisma.settlementConfig.findFirst({
      where: { arId },
      orderBy: { createdAt: 'desc' },
    });

    if (!settlement?.buyerEmail) {
      throw new BadRequestException('No buyer email on the settlement config.');
    }
    if (!settlement.paymentToken) {
      throw new BadRequestException(
        'Payment route not yet created. Approve the AR first.',
      );
    }

    const appUrl =
      process.env.APP_URL ?? `http://localhost:${process.env.PORT ?? 8000}`;
    const frontendUrl =
      process.env.FRONTEND_URL ?? appUrl.replace(':8000', ':8080');
    const paymentLink = `${frontendUrl}/pay/${settlement.paymentToken}`;

    const amountFormatted = Number(ar.invoiceAmount).toLocaleString('en-US', {
      style: 'currency',
      currency: 'USD',
    });
    const dueDate =
      settlement.dueDate?.toISOString().slice(0, 10) ??
      ar.dueDate.toISOString().slice(0, 10);

    try {
      await this.sendPaymentInstructionsEmail({
        email: settlement.buyerEmail,
        arNumber: ar.arNumber,
        amountFormatted,
        dueDate,
        paymentLink,
        logContext: 'resendBuyerInstructions',
      });
    } catch (emailErr: unknown) {
      const msg =
        emailErr instanceof Error ? emailErr.message : String(emailErr);
      this.logger.error(
        `[resendBuyerInstructions] Failed to resend payment email: ${msg}`,
      );
      throw new BadRequestException(`Failed to send email: ${msg}`);
    }

    await this.prisma.settlementConfig.update({
      where: { id: settlement.id },
      data: { paymentEmailSentAt: new Date() },
    });

    return { sent: true, to: settlement.buyerEmail };
  }

  // ─── Repayment + release ──────────────────────────────────────────────────

  async recordRepayment(arId: string, dto: RecordRepaymentDto) {
    await this.prisma.transaction.create({
      data: {
        txNumber: nextNumber('TX'),
        txHash: fakeTxHash(),
        arId,
        txType: 'Buyer Repayment Received',
        amount: dto.amount,
        status: 'Confirmed',
        blockNumber: fakeBlockNumber(),
        network: 'Arc Testnet',
        fromAddress: '0xBuyer',
        toAddress: dto.settlementWallet,
      },
    });
    await this.prisma.settlementConfig.updateMany({
      where: { arId },
      data: {
        repaymentStatus: 'Received',
        settlementStatus: 'Awaiting Distribution',
      },
    });
    await this.advanceStage(
      arId,
      'Financing Sent',
      'Settlement Completed',
      'Buyer repayment received',
    );
  }

  async releaseEscrow(arId: string, dto: ReleaseEscrowDto) {
    await this.prisma.escrow.update({
      where: { id: dto.escrowId },
      data: { escrowStatus: 'Released', releasedAt: new Date() },
    });
    await this.prisma.transaction.create({
      data: {
        txNumber: nextNumber('TX'),
        txHash: fakeTxHash(),
        arId,
        escrowId: dto.escrowId,
        txType: 'Escrow Released',
        amount: dto.amount,
        status: 'Confirmed',
        blockNumber: fakeBlockNumber(),
        network: 'Arc Testnet',
        fromAddress: dto.escrowWallet,
        toAddress: '0xFinancier',
      },
    });
    await this.prisma.settlementConfig.updateMany({
      where: { arId },
      data: {
        repaymentStatus: 'Received',
        settlementStatus: 'Awaiting Distribution',
      },
    });
    await this.advanceStage(
      arId,
      'Financing Sent',
      'Settlement Completed',
      'Escrow released on-chain',
    );
  }

  // ─── Distribute & close ───────────────────────────────────────────────────

  async distributeSettlement(arId: string, dto: DistributeSettlementDto) {
    const poolPosition = await this.prisma.financingPosition.findFirst({
      where: { arId, poolId: { not: null } },
    });
    const pool = poolPosition?.poolId
      ? await this.prisma.pool.findUnique({
          where: { id: poolPosition.poolId },
        })
      : null;

    // Pool-priced invoice: the split was fixed at approval, so use the stored
    // numbers and ignore what the client sent. Investors get the yield, the
    // financer gets the platform fee, the seller gets the rest.
    const ar = await this.prisma.accountsReceivable.findUnique({
      where: { id: arId },
    });
    const [financierWallet, payout] = await Promise.all([
      this.prisma.wallet.findFirst({ where: { userId: DEMO_FINANCIER_ID } }),
      this.sellerPayout(dto.merchantId, ar),
    ]);
    const poolPriced =
      !!pool && !!poolPosition && !!ar && ar.investorYield !== null;
    if (poolPriced && !payout.method) {
      throw new BadRequestException(
        'The seller has no payout method. Ask them to connect a bank account or a wallet.',
      );
    }
    const interest = poolPriced
      ? Number(ar.investorYield)
      : dto.financierInterest;
    const platformFee = poolPriced ? Number(ar.platformFee ?? 0) : dto.fee;
    const merchantResidual = poolPriced
      ? Math.max(
          0,
          round2(
            Number(ar.invoiceAmount) -
              Number(poolPosition.principalAmount) -
              interest -
              platformFee,
          ),
        )
      : dto.merchantResidual;

    let finCredit = dto.financierPrincipal + interest;
    if (pool && poolPosition) {
      // Pool-funded: principal comes back out of deployed capital, and the
      // yield raises the pool NAV (and so every investor's value).
      // Use the position's own principal so the pool's books cannot drift.
      const principal = Number(poolPosition.principalAmount);
      finCredit = principal + interest;
      await this.prisma.pool.update({
        where: { id: pool.id },
        data: {
          availableLiquidity: { increment: principal + interest },
          deployedCapital: { decrement: principal },
          totalYieldPaid: { increment: interest },
        },
      });
      if (poolPriced && financierWallet && platformFee > 0) {
        await this.prisma.wallet.update({
          where: { id: financierWallet.id },
          data: { balance: { increment: platformFee } },
        });
      }
    } else if (financierWallet) {
      await this.prisma.wallet.update({
        where: { id: financierWallet.id },
        data: { balance: { increment: finCredit } },
      });
    }
    await this.creditSeller(payout, merchantResidual);

    const txInserts: Prisma.TransactionCreateManyInput[] = [
      {
        txNumber: nextNumber('TX'),
        txHash: fakeTxHash(),
        arId,
        poolId: pool?.id ?? null,
        txType: pool ? 'Pool Repayment' : 'Financier Settlement',
        amount: finCredit,
        status: 'Confirmed',
        blockNumber: fakeBlockNumber(),
        network: 'Arc Testnet',
        fromAddress: dto.settlementWallet,
        toAddress:
          pool?.contractAddress ??
          financierWallet?.walletAddress ??
          '0xFinancier',
      },
    ];
    if (merchantResidual > 0) {
      txInserts.push({
        txNumber: nextNumber('TX'),
        txHash: fakeTxHash(),
        arId,
        txType: 'Merchant Residual Payout',
        amount: merchantResidual,
        status: 'Confirmed',
        blockNumber: fakeBlockNumber(),
        network: 'Arc Testnet',
        fromAddress: dto.settlementWallet,
        // A chosen payout method wins; old-style invoices keep the address sent.
        toAddress: payout.method
          ? payout.address
          : dto.merchantPayoutAddress || payout.address,
      });
    }
    if (platformFee > 0) {
      txInserts.push({
        txNumber: nextNumber('TX'),
        txHash: fakeTxHash(),
        arId,
        txType: 'Platform Fee',
        amount: platformFee,
        status: 'Confirmed',
        blockNumber: fakeBlockNumber(),
        network: 'Arc Testnet',
        fromAddress: dto.settlementWallet,
        toAddress: poolPriced
          ? (financierWallet?.walletAddress ?? '0xTreasury')
          : '0xTreasury',
      });
    }
    await this.prisma.transaction.createMany({ data: txInserts });
    await this.prisma.financingPosition.updateMany({
      where: { arId },
      data: { financingStatus: 'Settled', closedAt: new Date() },
    });
    await this.prisma.settlementConfig.updateMany({
      where: { arId },
      data: { settlementStatus: 'Distributed' },
    });
    await this.advanceStage(
      arId,
      'Settlement Completed',
      'Closed',
      'Settlement distributed, lifecycle closed',
    );
  }

  async closePosition(arId: string) {
    await this.prisma.financingPosition.updateMany({
      where: { arId },
      data: { financingStatus: 'Closed' },
    });
    await this.advanceStage(
      arId,
      'Settlement Completed',
      'Closed',
      'Position archived',
    );
  }
}
