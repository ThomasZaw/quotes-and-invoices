import { useEffect, useMemo, useRef, useState } from '../vendor/preact-htm.js';
import { newLine, newSection, readDraft } from '../engine/drafts.js';
import { pricePaper } from '../engine/money.js';
import { changePaper, invoicePaper, quotePaper } from '../engine/paper.js';
import * as rules from '../engine/rules/index.js';
import { addDays } from '../engine/dates.js';
import { priceChange } from '../engine/rules/quotes.js';
import { useOffice } from './store.js';

// The draft on the screen. Every change is saved at once, so closing the browser loses nothing.
export function useDraft(id) {
  const { log, book, drafts, today } = useOffice();
  const stored = drafts.find((draft) => draft.id === id);
  const [draft, setDraft] = useState(() => readDraft(book, stored, today));
  const waiting = useRef(null);
  const saving = useRef(false);
  const mine = useRef(stored?.at);

  async function save() {
    if (saving.current) return;
    saving.current = true;
    while (waiting.current) {
      const next = { ...waiting.current, at: Date.now() };
      waiting.current = null;
      mine.current = next.at;
      await log.saveDraft(next);
    }
    saving.current = false;
  }

  const change = (update) =>
    setDraft((old) => {
      const next = { ...old, ...(typeof update === 'function' ? update(old) : update) };
      waiting.current = next;
      save();
      return next;
    });

  // Somebody wrote on this draft in another tab.
  useEffect(() => {
    if (!stored || saving.current || waiting.current || stored.at === mine.current) return;
    mine.current = stored.at;
    setDraft(readDraft(book, stored, today));
  }, [stored?.at]);

  return { draft, change, isGone: !stored };
}

// All the changes a person can make to the lines, for the paper and for the phone.
export function linesOf(change) {
  const each = (work) => change(({ sections }) => ({ sections: work(sections) }));
  const inSection = (id, work) =>
    each((sections) =>
      sections.map((s) =>
        s.lines.some((line) => line.id === id) ? { ...s, lines: work(s.lines) } : s,
      ),
    );
  return {
    set: (id, more) =>
      inSection(id, (lines) => lines.map((line) => (line.id === id ? { ...line, ...more } : line))),
    setSection: (id, more) =>
      each((sections) => sections.map((s) => (s.id === id ? { ...s, ...more } : s))),
    add(after) {
      const line = newLine();
      if (!after) {
        each((sections) => {
          const all = sections.length ? sections : [{ ...newSection(), lines: [] }];
          return all.map((s, i) =>
            i === all.length - 1 ? { ...s, lines: [...s.lines, line] } : s,
          );
        });
      } else inSection(after, (lines) => lines.flatMap((l) => (l.id === after ? [l, line] : [l])));
      return line.id;
    },
    addSection() {
      const section = { ...newSection(), isNew: true };
      // The first title belongs above the lines that are already there.
      each((sections) => {
        const [first, ...rest] = sections;
        if (first && !rest.length && !first.title && !first.isNew)
          return [{ ...first, isNew: true }];
        return [...sections, section];
      });
    },
    dropSection: (id) =>
      each((sections) => {
        const at = sections.findIndex((s) => s.id === id);
        const lines = sections[at].lines;
        const rest = sections.filter((s) => s.id !== id);
        if (!rest.length) return [{ ...sections[at], title: '', isNew: false }];
        return rest.map((s, i) =>
          i === Math.max(0, at - 1)
            ? { ...s, lines: at ? [...s.lines, ...lines] : [...lines, ...s.lines] }
            : s,
        );
      }),
    copy: (id) =>
      inSection(id, (lines) =>
        lines.flatMap((l) => (l.id === id ? [l, { ...l, id: crypto.randomUUID() }] : [l])),
      ),
    drop: (id) =>
      each((sections) =>
        sections
          .map((s) => ({ ...s, lines: s.lines.filter((l) => l.id !== id) }))
          .filter((s, i, all) => s.lines.length || all.length === 1),
      ),
    move: (id, step) => each((sections) => moveLine(sections, id, step)),
  };
}

// Moving past the end of a section puts the line into the next one.
function moveLine(sections, id, step) {
  const flat = sections.flatMap((s, at) => s.lines.map((line) => ({ line, at })));
  const from = flat.findIndex((item) => item.line.id === id);
  const { at } = flat[from];
  const other = flat[from + step];
  const lists = sections.map((s) => [...s.lines]);
  const place = lists[at].findIndex((line) => line.id === id);
  if (other?.at === at) {
    [lists[at][place], lists[at][place + step]] = [lists[at][place + step], lists[at][place]];
  } else if (sections[at + step]) {
    const [line] = lists[at].splice(place, 1);
    if (step > 0) lists[at + 1].unshift(line);
    else lists[at - 1].push(line);
  }
  return sections.map((s, i) => ({ ...s, lines: lists[i] }));
}

const RULES = {
  quote: rules.quote,
  invoice: rules.invoice,
  change: rules.change,
  repeat: rules.repeat,
};
export const ruleOf = (draft) => RULES[draft.kind];

// Another tab may have taken some of these lines out already.
const stillThere = (order, takes) =>
  takes.map((take) => {
    const { qty, taken } = order.lines.find((line) => line.id === take.line);
    return {
      ...take,
      qty: Math.max(0, Math.min(take.qty, Math.round((qty - taken) * 1000) / 1000)),
    };
  });

// The paper of a draft, built from what is on the screen now. It uses the same functions as a sent paper.
export function useDraftPaper(draft) {
  const { book } = useOffice();
  return useMemo(() => {
    if (!draft) return null;
    const { settings } = book;
    const record = {
      ...draft,
      no: draft.no ?? '',
      from: settings,
      to: book.clients[draft.client],
      version: draft.quote ? draft.after + 1 : 1,
      due: addDays(draft.date, Number(draft.terms)),
    };
    if (draft.kind === 'quote') return { ...quotePaper(record), isDraft: true };
    if (draft.kind !== 'change') return { ...invoicePaper(record), isDraft: true };
    const order = book.orders.get(draft.order);
    const priced = priceChange(order, { ...draft, takes: stillThere(order, draft.takes) });
    return {
      ...changePaper({
        ...record,
        orderNo: order.no,
        takes: priced.taken,
        base: priced.base,
        tax: priced.tax,
        before: order.total,
        after: order.total + priced.total,
      }),
      isDraft: true,
    };
  }, [draft, book.settings, book.clients[draft?.client]]);
}

export function costOf(draft) {
  const { lines, base } = pricePaper(draft);
  const written = lines.filter((line) => line.text || line.price);
  const missing = written.filter((line) => line.costs == null).length;
  const cost = written.reduce((total, line) => total + (line.costs ?? 0), 0);
  return { missing, cost, profit: base - cost, base, any: written.length > missing };
}
