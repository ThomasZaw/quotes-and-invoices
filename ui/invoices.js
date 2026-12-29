import { html, useState } from '../vendor/preact-htm.js';
import { addDays, dayInMonth, longDate, monthName, shortDate } from '../engine/dates.js';
import { copyOf, repeatOf } from '../engine/drafts.js';
import { format, pricePaper } from '../engine/money.js';
import { creditPaper, invoicePaper } from '../engine/paper.js';
import { daysLate } from '../engine/reports.js';
import * as rules from '../engine/rules/index.js';
import { invoiceStatus, openOf } from '../engine/state.js';
import { Split } from './list.js';
import {
  DateField,
  Empty,
  Icon,
  Ks,
  Main,
  many,
  Money,
  Pick,
  Rolling,
  Select,
  Sheet,
  Text,
} from './parts.js';
import { PaperSheet, PaySheet, ReceiptSheet } from './pay.js';
import { Pages, PrintButton } from './paper/pages.js';
import { draftItems, useStart } from './quotes.js';
import { RemindSheet } from './remind.js';
import { problemWith, useForm, useOffice } from './store.js';

function noteOf(invoice, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'late') return [`${many(daysLate(invoice, today), 'day')} late`, 'alert'];
  return {
    paid: ['Paid', 'good'],
    cancelled: ['Cancelled', 'quiet'],
    part: ['Part paid', ''],
    open: [`Due ${shortDate(invoice.due)}`, ''],
  }[status];
}

export function Invoices({ id }) {
  const office = useOffice();
  const { book, today, go } = office;
  const { start } = useStart();
  const invoice = book.invoices.get(id);
  const isOpen = (i) => openOf(i) > 0;
  const isLate = (i) => isOpen(i) && i.due < today;
  const [filter, setFilter] = useState(() =>
    id === 'monthly'
      ? 'monthly'
      : id === 'late'
        ? 'late'
        : invoice && !isOpen(invoice)
          ? 'closed'
          : 'open',
  );

  const all = [...book.invoices.values()].reverse();
  const plans = Object.values(book.repeats).filter(
    (plan) => !plan.stopped || rules.monthsDue(plan, today).length,
  );
  const groups = {
    open: all.filter(isOpen),
    late: all.filter(isLate).sort((a, b) => a.due.localeCompare(b.due)),
    closed: all.filter((i) => !isOpen(i)),
    monthly: [],
  };
  const items = groups[filter].map((i) => {
    const [note, tone] = noteOf(i, today);
    return {
      key: i.id,
      name: i.to.name,
      line: `${i.no}, ${i.label ?? i.title}`,
      amount: openOf(i) || i.paid || i.total,
      note,
      tone,
      words: `${i.to.name} ${i.no} ${i.title}`,
      open: () => go('invoices', i.id),
    };
  });
  const drafts =
    filter === 'open'
      ? draftItems(office, ['invoice'])
      : filter === 'monthly'
        ? draftItems(office, ['repeat'])
        : [];
  const isMonthly = filter === 'monthly';
  const pickFilter = (next) => {
    setFilter(next);
    if (id && next !== filter) go('invoices');
  };
  return html`<${Split} page="invoices" title="Invoices" id=${invoice ? id : null} filter=${filter}
    setFilter=${pickFilter} items=${[...drafts, ...items]}
    filters=${[
      ['open', 'Open', groups.open.length],
      ['late', 'Late', groups.late.length],
      ['closed', 'Closed', null],
      ['monthly', 'Monthly', plans.length],
    ]}
    tools=${html`<button class="main small" onClick=${() => start(isMonthly ? 'repeat' : 'invoice')}>
      <${Icon} name="plus" />New</button>`}
    below=${isMonthly && html`<${Monthly} plans=${plans} />`}
    empty=${!isMonthly && html`<${Empty}
      title=${filter === 'late' ? 'Nobody is late' : 'No invoices here'} />`}>
    ${invoice ? html`<${InvoiceView} key=${invoice.id}
      invoice=${invoice} />` : isMonthly && plans.length > 0 && html`<${NextOne} plans=${plans} />`}
  <//>`;
}

// Monthly invoices wait here until somebody makes them. I never make one alone,
// because a client who stopped last week should not get a paper.
function Monthly({ plans }) {
  const { book, today, act, say } = useOffice();
  const { open } = useStart();
  const [skip, setSkip] = useState(null);
  const make = async (plan, month) => {
    // The id comes from the month, so two fast taps can only make one invoice.
    const saved = await act(
      rules.issueRepeat,
      { repeat: plan.id, after: plan.version, month, date: today },
      `${plan.id}-${month}`,
    );
    if (saved) say(`${book.invoices.get(saved).no} is ready`);
  };
  if (!plans.length)
    return html`<${Empty} title="No monthly invoices yet">
      <p>For care, rent or goods that repeat every month. Write it once.</p><//>`;
  return html`<ul class="monthly">
    ${plans.map(
      (plan) => html`<li key=${plan.id}>
      <p><b>${book.clients[plan.client].name}</b><${Ks} of=${pricePaper(plan).total} /></p>
      <p class="quiet">${plan.title.replace('{month}', 'every month')}, on day ${plan.day}</p>
      ${rules.monthsDue(plan, today).map(
        (month) => html`<div class="due" key=${month}>
          <button class="main small" onClick=${() => make(plan, month)}>Make ${monthName(month)}</button>
        <button class="text" onClick=${() => setSkip({ plan, month })}>Skip</button></div>`,
      )}
      ${
        plan.stopped
          ? html`<p class="quiet">Stopped on ${longDate(plan.stopped)}. Make or skip what is left.</p>`
          : html`<button class="text"
            onClick=${() => open(repeatOf(plan, book.settings, today))}>Change or stop</button>`
      }
    </li>`,
    )}
    ${skip && html`<${SkipSheet} ...${skip} onClose=${() => setSkip(null)} />`}
  </ul>`;
}

// Shows the paper that somebody will make next. A month that waits is made today, the others on their day.
function NextOne({ plans }) {
  const { book, today } = useOffice();
  const { settings } = book;
  const [chosen, setChosen] = useState(null);
  const plan =
    plans.find((one) => one.id === chosen) ??
    plans.find((one) => rules.monthsDue(one, today).length) ??
    plans[0];
  const month = rules.nextMonth(plan, today);
  const day = dayInMonth(month, plan.day);
  const date = day > today ? day : today;
  const paper = invoicePaper({
    ...rules.inMonth(plan, month),
    from: settings,
    to: book.clients[plan.client],
    no: '',
    date,
    due: addDays(date, plan.terms),
  });
  const nameOf = (one) => `${book.clients[one.client].name}, ${one.title.replace('{month}', 'every month')}`;
  return html`<div class="view"><header class="view-top"><h2>${monthName(month)} looks like this</h2>
    ${plans.length > 1 && html`<${Select} label="Monthly invoice" value=${plan.id}
      onChange=${setChosen} options=${plans.map((one) => [one.id, nameOf(one)])} />`}</header>
    <div class="view-paper"><${Pages} paper=${{ ...paper, isDraft: true }}
      logo=${book.logos[settings.logo]} /></div></div>`;
}

function SkipSheet({ plan, month, onClose }) {
  const { book, today } = useOffice();
  const { send, busy } = useForm(rules.skipRepeat);
  const [reason, setReason] = useState('');
  const input = { repeat: plan.id, after: plan.version, month, reason, date: today };
  const save = async () => (await send(input)) && onClose();
  return html`<${Sheet} title=${`No invoice for ${monthName(month)}?`} onClose=${onClose}>
    <${Text} label="Why?" value=${reason} onInput=${setReason} placeholder="The shop was closed" autofocus />
    <${Main} missing=${busy ? '' : problemWith(rules.skipRepeat, book, input)} busy=${busy}
      onClick=${save}>Skip this month<//>
  <//>`;
}

function InvoiceView({ invoice }) {
  const { book, today, go } = useOffice();
  const { open } = useStart();
  const [sheet, setSheet] = useState(null);
  const close = () => setSheet(null);
  const openAmount = openOf(invoice);
  const [note, tone] = noteOf(invoice, today);
  const credits = [...book.credits.values()].filter((c) => c.invoice === invoice.id);
  const payments = [...book.payments.values()].filter((p) =>
    p.shares.some((s) => s.invoice === invoice.id),
  );
  const uses = book.moves.filter((m) => m.shares.some((s) => s.invoice === invoice.id));
  const partOf = (record) => record.shares.find((s) => s.invoice === invoice.id).amount;
  const credit = book.credits.get(sheet);

  return html`<div class="view">
    <header class="view-top">
      <button class="round only-phone" onClick=${() => go('invoices')} aria-label="Back to the list">
        <${Icon} name="back" /></button>
      <h2>${invoice.no}</h2>
      <${PrintButton} />
    </header>
    <aside class="view-side">
      <p class="figure"><${Rolling} of=${openAmount || invoice.paid || invoice.total} /></p>
      <p class=${tone}>
        ${note}${openAmount > 0 && openAmount < invoice.total ? `, of ${format(invoice.total)} Ks` : ''}</p>
      ${
        invoice.credited > 0 &&
        html`<ul class="plain-list">
        <li><span>The invoice</span><${Ks} of=${invoice.total} /></li>
        <li><span>Credit notes</span><${Ks} of=${-invoice.credited} /></li>
        ${invoice.paid > 0 && html`<li><span>Paid</span><${Ks} of=${-invoice.paid} /></li>`}
        <li><span>Still open</span><${Ks} of=${openAmount} /></li></ul>`
      }
      <div class="actions">
        ${openAmount > 0 && html`<button class="main" onClick=${() => setSheet('pay')}>They paid</button>`}
        ${openAmount > 0 && invoice.due < today && html`<button class="second"
          onClick=${() => setSheet('remind')}>Write a reminder</button>`}
        ${invoice.credited < invoice.total && html`<button class="second"
          onClick=${() => setSheet('credit')}>Credit note</button>`}
        ${invoice.sections && html`<button class="text"
          onClick=${() => open(copyOf(invoice, 'invoice', book.settings, today))}>
          Copy as a new invoice</button>`}
        ${invoice.order && html`<button class="text"
          onClick=${() => go('orders', invoice.order)}>See the order</button>`}
        <button class="text" onClick=${() => go('clients', invoice.client)}>See the client</button>
      </div>
      ${
        (payments.length > 0 || credits.length > 0 || uses.length > 0) &&
        html`<div class="versions"><h3>What happened</h3>
        ${payments.map((p) => html`<button key=${p.id} onClick=${() => setSheet(p.id)}
          class=${p.undone ? 'gone' : ''}><span>${p.no}
          <small>${shortDate(p.date)}, ${rules.WAYS[p.way]}</small></span>
          <${Ks} of=${partOf(p)} /></button>`)}
        ${uses.map((m) => html`<p key=${m.id}>
          <span>Paid with credit<small>${shortDate(m.date)}</small></span><${Ks} of=${partOf(m)} /></p>`)}
        ${credits.map((c) => html`<button key=${c.id} onClick=${() => setSheet(c.id)}><span>${c.no}
          <small>${c.reason}</small></span><${Ks} of=${-c.total} /></button>`)}</div>`
      }
    </aside>
    <div class="view-paper"><${Pages} paper=${invoicePaper(invoice)}
      logo=${book.logos[invoice.from.logo]} /></div>
    ${sheet === 'pay' && html`<${PaySheet} client=${invoice.client} invoice=${invoice.id}
      onClose=${close} />`}
    ${sheet === 'remind' && html`<${RemindSheet} client=${invoice.client} onClose=${close} />`}
    ${sheet === 'credit' && html`<${CreditNoteSheet} invoice=${invoice} onClose=${close}
      onDone=${setSheet} />`}
    ${book.payments.has(sheet) && html`<${ReceiptSheet} id=${sheet} onClose=${close} />`}
    ${credit && html`<${PaperSheet} title=${credit.no} paper=${creditPaper(credit)}
      logo=${book.logos[credit.from.logo]} onClose=${close} />`}
  </div>`;
}

function CreditNoteSheet({ invoice, onClose, onDone }) {
  const { book, today, say } = useOffice();
  const { send, busy, old } = useForm(rules.creditNote, invoice.client);
  const left = invoice.total - invoice.credited;
  const [form, setForm] = useState({ amount: left, reason: '', meaning: 'cheaper', date: today });
  const set = (key) => (value) => setForm((old) => ({ ...old, [key]: value }));
  const input = { invoice: invoice.id, ...form };
  const back = form.amount - openOf(invoice);
  const save = async () => {
    const id = await send(input);
    if (!id) return;
    say('Credit note made');
    onDone(id);
  };
  return html`<${Sheet} title=${`Credit note for ${invoice.no}`} onClose=${onClose}>
    <p class="quiet">A finished invoice never changes. A credit note takes money off it.</p>
    <${Money} label="Take off" value=${form.amount} onInput=${set('amount')} most=${left}
      hint=${`Up to ${format(left)} Ks`} />
    <${Text} label="Reason, printed on the paper" value=${form.reason} onInput=${set('reason')}
      placeholder="Two boxes were broken" maxlength="200" />
    ${
      invoice.order &&
      html`<div class="field"><span>And the order?</span>
      <${Pick} label="And the order" value=${form.meaning} onPick=${set('meaning')} options=${[
        ['cheaper', 'The price is lower now'],
        ['again', 'I will invoice it again'],
      ]} /></div>`
    }
    ${back > 0 && html`<p
      class="notice">
      ${format(back)} Ks of this was already paid. It becomes credit for ${book.clients[invoice.client].name}.</p>`}
    <${DateField} label="Date" value=${form.date} max=${today} onInput=${set('date')} />
    <${Main} missing=${busy ? '' : old || problemWith(rules.creditNote, book, input)} busy=${busy}
      onClick=${save}>Make the credit note<//>
  <//>`;
}
