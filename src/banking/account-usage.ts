import { ArStage, Prisma } from '@prisma/client';

// What still depends on a bank account or a wallet.
//
// Each invoice remembers where the seller is paid, and each pool position
// remembers where the investor's money came from. An account cannot be removed
// while an open invoice or a pool position with money in it still points at
// it, so money always goes back through the account it started with.

export interface AccountUsage {
  /** Invoices that are neither closed nor rejected and are paid to this account. */
  invoices: number;
  /** Pool positions that still hold money funded from this account. */
  pools: number;
}

const ACTIVE_INVOICE = {
  currentStage: { notIn: [ArStage.Closed, ArStage.Rejected] },
};
const HAS_MONEY = { shares: { gt: 0 } };

export const isInUse = (u: AccountUsage) => u.invoices > 0 || u.pools > 0;

export function inUseMessage(what: string, u: AccountUsage): string {
  const parts: string[] = [];
  if (u.invoices > 0) {
    parts.push(
      `${u.invoices} invoice${u.invoices === 1 ? '' : 's'} in progress`,
    );
  }
  if (u.pools > 0) {
    parts.push(`${u.pools} pool position${u.pools === 1 ? '' : 's'}`);
  }
  return `This ${what} is still used by ${parts.join(' and ')}. You can remove it when ${
    u.invoices > 0 ? 'the invoice is closed' : 'you have withdrawn the money'
  }.`;
}

export async function bankAccountUsage(
  db: Prisma.TransactionClient,
  accountId: string,
): Promise<AccountUsage> {
  const [invoices, pools] = await Promise.all([
    db.accountsReceivable.count({
      where: { payoutBankAccountId: accountId, ...ACTIVE_INVOICE },
    }),
    db.poolPosition.count({
      where: { fundingBankAccountId: accountId, ...HAS_MONEY },
    }),
  ]);
  return { invoices, pools };
}

export async function walletUsage(
  db: Prisma.TransactionClient,
  userId: string,
): Promise<AccountUsage> {
  const [invoices, pools] = await Promise.all([
    db.accountsReceivable.count({
      where: { merchantId: userId, payoutMethod: 'wallet', ...ACTIVE_INVOICE },
    }),
    db.poolPosition.count({
      where: { investorId: userId, fundingMethod: 'wallet', ...HAS_MONEY },
    }),
  ]);
  return { invoices, pools };
}
