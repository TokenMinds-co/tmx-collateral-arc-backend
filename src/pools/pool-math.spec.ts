import {
  poolNav,
  round2,
  sharePrice,
  sharesForAmount,
  valueOfShares,
} from './pool-math';

describe('pool-math', () => {
  it('prices an empty pool at 1.0', () => {
    expect(sharePrice(0, 0)).toBe(1);
  });

  it('mints shares 1:1 while the share price is 1.0', () => {
    const price = sharePrice(300_000, 300_000);
    expect(sharesForAmount(100_000, price)).toBe(100_000);
  });

  it('spreads yield across all holders in proportion to their shares', () => {
    const price = sharePrice(409_500, 400_000);
    expect(price).toBe(1.02375);
    expect(valueOfShares(100_000, price)).toBe(102_375);
    expect(valueOfShares(300_000, price)).toBe(307_125);
  });

  it('mints fewer shares after the price has risen', () => {
    expect(sharesForAmount(10_000, 1.02375)).toBe(9768.00976801);
  });

  it('adds idle and deployed capital into the NAV', () => {
    expect(poolNav(320_000, 80_000)).toBe(400_000);
  });

  it('rounds money to cents', () => {
    expect(round2(52_374.996)).toBe(52_375);
  });
});
