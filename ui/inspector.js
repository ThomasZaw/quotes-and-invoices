import { html, useState } from '../vendor/preact-htm.js';
import { format } from '../engine/money.js';
import { stopRepeat, TERMS } from '../engine/rules/index.js';
import { lastDay, leftOf, moveTo, takeOut } from '../engine/drafts.js';
import { costOf } from './draft.js';
import {
  DateField,
  Decimal,
  Icon,
  Ks,
  Main,
  Money,
  Pick,
  Rolling,
  Select,
  Sheet,
  Switch,
  Text,
} from './parts.js';
import { COLOURS, DESIGNS } from './paper/designs.js';
import { useOffice } from './store.js';

const DAYS = Object.entries(TERMS).map(([days, text]) => [Number(days), text]);

// A discount is a percent or an amount. The same small form works for one line and for the whole paper.
export function Discount({ label, off, onChange }) {
  const kind = off?.kind ?? 'percent';
  const set = (value) =>
    onChange(value || value === null ? { kind, value } : off && { kind, value: 0 });
  return html`<div class="field"><span>${label}</span><div class="discount">
    ${
      kind === 'percent'
        ? html`<${Decimal} value=${off?.value || ''} onInput=${set} most=${100} unclear=${null}
          aria-label=${`${label} in percent`} />`
        : html`<${Money} value=${off?.value} onInput=${set} unclear=${null} aria-label=${`${label} in kyats`} />`
    }
    <${Pick} small label="Kind of discount" value=${kind}
      onPick=${(next) => onChange({ kind: next, value: 0 })} options=${[
      ['percent', '%'],
      ['amount', 'Ks'],
    ]} />
  </div></div>`;
}

export function LineTools({ draft, line, lines, setActive, add }) {
  const set = (key) => (value) => lines.set(line.id, { [key]: value });
  const [asking, setAsking] = useState(false);
  const drop = () => {
    lines.drop(line.id);
    setActive(null);
  };
  const isEmpty = !line.text && !line.detail && !line.price && line.cost == null;
  return html`
    <${Text} label="Description" data-at="describe" value=${line.detail} onInput=${set('detail')}
      lines="3" maxlength="900" placeholder="What is inside, sizes, colours" />
    <${Discount} label="Discount on this line" off=${line.off} onChange=${set('off')} />
    <${Money} label="What it costs you, each" hint="Never on the paper. For your profit."
      value=${line.cost} showZero unclear=${null} onInput=${(n, isEmpty) =>
      lines.set(line.id, { cost: isEmpty ? null : n })} />
    ${draft.kind === 'quote' && html`<${Switch} label="Option: the client can choose it"
      on=${line.optional} onChange=${set('optional')} />`}
    <div class="line-tools" role="group" aria-label="This line">
      <button class="round" onClick=${() => lines.move(line.id, -1)} aria-label="Move up">
        <${Icon} name="up" /></button>
      <button class="round" onClick=${() => lines.move(line.id, 1)} aria-label="Move down">
        <${Icon} name="down" /></button>
      <button class="round" onClick=${() => lines.copy(line.id)} aria-label="Copy this line">
        <${Icon} name="copy" /></button>
      <button class="round" onClick=${isEmpty ? drop : () => setAsking(true)}
        aria-label="Delete this line"><${Icon} name="trash" /></button>
      <button class="second" onClick=${() => add(line.id)}><${Icon} name="plus" />Line</button>
    </div>
    ${asking && html`<${Sheet} title="Delete this line?" onClose=${() => setAsking(false)}>
      <p><b>${line.text || 'No name yet'}</b>, with its price, description and cost. This cannot be undone.</p>
      <${Main} onClick=${drop}>Delete it<//><//>`}`;
}

export function WhenFields({ draft, change }) {
  const { book, today } = useOffice();
  if (draft.kind === 'repeat') {
    // The first month of a running plan stays. A wrong one can only come from an old draft.
    const isFixed = draft.from === book.repeats[draft.repeat]?.from;
    return html`<div class="two">
        <${Money} label="Day of the month" value=${draft.day} most=${31}
          onInput=${(day) => change({ day })} />
        <${Text} label="First month" type="month" value=${draft.from} disabled=${isFixed}
          onInput=${(from) => change({ from })} />
      </div>
      <p class="hint">Write {month} in a line and it becomes the name of the month.</p>
      <div class="field"><span>Days to pay</span>
        <${Pick} label="Days to pay" value=${draft.terms} onPick=${(terms) => change({ terms })}
        options=${DAYS} /></div>`;
  }
  // Only a quotation may start tomorrow. The others change what a client owes.
  const date = html`<${DateField} label="Date" value=${draft.date}
    max=${draft.kind === 'quote' ? null : today} onInput=${(date) =>
    change(moveTo(date))} />`;
  if (draft.kind === 'quote') {
    return html`<div class="two">${date}<${DateField} label="Valid until" value=${draft.until}
      min=${draft.date} onInput=${(until) => change(lastDay(until))} /></div>`;
  }
  if (draft.kind === 'change') return date;
  return html`${date}<div class="field"><span>Days to pay</span>
    <${Pick} label="Days to pay" value=${draft.terms} onPick=${(terms) => change({ terms })}
      options=${DAYS} /></div>`;
}

export function MoneyFields({ draft, change }) {
  if (draft.kind === 'change') return html`<${Takes} draft=${draft} change=${change} />`;
  return html`<${Discount} label="Discount on everything" off=${draft.off}
    onChange=${(off) => change({ off })} />
    <${Decimal} label="Tax, %" value=${draft.rate}
      onInput=${(rate) => change({ rate })} most=${100} unclear=${null}
      hint=${draft.rate !== 0 ? '' : 'No tax on this paper.'} />`;
}

// Lines of the order that the client no longer wants.
function Takes({ draft, change }) {
  const { book } = useOffice();
  const order = book.orders.get(draft.order);
  const qtyOf = (id) => (draft.takes.find((take) => take.line === id) ?? { qty: 0 }).qty;
  const rest = order.lines.filter((line) => line.taken < line.qty);
  return html`<div class="takes"><h3>Take out of the order</h3>
    ${rest.map(
      (line) => html`<div key=${line.id}><span>${line.text}
        <small>${leftOf(line)} ${line.unit} agreed</small></span>
      <${Decimal} value=${qtyOf(line.id)} decimals=${3} most=${leftOf(line)}
        unclear=${null} onInput=${(qty) => change(takeOut(line.id, qty))} aria-label=${`Take out ${line.text}`} /></div>`,
    )}
  </div>`;
}

export function LookFields({ draft, change }) {
  return html`<${Select} label="Paper" value=${draft.design} onChange=${(design) => change({ design })}
    options=${Object.entries(DESIGNS).map(([id, d]) => [id, d.name])} />
    <${Colours} value=${draft.colour} onPick=${(colour) => change({ colour })} />`;
}

export function Colours({ value, onPick }) {
  return html`<div class="field"><span>Ink</span><div class="inks" role="group" aria-label="Ink colour">
    ${Object.entries(COLOURS).map(([hex, name]) => html`<button type="button" key=${hex}
      style=${`--c:${hex}`} aria-pressed=${hex === value} aria-label=${name} title=${name}
      onClick=${() => onPick(hex)}></button>`)}
  </div></div>`;
}

export function ProfitLine({ draft }) {
  if (draft.kind === 'change') return null;
  const { missing, cost, profit, base, any } = costOf(draft);
  if (!any) return null;
  const percent = base > 0 ? Math.round((profit / base) * 100) : 0;
  return html`<p class="profit-line"><span>Your cost <b>${format(cost)}</b></span>
    <span>${missing ? `${missing} without a cost` : html`Profit <b>
      ${format(profit)}</b>, ${percent}%`}</span></p>`;
}

// Everything beside the paper: first the line somebody is writing, then the whole paper.
export function Inspector(tools) {
  const { draft, change, lines, active, setActive, add, paper } = tools;
  const all = draft.sections.flatMap((s) => s.lines);
  const line = all.find((l) => l.id === active);
  return html`<div class="side-scroll">
    <p class="side-total"><small>${paper.grand[0]}</small><strong>
      <${Rolling} of=${paper.grand[1]} /></strong></p>
    <${ProfitLine} draft=${draft} />
    ${
      line &&
      html`<section class="part this-line" key="line"><header><h2>${line.text || 'New line'}</h2>
        <button class="text" onClick=${() => setActive(null)}>Done</button></header>
      <${LineTools} draft=${draft} line=${line} lines=${lines} setActive=${setActive} add=${add} /></section>`
    }
    ${
      !line &&
      html`<section class="part adds">
      <button class="second" onClick=${() => add()}><${Icon} name="plus" />Line</button>
      <button class="second" onClick=${lines.addSection}><${Icon} name="plus" />Section</button>
    </section>`
    }
    <section class="part"><${WhenFields} draft=${draft} change=${change} /></section>
    <section class="part"><${MoneyFields} draft=${draft} change=${change} /></section>
    <section class="part"><${Text} label=${draft.kind === 'quote' ? 'Terms' : 'Note under the total'}
      value=${draft.notes} onInput=${(notes) => change({ notes })} lines="4" maxlength="3000" /></section>
    <section class="part"><${LookFields} draft=${draft} change=${change} /></section>
    ${
      draft.sections.length > 1 &&
      html`<section class="part"><h3>Sections</h3>${draft.sections.map(
        (s, i) => html`
      <p class="section-row" key=${s.id}><span>${s.title || 'No title yet'}</span>
        ${i > 0 && html`<button class="text"
          onClick=${() => lines.dropSection(s.id)}>Join with the one above</button>`}</p>`,
      )}</section>`
    }
    <${Ending} ...${tools} />
  </div>`;
}

// These two cannot come back, so they ask first and say what goes away. The question is about the draft
// as it is now. If another window writes on it while the question is open, nothing is deleted.
export function Ending({ draft, throwAway, finished, paper }) {
  const { book, today, act } = useOffice();
  const [asking, setAsking] = useState(null);
  const client = book.clients[draft.client]?.name ?? 'No client yet';
  const ask = async (what) => setAsking({ what, at: (await finished()).at });
  const isStop = asking?.what === 'stop';
  const plan = { repeat: draft.repeat, after: draft.after, date: today };
  const yes = async () => {
    if (!isStop || (await act(stopRepeat, plan))) await throwAway(asking.at);
    setAsking(null);
  };
  const isStopped = book.repeats[draft.repeat]?.stopped;
  return html`<div class="ending">
    ${draft.repeat && !isStopped && html`<button class="text danger"
      onClick=${() => ask('stop')}>Stop this monthly invoice</button>`}
    <button class="text danger"
      onClick=${() => ask('delete')}>${draft.repeat ? 'Forget these changes' : 'Delete this draft'}</button>
    ${
      asking &&
      html`<${Sheet} title=${isStop ? 'Stop this monthly invoice?' : 'Delete this draft?'}
      onClose=${() => setAsking(null)}>
      <p><b>${client}</b>, ${draft.title || 'no title yet'}, <${Ks} of=${paper.grand[1]} /></p>
      <p>${
        isStop
          ? 'No new month comes after today. Months that are waiting now stay in the list until you make or skip them.'
          : 'This cannot be undone. Finished papers stay.'
      }</p>
      <${Main} onClick=${yes}>${isStop ? 'Stop it' : 'Delete it'}<//>
    <//>`
    }</div>`;
}
