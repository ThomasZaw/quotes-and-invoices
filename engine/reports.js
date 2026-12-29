import { addDays, daysBetween, mondayOf, dayInMonth, addMonths, monthOf } from './dates.js';
import { pricePaper, sum } from './money.js';
import { monthsDue } from './rules/invoices.js';
import { creditOf, latest, leftToInvoice, openInvoices, openOf, quoteStatus } from './state.js';

export const LATE = ['Not late', '1 to 30 days', '31 to 60', '61 to 90', 'Over 90'];
export const daysLate = (invoice, today) => Math.max(0, daysBetween(invoice.due, today));
export const lateGroup = (days) => (days === 0 ? 0 : Math.min(4, Math.ceil(days / 30)));

// Who owes us, and how late. The biggest debt comes first.
export function ageing(book, today) {
  const rows = new Map();
  for (const invoice of openInvoices(book)) {
    const { client } = invoice;
    const row = rows.get(client) ?? {
      client,
      groups: [0, 0, 0, 0, 0],
      total: 0,
      oldest: 0,
      invoices: [],
    };
    const days = daysLate(invoice, today);
    row.groups[lateGroup(days)] += openOf(invoice);
    row.total += openOf(invoice);
    row.oldest = Math.max(row.oldest, days);
    row.invoices.push(invoice);
    rows.set(client, row);
  }
  const list = [...rows.values()].sort((a, b) => b.total - a.total);
  return {
    rows: list,
    groups: LATE.map((_, i) => sum(list, (row) => row.groups[i])),
    total: sum(list, (row) => row.total),
    late: sum(list, (row) => row.total - row.groups[0]),
    credits: Object.keys(book.clients)
      .map((client) => ({ client, amount: creditOf(book, client) }))
      .filter((row) => row.amount),
  };
}

// Everything that changed what a client owes, in the order of the dates on the papers.
function movesOf(book, client) {
  const mine = (list) => [...list].filter((item) => item.client === client);
  const paid = mine(book.payments.values());
  const undone = paid.filter((p) => p.undone);
  return [
    ...mine(book.invoices.values()).map((i) => ({
      at: i.at,
      date: i.date,
      no: i.no,
      text: i.label ?? i.title,
      amount: i.total,
      due: i.due,
    })),
    ...mine(book.credits.values()).map((c) => ({
      at: c.at,
      date: c.date,
      no: c.no,
      text: `Credit for ${c.invoiceNo}`,
      amount: -c.total,
    })),
    ...paid.map((p) => ({
      at: p.at,
      date: p.date,
      no: p.no,
      text: 'Payment, thank you',
      amount: -p.amount,
    })),
    ...undone.map((p) => ({
      at: p.undone.at,
      date: p.undone.date,
      no: p.no,
      text: 'Payment taken back',
      amount: p.amount,
    })),
    ...mine(book.refunds).map((r) => ({
      at: r.at,
      date: r.date,
      no: '',
      text: 'Money given back',
      amount: r.amount,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
}

export function statement(book, client, from, to) {
  const moves = movesOf(book, client);
  const start = sum(
    moves.filter((move) => move.date < from),
    (move) => move.amount,
  );
  let balance = start;
  const rows = moves
    .filter((move) => move.date >= from && move.date <= to)
    .map((move) => ({ ...move, balance: (balance += move.amount) }));
  return {
    start,
    rows,
    end: balance,
    added: sum(rows, (r) => Math.max(0, r.amount)),
    takenOff: sum(rows, (r) => Math.max(0, -r.amount)),
  };
}

export function wonAndLost(book, from, to, today) {
  const inside = (date) => date >= from && date <= to;
  const quotes = [...book.quotes.values()];
  const group = (list, value) => ({ list, count: list.length, amount: sum(list, value) });
  const lastTotal = (quote) => latest(quote).total;
  const won = quotes.filter((q) => q.status === 'accepted' && inside(q.closedOn));
  // Every "no" counts in its own month, also when the client got a new offer later.
  const lost = quotes.flatMap((q) =>
    q.versions
      .filter((v) => v.lost && inside(v.lost.date))
      .map((v) => ({ ...v.lost, quote: q.id, version: v.version, no: q.no, name: v.to.name, total: v.total })),
  );
  const reasons = Object.entries(Object.groupBy(lost, (q) => q.reason))
    .map(([reason, list]) => ({ reason, ...group(list, (q) => q.total) }))
    .sort((a, b) => b.amount - a.amount);
  // An older office can have a second version with an earlier date, so it is never less than 0.
  const days = won.map((q) => Math.max(0, daysBetween(q.versions[0].date, q.closedOn)));
  return {
    won: group(won, (q) => book.orders.get(q.order).first),
    lost: group(lost, (q) => q.total),
    waiting: group(
      quotes.filter((q) => quoteStatus(q, today) === 'sent'),
      lastTotal,
    ),
    ended: group(
      quotes.filter((q) => quoteStatus(q, today) === 'expired'),
      lastTotal,
    ),
    reasons,
    rate: won.length + lost.length ? won.length / (won.length + lost.length) : null,
    days: days.length ? Math.round(sum(days) / days.length) : null,
  };
}

// Money we can expect, by the week it is due. Late money has no week: it should have been here already.
export function expected(book, today, count = 8) {
  const monday = mondayOf(today);
  const weeks = Array.from({ length: count }, (_, i) => ({
    from: addDays(monday, i * 7),
    open: 0,
    monthly: 0,
  }));
  const weekOf = (date) => weeks[Math.floor(daysBetween(monday, date) / 7)];
  let late = 0;
  let later = 0;
  let held = 0;
  const credit = new Map(Object.keys(book.clients).map((id) => [id, creditOf(book, id)]));
  // Credit is money that is already here. It pays the earliest invoices, so nobody brings it again.
  const afterCredit = (client, amount) => {
    const have = Math.min(credit.get(client), amount);
    credit.set(client, credit.get(client) - have);
    held += have;
    return amount - have;
  };
  for (const invoice of openInvoices(book)) {
    const comes = afterCredit(invoice.client, openOf(invoice));
    if (invoice.due < today) late += comes;
    else if (weekOf(invoice.due)) weekOf(invoice.due).open += comes;
    else later += comes;
  }
  // What is left of the credit pays the monthly invoices that come, the first ones first.
  const ahead = monthlyAhead(book, today, addDays(monday, count * 7));
  for (const { client, due, amount } of ahead.sort((a, b) => a.due.localeCompare(b.due))) {
    if (weekOf(due)) weekOf(due).monthly += afterCredit(client, amount);
  }
  return { late, weeks, later, held, notInvoiced: sum([...book.orders.values()], leftToInvoice) };
}

function monthlyAhead(book, today, end) {
  return Object.values(book.repeats).flatMap((plan) => {
    const amount = pricePaper(plan).total;
    // A month that nobody invoiced yet is still money. If it is made today, it is due after the usual days.
    const days = monthsDue(plan, today).map(() => today);
    if (!plan.stopped) {
      for (let i = 0; i < 4; i += 1) {
        const month = addMonths(monthOf(today), i);
        const day = dayInMonth(month, plan.day);
        const isOpen = month >= plan.from && !plan.done[month] && !plan.skipped[month];
        if (isOpen && day > today && day <= end) days.push(day);
      }
    }
    return days.map((day) => ({ client: plan.client, due: addDays(day, plan.terms), amount }));
  });
}

// An estimate, without tax: what was agreed minus what it should cost. Accepted orders count from the day
// of the yes, even when no work is done yet, and invoices that were cancelled do not count. A job counts only when every line has its cost, so a missing cost never looks like profit.
export function profit(book, from, to) {
  const inside = ({ date }) => date >= from && date <= to;
  const orders = [...book.orders.values()].filter(inside).map((order) => {
    const kept = order.lines.filter((line) => line.taken < line.qty);
    return {
      id: order.id,
      page: 'orders',
      no: order.no,
      title: order.title,
      client: order.client,
      sales: order.base,
      cost: sum(order.lines, (l) => (l.costs ?? 0) - l.takenCost),
      missing: kept.filter((l) => l.costs == null).length,
    };
  });
  const direct = [...book.invoices.values()]
    .filter((invoice) => inside(invoice) && invoice.sections && invoice.credited < invoice.total)
    .map((invoice) => {
      const { lines } = pricePaper(invoice);
      return {
        id: invoice.id,
        page: 'invoices',
        no: invoice.no,
        title: invoice.title,
        client: invoice.client,
        sales: invoice.base - (invoice.credited - invoice.creditedTax),
        cost: sum(lines, (l) => l.costs ?? 0),
        missing: lines.filter((l) => l.costs == null).length,
      };
    });
  const jobs = [...orders, ...direct].sort((a, b) => b.sales - b.cost - (a.sales - a.cost));
  const known = jobs.filter((job) => !job.missing);
  const sales = sum(known, (job) => job.sales);
  const cost = sum(known, (job) => job.cost);
  return {
    jobs: known,
    unknown: jobs.filter((job) => job.missing),
    sales,
    cost,
    profit: sales - cost,
  };
}

// How many days after the last day this client usually pays.
export function habitOf(book, client) {
  const paid = [...book.invoices.values()].filter(
    (i) => i.client === client && i.closedOn && i.credited < i.total,
  );
  if (paid.length < 2) return null;
  return Math.round(sum(paid, (i) => daysBetween(i.due, i.closedOn)) / paid.length);
}

// Lines that were written before, the newest first, to fill a new line with one tap.
export function pastLines(book) {
  const found = new Map();
  const papers = [
    ...[...book.quotes.values()].map(latest),
    ...[...book.invoices.values()].filter((invoice) => invoice.kind === 'direct'),
  ].sort((a, b) => b.at - a.at);
  for (const line of papers.flatMap((paper) => paper.sections.flatMap((s) => s.lines))) {
    const key = line.text.toLowerCase();
    if (!found.has(key)) found.set(key, line);
  }
  return [...found.values()];
}
