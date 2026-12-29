import { html, useState } from '../vendor/preact-htm.js';
import { daysBetween, longDate, monthName, shortDate } from '../engine/dates.js';
import { ageing, expected } from '../engine/reports.js';
import { format, pricePaper } from '../engine/money.js';
import { monthsDue } from '../engine/rules/index.js';
import { latest, leftToInvoice, quoteStatus } from '../engine/state.js';
import { AgeBar, AgeColumns, AgeTable } from './age.js';
import { Ks, many, Rolling } from './parts.js';
import { draftItems, useStart } from './quotes.js';
import { RemindSheet } from './remind.js';
import { useOffice } from './store.js';
import { useWide } from './editor.js';

// This many jobs are on the first screen. A button shows the others.
const SOME = 7;

// The first screen answers two questions: how much do people owe me, and what should I do now.
export function Today() {
  const office = useOffice();
  const { book, today, go } = office;
  const { start } = useStart();
  const [remind, setRemind] = useState(null);
  const [all, setAll] = useState(false);
  const age = ageing(book, today);
  const isWide = useWide('(min-width: 761px)');
  // The table with every client needs a wide screen.
  const look = book.settings.look === 'counter' && !isWide ? 'studio' : book.settings.look;
  const nameOf = (id) => book.clients[id].name;
  const jobs = jobsOf(office);
  const late = age.rows.filter((row) => row.oldest).sort((a, b) => b.oldest - a.oldest);
  const plan = expected(book, today, 4);

  return html`<div class="page today">
    <header class="today-top">
      <p class="quiet">${longDate(today)}</p>
      <h1>Owed to you</h1>
      <p class="figure huge"><${Rolling} of=${age.total} /></p>
      <p class="under">${age.late ? html`<button class="link alert"
        onClick=${() => go('invoices', 'late')}>
        ${format(age.late)} Ks is late</button>, from ${many(late.length, 'client')}.` : 'Nobody is late.'}</p>
      <div class="actions across starts">
        <button class="main" onClick=${() => start('quote')}>New quotation</button>
        <button class="second" onClick=${() => start('invoice')}>New invoice</button>
      </div>
    </header>
    ${
      age.total > 0 &&
      html`<section class="age" aria-label="How late">
      ${look === 'site' && html`<${AgeColumns} groups=${age.groups} />`}
      ${look === 'counter' && html`<${AgeTable} ...${age} nameOf=${nameOf}
        open=${(id) => go('clients', id)} />`}
      ${look === 'studio' && html`<${AgeBar} groups=${age.groups} total=${age.total} />`}
    </section>`
    }
    <section class="to-do"><h2>Do next</h2>
      <ul class="list">${(all ? jobs : jobs.slice(0, SOME)).map(
        (job) => html`<li key=${job.key}><button class="item" onClick=${job.open}>
        <span class="item-main"><b>${job.what}</b><small>${job.about}</small></span>
        <span class="item-side"><${Ks} of=${job.amount} />
          <small class=${job.tone}>${job.note}</small></span></button></li>`,
      )}
        ${!jobs.length && html`<li
          class="quiet none">All done. A good day to write to an old client.</li>`}</ul>
      ${!all && jobs.length > SOME && html`<button class="text"
        onClick=${() => setAll(true)}>Show all ${jobs.length} jobs</button>`}
    </section>
    ${
      late.length > 0 &&
      html`<section class="late-list"><h2>Late</h2>
      <ul class="list">${late.slice(0, 5).map(
        (row) => html`<li key=${row.client} class="with-tool">
        <button class="item" onClick=${() => go('clients', row.client)}>
          <span class="item-main"><b>${nameOf(row.client)}</b>
            <small>${lastReminder(book, row.client)}</small></span>
          <span class="item-side"><${Ks} of=${row.total - row.groups[0]} />
            <small class="alert">${many(row.oldest, 'day')}</small></span></button>
        <button class="second" onClick=${() => setRemind(row.client)}
          aria-label=${`Remind ${nameOf(row.client)}`}>Remind</button></li>`,
      )}</ul>
      ${late.length > 5 && html`<button class="text"
        onClick=${() => go('invoices', 'late')}>See all ${late.length} late clients</button>`}
    </section>`
    }
    <section class="coming"><h2>Money coming</h2>
      <${Weeks} plan=${plan} />
      <button class="link" onClick=${() => go('reports', 'expected')}>See eight weeks</button>
    </section>
    ${remind && html`<${RemindSheet} client=${remind} onClose=${() => setRemind(null)} />`}
  </div>`;
}

const weekName = (i, from) => (i ? `From ${shortDate(from)}` : 'This week');

export function Weeks({ plan }) {
  const most = Math.max(...plan.weeks.map((week) => week.open + week.monthly), 1);
  return html`<ul class="weeks">${plan.weeks.map(
    (week, i) => html`<li key=${week.from}>
    <span>${weekName(i, week.from)}</span>
    <span class="week-bar"><i style=${`width:${(week.open / most) * 100}%`}></i>
      <i class="monthly-part" style=${`width:${(week.monthly / most) * 100}%`}></i></span>
    <b>${format(week.open + week.monthly)}</b></li>`,
  )}</ul>`;
}

function lastReminder(book, client) {
  const last = book.reminders.filter((r) => r.client === client).at(-1);
  return last ? `Reminded ${shortDate(last.date)}` : 'Not reminded yet';
}

// What waits for a hand: unfinished papers, monthly invoices, answers and work that nobody invoiced.
function jobsOf(office) {
  const { book, today, go } = office;
  const drafts = draftItems(office, ['quote', 'invoice', 'change', 'repeat'])
    .map((item) => ({
      key: item.key,
      what: 'Finish your draft',
      about: `${item.name}, ${item.line}`,
      amount: item.amount,
      note: item.note,
      tone: 'pencil',
      open: item.open,
    }));
  const monthly = Object.values(book.repeats).flatMap((plan) =>
    monthsDue(plan, today).map((month) => ({
      key: `${plan.id}${month}`,
      what: `Invoice for ${monthName(month)}`,
      about: book.clients[plan.client].name,
      amount: pricePaper(plan).total,
      note: 'Monthly',
      tone: '',
      open: () => go('invoices', 'monthly'),
    })),
  );
  const answers = [...book.quotes.values()]
    .filter(
      (quote) =>
        ['sent', 'expired'].includes(quoteStatus(quote, today)) &&
        daysBetween(today, latest(quote).until) < 8,
    )
    .map((quote) => {
      const { to, total, until, no } = latest(quote);
      const left = daysBetween(today, until);
      return {
        key: quote.id,
        what: 'Ask for an answer',
        about: `${to.name}, ${no}`,
        amount: total,
        tone: 'warn',
        note: left < 0 ? 'Time is over' : left ? `${many(left, 'day')} left` : 'Last day',
        open: () => go('quotes', quote.id),
      };
    });
  const orders = [...book.orders.values()]
    .filter((order) => leftToInvoice(order) > 0)
    .map((order) => ({
      key: order.id,
      what: 'Work to invoice',
      about: `${book.clients[order.client].name}, ${order.title}`,
      amount: leftToInvoice(order),
      note: order.no,
      tone: '',
      open: () => go('orders', order.id),
    }));
  // The first drafts only, so they do not push everything else off the short list.
  return [...drafts.slice(0, 3), ...monthly, ...answers, ...orders, ...drafts.slice(3)];
}
