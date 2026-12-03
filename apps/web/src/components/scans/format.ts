/** Store currency is not in the public feed, so prices are shown as plain amounts. */
export const money = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n * 100)}%`);
