import { isPercent } from '../money.js';
import { nextNumber, SERIES } from '../numbers.js';
import { clean, stop } from './check.js';

export const TERMS = { 1: '1 day', 7: '7 days', 30: '30 days' };
export const LOOKS = ['studio', 'site', 'counter'];
export const DESIGNS = ['margin', 'engraved', 'block', 'rail', 'docket'];

const TEXTS = {
  name: 60,
  line: 80,
  address: 160,
  phone: 60,
  email: 80,
  payTo: 300,
  signer: 60,
  quoteNote: 1500,
  invoiceNote: 600,
  taxName: 30,
};

export function settings(book, input) {
  const data = { ...input };
  for (const [key, longest] of Object.entries(TEXTS))
    if (key in data) data[key] = clean(data[key], longest);
  if ('name' in data && !data.name) stop('Your company needs a name.');
  if ('rate' in data && !isPercent(data.rate)) stop('Tax must be between 0 and 100%.');
  if ('terms' in data && !TERMS[data.terms]) stop('Choose 1, 7 or 30 days.');
  if ('look' in data && !LOOKS.includes(data.look)) stop('Choose a look.');
  if ('design' in data && !DESIGNS.includes(data.design)) stop('Choose a paper.');
  if ('colour' in data && !/^#[0-9a-f]{6}$/i.test(data.colour)) stop('Choose a colour.');
  if (data.letters) data.letters = cleanLetters(data.letters);
  return { type: 'settings', data };
}

function cleanLetters(letters) {
  const kept = Object.keys(SERIES).map((series) => {
    const text = clean(letters[series], 6).toUpperCase() || SERIES[series][1];
    return [
      series,
      /^[A-Z0-9]+$/.test(text) ? text : stop('Use only letters and numbers before a number.'),
    ];
  });
  if (new Set(kept.map(([, text]) => text)).size < kept.length)
    stop('Two kinds of paper have the same letters.');
  return Object.fromEntries(kept);
}

export function logo(book, { picture }) {
  if (picture && !/^data:image\/(png|webp|jpeg);base64,/.test(picture))
    stop('Choose a PNG or JPG picture.');
  if (picture && picture.length > 400000) stop('This picture is too big.');
  return { type: 'logo', data: { picture: picture || '' } };
}

export function client(book, input) {
  const name = clean(input.name, 80) || stop('Write the name of the client.');
  const same = Object.values(book.clients).find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (same && same.id !== input.id) stop(`${name} is already in your list.`);
  return {
    type: 'client',
    data: {
      id: input.id,
      name,
      contact: clean(input.contact, 80),
      address: clean(input.address, 200),
      phone: clean(input.phone, 60),
      email: clean(input.email, 80),
      terms: TERMS[input.terms] ? Number(input.terms) : book.settings.terms,
      away: Boolean(input.away),
    },
  };
}

// For a company that comes from a paper book: the skipped numbers are written down with a reason.
export function skipNumbers(book, { series, next, reason, date }) {
  const { count, year } = nextNumber(
    book,
    SERIES[series] ? series : stop('Choose the kind of paper.'),
    date,
  );
  if (!Number.isSafeInteger(next) || next <= count)
    stop(`The next number must be higher than ${count}.`);
  if (next > 99999) stop('That number is too high.');
  const why = clean(reason, 160) || stop('Write why these numbers are skipped.');
  return { type: 'gap', data: { series, year, from: count, to: next - 1, reason: why } };
}

export const backup = () => ({ type: 'backup', data: {} });
