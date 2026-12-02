import { Prisma } from '@prisma/client';

// The demo's starting data: users, wallets, and the two investor pools.
// Used by the seed script (prisma/seed.ts) and by the demo reset endpoint, so
// a reset always returns to exactly what a fresh seed gives.

// Demo user IDs. They must match the constants in frontend/src/lib/lifecycle.ts
export const DEMO_FINANCIER_ID = '11111111-1111-1111-1111-111111111111';
export const DEMO_MERCHANT_HELIOS_ID = '22222222-2222-2222-2222-222222222222';
export const DEMO_INVESTOR_ID = '44444444-4444-4444-4444-444444444444';
export const DEMO_INVESTOR_2_ID = '55555555-5555-5555-5555-555555555555';
export const DEMO_POOL_60_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
export const DEMO_POOL_90_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

const DEMO_USERS = [
  {
    id: DEMO_FINANCIER_ID,
    role: 'financer',
    companyName: 'TMX Capital',
    email: 'financer@tokenminds.co',
    walletAddress: '0x2073114ccee10dec5fe5a93438cc5204a3ecacb2',
    balance: 500000,
  },
  {
    id: DEMO_MERCHANT_HELIOS_ID,
    role: 'merchant',
    companyName: 'Helios Exports Ltd.',
    email: 'merchant@tokenminds.co',
    walletAddress: '0x0f22f0f1c70b0277dee7f0ff1ac480cb594ca450',
    balance: 12500,
  },
  {
    id: DEMO_INVESTOR_ID,
    role: 'investor',
    companyName: 'Northgate Family Office',
    email: 'investor@tokenminds.co',
    walletAddress: '0x4a1c9e7b2d5f8a3c6e0b1d4f7a2c5e8b0d3f6a91',
    // Starts empty: the demo funds it live through the bank on-ramp.
    balance: 0,
  },
  {
    id: DEMO_INVESTOR_2_ID,
    role: 'investor',
    companyName: 'Calder Trade Credit Fund',
    email: 'investor2@tokenminds.co',
    walletAddress: '0x8e3d6b0a4c7f1e5d9b2a6c0e4f8d1b5a9c3e7f20',
    balance: 50000,
  },
];

// Investor 2 holds all of the seeded capital, so each pool's shares match.
const DEMO_POOLS = [
  {
    id: DEMO_POOL_60_ID,
    poolNumber: 'POOL-6001',
    name: 'Cargo Receivables Pool 60D',
    description: 'Short-dated cargo-linked invoices, repaid within 60 days.',
    contractAddress: '0x6f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c',
    targetApy: 9.0,
    lockDays: 60,
    maxSize: 2000000,
    seedCapital: 300000,
  },
  {
    id: DEMO_POOL_90_ID,
    poolNumber: 'POOL-9001',
    name: 'Cargo Receivables Pool 90D',
    description: 'Cargo-linked invoices with payment terms up to 90 days.',
    contractAddress: '0x9a8b7c6d5e4f30211203f4e5d6c7b8a99a8b7c6d',
    targetApy: 11.0,
    lockDays: 90,
    maxSize: 1000000,
    seedCapital: 150000,
  },
];

/**
 * Create the demo users, wallets and pools when they are missing. Idempotent:
 * running it again never double counts balances.
 *
 * `resetBalances` also puts existing demo wallets back to their starting
 * balance. Only the reset uses it, after the demo activity has been deleted.
 */
export async function seedDemoData(
  db: Prisma.TransactionClient,
  opts: { resetBalances?: boolean } = {},
) {
  for (const u of DEMO_USERS) {
    await db.appUser.upsert({
      where: { id: u.id },
      update: {},
      create: {
        id: u.id,
        role: u.role,
        companyName: u.companyName,
        email: u.email,
        walletAddress: u.walletAddress,
      },
    });
    if (opts.resetBalances) {
      // Sellers choose their payout method again after a reset.
      await db.appUser.update({
        where: { id: u.id },
        data: { payoutMethod: null },
      });
    }
    const wallet = await db.wallet.findFirst({ where: { userId: u.id } });
    if (!wallet) {
      await db.wallet.create({
        data: {
          userId: u.id,
          walletAddress: u.walletAddress,
          stablecoin: 'USDC',
          network: 'Arc Testnet',
          balance: u.balance,
        },
      });
    } else if (opts.resetBalances) {
      await db.wallet.update({
        where: { id: wallet.id },
        // Also disconnects the user's mock crypto wallet.
        data: { balance: u.balance, connectedAt: null },
      });
    }
  }

  // Pool totals are only set on create, together with investor 2's matching
  // positions, so the books stay consistent across re-runs.
  for (const p of DEMO_POOLS) {
    await db.pool.upsert({
      where: { id: p.id },
      update: {},
      create: {
        id: p.id,
        poolNumber: p.poolNumber,
        name: p.name,
        description: p.description,
        managerId: DEMO_FINANCIER_ID,
        stablecoin: 'USDC',
        network: 'Arc Testnet',
        contractAddress: p.contractAddress,
        targetApy: p.targetApy,
        lockDays: p.lockDays,
        maxSize: p.maxSize,
        status: 'Open',
        availableLiquidity: p.seedCapital,
        totalShares: p.seedCapital,
      },
    });
    await db.poolPosition.upsert({
      where: {
        poolId_investorId: { poolId: p.id, investorId: DEMO_INVESTOR_2_ID },
      },
      update: {},
      create: {
        poolId: p.id,
        investorId: DEMO_INVESTOR_2_ID,
        shares: p.seedCapital,
        depositedAmount: p.seedCapital,
      },
    });
  }
}
