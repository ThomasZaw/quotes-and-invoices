import { today } from './dates.js';
import { readDraft } from './drafts.js';
import { replay } from './replay.js';

const APP = 'quotes-and-invoices';

export const toBackup = ({ records, drafts }) =>
  JSON.stringify({ app: APP, version: 1, records, drafts });

const isThing = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// The same draft must come out when I read it the way the screen does.
function mustBeDraft(book, draft) {
  const sections = isThing(draft) && Array.isArray(draft.sections) ? draft.sections : [null];
  const isWhole = sections.every(
    (s) =>
      isThing(s) && Array.isArray(s.lines) && s.lines.every((line) => isThing(line) && line.id),
  );
  if (
    !isWhole ||
    typeof draft.id !== 'string' ||
    !Number.isSafeInteger(draft.at) ||
    !readDraft(book, draft, today())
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
  const { records, drafts = [] } = file;
  try {
    const book = replay(records);
    if (!book.settings.name) throw new Error('The company has no name.');
    drafts.forEach((draft) => mustBeDraft(book, draft));
  } catch (error) {
    throw new Error('This backup is damaged. Nothing was changed.', { cause: error });
  }
  return { records, drafts };
}
