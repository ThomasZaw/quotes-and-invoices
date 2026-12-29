import { html, useEffect, useState } from '../vendor/preact-htm.js';
import { daysBetween, longDate, shortDate } from '../engine/dates.js';
import { copyOf, draftTotal, newDraft, nextVersion, readDraft } from '../engine/drafts.js';
import { pricePaper } from '../engine/money.js';
import { quotePaper } from '../engine/paper.js';
import * as rules from '../engine/rules/index.js';
import { latest, quoteStatus } from '../engine/state.js';
import { Split } from './list.js';
import {
  DateField,
  Empty,
  Icon,
  Ks,
  Main,
  many,
  Pick,
  Rolling,
  Sheet,
  Switch,
  Text,
} from './parts.js';
import { Pages, PrintButton } from './paper/pages.js';
import { explain, problemWith, useForm, useOffice } from './store.js';

const REASONS = [
  'Too expensive',
  'Another company',
  'They do it later',
  'No answer',
  'Something else',
];

let isOpening = false;
export function useStart() {
  const { log, book, today, go, say } = useOffice();
  // Two fast taps on New make one draft.
  const open = async (draft) => {
    if (isOpening) return;
    isOpening = true;
    try {
      await log.addDraft(draft);
      go('draft', draft.id);
    } catch (error) {
      say(explain(error), 'bad');
    } finally {
      setTimeout(() => (isOpening = false), 500);
    }
  };
  return {
    open,
    start: (kind, more) => open(newDraft(kind, book.settings, today, more)),
  };
}

export const draftItems = (office, kinds) =>
  office.drafts
    .map((raw) => readDraft(office.book, raw, office.today))
    .filter((draft) => draft && kinds.includes(draft.kind))
    .sort((a, b) => b.at - a.at)
    .map((draft) => {
      const name = office.book.clients[draft.client]?.name ?? 'No client yet';
      return {
        key: draft.id,
        isDraft: true,
        name,
        line: draft.title || 'No title yet',
        amount: draftTotal(office.book, draft),
        note: draft.quote
          ? `Version ${draft.after + 1}, draft`
          : draft.kind === 'change'
            ? 'Change, draft'
            : 'Draft',
        tone: 'pencil',
        words: `${name} ${draft.title} draft`,
        open: () => office.go('draft', draft.id),
      };
    });

function noteOf(quote, today) {
  const status = quoteStatus(quote, today);
  const left = daysBetween(today, latest(quote).until);
  if (status === 'sent')
    return [left ? `${many(left, 'day')} left` : 'Last day', left < 4 ? 'warn' : ''];
  return {
    expired: ['Time is over', 'warn'],
    accepted: ['Yes', 'good'],
    declined: ['No', 'quiet'],
  }[status];
}

export function Quotes({ id }) {
  const office = useOffice();
  const { book, today, go } = office;
  const { start } = useStart();
  const quote = book.quotes.get(id);
  const [filter, setFilter] = useState(() =>
    quote?.status === 'accepted' ? 'yes' : quote?.status === 'declined' ? 'no' : 'open',
  );

  const all = [...book.quotes.values()].reverse();
  const groups = {
    open: all.filter((q) => q.status === 'sent'),
    yes: all.filter((q) => q.status === 'accepted'),
    no: all.filter((q) => q.status === 'declined'),
  };
  const drafts = draftItems(office, ['quote']);
  const items = groups[filter].map((q) => {
    const paper = latest(q);
    const [note, tone] = noteOf(q, today);
    return {
      key: q.id,
      name: paper.to.name,
      line: `${q.no}, ${paper.title || 'no title'}`,
      // The client may have taken some options too, so a yes shows the order.
      amount: q.status === 'accepted' ? book.orders.get(q.order).first : paper.total,
      note,
      tone,
      words: `${paper.to.name} ${q.no} ${paper.title}`,
      open: () => go('quotes', q.id),
    };
  });
  const isOpen = filter === 'open';
  return html`<${Split} page="quotes" title="Quotations" id=${id} filter=${filter} setFilter=${setFilter}
    filters=${[
      ['open', 'Waiting', groups.open.length],
      ['yes', 'Yes', groups.yes.length],
      ['no', 'No', groups.no.length],
    ]}
    items=${isOpen ? [...drafts, ...items] : items}
    tools=${html`<button class="main small" onClick=${() => start('quote')}>
      <${Icon} name="plus" />New</button>`}
    empty=${html`<${Empty}
      title=${isOpen ? 'Nothing is waiting' : 'Nothing here yet'}>${isOpen && html`<p>
      Write a quotation and it stays here until the client answers.</p>`}<//>`}>
    ${quote && html`<${QuoteView} key=${quote.id} quote=${quote} />`}
  <//>`;
}

function QuoteView({ quote }) {
  const { book, today, go } = useOffice();
  const { open } = useStart();
  const newest = latest(quote);
  const [version, setVersion] = useState(newest.version);
  const [ticked, setTicked] = useState([]);
  const [sheet, setSheet] = useState(null);
  useEffect(() => {
    setVersion(newest.version);
    setTicked([]);
  }, [newest.version]);

  const record = quote.versions[version - 1] ?? newest;
  const isNewest = record === newest;
  const isWaiting = quote.status === 'sent' && isNewest;
  const chosen = quote.status === 'accepted' && isNewest ? quote.ticked : ticked;
  const tick = (line) =>
    setTicked((old) => (old.includes(line) ? old.filter((l) => l !== line) : [...old, line]));
  const status = quoteStatus(quote, today);
  const hasOptions = record.sections.some((s) => s.lines.some((line) => line.optional));
  const words = {
    sent: `Waiting. The price is good until ${longDate(newest.until)}.`,
    expired: `The price ended on ${longDate(newest.until)}.`,
    accepted: `The client said yes on ${longDate(quote.closedOn ?? newest.date)}.`,
    declined: `The client said no on ${longDate(quote.closedOn ?? newest.date)}. ${quote.reason}.`,
  };

  return html`<div class="view">
    <header class="view-top">
      <button class="round only-phone" onClick=${() => go('quotes')} aria-label="Back to the list">
        <${Icon} name="back" /></button>
      <h2>${quote.no}</h2>
      <${PrintButton} />
    </header>
    <aside class="view-side">
      <p class="figure"><${Rolling} of=${pricePaper(record, chosen).total} /></p>
      <p>${words[status]}</p>
      ${isWaiting && hasOptions && html`<p
        class="hint">Tick the options on the paper together with your client. The total follows.</p>`}
      <div class="actions">
        ${isWaiting && html`<button class="main" onClick=${() => setSheet('yes')}>Client said yes</button>`}
        ${quote.status === 'accepted' && html`<button class="main"
          onClick=${() => go('orders', quote.order)}>Open the order</button>`}
        ${quote.status !== 'accepted' && html`<button class="second"
          onClick=${() => open(nextVersion(quote, book.settings, today))}>
          ${quote.status === 'declined' ? 'Make a new offer' : 'Change it'}</button>`}
        ${isWaiting && html`<button class="second" onClick=${() => setSheet('no')}>Client said no</button>`}
        <button class="text"
          onClick=${() => open(copyOf(record, 'quote', book.settings, today))}>
          Copy for another client</button>
      </div>
      ${
        quote.versions.length > 1 &&
        html`<div class="versions"><h3>Versions</h3>
        ${[...quote.versions].reverse().map(
          (v) => html`<button key=${v.version} aria-pressed=${v === record}
            onClick=${() => setVersion(v.version)}>
          <span>Version ${v.version}<small>${shortDate(v.date)}</small></span>
            <${Ks} of=${v.total} /></button>`,
        )}</div>`
      }
    </aside>
    <div class="view-paper" key=${record.version}>
      <${Pages} paper=${quotePaper(record, chosen)} logo=${book.logos[record.from.logo]}
      tick=${isWaiting ? tick : null} /></div>
    ${sheet === 'yes' && html`<${YesSheet} quote=${quote} ticked=${ticked}
      onClose=${() => setSheet(null)} />`}
    ${sheet === 'no' && html`<${NoSheet} quote=${quote} onClose=${() => setSheet(null)} />`}
  </div>`;
}

function YesSheet({ quote, ticked, onClose }) {
  const { book, today, go, say } = useOffice();
  const { send, busy } = useForm(rules.accept);
  // The version the client saw. If another window makes a new one, this form must not say yes to it.
  const [paper] = useState(latest(quote));
  const [chosen, setChosen] = useState(ticked);
  const [date, setDate] = useState(today);
  const [late, setLate] = useState(false);
  const options = paper.sections.flatMap((s) => s.lines).filter((line) => line.optional);
  const isLate = quoteStatus(quote, date) === 'expired';
  const input = { quote: quote.id, version: paper.version, ticked: chosen, date, late };
  const save = async () => {
    const order = await send(input);
    if (!order) return;
    say('Now it is an order');
    go('orders', order);
  };
  return html`<${Sheet} title=${`${paper.to.name} said yes`} onClose=${onClose}>
    <p class="figure"><${Rolling} of=${pricePaper(paper, chosen).total} /></p>
    ${
      options.length > 0 &&
      html`<div class="switches"><h3>Which options do they take?</h3>${options.map(
        (line) => html`
      <${Switch} key=${line.id} label=${line.text} on=${chosen.includes(line.id)}
        onChange=${(on) => setChosen(on ? [...chosen, line.id] : chosen.filter((l) => l !== line.id))} />`,
      )}</div>`
    }
    <${DateField} label="They said yes on" value=${date} max=${today} onInput=${setDate} />
    ${isLate && html`<${Switch} label=${`The price ended on ${longDate(paper.until)}. Keep it anyway`}
      on=${late} onChange=${setLate} />`}
    <${Main} missing=${busy ? '' : problemWith(rules.accept, book, input)} busy=${busy}
      onClick=${save}>Make the order<//>
  <//>`;
}

function NoSheet({ quote, onClose }) {
  const { book, today, say } = useOffice();
  const { send, busy } = useForm(rules.decline);
  const [version] = useState(latest(quote).version);
  const [reason, setReason] = useState('');
  const [own, setOwn] = useState('');
  const why = reason === 'Something else' ? own : reason;
  const input = { quote: quote.id, version, reason: why, date: today };
  const save = async () => {
    if (!(await send(input))) return;
    say('Closed. You can make a new offer any time');
    onClose();
  };
  return html`<${Sheet} title="What did they say?" onClose=${onClose}>
    <${Pick} label="Reason" value=${reason} onPick=${setReason}
      options=${REASONS.map((text) => [text, text])} />
    ${reason === 'Something else' && html`<${Text} label="Reason" value=${own}
      onInput=${setOwn} autofocus maxlength="160" />`}
    <${Main} missing=${busy ? '' : problemWith(rules.decline, book, input)}
      busy=${busy} onClick=${save}>Close this quotation<//>
  <//>`;
}
