import { html } from '../../vendor/preact-htm.js';
import { format } from '../../engine/money.js';
import { shorter } from '../../engine/pages.js';
import { cx } from '../parts.js';
import { Write, WriteNumber } from './write.js';

const money = (amount) => (typeof amount === 'number' ? format(amount) : amount);

export function TableHead({ paper }) {
  return html`<div class="row t-head" role="row">
    ${paper.heads.map((head) => html`<span role="columnheader">${head}</span>`)}</div>`;
}

// edit is null on a finished paper. While writing it has: line, section, active, choose, keys.
function Line({ row, paper, edit, tick }) {
  const live = edit && !String(row.id).startsWith('take-');
  const change = (key) => (value) => edit.line(row.id, { [key]: value });
  const isOff = row.optional && !row.ticked;
  const name = row.text || `Line ${row.n}`;
  if (paper.table !== 'items') {
    return html`<div class="row t-line" role="row">
      <span class="what" role="cell"><b>${row.text}</b>${row.detail && html`<span
        class="detail">${row.detail}</span>`}</span>
      ${row.cells.map((cell) => html`<span role="cell">${money(cell)}</span>`)}
    </div>`;
  }
  return html`<div
    class=${cx('row t-line', isOff && 'not-chosen', live && edit.active === row.id && 'writing')}
    data-n=${row.n} role="row"
      onfocusin=${live ? () => edit.choose(row.id) : null}
        onKeyDown=${live ? (e) => edit.keys(e, row) : null}>
    <span class="what" role="cell">
      ${row.optional && html`<${Tick} row=${row} tick=${tick} />`}
      ${
        live
          ? html`<b><${Write} at=${`${row.id}-text`} value=${row.text} onInput=${change('text')}
            label=${`Name of line ${row.n}`} hint="What do you sell?" /></b>`
          : html`<b>${row.text}</b>`
      }
      ${
        row.detail &&
        html`<span class="detail">${
          live
            ? html`<${Write} at=${`${row.id}-detail`} value=${row.detail} onInput=${change('detail')}
              label=${`${name}, description`} longest="900" lines />`
            : row.detail
        }</span>`
      }
      ${live && edit.active === row.id && edit.helper}
    </span>
    <span class="qty" role="cell">${
      live
        ? html`<${WriteNumber} at=${`${row.id}-qty`} value=${row.qty} onInput=${change('qty')}
          label=${`${name}, quantity`} decimals=${3} most=${1000000} unclear=${null} />
          <${Write} at=${`${row.id}-unit`} value=${row.unit} onInput=${change('unit')} label=${`${name}, unit`}
            hint="unit" longest="16" />`
        : row.qty != null &&
          html`<span>${row.qty.toLocaleString('en')}</span> ${row.unit && html`<span>${row.unit}</span>`}`
    }</span>
    <span role="cell">${
      live
        ? html`<${WriteNumber} at=${`${row.id}-price`} value=${row.price} onInput=${change('price')}
          label=${`${name}, price`} unclear=${null} />`
        : money(row.price)
    }${row.less && html`<small class="less">${row.less}</small>`}</span>
    <span class="amount" role="cell">${money(row.amount)}</span>
  </div>`;
}

function Tick({ row, tick }) {
  const words = row.ticked ? 'Chosen' : 'Option';
  if (!tick) return html`<span class=${cx('tick', row.ticked && 'on')}><i></i>${words}</span>`;
  return html`<label class=${cx('tick live', row.ticked && 'on')}>
    <input type="checkbox" checked=${row.ticked} onChange=${() => tick(row.id)}
      aria-label=${`Client takes ${row.text}`} /><i></i>${words}</label>`;
}

function Section({ row, edit }) {
  return html`<div role="row"><div class="t-section" role="cell" aria-colspan="4">${
    edit
      ? html`<${Write} at=${`${row.id}-title`} value=${row.title}
        onInput=${(title) => edit.section(row.id, { title })} label="Section title" hint="Section title"
        longest="60" />`
      : row.title
  }</div></div>`;
}

const Sum = ({ row }) =>
  html`<div class="t-sum" role="row"><span role="cell" aria-colspan="3">${row.title || 'Together'}</span>
    <span role="cell">${format(row.amount)}</span></div>`;

function Totals({ paper }) {
  const [label, amount] = paper.grand;
  return html`<div class="totals">
    <div class="sums">
      ${paper.totals.map(([name, part]) => html`<p><span>${name}</span><span>${format(part)}</span></p>`)}
      <p class="grand"><span>${label}</span><strong>${format(amount)}<small> Ks</small></strong></p>
      ${paper.asides.map(([name, part]) => html`<p class="aside"><span>${name}</span>
        <span>${format(part)}</span></p>`)}
    </div>
    <p class="in-words">${paper.words}</p>
  </div>`;
}

function Sign({ names }) {
  return html`<div class="sign">${names.map(
    (name, i) =>
      (name || !i) &&
      html`
    <p><i></i><span>${name ? `For ${name}` : ''}</span><span class="when">Name and date</span></p>`,
  )}</div>`;
}

const ROWS = { section: Section, line: Line, sum: Sum };

// Cuts a paper into blocks. "glue" keeps a block together with the next one.
export function blocksOf(paper, { edit, tick, skipPay } = {}) {
  const body = paper.body.map((row, i) => {
    const Row = ROWS[row.row];
    const next = paper.body[i + 1];
    return {
      key: row.id,
      row: true,
      glue: row.row === 'section' || !next || next.row === 'sum',
      node: html`<${Row} row=${row} paper=${paper} edit=${edit} tick=${tick} />`,
    };
  });
  const notes = paper.notes
    .filter((note) => !(note.pay && skipPay))
    .flatMap((note) =>
      paragraphsOf(note).map((text, i) => ({
        key: `${note.title}-${i}`,
        node: html`<div
          class=${cx('note', note.pay && 'how-to-pay', i && 'more')}>${!i && html`<h3>
          ${note.title}</h3>`}<p>${text}</p></div>`,
      })),
    );
  const sign = paper.sign ? [{ key: 'sign', node: html`<${Sign} names=${paper.sign} />` }] : [];
  // A page with only two signatures looks like a mistake, so the last note goes with them.
  if (sign.length && notes.length) notes.at(-1).glue = true;
  const totals = { key: 'totals', node: html`<${Totals} paper=${paper} />` };
  if (sign.length && !notes.length) totals.glue = true;
  return [...body, totals, ...notes, ...sign];
}

// "How to pay" stays in one piece. Long terms may continue on the next page.
const paragraphsOf = (note) =>
  note.pay ? [note.text] : note.text.split(/\n+/).filter(Boolean).flatMap((text) => shorter(text));
