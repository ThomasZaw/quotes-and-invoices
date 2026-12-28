import { addDays, isDate, monthOf } from './dates.js';
import { LIMIT } from './money.js';
import { DESIGNS, TERMS } from './rules/setup.js';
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

export const nextVersion = (quote, settings, today) =>
  newDraft('quote', settings, today, {
    ...contentOf(latest(quote)),
    quote: quote.id,
    no: quote.no,
    after: quote.versions.length,
  });
export const copyOf = (paper, kind, settings, today) =>
  newDraft(kind, settings, today, contentOf(paper));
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

const text = (value) => (typeof value === 'string' ? value : '');
// null means that something unclear was typed. It stays null, so the paper cannot be finished with a 0.
const amount = (value) =>
  value === null || (Number.isSafeInteger(value) && value >= 0 && value <= LIMIT) ? value : 0;
const offFrom = (off) =>
  off && (off.value === null || Number.isFinite(off.value))
    ? { kind: off.kind === 'percent' ? 'percent' : 'amount', value: off.value }
    : null;

function readLine(raw) {
  const line = raw ?? {};
  return {
    ...newLine(),
    id: line.id ?? id(),
    text: text(line.text),
    detail: text(line.detail),
    qty: Number.isFinite(line.qty) && line.qty >= 0 ? line.qty : 1,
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
    date: isDate(raw.date) ? raw.date : today,
    until: isDate(raw.until) ? raw.until : base.until,
    off: offFrom(raw.off),
    rate: raw.rate === null || Number.isFinite(raw.rate) ? raw.rate : 0,
    design: DESIGNS.includes(raw.design) ? raw.design : base.design,
    colour: text(raw.colour) || base.colour,
    terms: TERMS[raw.terms] ? Number(raw.terms) : base.terms,
    day: Number.isInteger(raw.day) ? raw.day : 1,
    from: text(raw.from) || base.from,
    takes: (Array.isArray(raw.takes) ? raw.takes : []).filter(
      (take) => known.has(take?.line) && Number.isFinite(take.qty),
    ),
    sections: sections.map((s) => ({
      id: s?.id ?? id(),
      title: text(s?.title),
      isNew: Boolean(s?.isNew),
      lines: (Array.isArray(s?.lines) ? s.lines : []).map(readLine),
    })),
  };
}
