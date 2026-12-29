import { longDate } from '../dates.js';
import { entries } from '../ledger.js';
import { format, isMoney, sum } from '../money.js';
import { nextNumber } from '../numbers.js';
import { creditOf, openInvoices, openOf } from '../state.js';
import { clean, mustClient, mustPast, stop, stopNew } from './check.js';
import { headOf } from './head.js';

export const WAYS = {
  bank: 'Bank transfer',
  kbz: 'KBZPay',
  wave: 'WavePay',
  cash: 'Cash',
  cheque: 'Cheque',
};
export const TONES = ['friendly', 'firm', 'final'];

const mustWay = (way) => (WAYS[way] ? way : stop('Choose how the money moved.'));

// Checks how money is shared over invoices. Nothing can be paid twice or for another client.
// Money cannot pay a paper that was not written yet. It is credit until then.
function checkShares(book, client, shares, most, date) {
  const kept = shares.filter((share) => share.amount !== 0);
  if (new Set(kept.map((share) => share.invoice)).size < kept.length)
    stop('The same invoice is there twice.');
  for (const { invoice: id, amount } of kept) {
    const invoice = book.invoices.get(id);
    if (invoice?.client !== client) stop('Choose invoices of this client.');
    if (!isMoney(amount)) stop(`Check the amount for ${invoice.no}.`);
    if (amount > openOf(invoice)) stop(`${invoice.no} needs less than that.`);
    stopNew(
      book,
      date < invoice.date,
      `${invoice.no} is from ${longDate(invoice.date)}. Older money is credit: write 0 there.`,
    );
  }
  if (sum(kept, (share) => share.amount) > most) stop('You shared more money than there is.');
  return kept.map(({ invoice, amount }) => ({ invoice, amount }));
}

// The same slip twice is the same money twice. Cash has no slip, so an empty one is fine.
function mustBeNewSlip(book, way, ref) {
  const same = [...book.payments.values()].find(
    (p) => ref && !p.undone && p.way === way && p.ref.toLowerCase() === ref.toLowerCase(),
  );
  if (same) stop(`Slip number ${ref} is already on receipt ${same.no}.`);
  return ref;
}

// keepRest: the person at the screen said that the money without an invoice stays as credit.
export function pay(book, input) {
  const { client, amount } = input;
  mustClient(book, client);
  if (!isMoney(amount) || !amount) stop('Write how much they paid.');
  const date = mustPast(book, input.date);
  const shares = checkShares(book, client, input.shares, amount, date);
  const used = sum(shares, (share) => share.amount);
  const rest = amount - used;
  if (rest && !input.keepRest)
    stop(`Say what happens with the ${format(rest)} Ks that no invoice needs.`);
  const way = mustWay(input.way);
  const number = nextNumber(book, 'receipt', date);
  return {
    type: 'payment',
    number,
    entries: entries(client, { money: amount, owed: -used, credit: used - amount }),
    data: {
      ...headOf(book, { client }),
      no: number.no,
      date,
      amount,
      way,
      ref: mustBeNewSlip(book, way, clean(input.ref, 60)),
      shares,
      papers: shares.map((share) => paperLine(book, share)),
      rest,
    },
  };
}

// What the receipt says about each invoice, at the moment of paying.
function paperLine(book, { invoice: id, amount }) {
  const invoice = book.invoices.get(id);
  return {
    no: invoice.no,
    date: invoice.date,
    text: invoice.label ?? invoice.title,
    amount,
    left: openOf(invoice) - amount,
  };
}

export function useCredit(book, { client, shares, date }) {
  mustClient(book, client);
  mustPast(book, date);
  const kept = checkShares(book, client, shares, creditOf(book, client), date);
  const used = sum(kept, (share) => share.amount);
  if (!used) stop('Choose an invoice to pay with the credit.');
  return {
    type: 'use',
    entries: entries(client, { credit: used, owed: -used }),
    data: { client, date, shares: kept, amount: used },
  };
}

export function refund(book, { client, amount, way, date, ref }) {
  mustClient(book, client);
  if (!isMoney(amount) || !amount) stop('Write how much you gave back.');
  if (amount > creditOf(book, client)) stop('That is more credit than this client has.');
  return {
    type: 'refund',
    entries: entries(client, { credit: amount, money: -amount }),
    data: { client, amount, way: mustWay(way), date: mustPast(book, date), ref: clean(ref, 60) },
  };
}

// Where the money of a payment is now. The screen shows the same two amounts before anyone says yes.
export function whereIs(book, payment) {
  // A credit note may have moved some of this money away from the invoice already.
  const shares = payment.shares
    .map(({ invoice, amount }) => ({
      invoice,
      amount: Math.min(amount, book.invoices.get(invoice).paid),
    }))
    .filter((share) => share.amount);
  const fromInvoices = sum(shares, (share) => share.amount);
  return { shares, fromInvoices, fromCredit: payment.amount - fromInvoices };
}

// For a payment that was typed by mistake. The old record and its number stay in the list.
// The credit of a client is one pot. It does not matter which payment filled it, only that enough is there.
export function undoPay(book, { payment: id, reason, date }) {
  const payment = book.payments.get(id) ?? stop('This payment is gone.');
  if (payment.undone) stop('This payment was already taken back.');
  const why = clean(reason, 160) || stop('Write what went wrong.');
  const { shares, fromInvoices, fromCredit } = whereIs(book, payment);
  if (fromCredit > creditOf(book, payment.client)) {
    stop('This client does not have enough credit left. Some of it was used or given back.');
  }
  return {
    type: 'undo',
    entries: entries(payment.client, {
      money: -payment.amount,
      owed: fromInvoices,
      credit: fromCredit,
    }),
    data: { payment: id, reason: why, date: mustPast(book, date), shares },
  };
}

export function remind(book, { client, tone, date }) {
  mustClient(book, client);
  if (!TONES.includes(tone)) stop('Choose how it should sound.');
  const late = openInvoices(book, client).filter((invoice) => invoice.due < date);
  if (!late.length) stop('This client has nothing late.');
  if (creditOf(book, client) >= sum(late, openOf))
    stop('You already hold enough credit for everything that is late. Use the credit first.');
  return {
    type: 'reminder',
    data: { client, tone, date: mustPast(book, date), invoices: late.map((invoice) => invoice.id) },
  };
}
