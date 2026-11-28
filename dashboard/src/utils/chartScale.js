// Choose readable, round intervals. A narrow price range can need sub-₹10 ticks.
export function makePriceScale(min, max, target = 6) {
  const pad = Math.max((max - min) * 0.12, max * 0.005, 0.05);
  const low = Math.max(0, min - pad);
  const high = max + pad;
  const rough = (high - low) / Math.max(2, target - 1);
  const base = 10 ** Math.floor(Math.log10(rough));
  const steps = [1, 2, 5, 10].map((n) => n * base);
  const step = Math.max(max - min >= 10 ? 10 : 0, steps.reduce((best, n) => Math.abs(Math.log(n / rough)) < Math.abs(Math.log(best / rough)) ? n : best));
  const start = Math.max(0, Math.floor(low / step) * step);
  const end = Math.max(start + step, Math.ceil(high / step) * step);
  const count = Math.round((end - start) / step);
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)));
  const ticks = Array.from({ length: count + 1 }, (_, i) => Number((start + i * step).toFixed(Math.min(12, decimals + 1))));
  return { low: start, high: end, ticks, step };
}
