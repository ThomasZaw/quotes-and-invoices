import { html, useState } from '../vendor/preact-htm.js';
import { longDate, shortDate } from '../engine/dates.js';
import { changeOf, leftOf } from '../engine/drafts.js';
import { format, isPercent, sum } from '../engine/money.js';
import { changePaper } from '../engine/paper.js';
import * as rules from '../engine/rules/index.js';
import { invoiceStatus, leftToInvoice, openOf, orderStatus } from '../engine/state.js';
import { Split } from './list.js';
import {
  cx,
  DateField,
  Decimal,
  Empty,
  Icon,
  Ks,
  Main,
  Money,
  Pick,
  Rolling,
  Sheet,
  Text,
} from './parts.js';
import { PaperSheet } from './pay.js';
import { draftItems, useStart } from './quotes.js';
import { problemWith, useForm, useOffice } from './store.js';

const NOTES = {
  new: ['Not invoiced yet', 'warn'],
  part: ['More to invoice', 'warn'],
  billed: ['Waiting for money', ''],
  done: ['Paid', 'good'],
  cancelled: ['Cancelled', 'quiet'],
};
const paidOf = (order) => sum(order.invoices, (i) => i.paid);

export function Orders({ id }) {
  const office = useOffice();
  const { book, go } = office;
  const order = book.orders.get(id);
  const all = [...book.orders.values()].reverse();
  const isDone = (o) => ['done', 'cancelled'].includes(orderStatus(o));
  const [filter, setFilter] = useState(order && isDone(order) ? 'done' : 'open');
  const groups = { open: all.filter((o) => !isDone(o)), done: all.filter(isDone) };
  const items = groups[filter].map((o) => {
    const name = book.clients[o.client].name;
    const [note, tone] = NOTES[orderStatus(o)];
    return {
      key: o.id,
      name,
      line: `${o.no}, ${o.title}`,
      amount: o.total,
      note,
      tone,
      words: `${name} ${o.no} ${o.title}`,
      open: () => go('orders', o.id),
    };
  });
  const drafts = filter === 'open' ? draftItems(office, ['change']) : [];
  return html`<${Split} page="orders" title="Orders" id=${id} filter=${filter} setFilter=${setFilter}
    items=${[...drafts, ...items]}
    filters=${[
      ['open', 'Open', groups.open.length],
      ['done', 'Closed', groups.done.length],
    ]}
    empty=${html`<${Empty} title="No orders here">
      <p>When a client says yes to a quotation, it becomes an order.</p><//>`}>
    ${order && html`<${OrderView} key=${order.id} order=${order} />`}
  <//>`;
}

function OrderView({ order }) {
  const { book, today, go } = useOffice();
  const { open } = useStart();
  const [sheet, setSheet] = useState(null);
  const left = leftToInvoice(order);
  const waiting = sum(order.invoices, openOf);
  const change = book.changes.get(sheet);
  const lines = order.lines.map((line) => ({ ...line, now: leftOf(line) }));

  return html`<div class="view wide-view">
    <header class="view-top">
      <button class="round only-phone" onClick=${() => go('orders')} aria-label="Back to the list">
        <${Icon} name="back" /></button>
      <h2>${order.no}</h2>
    </header>
    <div class="order">
      <p class="order-for">${order.title} for <button class="link"
        onClick=${() => go('clients', order.client)}>${book.clients[order.client].name}</button></p>
      <p class="figure"><${Rolling} of=${order.total} /></p>
      <${Lane} order=${order} />
      <dl class="facts-row">
        <div><dt>Paid</dt><dd><${Rolling} of=${paidOf(order)} /></dd></div>
        <div><dt>Invoiced, not paid</dt><dd><${Rolling} of=${waiting} /></dd></div>
        <div><dt>Still to invoice</dt><dd><${Rolling} of=${left} /></dd></div>
      </dl>
      <div class="actions across">
        ${left > 0 && html`<button class="main" onClick=${() => setSheet('invoice')}>New invoice</button>`}
        <button class="second"
          onClick=${() => open(changeOf(order, book.settings, today))}>Change order</button>
        <button class="second" onClick=${() => go('quotes', order.quote)}>See the quotation</button>
      </div>

      <h3>Invoices</h3>
      <ul class="list">${order.invoices.map(
        (i) => html`<li key=${i.id}><button class="item" onClick=${() => go('invoices', i.id)}>
        <span class="item-main"><b>${i.label}</b><small>${i.no}, ${shortDate(i.date)}</small></span>
        <span class="item-side"><${Ks} of=${i.total} />
          <small>${{ paid: 'Paid', late: 'Late', part: 'Part paid', open: `Due ${shortDate(i.due)}`, cancelled: 'Cancelled' }[invoiceStatus(i, today)]}</small></span></button></li>`,
      )}
        ${!order.invoices.length && html`<li
          class="quiet none">Nothing yet. Most jobs start with a deposit.</li>`}</ul>

      ${
        order.changes.length > 0 &&
        html`<h3>Change orders</h3>
        <ul class="list">${order.changes.map(
          (c) => html`<li key=${c.id}><button class="item" onClick=${() => setSheet(c.id)}>
          <span class="item-main"><b>${c.no}</b><small>${longDate(c.date)}</small></span>
          <span class="item-side"><${Ks} of=${c.total} /></span></button></li>`,
        )}</ul>`
      }

      <h3>What was agreed</h3>
      <ul class="agreed">${lines.map(
        (line) => html`<li key=${line.id} class=${cx(!line.now && 'gone')}>
        <span>${line.text}
          <small>${line.now || line.qty} ${line.unit}${line.taken > 0 && line.now ? `, ${line.taken} taken out` : ''}</small></span>
        <span>${format(line.total - line.takenTotal)}</span></li>`,
      )}</ul>
      <p class="quiet">Without tax${order.tax ? `. Tax is ${format(order.tax)} Ks.` : '.'}</p>
    </div>
    ${sheet === 'invoice' && html`<${BillSheet} order=${order} onClose=${() => setSheet(null)} />`}
    ${change && html`<${PaperSheet} title=${change.no} paper=${changePaper(change)}
      logo=${book.logos[change.from.logo]} onClose=${() => setSheet(null)} />`}
  </div>`;
}

// The whole order as one bar. Every invoice takes its part of it, and fills up when it is paid.
function Lane({ order }) {
  const parts = order.invoices.filter((i) => i.total > i.credited);
  return html`<div class="lane" role="img"
    aria-label=${`${format(order.billed)} of ${format(order.total)} kyats invoiced`}>
    ${parts.map((i) => {
      const now = i.total - i.credited;
      return html`<i key=${i.id} style=${`flex-grow:${now / order.total};--paid:${i.paid / now}`}></i>`;
    })}
    ${leftToInvoice(order) > 0 && html`<i class="rest"
      style=${`flex-grow:${leftToInvoice(order) / order.total}`}></i>`}
  </div>`;
}

const KINDS = [
  ['deposit', 'Deposit'],
  ['stage', 'Stage'],
  ['final', 'Final'],
];

function BillSheet({ order, onClose }) {
  const { book, today, go, say } = useOffice();
  const { send, busy, old } = useForm(rules.orderInvoice, order.client);
  const isFirst = !order.billed;
  const [form, setForm] = useState({
    kind: isFirst ? 'deposit' : 'stage',
    percent: isFirst ? 50 : 30,
    amount: 0,
    label: '',
    date: today,
    terms: book.clients[order.client].terms,
  });
  const [by, setBy] = useState('percent');
  const set = (key) => (value) => setForm((old) => ({ ...old, [key]: value }));
  const left = leftToInvoice(order);
  const { percent, amount, label, ...rest } = form;
  const input = {
    ...rest,
    ...(form.kind === 'stage' && { label }),
    ...(by === 'percent' ? { percent } : { amount }),
    order: order.id,
    notes: book.settings.invoiceNote,
  };
  const total = isPercent(percent) ? rules.amountFor(order, input) : 0;
  const save = async () => {
    const id = await send(input);
    if (!id) return;
    say('Invoice made');
    go('invoices', id);
  };
  return html`<${Sheet} title="New invoice" onClose=${onClose}>
    <${Pick} label="Kind of invoice" value=${form.kind} onPick=${set('kind')} options=${KINDS} />
    <p class="figure"><${Rolling} of=${total} /></p>
    <p class="quiet">${format(Math.max(0, left - total))} Ks stays to invoice later.</p>
    ${
      form.kind !== 'final' &&
      html`<div class="two">
      ${
        by === 'percent'
          ? html`<${Decimal} label="Part of the total, %" value=${form.percent}
            onInput=${set('percent')} most=${100} />`
          : html`<${Money} label="Amount" value=${form.amount} onInput=${set('amount')} />`
      }
      <div class="field"><span>Count in</span>
        <${Pick} label="Count in" value=${by} onPick=${setBy} options=${[
        ['percent', '%'],
        ['amount', 'Ks'],
      ]} /></div>
    </div>`
    }
    ${form.kind === 'stage' && html`<${Text} label="Which stage?" value=${form.label}
      onInput=${set('label')} placeholder="Walls finished" maxlength="80" />`}
    <div class="two"><${DateField} label="Date" value=${form.date} max=${today} onInput=${set('date')} />
      <div class="field"><span>Days to pay</span>
        <${Pick} label="Days to pay" value=${form.terms} onPick=${set('terms')}
        options=${Object.keys(rules.TERMS).map((days) => [Number(days), days])} /></div></div>
    <${Main} missing=${busy ? '' : old || problemWith(rules.orderInvoice, book, input)} busy=${busy}
      onClick=${save}>Make the invoice<//>
  <//>`;
}
