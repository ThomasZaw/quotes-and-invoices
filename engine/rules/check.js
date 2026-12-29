import { isDate, today } from '../dates.js';
import { isMoney, isPercent, isQuantity, worth } from '../money.js';

// Something the office does not allow. The message is written for the person at the screen.
export class NotAllowed extends Error {}

export const stop = (message) => {
  throw new NotAllowed(message);
};

// A rule that is younger than some saved papers. Those papers must still open, so it only stops new work.
// "now" is only there while saved records are read again.
export const stopNew = (book, isWrong, message) => {
  if (isWrong && !book.now) stop(message);
};

export const clean = (text, longest = 120) =>
  String(text ?? '')
    .trim()
    .slice(0, longest)
    .trim();
export const mustDate = (date, name = 'date') => (isDate(date) ? date : stop(`Check the ${name}.`));
// A paper that moves money cannot be from tomorrow, or today's list and the statement would differ.
// When a backup is checked, "now" is the day the record was made.
export function mustPast(book, date, name) {
  return mustDate(date, name) > (book.now ?? today()) ? stop('This date is in the future.') : date;
}
export const mustClient = (book, id) => book.clients[id] ?? stop('Choose the client first.');

export function mustPercent(percent, name) {
  return isPercent(percent) ? percent : stop(`${name} must be between 0 and 100%.`);
}

export function cleanOff(off) {
  if (off?.value === null) stop('Check the discount.');
  if (!off?.value) return null;
  if (off.kind === 'percent') mustPercent(off.value, 'The discount');
  else if (!isMoney(off.value)) stop('Check the discount.');
  return { kind: off.kind === 'percent' ? 'percent' : 'amount', value: off.value };
}

const isBlank = (line) =>
  !clean(line.text) && !clean(line.detail) && !line.price && line.price !== null;

function cleanLine(line) {
  const text = clean(line.text) || stop('One line has a price but no name.');
  if (!isQuantity(line.qty)) stop(`Check the quantity of ${text}.`);
  if (!isMoney(line.price)) stop(`Check the price of ${text}.`);
  if (!isMoney(worth(line.price, line.qty))) stop(`The amount of ${text} is too big.`);
  if (line.cost != null && !isMoney(line.cost)) stop(`Check the cost of ${text}.`);
  // Every line must fit on one page, so a description has a limit. I say it, I never cut it off.
  const detail = clean(line.detail, Infinity);
  if (detail.length > 900) stop(`The description of ${text} can have 900 letters at most.`);
  if (detail.split('\n').length > 14) stop(`The description of ${text} can have 14 lines at most.`);
  return {
    id: line.id,
    text,
    detail,
    qty: line.qty,
    unit: clean(line.unit, 16),
    price: line.price,
    off: cleanOff(line.off),
    cost: line.cost ?? null,
    optional: Boolean(line.optional),
  };
}

// Empty rows are normal while someone writes. They are left out of the finished paper.
export function cleanSections(sections, { mayBeEmpty } = {}) {
  const kept = sections
    .map(({ id, title, lines }) => ({
      id,
      title: clean(title),
      lines: lines.filter((line) => !isBlank(line)).map(cleanLine),
    }))
    .filter((section) => section.lines.length);
  if (kept.flatMap((section) => section.lines).length > 500)
    stop('One paper can have 500 lines at most.');
  const ids = kept.flatMap((section) => section.lines.map((line) => line.id));
  if (ids.some((id) => typeof id !== 'string' || !id) || new Set(ids).size < ids.length)
    stop('Two lines are the same line. Delete one and write it again.');
  if (!kept.length && !mayBeEmpty) stop('Write at least one line first.');
  return kept;
}
