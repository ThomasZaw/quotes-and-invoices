// Every kind of paper has its own row of numbers, and the row starts again each year.
// A number is only given when a paper is sent, so a deleted draft never leaves a hole.

export const SERIES = {
  quote: ['Quotations', 'Q'],
  order: ['Orders', 'O'],
  change: ['Change orders', 'CO'],
  invoice: ['Invoices', 'INV'],
  credit: ['Credit notes', 'CN'],
  receipt: ['Receipts', 'R'],
};

const lettersOf = (settings, series) => settings.letters?.[series] || SERIES[series][1];
const rowOf = (book, series, year) =>
  book.numbers[`${series}-${year}`] ?? { last: 0, used: [], gaps: [] };

export function nextNumber(book, series, date) {
  const year = date.slice(0, 4);
  const count = rowOf(book, series, year).last + 1;
  const no = `${lettersOf(book.settings, series)}-${year}-${String(count).padStart(3, '0')}`;
  return { series, year, count, no };
}

export function claimNumber(book, { series, year, count, no }, id) {
  const row = rowOf(book, series, year);
  if (count !== row.last + 1) throw new Error(`Number ${no} is out of order.`);
  row.used.push({ count, no, id });
  row.last = count;
  book.numbers[`${series}-${year}`] = row;
}

export function leaveGap(book, { series, year, from, to, reason }) {
  const row = rowOf(book, series, year);
  if (from !== row.last + 1 || to < from) throw new Error('A gap must start at the next number.');
  row.gaps.push({ from, to, reason });
  row.last = to;
  book.numbers[`${series}-${year}`] = row;
}
