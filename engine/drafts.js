import { addDays, daysBetween, isDate, monthOf } from './dates.js';
import { isMoney, isPercent, isQuantity, pricePaper } from './money.js';
import { priceChange } from './rules/quotes.js';
import { DESIGNS, isColour, TERMS } from './rules/setup.js';
import { latest } from './state.js';

// A draft is pencil: it can change as often as you like. A finished paper is ink.
// The id of the draft becomes the id of the record, so finishing twice still makes one paper.

const id = () => crypto.randomUUID();
export const newLine = () => ({
  id: id(),
  text: '',
  detail: '',
  qty: 1,
  unit: '',
  price: 0,
  off: null,
  cost: null,
  optional: false,
});
export const newSection = (title = '') => ({ id: id(), title, lines: [newLine()] });

export function newDraft(kind, settings, today, more = {}) {
  return {
    id: id(),
    kind,
    client: null,
    title: '',
    date: today,
    until: addDays(today, settings.validDays),
    terms: settings.terms,
    sections: [newSection()],
    off: null,
    rate: settings.rate,
    notes: kind === 'quote' ? settings.quoteNote : kind === 'change' ? '' : settings.invoiceNote,
    design: settings.design,
    colour: settings.colour,
    takes: [],
    day: 1,
    from: monthOf(today),
    ...more,
  };
}

const copySections = (sections) =>
  sections.map((s) => ({ ...s, id: id(), lines: s.lines.map((line) => ({ ...line, id: id() })) }));

const contentOf = ({ client, title, sections, off, rate, notes, design, colour }) => ({
  client,
  title,
  off,
  rate,
  notes,
  design,
  colour,
  sections: copySections(sections),
});

// A new version is never older than the one before it, also when that one starts next week.
export function nextVersion(quote, settings, today) {
  const { date } = latest(quote);
  return newDraft('quote', settings, date > today ? date : today, {
    ...contentOf(latest(quote)),
    quote: quote.id,
    no: quote.no,
    after: quote.versions.length,
  });
}
// A quotation is copied for another client, so nobody's name stays on it.
export const copyOf = (paper, kind, settings, today) =>
  newDraft(kind, settings, today, {
    ...contentOf(paper),
    ...(kind === 'quote' ? { client: null } : { terms: paper.terms }),
  });
export const changeOf = (order, settings, today) =>
  newDraft('change', settings, today, {
    order: order.id,
    client: order.client,
    title: order.title,
    rate: order.rate,
    sections: [],
  });
export const repeatOf = (plan, settings, today) =>
  newDraft('repeat', settings, today, {
    ...contentOf(plan),
    repeat: plan.id,
    terms: plan.terms,
    day: plan.day,
    from: plan.from,
    after: plan.version,
  });

// Changes for a draft. They work on the newest draft in the drawer, not on what one screen shows,
// so two windows can take out two different lines and both stay.
export const takeOut =
  (line, qty) =>
  ({ takes }) => ({
    takes: [...takes.filter((take) => take.line !== line), ...(qty === 0 ? [] : [{ line, qty }])],
  });
// A new date moves the last day too, so the price stays open for the same number of days.
// A date field is empty for a moment while somebody types, so the draft remembers that number.
export const moveTo = (date) => (draft) => {
  const isWhole = isDate(draft.date) && isDate(draft.until);
  const days = isWhole ? Math.max(0, daysBetween(draft.date, draft.until)) : draft.days;
  if (!date) return { date, days };
  return isDate(draft.until) && days !== undefined ? { date, until: addDays(date, days) } : { date };
};
// A last day that somebody chose is the last day, whatever the number was before.
export const lastDay = (until) => ({ until, days: undefined });

export const leftOf = (line) => Math.round((line.qty - line.taken) * 1000) / 1000;

// What a change draft does to its order now. Another window may have taken some of these lines out already.
export function draftChange(book, draft) {
  const order = book.orders.get(draft.order);
  const takes = draft.takes.map((take) => {
    const line = order.lines.find((l) => l.id === take.line);
    return { ...take, qty: Math.max(0, Math.min(take.qty, leftOf(line))) };
  });
  return priceChange(order, { ...draft, takes });
}
export const draftTotal = (book, draft) =>
  (draft.kind === 'change' ? draftChange(book, draft) : pricePaper(draft)).total;

const text = (value) => (typeof value === 'string' ? value : '');
// null means that something unclear was typed. It stays null, so the paper cannot be finished with
// another number. An empty date stays empty for the same reason.
const amount = (value) => (value === null || isMoney(value) ? value : 0);
const percent = (value) => (value === undefined ? 0 : isPercent(value) ? value : null);
const dateFrom = (value, other) => (value === '' || isDate(value) ? value : other);
function offFrom(off) {
  if (off?.value === undefined) return null;
  const kind = off.kind === 'percent' ? 'percent' : 'amount';
  const isRight = kind === 'percent' ? isPercent : isMoney;
  return { kind, value: isRight(off.value) ? off.value : null };
}

function readLine(raw) {
  const line = raw ?? {};
  return {
    ...newLine(),
    id: line.id ?? id(),
    text: text(line.text),
    detail: text(line.detail),
    qty: line.qty === null || line.qty === 0 || isQuantity(line.qty) ? line.qty : 1,
    unit: text(line.unit),
    price: amount(line.price),
    off: offFrom(line.off),
    cost: line.cost == null ? null : amount(line.cost),
    optional: Boolean(line.optional),
  };
}

// A draft can be months old, or come from a broken backup. I check it every time before a screen uses it.
export function readDraft(book, raw, today) {
  if (!raw?.id || !['quote', 'invoice', 'change', 'repeat'].includes(raw.kind)) return null;
  if (raw.quote && !book.quotes.has(raw.quote)) return null;
  if (raw.order && !book.orders.has(raw.order)) return null;
  if (raw.kind === 'change' && !raw.order) return null;
  if (raw.repeat && !book.repeats[raw.repeat]) return null;
  const sections = Array.isArray(raw.sections) ? raw.sections : [];
  const order = book.orders.get(raw.order);
  const known = new Set(order?.lines.map((line) => line.id));
  const base = newDraft(raw.kind, book.settings, today);
  return {
    ...base,
    ...raw,
    client: book.clients[raw.client] ? raw.client : null,
    title: text(raw.title),
    notes: text(raw.notes),
    date: dateFrom(raw.date, today),
    until: dateFrom(raw.until, base.until),
    days: Number.isInteger(raw.days) && raw.days >= 0 && raw.days <= 99999 ? raw.days : undefined,
    off: offFrom(raw.off),
    rate: percent(raw.rate),
    design: DESIGNS.includes(raw.design) ? raw.design : base.design,
    colour: isColour(raw.colour) ? raw.colour : base.colour,
    terms: TERMS[raw.terms] ? Number(raw.terms) : base.terms,
    day: Number.isInteger(raw.day) ? raw.day : 1,
    from: typeof raw.from === 'string' ? raw.from : base.from,
    takes: (Array.isArray(raw.takes) ? raw.takes : []).filter(
      (take) => known.has(take?.line) && (take.qty === null || isQuantity(take.qty)),
    ),
    sections: sections.map((s) => ({
      id: s?.id ?? id(),
      title: text(s?.title),
      isNew: Boolean(s?.isNew),
      lines: (Array.isArray(s?.lines) ? s.lines : []).map(readLine),
    })),
  };
}
