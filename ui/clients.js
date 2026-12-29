import { html, useState } from '../vendor/preact-htm.js';
import { longDate, shortDate, startOf } from '../engine/dates.js';
import { format, sum } from '../engine/money.js';
import { statementPaper } from '../engine/paper.js';
import { ageing, daysLate, habitOf, statement } from '../engine/reports.js';
import { WAYS } from '../engine/rules/index.js';
import { creditOf, openInvoices, openOf, owedBy } from '../engine/state.js';
import { AgeBar } from './age.js';
import { ClientForm } from './clientpick.js';
import { Split } from './list.js';
import { DateField, Empty, Icon, Ks, many, Pick, Rolling } from './parts.js';
import { CreditSheet, PaperSheet, PaySheet, ReceiptSheet } from './pay.js';
import { useStart } from './quotes.js';
import { RemindSheet } from './remind.js';
import { useOffice } from './store.js';

export function Clients({ id }) {
  const { book, today, go } = useOffice();
  const [adding, setAdding] = useState(false);
  const client = book.clients[id];
  const rows = new Map(ageing(book, today).rows.map((row) => [row.client, row]));
  const items = Object.values(book.clients)
    .sort((a, b) => owedBy(book, b.id) - owedBy(book, a.id) || a.name.localeCompare(b.name))
    .map((c) => {
      const oldest = rows.get(c.id)?.oldest ?? 0;
      const note = oldest
        ? `${many(oldest, 'day')} late`
        : owedBy(book, c.id)
          ? 'Not late'
          : creditOf(book, c.id)
            ? `${format(creditOf(book, c.id))} Ks credit`
            : 'Nothing open';
      return {
        key: c.id,
        name: c.name,
        line: c.contact || c.phone,
        amount: owedBy(book, c.id) || null,
        note,
        tone: oldest ? 'alert' : 'quiet',
        words: `${c.name} ${c.contact} ${c.phone}`,
        open: () => go('clients', c.id),
      };
    });
  return html`<${Split} page="clients" title="Clients" id=${id} items=${items}
    tools=${html`<button class="main small" onClick=${() => setAdding(true)}>
      <${Icon} name="plus" />New</button>`}
    empty=${html`<${Empty} title="No clients yet" />`}>
    ${client && html`<${ClientView} key=${id} client=${client} />`}
    ${
      adding &&
      html`<${ClientForm} onClose=${() => setAdding(false)} onDone=${(newId) => {
        setAdding(false);
        go('clients', newId);
      }} />`
    }
  <//>`;
}

function habitWords(days) {
  if (days === null) return '';
  if (days > 0) return `Usually pays ${many(days, 'day')} late.`;
  return days < 0 ? `Usually pays ${many(-days, 'day')} early.` : 'Usually pays on the last day.';
}

function ClientView({ client }) {
  const { book, today, go } = useOffice();
  const { start } = useStart();
  const [sheet, setSheet] = useState(null);
  const [all, setAll] = useState(false);
  const close = () => setSheet(null);
  const row = ageing(book, today).rows.find((r) => r.client === client.id);
  const open = openInvoices(book, client.id);
  const credit = creditOf(book, client.id);
  const payments = [...book.payments.values()].filter((p) => p.client === client.id).reverse();
  const quotes = [...book.quotes.values()].filter((q) => q.client === client.id);
  const won = quotes.filter((q) => q.status === 'accepted').length;

  return html`<div class="view wide-view">
    <header class="view-top">
      <button class="round only-phone" onClick=${() => go('clients')} aria-label="Back to the list">
        <${Icon} name="back" /></button>
      <h2>${client.name}</h2>
      <button class="text" onClick=${() => setSheet('edit')}>Change details</button>
    </header>
    <div class="order">
      <p class="quiet">${[client.contact, client.phone, client.address].filter(Boolean).join(', ')}</p>
      <p class="figure"><${Rolling} of=${owedBy(book, client.id)} /></p>
      <p>${row?.oldest ? html`<span
        class="alert">
        ${format(row.total - row.groups[0])} Ks is late.</span> ` : 'Nothing is late. '}${habitWords(habitOf(book, client.id))}
        ${quotes.length > 0 && ` Said yes to ${won} of ${many(quotes.length, 'quotation')}.`}</p>
      ${row && html`<${AgeBar} groups=${row.groups} total=${row.total} />`}
      ${credit > 0 && html`<p class="notice">
        <span>${client.name} has <b>${format(credit)} Ks</b> of credit with you.</span>
        <button class="second" onClick=${() => setSheet('credit')}>Use it</button></p>`}
      <div class="actions across">
        <button class="main" onClick=${() => setSheet('pay')}>They paid</button>
        <button class="second" onClick=${() => setSheet('statement')}>Statement</button>
        ${row?.oldest > 0 && html`<button class="second"
          onClick=${() => setSheet('remind')}>Reminder</button>`}
        <button class="second" onClick=${() => start('quote', { client: client.id })}>New quotation</button>
        <button class="second"
          onClick=${() => start('invoice', { client: client.id, terms: client.terms })}>New invoice</button>
      </div>
      <h3>Open invoices</h3>
      <ul class="list">${open.map(
        (i) => html`<li key=${i.id}><button class="item" onClick=${() => go('invoices', i.id)}>
        <span class="item-main"><b>${i.no}</b><small>${i.label ?? i.title}</small></span>
        <span class="item-side"><${Ks} of=${openOf(i)} />
          <small class=${daysLate(i, today) ? 'alert' : 'quiet'}>
          ${daysLate(i, today) ? `${many(daysLate(i, today), 'day')} late` : `Due ${shortDate(i.due)}`}</small></span></button></li>`,
      )}
        ${!open.length && html`<li class="quiet none">Everything is paid.</li>`}</ul>
      ${
        payments.length > 0 &&
        html`<h3>Payments</h3>
        <ul class="list">${(all ? payments : payments.slice(0, 12)).map(
          (p) => html`<li key=${p.id}><button class=${`item ${p.undone ? 'gone' : ''}`}
            onClick=${() => setSheet(p.id)}>
          <span class="item-main"><b>${p.no}</b>
            <small>${longDate(p.date)}, ${WAYS[p.way]}</small></span>
          <span class="item-side"><${Ks}
            of=${p.amount} />${p.undone && html`<small>Taken back</small>`}</span></button></li>`,
        )}</ul>
        ${!all && payments.length > 12 && html`<button class="text"
          onClick=${() => setAll(true)}>Show all ${payments.length} payments</button>`}`
      }
    </div>
    ${sheet === 'edit' && html`<${ClientForm} client=${client} onClose=${close} onDone=${close} />`}
    ${sheet === 'pay' && html`<${PaySheet} client=${client.id} onClose=${close} />`}
    ${sheet === 'credit' && html`<${CreditSheet} client=${client.id} onClose=${close} />`}
    ${sheet === 'remind' && html`<${RemindSheet} client=${client.id} onClose=${close} />`}
    ${sheet === 'statement' && html`<${StatementSheet} client=${client} groups=${row?.groups ?? []}
      onClose=${close} />`}
    ${book.payments.has(sheet) && html`<${ReceiptSheet} id=${sheet} onClose=${close} />`}
  </div>`;
}

function StatementSheet({ client, groups, onClose }) {
  const { book, today } = useOffice();
  const [months, setMonths] = useState(3);
  // null: nobody typed a date. While somebody types, it can be empty, and the field must stay empty.
  const [own, setOwn] = useState(null);
  const first = own || startOf(today, months);
  const sheet = statement(book, client.id, first, today);
  const { settings } = book;
  const paper = statementPaper({
    from: settings,
    to: client,
    design: settings.design,
    colour: settings.colour,
    first,
    last: today,
    sheet,
    groups: sum(groups) ? groups : [],
    credit: creditOf(book, client.id),
  });
  return html`<${PaperSheet} title="Statement" paper=${paper} logo=${book.logos[settings.logo]}
    onClose=${onClose}>
    <${Pick} small label="From" value=${own === null ? months : null} onPick=${(next) => {
      setMonths(next);
      setOwn(null);
    }} options=${[
      [1, 'This month'],
      [3, '3 months'],
      [12, 'A year'],
    ]} />
    <${DateField} label="From" value=${own ?? first} max=${today} onInput=${setOwn} />
  <//>`;
}
