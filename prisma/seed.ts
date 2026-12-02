import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { seedDemoData } from '../src/demo/demo-seed';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

// The demo data itself lives in src/demo/demo-seed.ts, shared with the demo
// reset endpoint. Idempotent: users and pools are upserted with `update: {}`
// and wallets are only created when missing, so re-running never double counts.
async function main() {
  console.log('Seeding demo users, wallets, investors and pools…');
  await seedDemoData(prisma);
  console.log('Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
