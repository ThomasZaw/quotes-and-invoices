import { daysBetween, longDate } from '../dates.js';
import { partOf, pricePaper, sum, taxOn, thousandths } from '../money.js';
import { nextNumber } from '../numbers.js';
import { latest, quoteStatus, taxFits } from '../state.js';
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

export function quote(book, draft) {
  mustClient(book, draft.client);
  const old = draft.quote && (book.quotes.get(draft.quote) ?? stop('This quotation is gone.'));
  if (old?.status === 'accepted') stop('The client already said yes. Write a change order.');
  if (old && old.versions.length !== draft.after)
    stop('There is a newer version already. Start from that one.');

  const date = mustDate(draft.date);
  const until = mustDate(draft.until, 'last day');
  if (old) {
    const before = latest(old);
    stopNew(book, draft.client !== before.client, `${old.no} is for ${before.to.name}. Copy it for another client.`);
    stopNew(book, date < before.date, `Version ${before.version} is from ${longDate(before.date)}. A new one cannot be older.`);
  }
  if (until < date) stop('The last day is before the date of the paper.');
  if (daysBetween(date, until) > 366) stop('A price can stay open for one year at most.');
  const terms = {
    sections: cleanSections(draft.sections),
    off: cleanOff(draft.off),
    rate: mustPercent(draft.rate, 'Tax'),
  };
  const { base, tax, total } = pricePaper(terms);
  // A paper with only options is fine: the client chooses at least one before saying yes.
  const options = pricePaper(
    terms,
    terms.sections.flatMap((s) => s.lines.map((l) => l.id)),
  );
  if (options.total === 0) stop('The total is 0. Write a price first.');
  const number = old ? undefined : nextNumber(book, 'quote', date);
  return {
    type: 'quote',
    ...(number && { number }),
    data: {
      ...headOf(book, draft),
      quote: old?.id,
      no: old?.no ?? number.no,
      version: (old?.versions.length ?? 0) + 1,
      date,
      until,
      ...terms,
      base,
      tax,
      total,
    },
  };
}

// An answer belongs to the version the client saw, and only while the quotation waits for one.
function waiting(book, id, version) {
  const found = book.quotes.get(id) ?? stop('This quotation is gone.');
  if (found.status === 'accepted') stop('This quotation was already accepted.');
  if (found.status === 'declined')
    stop('This quotation is already closed. Make a new offer first.');
  const newest = latest(found).version;
  if (newest !== version) stop(`Version ${newest} is the newest. Open that one first.`);
  return found;
}

export function accept(book, { quote: id, version, ticked = [], date, late }) {
  const found = waiting(book, id, version);
  const paper = latest(found);
  if (mustPast(book, date) < paper.date)
    stop('The client cannot say yes before the paper was written.');
  if (quoteStatus(found, date) === 'expired' && !late)
    stop('This price has ended. Say that you still keep it.');
  const options = paper.sections
    .flatMap((s) => s.lines)
    .filter((line) => line.optional)
    .map((line) => line.id);
  if (ticked.some((line) => !options.includes(line))) stop('Tick only lines from this paper.');

  const priced = pricePaper(paper, ticked);
  if (!priced.total) stop('Tick at least one line first.');
  const number = nextNumber(book, 'order', date);
  return {
    type: 'accepted',
    number,
    data: {
      quote: id,
      version,
      ticked,
      no: number.no,
      client: paper.client,
      title: paper.title,
      date,
      rate: paper.rate,
      lines: keepLines(paper, priced),
      base: priced.base,
      tax: priced.tax,
      total: priced.total,
    },
  };
}

function keepLines(paper, priced) {
  const titleOf = (line) => paper.sections.find((s) => s.lines.some((l) => l.id === line.id)).title;
  return priced.lines.map((line) => ({
    id: line.id,
    section: titleOf(line),
    text: line.text,
    detail: line.detail,
    qty: line.qty,
    unit: line.unit,
    price: line.price,
    total: line.total,
    costs: line.costs,
  }));
}

export function decline(book, { quote: id, version, reason, date }) {
  const paper = latest(waiting(book, id, version));
  const why = clean(reason, 160) || stop('Choose a reason. It helps you with the next price.');
  mustPast(book, date);
  stopNew(book, date < paper.date, 'The client cannot say no before the paper was written.');
  return { type: 'declined', data: { quote: id, reason: why, date } };
}

// What a change order does to the agreed price. The screen uses this too, so they can never disagree.
export function priceChange(order, { sections = [], takes = [] }) {
  const added = pricePaper({ sections });
  const taken = takes
    .filter((take) => take.qty > 0)
    .map((take) => {
      const line =
        order.lines.find((l) => l.id === take.line) ?? stop('Choose a line from this order.');
      const [whole, before, qty] = [line.qty, line.taken, take.qty].map(thousandths);
      if (qty + before > whole || qty / 1000 !== take.qty)
        stop(`Only ${(whole - before) / 1000} of ${line.text} is left.`);
      return {
        line: line.id,
        text: line.text,
        unit: line.unit,
        qty: take.qty,
        total: partOf(line.total, whole, before, qty),
        cost: partOf(line.costs ?? 0, whole, before, qty),
      };
    });
  // A credit note can make the price lower than its lines. The paper shows that part in a row of its own.
  const base = Math.max(added.base - sum(taken, (t) => t.total), -order.base);
  const tax = taxOn(order.base + base, order.rate) - order.tax;
  return { added, taken, base, tax, total: base + tax };
}

export function change(book, draft) {
  const order = book.orders.get(draft.order) ?? stop('This order is gone.');
  if (new Set(draft.takes.map((take) => take.line)).size < draft.takes.length)
    stop('One line is there twice.');
  const sections = cleanSections(draft.sections, {
    mayBeEmpty: draft.takes.some((take) => take.qty > 0),
  });
  if (sections.some((s) => s.lines.some((line) => line.optional)))
    stop('A change order has no optional lines.');
  const unclear = draft.takes.find((take) => take.qty === null);
  if (unclear) stop(`Check how much of ${order.lines.find((l) => l.id === unclear.line)?.text} you take out.`);
  const date = mustPast(book, draft.date);
  stopNew(book, date < order.date, `The client said yes on ${longDate(order.date)}. A change cannot be older.`);
  const priced = priceChange(order, { sections, takes: draft.takes });
  const total = order.total + priced.total;
  if (total < order.billed) stop('You already invoiced more than this. Write a credit note first.');
  if (!taxFits(order.tax + priced.tax - order.billedTax, total - order.billed))
    stop('The tax on the invoices would not fit the new price. Write a credit note first.');
  const number = nextNumber(book, 'change', date);
  return {
    type: 'change',
    number,
    data: {
      ...headOf(book, { ...draft, client: order.client }),
      order: order.id,
      orderNo: order.no,
      no: number.no,
      date,
      sections,
      lines: keepLines({ sections }, priced.added),
      takes: priced.taken,
      rate: order.rate,
      base: priced.base,
      tax: priced.tax,
      total: priced.total,
      before: order.total,
      after: total,
    },
  };
}
