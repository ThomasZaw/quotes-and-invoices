import { clean } from './check.js';
import { DESIGNS, isColour } from './setup.js';

const FROM = ['name', 'line', 'address', 'phone', 'email', 'payTo', 'signer', 'logo', 'taxName'];
const TO = ['name', 'contact', 'address', 'phone', 'email'];
const pick = (from, keys) => Object.fromEntries(keys.map((key) => [key, from[key] ?? '']));

// A finished paper keeps its own copy of both addresses and its design.
// If the client moves next year, the old paper still prints the way it was.
export function headOf(book, draft) {
  const { settings, clients } = book;
  return {
    client: draft.client,
    to: pick(clients[draft.client], TO),
    from: pick(settings, FROM),
    design: DESIGNS.includes(draft.design) ? draft.design : settings.design,
    colour: isColour(draft.colour) ? draft.colour : settings.colour,
    title: clean(draft.title, 120),
    notes: clean(draft.notes, 3000),
  };
}
