// Pure pool accounting helpers. The pool works like a share-based vault
// (ERC-4626 style): investors receive shares, and yield raises the value of
// every share, so each investor gains in proportion to what they hold.

export const round2 = (n: number): number => Math.round(n * 100) / 100;
export const round8 = (n: number): number => Math.round(n * 1e8) / 1e8;

/** Net asset value of a pool: idle cash plus capital currently out in invoices. */
export function poolNav(available: number, deployed: number): number {
  return round2(available + deployed);
}

/** Price of one share. An empty pool starts at 1.0. */
export function sharePrice(nav: number, totalShares: number): number {
  return totalShares > 0 ? nav / totalShares : 1;
}

export function sharesForAmount(amount: number, price: number): number {
  return round8(amount / price);
}

export function valueOfShares(shares: number, price: number): number {
  return round2(shares * price);
}
