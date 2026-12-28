import { html, useState } from '../vendor/preact-htm.js';
import { addMonths, longDate, monthOf } from '../engine/dates.js';
import { format } from '../engine/money.js';
import { SERIES } from '../engine/numbers.js';
import { ageing, expected, profit, wonAndLost } from '../engine/reports.js';
import { latest } from '../engine/state.js';
import { AgeBar, AgeTable } from './age.js';
import { useWide } from './editor.js';
import { cx, Empty, Ks, many, Pick, Rolling, Select } from './parts.js';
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
  const month = monthOf(today);
  const [from, setFrom] = useState(`${addMonths(month, -5)}-01`);
  const options = [
    [`${month}-01`, 'This month'],
    [`${addMonths(month, -2)}-01`, '3 months'],
    [`${addMonths(month, -5)}-01`, '6 months'],
    [`${addMonths(month, -11)}-01`, '12 months'],
  ];
  return {
    from,
    to: today,
    picker: html`<${Pick} small label="Time" value=${from} onPick=${setFrom} options=${options} />`,
  };
}

function Owed() {
  const { book, today, go } = useOffice();
  const age = ageing(book, today);
  const isWide = useWide('(min-width: 761px)');
  const nameOf = (id) => book.clients[id].name;
  const open = (id) => go('clients', id);
  if (!age.total) return html`<${Empty} title="Nobody owes you anything" />`;
  return html`<section class="report">
    <p class="figure"><${Rolling} of=${age.total} /></p>
    <p class="quiet">
      ${format(age.late)} Ks is late.${age.credit > 0 ? ` You hold ${format(age.credit)} Ks of credit for clients.` : ''}</p>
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
    }
  </section>`;
}

function Expected() {
  const { book, today } = useOffice();
  const plan = expected(book, today);
  const soon = plan.weeks.reduce((total, week) => total + week.open + week.monthly, 0);
  return html`<section class="report">
    <p class="figure"><${Rolling} of=${soon} /></p>
    <p class="quiet">
      Due in the next eight weeks, if everybody pays on the last day. The lighter part is monthly invoices that are not made yet.</p>
    <${Weeks} plan=${plan} />
    <dl class="facts-row">
      <div><dt>Late, not counted above</dt><dd><${Ks} of=${plan.late} /></dd></div>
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
      <ul class="plain-list">${lost.list.map((q) => html`<li key=${q.id}><span>
        <button class="link" onClick=${() => go('quotes', q.id)}>${latest(q).to.name}</button>
        <small>${q.no}, ${longDate(q.closedOn)}</small></span><${Ks} of=${latest(q).total} /></li>`)}</ul>`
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

// Every number that was given, so nobody has to wonder where number 14 went.
function Numbers() {
  const { book } = useOffice();
  const rows = Object.entries(book.numbers).map(([key, row]) => ({
    key,
    name: SERIES[key.slice(0, -5)][0],
    year: key.slice(-4),
    ...row,
  }));
  return html`<section class="report">
    <p>Every paper gets the next number when it is sent. A number is never used twice, and a skipped number needs a reason.</p>
    <ul class="plain-list">${rows.map(
      (row) => html`<li key=${row.key}><span>${row.name} ${row.year}
      <small>${row.used[0]?.no} to ${row.used.at(-1)?.no}, ${many(row.used.length, 'paper')}${row.gaps.length ? '' : ', none missing'}</small>
      ${row.gaps.map((gap) => html`<small
        class="warn">${gap.from} to ${gap.to} skipped: ${gap.reason}</small>`)}</span>
        <b>${row.last}</b></li>`,
    )}</ul>
  </section>`;
}
