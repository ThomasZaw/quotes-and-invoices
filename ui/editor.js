import {
  html,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from '../vendor/preact-htm.js';
import { ClientPicker } from './clientpick.js';
import { linesOf, ruleOf, useDraft, useDraftPaper } from './draft.js';
import { Inspector } from './inspector.js';
import { cx, Icon, isCalm, Main, Pick } from './parts.js';
import { Pages, printPaper } from './paper/pages.js';
import { PhoneForm } from './phoneform.js';
import { Suggest } from './suggest.js';
import { explain, problemWith, useOffice } from './store.js';

const KINDS = {
  quote: ['quotes', 'Make the quotation', 'It is ready. Print it or save it as PDF, then give it to your client'],
  invoice: ['invoices', 'Make the invoice', 'It is ready. Print it or save it as PDF, then give it to your client'],
  change: ['orders', 'Client agreed, save it', 'Change order saved'],
  repeat: ['invoices', 'Save monthly invoice', 'Saved. It waits for you every month'],
};
const NAMES = {
  quote: 'New quotation',
  invoice: 'New invoice',
  change: 'Change order',
  repeat: 'Monthly invoice',
};
const SAVING = { saved: 'Draft, saved', saving: 'Saving', failed: 'Not saved yet. Trying again' };

export function useWide(query = '(min-width: 1000px)') {
  const [wide, setWide] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    // A sheet of paper is narrow too. Printing must not change what is on the screen.
    const change = () => matchMedia('print').matches || setWide(list.matches);
    list.addEventListener('change', change);
    return () => list.removeEventListener('change', change);
  }, []);
  return wide;
}

export function Editor({ id }) {
  const { book, log, go, act, say } = useOffice();
  const { draft, change, state, saveNow, finished, isGone } = useDraft(id);
  const paper = useDraftPaper(draft);
  const wide = useWide();
  const [active, setActive] = useState(null);
  const [picking, setPicking] = useState(false);
  const [side, setSide] = useState('write');
  const leaving = useRef(false);
  const place = useRef();
  const lines = useMemo(() => linesOf(change), []);
  const focusOn = useFocus(place);

  // The paper was finished or thrown away in another tab.
  useEffect(() => {
    if (!isGone || leaving.current) return;
    go(draft && book.seen.has(id) ? KINDS[draft.kind][0] : 'quotes');
  }, [isGone]);

  if (!draft)
    return html`<div class="page"><p>This draft is gone.</p>
      <button class="second" onClick=${() => go('quotes')}>Back to quotations</button></div>`;

  const [page, makeText, doneText] = KINDS[draft.kind];
  const missing = leaving.current ? '' : problemWith(ruleOf(draft), book, draft);

  const leave = () => go(page, draft.kind === 'repeat' ? 'monthly' : '');

  async function make() {
    if (leaving.current) return;
    leaving.current = true;
    // What the client agreed to is the total on this screen, not one that another window made since.
    const agreed = paper.before;
    const last = await finished();
    const still = ({ orders }) =>
      last.order && orders.get(last.order).total !== agreed
        ? 'The order changed in another window. Look at the new total first.'
        : '';
    const saved = await act(ruleOf(last), last, last.id, { draft: last, still });
    if (!saved) {
      leaving.current = false;
      return;
    }
    await flyTo(place.current?.querySelector('.pages'), page);
    say(doneText);
    go(
      page,
      draft.kind === 'change'
        ? draft.order
        : draft.kind === 'repeat'
          ? 'monthly'
          : book.quotes.has(draft.quote)
            ? draft.quote
            : saved,
    );
  }

  async function throwAway(at) {
    leaving.current = true;
    try {
      await log.dropDraft(draft.id, at);
    } catch (error) {
      leaving.current = false;
      return say(explain(error), 'bad');
    }
    say('Draft deleted');
    leave();
  }

  // A new version and a running monthly invoice stay with their client.
  const owner = (book.quotes.get(draft.quote) ?? book.repeats[draft.repeat])?.client;
  const isFixed = draft.kind === 'change' || draft.client === owner;
  const pickClient = isFixed ? null : () => setPicking(true);

  const add = (after) => {
    const line = lines.add(after);
    setActive(line);
    focusOn(`${line}-text`);
  };

  // Enter goes on to the next line, like in a table. Shift and Enter opens the description.
  function keys(event, row) {
    if (event.key !== 'Enter' || event.isComposing) return;
    const field = event.target.dataset.at;
    // Enter on a suggestion or on the option box belongs to that button.
    if (!field) return;
    if (field.endsWith('-detail')) return;
    event.preventDefault();
    if (event.shiftKey) return focusOn('describe');
    if (field.endsWith('-text') && row.text) return focusOn(`${row.id}-qty`);
    add(row.id);
  }

  const fill = (line, past) => {
    const { text, detail, unit, price, cost } = past;
    lines.set(line, { text, detail, unit, price, cost });
    focusOn(`${line}-qty`);
  };
  const tools = {
    draft,
    change,
    lines,
    active,
    setActive,
    add,
    focusOn,
    pickClient,
    throwAway,
    finished,
    fill,
    paper,
  };
  const edit = {
    active,
    choose: setActive,
    keys,
    line: lines.set,
    section: lines.setSection,
    paper: change,
    pickClient,
    helper: html`<${Suggest} line=${draft.sections.flatMap((s) => s.lines).find((l) => l.id === active)}
      fill=${fill} />`,
  };
  const sheets = html`${
    picking &&
    html`<${ClientPicker} onClose=${() => setPicking(false)} onPick=${(client) => {
      change(withTerms(book, draft, client));
      setPicking(false);
    }} />`
  }`;
  // On a phone the paper is behind the form, so it comes to the front before it prints.
  const printDraft = () => {
    setSide('paper');
    setTimeout(printPaper, 300);
  };
  const top = html`<header class="desk-top">
    <button class="round" onClick=${leave} aria-label="Back"><${Icon} name="back" /></button>
    <h1>${draft.quote ? `${draft.no}, version ${draft.after + 1}` : NAMES[draft.kind]}</h1>
    <p class=${cx('saved', state === 'failed' ? 'alert' : 'quiet')} role=${state === 'failed' ? 'alert' : null}>${SAVING[state]}
      ${state === 'failed' && html`<button class="link" onClick=${saveNow}>Try now</button>`}</p>
    ${
      !wide &&
      html`<${Pick} small label="Show" value=${side} onPick=${setSide} options=${[
        ['write', 'Write'],
        ['paper', 'Paper'],
      ]} />`
    }
    <button class="round" onClick=${wide ? printPaper : printDraft} aria-label="Print">
      <${Icon} name="print" /></button>
  </header>`;
  const finish = html`<div class="finish"><${Main} missing=${missing} onClick=${make}>${makeText}<//></div>`;

  if (!wide) {
    return html`<div class="desk phone" ref=${place}>${top}
      ${side === 'write' ? html`<${PhoneForm} ...${tools} />` : html`<div class="desk-paper">
        <${Pages} paper=${paper} logo=${book.logos[book.settings.logo]} /></div>`}
      ${finish}${sheets}</div>`;
  }
  return html`<div class="desk" ref=${place}>
    ${top}
    <div class="desk-paper"><${Pages} paper=${paper} logo=${book.logos[book.settings.logo]}
      edit=${edit} /></div>
    <aside class="desk-side"><${Inspector} ...${tools} />${finish}</aside>
    ${sheets}
  </div>`;
}

const withTerms = (book, draft, client) => ({
  client,
  terms: draft.kind === 'quote' ? draft.terms : book.clients[client].terms,
});

// A new line is not on the screen yet when I ask for the cursor, so I wait for the next drawing.
function useFocus(place) {
  const [wanted, setWanted] = useState(null);
  useLayoutEffect(() => {
    if (!wanted) return;
    const field = place.current?.querySelector(`:not(.measure *)[data-at="${CSS.escape(wanted)}"]`);
    if (!field) return;
    field.focus();
    field.select?.();
    setWanted(null);
  });
  return setWanted;
}

// The finished paper travels to the place where it can be found again.
async function flyTo(paper, page) {
  const target = document.querySelector(`.menu [data-page=${page}]`);
  if (!paper || !target || isCalm()) return;
  const from = paper.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const x = to.left + to.width / 2 - from.left;
  const y = to.top + to.height / 2 - from.top;
  const scale = new DOMMatrix(getComputedStyle(paper).transform).a;
  const move = paper.animate(
    [
      { transform: `scale(${scale})` },
      { transform: `translate(${x}px, ${y}px) scale(${scale * 0.04})`, opacity: 0.2 },
    ],
    { duration: 380, easing: 'cubic-bezier(.5, 0, .3, 1)', fill: 'forwards' },
  );
  await move.finished;
}
