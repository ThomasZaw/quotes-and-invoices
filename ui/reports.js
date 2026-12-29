import { html, useState } from '../vendor/preact-htm.js';
import { lastMonth, longDate, startOf } from '../engine/dates.js';
import { format } from '../engine/money.js';
import { SERIES } from '../engine/numbers.js';
import { changePaper, creditPaper } from '../engine/paper.js';
import { ageing, expected, profit, wonAndLost } from '../engine/reports.js';
import { latest } from '../engine/state.js';
import { AgeBar, AgeTable } from './age.js';
import { useWide } from './editor.js';
import { cx, Empty, Ks, many, Pick, Rolling, Search, Select } from './parts.js';
import { PaperSheet, ReceiptSheet } from './pay.js';
import { useOffice } from './store.js';
import { Weeks } from './today.js';

const TABS = {
  owed: ['Who owes', Owed],
  expected: ['Expected', Expected],
  answers: ['Won and lost', Answers],
  profit: ['Profit', Profit],
  numbers: ['Numbers', Numbers],
};

export function Reports({ id }) {
  const { go } = useOffice();
  const tab = TABS[id] ? id : 'owed';
  const [, Tab] = TABS[tab];
  const isWide = useWide('(min-width: 761px)');
  const open = (next) => go('reports', next);
  const options = Object.entries(TABS).map(([key, [name]]) => [key, name]);
  return html`<div class="page">
    <header class="page-top"><h1>Reports</h1></header>
    ${isWide ? html`<${Pick} label="Report" value=${tab} onPick=${open}
      options=${options} />` : html`<${Select} label="Report" value=${tab} onChange=${open}
      options=${options} />`}
    <${Tab} key=${tab} />
  </div>`;
}

function usePeriod() {
  const { today } = useOffice();
  // 0 is last month. The number of months, not a date, so the period moves on when the month ends.
  const [months, setMonths] = useState(6);
  const options = [
    [1, 'This month'],
    [0, 'Last month'],
    [3, '3 months'],
    [6, '6 months'],
    [12, '12 months'],
  ];
  return {
    ...(months ? { from: startOf(today, months), to: today } : lastMonth(today)),
    picker: html`<${Pick} small label="Time" value=${months} onPick=${setMonths} options=${options} />`,
  };
}

function Owed() {
  const { book, today, go } = useOffice();
  const age = ageing(book, today);
  const isWide = useWide('(min-width: 761px)');
  const nameOf = (id) => book.clients[id].name;
  const open = (id) => go('clients', id);
  const held = html`${age.credits.length > 0 && html`<h3>Credit you hold for clients</h3>
    <ul class="list">${age.credits.map(
      (row) => html`<li key=${row.client}><button class="item" onClick=${() => open(row.client)}>
      <span class="item-main"><b>${nameOf(row.client)}</b></span>
      <span class="item-side"><${Ks} of=${row.amount} /></span></button></li>`,
    )}</ul>`}`;
  if (!age.total)
    return html`<section class="report"><${Empty} title="Nobody owes you anything" />${held}</section>`;
  return html`<section class="report">
    <p class="figure"><${Rolling} of=${age.total} /></p>
    <p class="quiet">
      ${format(age.late)} Ks is late.</p>
    ${
      isWide
        ? html`<${AgeTable} ...${age} nameOf=${nameOf} open=${open} />`
        : html`<${AgeBar} groups=${age.groups} total=${age.total} />
      <ul class="list">${age.rows.map(
        (row) => html`<li key=${row.client}><button class="item" onClick=${() => open(row.client)}>
        <span class="item-main"><b>${nameOf(row.client)}</b>
          <small>${row.oldest ? `${many(row.oldest, 'day')} late` : 'Not late'}</small></span>
        <span class="item-side"><${Ks} of=${row.total} /></span></button></li>`,
      )}</ul>`
    }${held}
  </section>`;
}

function Expected() {
  const { book, today } = useOffice();
  const plan = expected(book, today);
  const soon = plan.weeks.reduce((total, week) => total + week.open + week.monthly, 0);
  return html`<section class="report">
    <p class="figure"><${Rolling} of=${soon} /></p>
    <p class="quiet">
      Due in the next eight weeks, if everybody pays on the last day. The lighter part is monthly invoices that are not made yet, older months too.</p>
    <${Weeks} plan=${plan} />
    <dl class="facts-row">
      <div><dt>Late, not counted above</dt><dd><${Ks} of=${plan.late} /></dd></div>
      ${plan.held > 0 && html`<div><dt>Credit you hold, taken off</dt><dd><${Ks} of=${plan.held} /></dd></div>`}
      <div><dt>After these weeks</dt><dd><${Ks} of=${plan.later} /></dd></div>
      <div><dt>Agreed, not invoiced yet</dt><dd><${Ks} of=${plan.notInvoiced} /></dd></div>
    </dl>
  </section>`;
}

function Answers() {
  const { book, today, go } = useOffice();
  const { from, to, picker } = usePeriod();
  const { won, lost, waiting, ended, reasons, rate, days } = wonAndLost(book, from, to, today);
  const all = won.amount + lost.amount;
  return html`<section class="report">${picker}
    <p class="figure">${rate === null ? 'No answers yet' : `${Math.round(rate * 100)}% said yes`}</p>
    ${all > 0 && html`<div class="versus"><i class="won" style=${`flex-grow:${won.amount / all}`}></i>
      <i class="lost" style=${`flex-grow:${lost.amount / all}`}></i></div>`}
    <dl class="facts-row">
      <div><dt>Won, ${many(won.count, 'quotation')}</dt><dd><${Ks} of=${won.amount} /></dd></div>
      <div><dt>Lost, ${many(lost.count, 'quotation')}</dt><dd><${Ks} of=${lost.amount} /></dd></div>
      <div><dt>Waiting now, ${waiting.count + ended.count}</dt><dd>
        <${Ks} of=${waiting.amount + ended.amount} /></dd></div>
    </dl>
    ${days !== null && html`<p>A client needs ${many(days, 'day')} to say yes, on average.</p>`}
    ${
      reasons.length > 0 &&
      html`<h3>Why they said no</h3>
      <ul class="plain-list">${reasons.map((r) => html`<li key=${r.reason}><span>${r.reason}
        <small>${many(r.count, 'time')}</small></span><${Ks} of=${r.amount} /></li>`)}</ul>
      <h3>Lost quotations</h3>
      <ul class="plain-list">${lost.list.map((q) => html`<li key=${`${q.quote}-${q.version}`}><span>
        <button class="link" onClick=${() => go('quotes', q.quote)}>${q.name}</button>
        <small>${q.no}, ${longDate(q.date)}</small></span><${Ks} of=${q.total} /></li>`)}</ul>`
    }
  </section>`;
}

function Profit() {
  const { book, go } = useOffice();
  const { from, to, picker } = usePeriod();
  const { jobs, unknown, sales, cost, profit: made } = profit(book, from, to);
  const percent = (part, whole) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '');
  return html`<section class="report">${picker}
    <p class="figure"><${Rolling} of=${made} /></p>
    <p>Estimated gross profit on accepted jobs and direct invoices. It counts the whole job from the day of the yes, also when the work or the invoice is not finished.</p>
    <p class="quiet">
      ${format(sales)} Ks of work without tax, minus ${format(cost)} Ks of cost. ${percent(made, sales) && `You keep ${percent(made, sales)}.`}</p>
    ${unknown.length > 0 && html`<p
      class="notice">${many(unknown.length, 'job')} not counted, because a line has no cost.</p>`}
    ${
      jobs.length
        ? html`<div class="scroll"><table class="age-table jobs"><thead><tr><th scope="col">Job</th>
          <th scope="col">Sold for</th><th scope="col">Cost</th><th scope="col">Profit</th>
          <th scope="col">Part</th></tr></thead>
      <tbody>${jobs.map(
        (job) => html`<tr key=${job.id}><th scope="row">
          <button class="link"
          onClick=${() => go(job.page, job.id)}>${book.clients[job.client].name}</button>
          <small>${job.no}, ${job.title}</small></th>
        <td>${format(job.sales)}</td><td>${format(job.cost)}</td>
          <td class=${cx(job.sales < job.cost && 'alert')}><b>${format(job.sales - job.cost)}</b></td>
          <td>${percent(job.sales - job.cost, job.sales)}</td></tr>`,
      )}</tbody></table></div>`
        : html`<${Empty} title="No costs yet">
          <p>Type what a line costs you while you write a quotation. It never prints.</p><//>`
    }
  </section>`;
}

const KINDS = Object.keys(SERIES);

// Every number that was given, so nobody has to wonder where number 14 went. Each one opens its paper.
function Numbers() {
  const { book, go } = useOffice();
  const [find, setFind] = useState('');
  const [open, setOpen] = useState(null);
  const wanted = find.trim().toLowerCase();
  const rows = Object.entries(book.numbers)
    .map(([key, row]) => ({ key, series: key.slice(0, -5), year: key.slice(-4), ...row }))
    .sort((a, b) => b.year - a.year || KINDS.indexOf(a.series) - KINDS.indexOf(b.series))
    .map((row) => ({
      ...row,
      papers: row.used
        .map((used) => ({ ...used, ...paperOf(book, row.series, used.id) }))
        .filter((paper) => `${paper.no} ${paper.name}`.toLowerCase().includes(wanted))
        .reverse(),
    }));
  const show = (series, { id }) =>
    ({ quote: () => go('quotes', id), order: () => go('orders', id), invoice: () => go('invoices', id) }[
      series
    ] ?? (() => setOpen({ series, id })))();
  return html`<section class="report">
    <p>Every paper gets the next number when it is finished. A number is never used twice, and a skipped number needs a reason.</p>
    <${Search} label="Number or client" value=${find} onInput=${setFind} />
    ${rows.map(
      (row) =>
        (row.papers.length > 0 || !wanted) &&
        html`<details class="numbers" key=${row.key} open=${Boolean(wanted)}>
      <summary><span>${SERIES[row.series][0]} ${row.year}
        <small>${many(row.used.length, 'paper')}, the last number is ${row.last}${row.gaps.length ? '' : ', none missing'}</small></span></summary>
      ${row.gaps.map((gap) => html`<p class="warn">${gap.from} to ${gap.to} skipped: ${gap.reason}</p>`)}
      <ul class="list">${row.papers.map(
        (paper) => html`<li key=${paper.id}><button class="item" onClick=${() => show(row.series, paper)}>
        <span class="item-main"><b>${paper.no}</b><small>${paper.name}, ${longDate(paper.date)}</small></span>
        <span class="item-side"><${Ks} of=${paper.amount} /></span></button></li>`,
      )}</ul></details>`,
    )}
    ${open?.series === 'receipt' && html`<${ReceiptSheet} id=${open.id} onClose=${() => setOpen(null)} />`}
    ${open && open.series !== 'receipt' && html`<${OtherSheet} ...${open} onClose=${() => setOpen(null)} />`}
  </section>`;
}

const SHELVES = {
  quote: 'quotes',
  order: 'orders',
  change: 'changes',
  invoice: 'invoices',
  credit: 'credits',
  receipt: 'payments',
};

function paperOf(book, series, id) {
  const paper = book[SHELVES[series]].get(id);
  const { date, total, amount } = series === 'quote' ? latest(paper) : paper;
  return { name: book.clients[paper.client].name, date, amount: total ?? amount };
}

// Change orders and credit notes have no page of their own.
function OtherSheet({ series, id, onClose }) {
  const { book } = useOffice();
  const record = book[SHELVES[series]].get(id);
  const paper = series === 'change' ? changePaper(record) : creditPaper(record);
  return html`<${PaperSheet} title=${record.no} paper=${paper} logo=${book.logos[record.from.logo]}
    onClose=${onClose} />`;
}
