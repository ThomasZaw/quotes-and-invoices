import { isPercent } from '../money.js';
import { nextNumber, SERIES, usedBy } from '../numbers.js';
import { clean, stop } from './check.js';

export const TERMS = { 1: '1 day', 7: '7 days', 30: '30 days' };
export const LOOKS = ['studio', 'site', 'counter'];
export const DESIGNS = ['margin', 'engraved', 'block', 'rail', 'docket'];

export const isColour = (text) => typeof text === 'string' && /^#[0-9a-f]{6}$/i.test(text);

// What a new office starts with. It has a value for everything the screens need.
export const DEFAULTS = {
  name: '',
  line: '',
  address: '',
  phone: '',
  email: '',
  payTo: '',
  signer: '',
  quoteNote: '',
  invoiceNote: '',
  taxName: 'Commercial tax',
  rate: 0,
  terms: 7,
  validDays: 30,
  look: 'studio',
  design: 'margin',
  colour: '#1d1d1f',
};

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
  if ('terms' in data) data.terms = Number(data.terms);
  if (
    'validDays' in data &&
    !(Number.isInteger(data.validDays) && data.validDays <= 365 && data.validDays > 0)
  )
    stop('A price is good for 1 to 365 days.');
  if ('look' in data && !LOOKS.includes(data.look)) stop('Choose a look.');
  if ('design' in data && !DESIGNS.includes(data.design)) stop('Choose a paper.');
  if ('colour' in data && !isColour(data.colour)) stop('Choose a colour.');
  // More lines than this would push the rest of the paper off the page.
  if (data.payTo) data.payTo = data.payTo.split('\n').slice(0, 8).join('\n').trim();
  if (data.letters) data.letters = cleanLetters(book, data.letters);
  return { type: 'settings', data };
}

function cleanLetters(book, letters) {
  const kept = Object.keys(SERIES).map((series) => {
    const text = clean(letters[series], 6).toUpperCase() || SERIES[series][1];
    return [
      series,
      /^[A-Z0-9]+$/.test(text) ? text : stop('Use only letters and numbers before a number.'),
    ];
  });
  if (new Set(kept.map(([, text]) => text)).size < kept.length)
    stop('Two kinds of paper have the same letters.');
  for (const [series, text] of kept) {
    const other = usedBy(book, text).find((used) => used !== series);
    if (other) stop(`${text} belongs to ${SERIES[other][0].toLowerCase()} that you already made.`);
  }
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
  if (!input.id || typeof input.id !== 'string') stop('This client has no id.');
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
