import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { seedDemoData } from './demo-seed';

// Puts the demo back to its starting state. This DELETES data, so it only
// works when the server is started with DEMO_RESET_ENABLED=true. Leave that
// unset on any server that holds data worth keeping.

@Injectable()
export class DemoService {
  private readonly logger = new Logger(DemoService.name);

  constructor(private readonly prisma: PrismaService) {}

  private get resetEnabled(): boolean {
    return process.env.DEMO_RESET_ENABLED === 'true';
  }

  status() {
    return { resetEnabled: this.resetEnabled };
  }

  async reset() {
    if (!this.resetEnabled) {
      throw new ForbiddenException(
        'Demo reset is turned off on this server (DEMO_RESET_ENABLED is not true).',
      );
    }

    const removed = await this.prisma.$transaction(
      async (tx) => {
        // Transactions first: they point at invoices and pools.
        const transactions = await tx.transaction.deleteMany();
        // Deleting an invoice also deletes its escrow, financing position,
        // stage events, buyer confirmation, assignment, settlement and KYC.
        const invoices = await tx.accountsReceivable.deleteMany();
        const bankAccounts = await tx.bankAccount.deleteMany();
        const poolPositions = await tx.poolPosition.deleteMany();
        const pools = await tx.pool.deleteMany();
        // Recreate the starting pools and put wallet balances back.
        await seedDemoData(tx, { resetBalances: true });
        return {
          invoices: invoices.count,
          transactions: transactions.count,
          bankAccounts: bankAccounts.count,
          pools: pools.count,
          poolPositions: poolPositions.count,
        };
      },
      { timeout: 30_000 },
    );

    this.logger.warn(`[reset] Demo data reset: ${JSON.stringify(removed)}`);
    return { ok: true, removed };
  }
}
