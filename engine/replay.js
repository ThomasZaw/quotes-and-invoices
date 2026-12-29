import { today } from './dates.js';
import * as rules from './rules/index.js';
import { apply, checkBook, emptyBook } from './state.js';

// The only door into an office, for the disk, a backup and another window. I do all the work again:
// every record goes through its own rule, and the rule must give exactly the same record. A changed price,
// a missing client, a wrong date or a number that was used twice cannot pass, because the rule would
// write something else.

const orderPart = ({ part, total, ...data }) => ({ ...data, percent: part.percent, amount: total });

function invoiceAgain(book, data) {
  if (data.repeat) {
    const { id, month } = data.repeat;
    return rules.issueRepeat(book, { repeat: id, month, date: data.date });
  }
  if (!data.order) return rules.invoice(book, data);
  const again = rules.orderInvoice(book, orderPart(data));
  // The first version did not name the credit note that lowered a price. Its papers must still open.
  if (book.now < '2026-12-30' && !data.part.cut) delete again.data.part.cut;
  return again;
}

// What the person typed at that time, read back from the record.
const AGAIN = {
  settings: rules.settings,
  logo: rules.logo,
  client: rules.client,
  backup: rules.backup,
  gap: (book, { series, year, to, reason }) =>
    rules.skipNumbers(book, { series, next: to + 1, reason, date: `${year}-01-01` }),
  quote: (book, data) => rules.quote(book, { ...data, after: data.version - 1 }),
  accepted: (book, data) => rules.accept(book, { ...data, late: true }),
  declined: (book, data) =>
    rules.decline(book, { ...data, version: book.quotes.get(data.quote)?.versions.length }),
  change: rules.change,
  invoice: invoiceAgain,
  credit: (book, { total, ...data }) => rules.creditNote(book, { ...data, amount: total }),
  payment: (book, data) => rules.pay(book, { ...data, keepRest: true }),
  use: rules.useCredit,
  refund: rules.refund,
  undo: rules.undoPay,
  repeat: (book, data) =>
    rules.repeat(book, { ...data, after: book.repeats[data.repeat]?.version }),
  repeatStop: rules.stopRepeat,
  repeatSkip: (book, data) => rules.skipRepeat(book, { ...data, date: book.now }),
  reminder: rules.remind,
};

const inText = ({ type, number, entries, data }) => JSON.stringify([type, number, entries, data]);

function mustBeSame(book, record) {
  const { id, at, type, data } = record;
  const isNew = typeof id === 'string' && id && !book.seen.has(id);
  if (!isNew || !Number.isSafeInteger(at) || !Object.hasOwn(AGAIN, type))
    throw new Error('This is not a record.');
  book.now = today(new Date(at));
  if (inText(AGAIN[type](book, data)) !== inText(record))
    throw new Error(`Record ${id} does not follow its rule.`);
}

// Tries a new record on a copy of the office before it is saved. What passes here can be opened
// again tomorrow, and it can also come back from a backup.
export function tryOut(book, record) {
  const copy = structuredClone(book);
  mustBeSame(copy, record);
  apply(copy, record);
  checkBook(copy);
}

// Adds saved records to an office that is already open.
export function addTo(book, records) {
  for (const record of records) {
    mustBeSame(book, record);
    apply(book, record);
  }
  delete book.now;
}

export function replay(records) {
  const book = emptyBook();
  addTo(book, records);
  checkBook(book);
  return book;
}
