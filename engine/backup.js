import { today } from './dates.js';
import { readDraft } from './drafts.js';
import { replay } from './replay.js';

const APP = 'quotes-and-invoices';

export const toBackup = ({ records, drafts }) =>
  JSON.stringify({ app: APP, version: 1, sum: sumOf(records, drafts), records, drafts });

// One number for the whole file. The rules find a wrong total, but not another price on a line that
// the client did not choose. Older files have no sum, so for them only the rules decide.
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
    ? Object.keys(raw).every((key) => !(key in read) || isKept(read[key], raw[key]))
    : raw === undefined || read === raw;

// The same draft must come out when I read it the way the screen does.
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
    !isKept(read, draft)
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
  return { records, drafts, name: book.settings.name, until: records.at(-1).at };
}
