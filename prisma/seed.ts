import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

// Demo user IDs — must match the constants in frontend/src/lib/lifecycle.ts
const DEMO_FINANCIER_ID = '11111111-1111-1111-1111-111111111111';
const DEMO_MERCHANT_HELIOS_ID = '22222222-2222-2222-2222-222222222222';

async function main() {
  console.log('Seeding demo users and wallets…');

  await prisma.appUser.upsert({
    where: { id: DEMO_FINANCIER_ID },
    update: {},
    create: {
      id: DEMO_FINANCIER_ID,
      role: 'financer',
      companyName: 'TMX Capital',
      email: 'financer@tokenminds.co',
      walletAddress: '0x2073114ccee10dec5fe5a93438cc5204a3ecacb2',
    },
  });

  await prisma.appUser.upsert({
    where: { id: DEMO_MERCHANT_HELIOS_ID },
    update: {},
    create: {
      id: DEMO_MERCHANT_HELIOS_ID,
      role: 'merchant',
      companyName: 'Helios Exports Ltd.',
      email: 'merchant@tokenminds.co',
      walletAddress: '0x0f22f0f1c70b0277dee7f0ff1ac480cb594ca450',
    },
  });

  // Create wallets (skip if already seeded)
  const existingFinancierWallet = await prisma.wallet.findFirst({
    where: { userId: DEMO_FINANCIER_ID },
  });
  if (!existingFinancierWallet) {
    await prisma.wallet.create({
      data: {
        userId: DEMO_FINANCIER_ID,
        walletAddress: '0x2073114ccee10dec5fe5a93438cc5204a3ecacb2',
        stablecoin: 'USDC',
        network: 'Arc Testnet',
        balance: 500000,
      },
    });
  }

  const existingMerchantWallet = await prisma.wallet.findFirst({
    where: { userId: DEMO_MERCHANT_HELIOS_ID },
  });
  if (!existingMerchantWallet) {
    await prisma.wallet.create({
      data: {
        userId: DEMO_MERCHANT_HELIOS_ID,
        walletAddress: '0x0f22f0f1c70b0277dee7f0ff1ac480cb594ca450',
        stablecoin: 'USDC',
        network: 'Arc Testnet',
        balance: 12500,
      },
    });
  }

  console.log('Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
