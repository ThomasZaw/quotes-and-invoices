import { today } from './dates.js';
import { draftTotal, readDraft } from './drafts.js';
import { replay } from './replay.js';

const APP = 'quotes-and-invoices';

export const toBackup = ({ records, drafts }) =>
  JSON.stringify({ app: APP, version: 1, sum: sumOf(records, drafts), records, drafts });

// One number for the whole file. The rules find a wrong total, but not another word in a title.
// The sum finds a damaged file. It is no lock: somebody who wants to cheat can write a new one.
// Older files have no sum. They still open, but the screen says that they were not checked fully.
function sumOf(...lists) {
  const text = JSON.stringify(lists);
  let [one, two] = [1, 2];
  for (let i = 0; i < text.length; i += 1) {
    one = Math.imul(one ^ text.charCodeAt(i), 2654435761);
    two = Math.imul(two ^ text.charCodeAt(i), 1597334677);
  }
  return `${one}.${two}`;
}

const isThing = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// The screen turns what it cannot read into 0. In a backup that would be a silent loss.
const isKept = (read, raw) =>
  raw && typeof raw === 'object'
    ? raw.length === read?.length &&
      Object.keys(raw).every((key) => !(key in read) || isKept(read[key], raw[key]))
    : raw === undefined || read === raw;

// The same draft must come out when I read it the way the screen does, and the screen must
// be able to calculate it. A price that is far too big is fine here: no rule lets anybody finish it.
function mustBeDraft(book, draft) {
  const sections = isThing(draft) && Array.isArray(draft.sections) ? draft.sections : [null];
  const isWhole = sections.every(
    (s) =>
      isThing(s) && Array.isArray(s.lines) && s.lines.every((line) => isThing(line) && line.id),
  );
  const read = isWhole && readDraft(book, draft, today());
  if (
    !read ||
    typeof draft.id !== 'string' ||
    !Number.isSafeInteger(draft.at) ||
    book.seen.has(draft.id) ||
    !isKept(read, draft) ||
    !Number.isFinite(draftTotal(book, read))
  )
    throw new Error('This is not a draft.');
}

export function fromBackup(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This file is not a backup.');
  }
  if (file?.app !== APP || !Array.isArray(file.records))
    throw new Error('This file is not a backup.');
  if (file.version !== 1) throw new Error('This backup is from a newer version.');
  const { records, drafts = [], sum } = file;
  let book;
  try {
    if (sum !== undefined && sum !== sumOf(records, drafts)) throw new Error('The sum is wrong.');
    book = replay(records);
    if (!book.settings.name) throw new Error('The company has no name.');
    drafts.forEach((draft) => mustBeDraft(book, draft));
    if (new Set(drafts.map(({ id }) => id)).size < drafts.length)
      throw new Error('A draft is twice.');
  } catch (error) {
    throw new Error('This backup is damaged. Nothing was changed.', { cause: error });
  }
  const isChecked = sum !== undefined;
  return { records, drafts, isChecked, name: book.settings.name, until: records.at(-1).at };
}
