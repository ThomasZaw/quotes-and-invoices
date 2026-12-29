import { checkEntries, post, touch } from './ledger.js';
import { sum, thousandths } from './money.js';
import { claimNumber, leaveGap } from './numbers.js';
import { DEFAULTS } from './rules/setup.js';

// The office is a list of records. This file reads the list and works out what is true now.

export function emptyBook() {
  return {
    seen: new Set(),
    settings: { ...DEFAULTS },
    logos: {},
    clients: {},
    quotes: new Map(),
    orders: new Map(),
    changes: new Map(),
    invoices: new Map(),
    credits: new Map(),
    payments: new Map(),
    refunds: [],
    moves: [],
    repeats: {},
    reminders: [],
    numbers: {},
    issued: new Set(),
    accounts: {},
    clientAccounts: {},
    backupAt: 0,
  };
}

export const latest = (quote) => quote.versions.at(-1);
export const openOf = (invoice) => invoice.total - invoice.credited - invoice.paid;
export const leftToInvoice = (order) => order.total - order.billed;
export const creditOf = (book, client) => -(book.clientAccounts[client]?.credit ?? 0) || 0;
export const lastMoney = (book, client) => book.clientAccounts[client]?.last ?? '';
export const owedBy = (book, client) => book.clientAccounts[client]?.owed ?? 0;

// The earliest due date first, not the oldest paper: an invoice for 1 day can come before one for 30 days.
// Two invoices with the same date stay in the order they were made.
export const openInvoices = (book, client) =>
  [...book.invoices.values()]
    .filter((invoice) => openOf(invoice) > 0 && (!client || invoice.client === client))
    .sort((a, b) => a.due.localeCompare(b.due));

// The last reminder that named one of these invoices.
export const reminderFor = (book, invoices) =>
  book.reminders.findLast((r) => invoices.some((invoice) => r.invoices.includes(invoice.id)));

export function quoteStatus(quote, today) {
  if (quote.status === 'sent' && latest(quote).until < today) return 'expired';
  return quote.status;
}

export function invoiceStatus(invoice, today) {
  if (invoice.credited === invoice.total) return 'cancelled';
  if (openOf(invoice) === 0) return 'paid';
  if (invoice.due < today) return 'late';
  return invoice.paid > 0 ? 'part' : 'open';
}

export function orderStatus(order) {
  if (order.total === 0) return 'cancelled';
  if (leftToInvoice(order) > 0) return order.billed > 0 ? 'part' : 'new';
  return order.invoices.some((invoice) => openOf(invoice) > 0) ? 'billed' : 'done';
}

export const taxFits = (tax, total) => tax >= 0 && tax <= total;

function payShares(book, shares, date) {
  for (const { invoice: id, amount } of shares) {
    const invoice = book.invoices.get(id);
    invoice.paid += amount;
    invoice.closedOn = openOf(invoice) === 0 ? date : null;
  }
}

const orderLines = (lines) =>
  lines.map((line) => ({ ...line, taken: 0, takenTotal: 0, takenCost: 0 }));

const byType = {
  settings: (book, { data }) => Object.assign(book.settings, data),
  logo: (book, { id, data }) => {
    book.logos[id] = data.picture;
    book.settings.logo = id;
  },
  client: (book, { data }) => (book.clients[data.id] = { ...book.clients[data.id], ...data }),
  backup: (book, { at }) => (book.backupAt = at),
  gap: (book, { data }) => leaveGap(book, data),

  quote(book, { id, at, data }) {
    const version = { ...data, id, at };
    const quote = book.quotes.get(data.quote ?? id);
    if (quote) {
      quote.versions.push(version);
      Object.assign(quote, { client: data.client, status: 'sent', reason: '', closedOn: null });
    } else {
      const { no, client } = data;
      book.quotes.set(id, {
        id,
        no,
        client,
        status: 'sent',
        reason: '',
        closedOn: null,
        versions: [version],
      });
    }
  },
  declined(book, { data }) {
    const { reason, date } = data;
    const quote = book.quotes.get(data.quote);
    Object.assign(quote, { status: 'declined', reason, closedOn: date });
    // The version keeps its answer. A new offer next month does not make this "no" disappear.
    latest(quote).lost = { reason, date };
  },
  accepted(book, { id, at, data }) {
    const quote = book.quotes.get(data.quote);
    Object.assign(quote, {
      status: 'accepted',
      order: id,
      ticked: data.ticked,
      closedOn: data.date,
    });
    book.orders.set(id, {
      ...data,
      id,
      at,
      lines: orderLines(data.lines),
      first: data.total,
      billed: 0,
      billedTax: 0,
      invoices: [],
      changes: [],
      cuts: [],
    });
  },
  change(book, { id, at, data }) {
    const order = book.orders.get(data.order);
    const change = { ...data, id, at };
    book.changes.set(id, change);
    order.changes.push(change);
    order.lines.push(...orderLines(data.lines));
    for (const { line, qty, total, cost } of data.takes) {
      const old = order.lines.find((l) => l.id === line);
      old.taken = (thousandths(old.taken) + thousandths(qty)) / 1000;
      old.takenTotal += total;
      old.takenCost += cost;
    }
    order.base += data.base;
    order.tax += data.tax;
    order.total += data.total;
    touch(book, order.client, id);
  },

  invoice(book, { id, at, data }) {
    const invoice = { ...data, id, at, credited: 0, creditedTax: 0, paid: 0, closedOn: null };
    book.invoices.set(id, invoice);
    const order = book.orders.get(data.order);
    if (order) {
      order.invoices.push(invoice);
      order.billed += data.total;
      order.billedTax += data.tax;
    }
    if (data.repeat) book.repeats[data.repeat.id].done[data.repeat.month] = id;
  },
  credit(book, { id, at, data }) {
    const invoice = book.invoices.get(data.invoice);
    book.credits.set(id, { ...data, id, at });
    invoice.credited += data.total;
    invoice.creditedTax += data.tax;
    invoice.paid -= data.back;
    if (openOf(invoice) === 0) invoice.closedOn ??= data.date;
    const order = book.orders.get(invoice.order);
    if (!order) return;
    order.billed -= data.total;
    order.billedTax -= data.tax;
    if (data.meaning === 'cheaper') {
      order.total -= data.total;
      order.tax -= data.tax;
      order.base -= data.total - data.tax;
      order.cuts.push(data.no);
    }
  },

  payment(book, { id, at, data }) {
    book.payments.set(id, { ...data, id, at, undone: null });
    payShares(book, data.shares, data.date);
  },
  use(book, { id, at, data }) {
    book.moves.push({ ...data, id, at });
    payShares(book, data.shares, data.date);
  },
  refund: (book, { id, at, data }) => book.refunds.push({ ...data, id, at }),
  undo(book, { at, data }) {
    book.payments.get(data.payment).undone = { at, date: data.date, reason: data.reason };
    for (const { invoice, amount } of data.shares) {
      Object.assign(book.invoices.get(invoice), { closedOn: null }).paid -= amount;
    }
  },

  repeat(book, { id, data }) {
    const key = data.repeat ?? id;
    const old = book.repeats[key];
    book.repeats[key] = {
      ...data,
      id: key,
      done: old?.done ?? {},
      skipped: old?.skipped ?? {},
      version: (old?.version ?? 0) + 1,
      stopped: '',
    };
  },
  repeatStop: (book, { data }) => (book.repeats[data.repeat].stopped = data.date),
  repeatSkip: (book, { data }) => (book.repeats[data.repeat].skipped[data.month] = data.reason),
  reminder: (book, { at, data }) => book.reminders.push({ ...data, at }),
};

export function apply(book, record) {
  if (book.seen.has(record.id)) return book;
  checkEntries(record);
  if (record.number) claimNumber(book, record.number, record.id);
  byType[record.type](book, record);
  post(book, record);
  book.seen.add(record.id);
  return book;
}

const must = (isTrue, words) => {
  if (!isTrue) throw new Error(words);
};

// Reads the same money from two sides. If they differ, the list of records is damaged.
export function checkBook(book) {
  must(sum(Object.values(book.accounts)) === 0, 'The accounts do not add up to zero.');
  for (const [client, account] of Object.entries(book.clientAccounts)) {
    must(
      sum(openInvoices(book, client), openOf) === account.owed,
      'Open invoices and the ledger differ.',
    );
    must(account.credit <= 0, 'A client has less than zero credit.');
  }
  for (const invoice of book.invoices.values()) {
    must(
      openOf(invoice) >= 0 && invoice.paid >= 0,
      `${invoice.no} has more paid than it asks for.`,
    );
    must(
      invoice.creditedTax >= 0 && invoice.creditedTax <= invoice.tax,
      `${invoice.no} has a wrong tax.`,
    );
  }
  for (const order of book.orders.values()) {
    const billed = sum(order.invoices, (invoice) => invoice.total - invoice.credited);
    must(
      billed === order.billed && billed <= order.total,
      `${order.no} is invoiced for more than was agreed.`,
    );
    must(order.base + order.tax === order.total, `${order.no} does not add up.`);
    // The tax that is left must fit into the money that is left. So when nothing is left, it is exact.
    const taxed = sum(order.invoices, (invoice) => invoice.tax - invoice.creditedTax);
    must(
      taxed === order.billedTax && taxFits(order.tax - taxed, order.total - billed),
      `The invoices of ${order.no} have a different tax than the order.`,
    );
  }
}
