import { PLATFORM_FEE_PCT, quoteFee } from './fee-math';

describe('quoteFee', () => {
  it('prices a 60-day invoice from a 9% pool', () => {
    const q = quoteFee({
      invoiceAmount: 100_000,
      financingAmount: 80_000,
      apyPct: 9,
      termDays: 60,
    });
    // 80,000 x 9% x 60 / 365 = 1,183.56
    expect(q.investorYield).toBe(1183.56);
    expect(q.platformFee).toBe(1000);
    expect(q.totalFee).toBe(2183.56);
    expect(q.sellerRemainder).toBe(17816.44);
  });

  it('prices a 90-day invoice from an 11% pool', () => {
    const q = quoteFee({
      invoiceAmount: 100_000,
      financingAmount: 80_000,
      apyPct: 11,
      termDays: 90,
    });
    // 80,000 x 11% x 90 / 365 = 2,169.86
    expect(q.investorYield).toBe(2169.86);
    expect(q.totalFee).toBe(3169.86);
  });

  it('gives investors the pool rate when annualised', () => {
    const q = quoteFee({
      invoiceAmount: 50_000,
      financingAmount: 40_000,
      apyPct: 9,
      termDays: 365,
    });
    expect(q.investorYield).toBe(3600);
  });

  it('charges the platform fee on the invoice amount', () => {
    const q = quoteFee({
      invoiceAmount: 25_000,
      financingAmount: 20_000,
      apyPct: 9,
      termDays: 60,
    });
    expect(q.platformFee).toBe((25_000 * PLATFORM_FEE_PCT) / 100);
  });

  it('adds up: upfront + fee + remainder = invoice', () => {
    const q = quoteFee({
      invoiceAmount: 33_333.33,
      financingAmount: 26_666.66,
      apyPct: 11,
      termDays: 90,
    });
    expect(26_666.66 + q.totalFee + q.sellerRemainder).toBeCloseTo(
      33_333.33,
      2,
    );
  });
});
