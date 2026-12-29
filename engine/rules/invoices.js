import { addDays, addMonths, dayInMonth, longDate, monthName, monthOf, today } from '../dates.js';
import { entries } from '../ledger.js';
import { isMoney, partOf, percentOf, pricePaper, sum } from '../money.js';
import { nextNumber } from '../numbers.js';
import { leftToInvoice, openOf } from '../state.js';
import {
  clean,
  cleanOff,
  cleanSections,
  mustClient,
  mustDate,
  mustPast,
  mustPercent,
  stop,
  stopNew,
} from './check.js';
import { headOf } from './head.js';
import { TERMS } from './setup.js';

const mustTerms = (days) => (TERMS[days] ? Number(days) : stop('Choose 1, 7 or 30 days to pay.'));

function invoiceRecord(book, draft, money, more) {
  const date = mustPast(book, draft.date);
  const days = mustTerms(draft.terms);
  if (!money.total) stop('The total is 0. Write a price first.');
  const number = nextNumber(book, 'invoice', date);
  const { base, tax, total } = money;
  return {
    type: 'invoice',
    number,
    entries: entries(draft.client, { owed: total, sales: -base, tax: -tax }),
    data: {
      ...headOf(book, draft),
      no: number.no,
      date,
      terms: days,
      due: addDays(date, days),
      ...more,
      base,
      tax,
      total,
    },
  };
}

// What a direct and a monthly invoice ask for. Nobody ticks options here, so an optional line
// would silently be free.
function workOf(book, draft) {
  const work = {
    sections: cleanSections(draft.sections),
    off: cleanOff(draft.off),
    rate: mustPercent(draft.rate, 'Tax'),
  };
  const hasOptions = work.sections.some((s) => s.lines.some((line) => line.optional));
  stopNew(book, hasOptions, 'An invoice has no optional lines.');
  return work;
}

// An invoice without a quotation, for goods sold on credit.
export function invoice(book, draft) {
  mustClient(book, draft.client);
  const work = workOf(book, draft);
  return invoiceRecord(book, draft, pricePaper(work), { kind: 'direct', ...work });
}

const NAMES = { deposit: 'Deposit', stage: 'Stage payment', final: 'Final payment' };

// The tax grows with the amount, counted from the start of the order.
// The last invoice gets what is left, so all the invoices together have exactly the agreed tax.
function taxFor(order, amount) {
  const upToHere = partOf(order.tax, order.total, 0, order.billed + amount);
  return Math.max(0, Math.min(upToHere - order.billedTax, amount));
}

// If both are there the percent wins, even an empty one. So an old amount in a hidden field does nothing.
export function amountFor(order, { kind, percent, amount }) {
  const left = leftToInvoice(order);
  if (kind === 'final') return left;
  if (percent != null) return percentOf(order.total, mustPercent(percent, 'The part'));
  return isMoney(amount) ? amount : stop('Check the amount.');
}

// An invoice for a part of an order. It can never ask for more than what was agreed.
export function orderInvoice(book, input) {
  const order = book.orders.get(input.order) ?? stop('This order is gone.');
  if (!NAMES[input.kind]) stop('Choose a deposit, a stage or the final payment.');
  stopNew(book, mustPast(book, input.date) < order.date, `The client said yes on ${longDate(order.date)}. An invoice cannot be older.`);
  const left = leftToInvoice(order);
  if (!left) stop('Everything that was agreed is already invoiced.');
  const total = amountFor(order, input);
  if (!total) stop('Write how much this invoice is for.');
  if (total > left) stop('This is more than what is left. Write a change order first.');

  const tax = taxFor(order, total);
  const before = order.invoices
    .filter((i) => i.total > i.credited)
    .map((i) => ({ no: i.no, text: i.label, amount: i.total - i.credited }));
  const showsLines = total === left;
  const part = {
    orderNo: order.no,
    quoteNo: book.quotes.get(order.quote).no,
    agreed: order.total,
    before,
    left: left - total,
    percent: input.kind !== 'final' && input.percent ? input.percent : null,
    ...(showsLines && { ...workNow(order), base: order.base, tax: order.tax }),
  };
  const label = clean(input.label, 80) || NAMES[input.kind];
  const draft = { title: order.title, ...input, client: order.client };
  return invoiceRecord(
    book,
    draft,
    { base: total - tax, tax, total },
    {
      kind: input.kind,
      label,
      order: order.id,
      rate: order.rate,
      part,
    },
  );
}

// The work as it is now. A credit note can lower the price without changing a line,
// so the paper must name that note, or its lines and its total would not agree.
function workNow(order) {
  const lines = linesNow(order);
  const lower = sum(lines, (line) => line.total) - order.base;
  return { lines, ...(lower && { cut: { notes: [...order.cuts], amount: lower } }) };
}

const linesNow = (order) =>
  order.lines
    .filter((line) => line.taken < line.qty)
    .map(({ id, section, text, qty, taken, unit, price, total, takenTotal }) => ({
      id,
      section,
      text,
      unit,
      price,
      qty: Math.round((qty - taken) * 1000) / 1000,
      total: total - takenTotal,
    }));

const MEANINGS = ['again', 'cheaper'];

// A credit note lowers an invoice. If the client already paid that part, the money becomes their credit.
export function creditNote(book, input) {
  const invoice = book.invoices.get(input.invoice) ?? stop('This invoice is gone.');
  const left = invoice.total - invoice.credited;
  const total = input.amount;
  if (!isMoney(total) || !total) stop('Write how much to take off.');
  if (total > left) stop('This is more than what is left on the invoice.');
  if (!MEANINGS.includes(input.meaning)) stop('Say if you will invoice this again.');
  const reason =
    clean(input.reason, 200) || stop('Write the reason. It is printed on the credit note.');
  const date = mustPast(book, input.date);
  if (date < invoice.date) stop('A credit note cannot be older than its invoice.');

  const tax = partOf(invoice.tax, invoice.total, invoice.credited, total);
  const back = total - Math.min(total, openOf(invoice));
  const number = nextNumber(book, 'credit', date);
  const { client, title, design, colour, no } = invoice;
  return {
    type: 'credit',
    number,
    entries: entries(client, { owed: back - total, credit: -back, sales: total - tax, tax }),
    data: {
      ...headOf(book, { client, title, design, colour }),
      no: number.no,
      date,
      invoice: invoice.id,
      invoiceNo: no,
      invoiceTotal: invoice.total,
      meaning: input.meaning,
      reason,
      rate: invoice.rate,
      base: total - tax,
      tax,
      total,
      back,
    },
  };
}

const OTHER_PLAN = 'This monthly invoice was changed in another window. Look at it again.';

// A month that waits was agreed with the old client and the old price. So those stay, and a new price
// waits until the old months are made or skipped.
function mustStayTrue(book, old, next) {
  const { name } = book.clients[old.client];
  stopNew(book, next.client !== old.client, `This one is for ${name}. Start a new one for another client.`);
  stopNew(book, next.from !== old.from, `The first month stays ${monthName(old.from)}. Skip a month you do not need.`);
  const [month] = monthsDue(old, today());
  const isSame = JSON.stringify(askedIn(old)) === JSON.stringify(askedIn(next));
  stopNew(book, month && !isSame, `Make or skip ${month && monthName(month)} first. It still has the old price.`);
}

// Everything that decides what a month costs and when it comes. The cost for us is not in it.
const askedIn = ({ sections, off, rate, day }) => [
  sections.map(({ title, lines }) => [
    title,
    lines.map((l) => [l.text, l.detail, l.qty, l.unit, l.price, l.off]),
  ]),
  off,
  rate,
  day,
];

// The same invoice every month.
export function repeat(book, draft) {
  mustClient(book, draft.client);
  const old = draft.repeat && (book.repeats[draft.repeat] ?? stop('This monthly invoice is gone.'));
  if (old?.stopped) stop('This monthly invoice was stopped. Start a new one.');
  if (old && old.version !== draft.after) stop(OTHER_PLAN);
  const { day, from } = draft;
  if (!Number.isInteger(day) || day < 1 || day > 31) stop('Choose a day from 1 to 31.');
  mustDate(`${from}-01`, 'first month');
  const work = workOf(book, draft);
  if (!pricePaper(work).total) stop('The total is 0. Write a price first.');
  if (old) mustStayTrue(book, old, { ...draft, ...work });
  const { title, notes, design, colour } = headOf(book, draft);
  return {
    type: 'repeat',
    data: {
      repeat: old?.id,
      client: draft.client,
      title,
      notes,
      design,
      colour,
      ...work,
      terms: mustTerms(draft.terms),
      day,
      from,
    },
  };
}

// after: the version that the person looked at. Saved records do not have it.
function mustRepeat(book, id, after) {
  const plan = book.repeats[id] ?? stop('This monthly invoice is gone.');
  if (after !== undefined && after !== plan.version) stop(OTHER_PLAN);
  return plan;
}
const isAfterStop = (plan, month) => plan.stopped && dayInMonth(month, plan.day) > plan.stopped;

export function stopRepeat(book, { repeat: id, after, date }) {
  if (mustRepeat(book, id, after).stopped) stop('This is already stopped.');
  return { type: 'repeatStop', data: { repeat: id, date: mustPast(book, date) } };
}

function mustBeFree(plan, month, date) {
  mustDate(`${month}-01`, 'month');
  if (plan.done[month]) stop(`${monthName(month)} was already invoiced.`);
  if (plan.skipped[month]) stop(`You chose to skip ${monthName(month)}.`);
  if (month < plan.from || dayInMonth(month, plan.day) > date)
    stop(`It is too early for ${monthName(month)}.`);
}

export function skipRepeat(book, { repeat: id, after, month, reason, date }) {
  const plan = mustRepeat(book, id, after);
  mustBeFree(plan, month, date);
  stopNew(book, isAfterStop(plan, month), 'This monthly invoice was stopped.');
  const why = clean(reason, 160) || stop('Write why this month is skipped.');
  return { type: 'repeatSkip', data: { repeat: id, month, reason: why } };
}

// "{month}" in the words becomes the name of the month.
export function inMonth(plan, month) {
  const fill = (text) => text.replaceAll('{month}', monthName(month));
  const sections = plan.sections.map((section) => ({
    ...section,
    title: fill(section.title),
    lines: section.lines.map((line) => ({
      ...line,
      text: fill(line.text),
      detail: fill(line.detail),
    })),
  }));
  return { ...plan, title: fill(plan.title), sections };
}

export function issueRepeat(book, { repeat: id, after, month, date }) {
  const plan = mustRepeat(book, id, after);
  if (isAfterStop(plan, month)) stop('This monthly invoice was stopped.');
  mustBeFree(plan, month, mustPast(book, date));
  const draft = { ...inMonth(plan, month), date };
  const { sections, off, rate } = draft;
  const more = { kind: 'monthly', sections, off, rate, repeat: { id, month } };
  return invoiceRecord(book, draft, pricePaper({ sections, off, rate }), more);
}

// The months that should have been invoiced by now.
export function monthsDue(plan, date) {
  const months = [];
  const last = plan.stopped && plan.stopped < date ? plan.stopped : date;
  for (let month = plan.from; dayInMonth(month, plan.day) <= last; month = addMonths(month, 1)) {
    if (isFree(plan, month)) months.push(month);
  }
  return months;
}

// The month that a person will make next: the oldest one that waits, or else the one that comes.
export function nextMonth(plan, date) {
  const [waiting] = monthsDue(plan, date);
  if (waiting) return waiting;
  let month = plan.from > date ? plan.from : monthOf(date);
  while (!isFree(plan, month)) month = addMonths(month, 1);
  return month;
}
const isFree = (plan, month) => !plan.done[month] && !plan.skipped[month];
