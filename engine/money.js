// Money is always a whole number of kyats. Quantities can have up to three decimals, like 12.5 days.

export const LIMIT = 1e12;
export const isMoney = (n) => Number.isSafeInteger(n) && n >= 0 && n <= LIMIT;
export const isQuantity = (n) =>
  Number.isFinite(n) && n > 0 && n <= 1e6 && thousandths(n) / 1000 === n;
export const isPercent = (n) =>
  Number.isFinite(n) && n >= 0 && n <= 100 && Math.round(n * 100) / 100 === n;
export const thousandths = (quantity) => Math.round(quantity * 1000);
export const sum = (list, pick = (x) => x) => list.reduce((total, item) => total + pick(item), 0);

// A big price times a big share is more than a normal number can hold, so I multiply with BigInt.
const times = (a, b, by) => Number((BigInt(a) * BigInt(b)) / BigInt(by));
const timesNearest = (a, b, by) =>
  Number((2n * BigInt(a) * BigInt(b) + BigInt(by)) / (2n * BigInt(by)));

export const percentOf = (amount, percent) => times(amount, Math.round(percent * 100), 10000);
export const taxOn = (amount, percent) => timesNearest(amount, Math.round(percent * 100), 10000);
export const worth = (price, quantity) => timesNearest(price, thousandths(quantity), 1000);

export function format(amount) {
  const digits = String(Math.abs(amount)).replace(/\B(?=(\d{3})+$)/g, ',');
  return amount < 0 ? `-${digits}` : digits;
}

// Splits an amount so the parts always add up to it. The largest leftovers get the last kyats.
export function share(amount, weights) {
  const total = sum(weights);
  if (!total) return weights.map(() => 0);
  const parts = weights.map((weight) => times(amount, weight, total));
  const leftOver = (weight) => (BigInt(amount) * BigInt(weight)) % BigInt(total);
  const order = weights
    .map((weight, index) => ({ index, left: leftOver(weight) }))
    .sort((a, b) => Number(b.left - a.left) || a.index - b.index);
  const missing = amount - sum(parts);
  for (const { index } of order.slice(0, missing)) parts[index] += 1;
  return parts;
}

// The part of an amount that belongs to one step, when some steps came before it.
// Counting from the start means all the steps together give exactly the amount.
export function partOf(amount, whole, before, take) {
  if (!whole) return 0;
  return times(amount, before + take, whole) - times(amount, before, whole);
}

// off: { kind: 'percent' | 'amount', value }
export function discountOn(amount, off) {
  if (!off?.value) return 0;
  return off.kind === 'percent' ? percentOf(amount, off.value) : Math.min(amount, off.value);
}

const priceLine = (line) => {
  const qty = line.qty ?? 0;
  const gross = worth(line.price ?? 0, qty);
  const net = gross - discountOn(gross, line.off);
  return { ...line, gross, net, costs: line.cost == null ? null : worth(line.cost, qty) };
};

// Works out a whole paper. Optional lines count only when the client ticked them.
// Order: line discount, then the discount on everything, then tax on what is left.
export function pricePaper({ sections, off, rate = 0 }, ticked = []) {
  const counts = (line) => !line.optional || ticked.includes(line.id);
  const priced = sections.map((section) => ({ ...section, lines: section.lines.map(priceLine) }));
  const lines = priced.flatMap((section) => section.lines).filter(counts);
  const net = sum(lines, (line) => line.net);
  const wholeOff = discountOn(net, off);
  const parts = share(
    wholeOff,
    lines.map((line) => line.net),
  );
  lines.forEach((line, i) => (line.total = line.net - parts[i]));
  const base = net - wholeOff;
  const tax = taxOn(base, rate);
  return {
    sections: priced.map((s) => ({ ...s, net: sum(s.lines.filter(counts), (line) => line.net) })),
    lines,
    net,
    wholeOff,
    base,
    tax,
    total: base + tax,
  };
}

// Shares a payment over invoices in the order they come. openInvoices gives the earliest due date first,
// because that invoice becomes late first. What nobody needs is left over.
export function shareInOrder(amount, invoices) {
  let left = amount;
  const shares = [];
  for (const { id, open } of invoices) {
    const part = Math.min(left, open);
    if (part > 0) shares.push({ invoice: id, amount: part });
    left -= part;
  }
  return { shares, left };
}
