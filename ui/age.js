import { html } from '../vendor/preact-htm.js';
import { format } from '../engine/money.js';
import { LATE } from '../engine/reports.js';
import { cx, Ks } from './parts.js';

// The same five groups in three ways: a bar, columns, and a table with every client.

export function AgeBar({ groups, total }) {
  return html`<div class="age-bar">
    <div class="bar">${groups.map((amount, i) => amount > 0 && html`<i key=${i} class=${`late-${i}`}
      style=${`flex-grow:${amount / total}`}></i>`)}</div>
    <dl>${groups.map((amount, i) => html`<div class=${`late-${i}`} key=${i}><dt>${LATE[i]}</dt>
      <dd>${format(amount)}</dd></div>`)}</dl>
  </div>`;
}

export function AgeColumns({ groups }) {
  const most = Math.max(...groups, 1);
  return html`<div class="age-columns">${groups.map(
    (amount, i) => html`<div key=${i} class=${`late-${i}`}>
    <b>${format(amount)}</b><i
      style=${`height:${Math.max(amount ? 2 : 0, (amount / most) * 100)}%`}></i>
      <span>${LATE[i]}</span></div>`,
  )}</div>`;
}

export function AgeTable({ rows, groups, total, nameOf, open }) {
  return html`<div class="scroll"><table class="age-table">
    <thead><tr><th scope="col">Client</th>${LATE.map((name) => html`<th scope="col">${name}</th>`)}
      <th scope="col">Together</th></tr></thead>
    <tbody>${rows.map(
      (row) => html`<tr key=${row.client}><th scope="row">
        <button class="link" onClick=${() => open(row.client)}>${nameOf(row.client)}</button></th>
      ${row.groups.map((amount, i) => html`<td
        class=${cx(amount && `late-${i}`)}>${amount ? format(amount) : ''}</td>`)}<td>
        <b>${format(row.total)}</b></td></tr>`,
    )}</tbody>
    <tfoot><tr><th scope="row">All</th>${groups.map((amount) => html`<td>${format(amount)}</td>`)}<td>
      <b><${Ks} of=${total} /></b></td></tr></tfoot>
  </table></div>`;
}
