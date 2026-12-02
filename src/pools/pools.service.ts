import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Pool } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { BankingService } from '../banking/banking.service';
import { CreatePoolDto, PoolAmountDto } from './dto/pool.dto';
import {
  poolNav,
  round2,
  round8,
  sharePrice,
  sharesForAmount,
  valueOfShares,
} from './pool-math';

// Investor pools for the demo. Balances live in the database and transaction
// hashes are generated, like the rest of the platform's simulated money flows.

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

@Injectable()
export class PoolsService {
  private readonly logger = new Logger(PoolsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly banking: BankingService,
  ) {}

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private summarize(pool: Pool, investorCount = 0, activeInvoiceCount = 0) {
    const available = Number(pool.availableLiquidity);
    const deployed = Number(pool.deployedCapital);
    const totalShares = Number(pool.totalShares);
    const nav = poolNav(available, deployed);
    return {
      id: pool.id,
      poolNumber: pool.poolNumber,
      name: pool.name,
      description: pool.description,
      managerId: pool.managerId,
      stablecoin: pool.stablecoin,
      network: pool.network,
      contractAddress: pool.contractAddress,
      targetApy: Number(pool.targetApy),
      lockDays: pool.lockDays,
      maxSize: Number(pool.maxSize),
      status: pool.status,
      availableLiquidity: available,
      deployedCapital: deployed,
      totalShares,
      totalYieldPaid: Number(pool.totalYieldPaid),
      nav,
      sharePrice: round8(sharePrice(nav, totalShares)),
      utilizationPct: nav > 0 ? round2((deployed / nav) * 100) : 0,
      investorCount,
      activeInvoiceCount,
      createdAt: pool.createdAt,
    };
  }

  // ─── Queries ──────────────────────────────────────────────────────────────

  async list() {
    const pools = await this.prisma.pool.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        positions: { select: { shares: true } },
        financingPositions: {
          where: { financingStatus: 'Active' },
          select: { id: true },
        },
      },
    });
    return pools.map((p) =>
      this.summarize(
        p,
        p.positions.filter((x) => Number(x.shares) > 0).length,
        p.financingPositions.length,
      ),
    );
  }

  async detail(poolNumber: string) {
    const pool = await this.prisma.pool.findUnique({
      where: { poolNumber },
      include: {
        positions: {
          include: { investor: true },
          orderBy: { createdAt: 'asc' },
        },
        financingPositions: {
          include: { ar: true },
          orderBy: { sentAt: 'desc' },
        },
        transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    });
    if (!pool) throw new NotFoundException(`Pool ${poolNumber} not found`);

    const live = pool.positions.filter((p) => Number(p.shares) > 0);
    const active = pool.financingPositions.filter(
      (f) => f.financingStatus === 'Active',
    );
    const summary = this.summarize(pool, live.length, active.length);
    const price = sharePrice(summary.nav, summary.totalShares);

    return {
      pool: summary,
      investors: live.map((p) => {
        const shares = Number(p.shares);
        const value = valueOfShares(shares, price);
        const deposited = Number(p.depositedAmount);
        return {
          investorId: p.investorId,
          companyName: p.investor.companyName,
          email: p.investor.email,
          shares,
          sharePct:
            summary.totalShares > 0
              ? round2((shares / summary.totalShares) * 100)
              : 0,
          depositedAmount: deposited,
          currentValue: value,
          earnedYield: round2(value - deposited),
        };
      }),
      invoices: pool.financingPositions.map((f) => ({
        positionNumber: f.positionNumber,
        principalAmount: Number(f.principalAmount),
        apr: Number(f.apr),
        financingStatus: f.financingStatus,
        sentAt: f.sentAt,
        closedAt: f.closedAt,
        ar: f.ar,
      })),
      transactions: pool.transactions,
    };
  }

  async investorPortfolio(investorId: string) {
    const [wallet, positions] = await Promise.all([
      this.prisma.wallet.findFirst({ where: { userId: investorId } }),
      this.prisma.poolPosition.findMany({
        where: { investorId },
        include: {
          fundingBankAccount: true,
          pool: {
            include: {
              positions: { select: { shares: true } },
              financingPositions: {
                include: { ar: true },
                orderBy: { sentAt: 'desc' },
              },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const live = positions.filter((p) => Number(p.shares) > 0);

    const positionRows = live.map((p) => {
      const pool = p.pool;
      const summary = this.summarize(
        pool,
        pool.positions.filter((x) => Number(x.shares) > 0).length,
        pool.financingPositions.filter((f) => f.financingStatus === 'Active')
          .length,
      );
      const price = sharePrice(summary.nav, summary.totalShares);
      const shares = Number(p.shares);
      const value = valueOfShares(shares, price);
      const deposited = Number(p.depositedAmount);
      return {
        pool: summary,
        shares,
        sharePct:
          summary.totalShares > 0
            ? round2((shares / summary.totalShares) * 100)
            : 0,
        depositedAmount: deposited,
        withdrawnAmount: Number(p.withdrawnAmount),
        currentValue: value,
        earnedYield: round2(value - deposited),
        // Where this position's money came from, and so where it goes back to.
        fundingMethod: p.fundingMethod,
        fundingBankAccountId: p.fundingBankAccountId,
        fundingLabel:
          p.fundingMethod === 'bank' && p.fundingBankAccount
            ? `${p.fundingBankAccount.bankName} •••• ${p.fundingBankAccount.accountLast4}`
            : p.fundingMethod === 'wallet' && wallet
              ? `Wallet ${wallet.walletAddress.slice(0, 6)}…${wallet.walletAddress.slice(-4)}`
              : null,
      };
    });

    const invoices = live.flatMap((p) => {
      const totalShares = Number(p.pool.totalShares);
      const ratio = totalShares > 0 ? Number(p.shares) / totalShares : 0;
      return p.pool.financingPositions.map((f) => ({
        poolNumber: p.pool.poolNumber,
        poolName: p.pool.name,
        positionNumber: f.positionNumber,
        principalAmount: Number(f.principalAmount),
        myExposure: round2(Number(f.principalAmount) * ratio),
        apr: Number(f.apr),
        financingStatus: f.financingStatus,
        sentAt: f.sentAt,
        closedAt: f.closedAt,
        ar: f.ar,
      }));
    });

    const transactions = wallet
      ? await this.prisma.transaction.findMany({
          where: {
            OR: [
              { fromAddress: wallet.walletAddress },
              { toAddress: wallet.walletAddress },
            ],
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        })
      : [];

    const deposited = round2(
      positionRows.reduce((s, r) => s + r.depositedAmount, 0),
    );
    const currentValue = round2(
      positionRows.reduce((s, r) => s + r.currentValue, 0),
    );

    return {
      wallet,
      totals: {
        deposited,
        currentValue,
        earnedYield: round2(currentValue - deposited),
        walletBalance: wallet ? Number(wallet.balance) : 0,
      },
      positions: positionRows,
      invoices,
      transactions,
    };
  }

  // ─── Mutations ────────────────────────────────────────────────────────────

  async create(dto: CreatePoolDto) {
    const manager = await this.prisma.appUser.findUnique({
      where: { id: dto.managerId },
    });
    if (!manager || manager.role !== 'financer') {
      throw new BadRequestException('Only a financer can create a pool');
    }
    const pool = await this.prisma.pool.create({
      data: {
        poolNumber: nextNumber('POOL'),
        name: dto.name,
        description: dto.description ?? null,
        managerId: dto.managerId,
        contractAddress: fakeWalletAddress(),
        targetApy: dto.targetApy,
        lockDays: dto.lockDays,
        maxSize: dto.maxSize,
      },
    });
    this.logger.log(`[create] Created pool ${pool.poolNumber}`);
    return this.summarize(pool);
  }

  async deposit(poolId: string, dto: PoolAmountDto) {
    const amount = round2(dto.amount);
    if (amount <= 0) {
      throw new BadRequestException('Amount must be greater than zero');
    }
    const [pool, investor] = await Promise.all([
      this.prisma.pool.findUnique({ where: { id: poolId } }),
      this.prisma.appUser.findUnique({ where: { id: dto.investorId } }),
    ]);
    if (!pool) throw new NotFoundException('Pool not found');
    if (pool.status !== 'Open') {
      throw new BadRequestException('This pool is not open for deposits');
    }
    if (!investor || investor.role !== 'investor') {
      throw new BadRequestException('Only approved investors can deposit');
    }

    const nav = poolNav(
      Number(pool.availableLiquidity),
      Number(pool.deployedCapital),
    );
    if (nav + amount > Number(pool.maxSize)) {
      throw new BadRequestException('Deposit exceeds the pool maximum size');
    }

    // Two ways to pay: USDC from the investor's own connected wallet, or USD
    // from a linked bank account, converted to USDC on the way in.
    // A position that already holds money keeps the source it started with,
    // so withdrawals can go back to the same place.
    const held = await this.prisma.poolPosition.findUnique({
      where: {
        poolId_investorId: { poolId: pool.id, investorId: investor.id },
      },
    });
    const fixed =
      held && Number(held.shares) > 0 && held.fundingMethod ? held : null;
    const fromBank = fixed
      ? fixed.fundingMethod === 'bank'
      : dto.fundingSource === 'bank';
    const bank = fromBank
      ? await this.banking.resolveAccount(
          dto.investorId,
          fixed ? fixed.fundingBankAccountId : dto.bankAccountId,
        )
      : null;
    if (
      fixed &&
      ((dto.fundingSource && (dto.fundingSource === 'bank') !== fromBank) ||
        (bank && dto.bankAccountId && dto.bankAccountId !== bank.id))
    ) {
      throw new BadRequestException(
        `Your money in this pool came from ${
          bank
            ? `${bank.bankName} •••• ${bank.accountLast4}`
            : 'your crypto wallet'
        }. Add to it from the same place.`,
      );
    }
    const before = await this.prisma.wallet.findFirst({
      where: { userId: dto.investorId },
    });
    if (!before) throw new NotFoundException('Investor wallet not found');
    if (!fromBank) {
      if (!before.connectedAt) {
        throw new BadRequestException(
          'Connect a wallet first, or pay from your bank account',
        );
      }
      if (Number(before.balance) < amount) {
        throw new BadRequestException('Insufficient wallet balance');
      }
    }

    // Bank payment: the converted USDC passes through the wallet record and
    // straight on into the pool, so the wallet balance ends up unchanged.
    // Every pool check above must pass before this runs, so a rejected deposit
    // never leaves converted funds behind.
    if (bank) {
      await this.banking.onramp(dto.investorId, amount, bank.id);
    }

    // Load the wallet only now, so the balance includes the on-ramp credit.
    const wallet = await this.prisma.wallet.findFirst({
      where: { userId: dto.investorId },
    });
    if (!wallet) throw new NotFoundException('Investor wallet not found');
    if (Number(wallet.balance) < amount) {
      throw new BadRequestException('Insufficient wallet balance');
    }

    const price = sharePrice(nav, Number(pool.totalShares));
    const shares = sharesForAmount(amount, price);

    const [, , , tx] = await this.prisma.$transaction([
      this.prisma.wallet.update({
        where: { id: wallet.id },
        data: { balance: { decrement: amount } },
      }),
      this.prisma.pool.update({
        where: { id: pool.id },
        data: {
          availableLiquidity: { increment: amount },
          totalShares: { increment: shares },
        },
      }),
      this.prisma.poolPosition.upsert({
        where: {
          poolId_investorId: { poolId: pool.id, investorId: investor.id },
        },
        update: {
          shares: { increment: shares },
          depositedAmount: { increment: amount },
          fundingMethod: fromBank ? 'bank' : 'wallet',
          fundingBankAccountId: bank?.id ?? null,
        },
        create: {
          poolId: pool.id,
          investorId: investor.id,
          shares,
          depositedAmount: amount,
          fundingMethod: fromBank ? 'bank' : 'wallet',
          fundingBankAccountId: bank?.id ?? null,
        },
      }),
      this.prisma.transaction.create({
        data: {
          txNumber: nextNumber('TX'),
          txHash: fakeTxHash(),
          poolId: pool.id,
          txType: 'Pool Deposit',
          amount,
          status: 'Confirmed',
          blockNumber: fakeBlockNumber(),
          network: pool.network,
          fromAddress: wallet.walletAddress,
          toAddress: pool.contractAddress,
        },
      }),
    ]);

    this.logger.log(
      `[deposit] ${amount} USDC into ${pool.poolNumber} by ${investor.email}`,
    );
    return {
      ok: true,
      poolNumber: pool.poolNumber,
      amount,
      sharesMinted: shares,
      sharePrice: round8(price),
      txNumber: tx.txNumber,
      txHash: tx.txHash,
    };
  }

  async withdraw(poolId: string, dto: PoolAmountDto) {
    const amount = round2(dto.amount);
    if (amount <= 0) {
      throw new BadRequestException('Amount must be greater than zero');
    }
    const [pool, wallet] = await Promise.all([
      this.prisma.pool.findUnique({ where: { id: poolId } }),
      this.prisma.wallet.findFirst({ where: { userId: dto.investorId } }),
    ]);
    if (!pool) throw new NotFoundException('Pool not found');
    if (!wallet) throw new NotFoundException('Investor wallet not found');

    const position = await this.prisma.poolPosition.findUnique({
      where: {
        poolId_investorId: { poolId: pool.id, investorId: dto.investorId },
      },
    });
    const heldShares = position ? Number(position.shares) : 0;
    if (!position || heldShares <= 0) {
      throw new BadRequestException('No position in this pool');
    }

    // The money goes back where it came from: USD to the bank account the
    // position was funded from, or USDC to the wallet. Only a position from
    // before this rule (no source stored) lets the investor choose.
    // Check the route before any balance changes.
    const source = position.fundingMethod;
    const toBank = source ? source === 'bank' : dto.payoutTo === 'bank';
    if (source && dto.payoutTo && (dto.payoutTo === 'bank') !== toBank) {
      throw new BadRequestException(
        `Your money in this pool came from your ${
          toBank ? 'bank account' : 'crypto wallet'
        }. Withdrawals go back to the same place.`,
      );
    }
    const bank = toBank
      ? await this.banking.assertCanTransfer(
          dto.investorId,
          amount,
          position.fundingBankAccountId,
        )
      : null;
    if (!toBank && !wallet.connectedAt) {
      throw new BadRequestException(
        'Connect a wallet first, or withdraw to your bank account',
      );
    }

    const available = Number(pool.availableLiquidity);
    const nav = poolNav(available, Number(pool.deployedCapital));
    const price = sharePrice(nav, Number(pool.totalShares));
    const value = valueOfShares(heldShares, price);

    if (amount > value + 0.01) {
      throw new BadRequestException('Amount exceeds your position value');
    }
    if (amount > available) {
      throw new BadRequestException(
        'Not enough idle liquidity in the pool. Part of the capital is deployed in invoices.',
      );
    }

    // Burn all shares when the request is (within a cent of) the full value,
    // so no dust position is left behind.
    const burnAll = amount >= value - 0.01;
    const sharesBurned = burnAll
      ? heldShares
      : Math.min(heldShares, sharesForAmount(amount, price));
    const ratio = sharesBurned / heldShares;
    const principalReduction = burnAll
      ? Number(position.depositedAmount)
      : round2(Number(position.depositedAmount) * ratio);

    const [, , , tx] = await this.prisma.$transaction([
      this.prisma.wallet.update({
        where: { id: wallet.id },
        data: { balance: { increment: amount } },
      }),
      this.prisma.pool.update({
        where: { id: pool.id },
        data: {
          availableLiquidity: { decrement: amount },
          totalShares: { decrement: sharesBurned },
        },
      }),
      this.prisma.poolPosition.update({
        where: { id: position.id },
        data: {
          shares: { decrement: sharesBurned },
          depositedAmount: { decrement: principalReduction },
          withdrawnAmount: { increment: amount },
          // An emptied position no longer ties up its bank account or wallet.
          ...(burnAll
            ? { fundingMethod: null, fundingBankAccountId: null }
            : {}),
        },
      }),
      this.prisma.transaction.create({
        data: {
          txNumber: nextNumber('TX'),
          txHash: fakeTxHash(),
          poolId: pool.id,
          txType: 'Pool Withdrawal',
          amount,
          status: 'Confirmed',
          blockNumber: fakeBlockNumber(),
          network: pool.network,
          fromAddress: pool.contractAddress,
          toAddress: wallet.walletAddress,
        },
      }),
    ]);

    // Bank payout: the USDC that just left the pool is converted to USD and
    // paid out, so the wallet balance ends up unchanged.
    if (bank) {
      await this.banking.offramp(dto.investorId, amount, bank.id);
    }

    this.logger.log(
      `[withdraw] ${amount} USDC from ${pool.poolNumber} to ${toBank ? 'bank' : 'wallet'}`,
    );
    return {
      ok: true,
      poolNumber: pool.poolNumber,
      amount,
      sharesBurned,
      sharePrice: round8(price),
      txNumber: tx.txNumber,
      txHash: tx.txHash,
    };
  }
}
