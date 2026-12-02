import { round2 } from '../pools/pool-math';

// Pool pricing for an invoice. The seller picks a pool; the fee has two parts:
//   investor yield = amount paid upfront x pool yearly rate x term days / 365
//   platform fee   = invoice amount x PLATFORM_FEE_PCT
// Keep in sync with quoteFee in the frontend (src/lib/lifecycle.ts).

/** The financer's own fee, in % of the invoice amount. */
export const PLATFORM_FEE_PCT = 1;

export interface FeeQuote {
  investorYield: number;
  platformFee: number;
  totalFee: number;
  /** What the seller still receives when the buyer pays. */
  sellerRemainder: number;
}

export function quoteFee(input: {
  invoiceAmount: number;
  financingAmount: number;
  apyPct: number;
  termDays: number;
}): FeeQuote {
  const investorYield = round2(
    (input.financingAmount * (input.apyPct / 100) * input.termDays) / 365,
  );
  const platformFee = round2((input.invoiceAmount * PLATFORM_FEE_PCT) / 100);
  const totalFee = round2(investorYield + platformFee);
  return {
    investorYield,
    platformFee,
    totalFee,
    sellerRemainder: round2(
      input.invoiceAmount - input.financingAmount - totalFee,
    ),
  };
}
