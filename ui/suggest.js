import { html, useMemo } from '../vendor/preact-htm.js';
import { format } from '../engine/money.js';
import { pastLines } from '../engine/reports.js';
import { useOffice } from './store.js';

// Lines from older papers that look like this one. One tap fills in the price, the unit and the cost.
export function Suggest({ line, fill }) {
  const { book } = useOffice();
  const past = useMemo(() => pastLines(book), [book.seen.size]);
  const typed = line?.text.trim().toLowerCase();
  if (!typed || line.price) return null;
  const found = past
    .filter(({ text }) => text.toLowerCase() !== typed && text.toLowerCase().includes(typed))
    .slice(0, 4);
  if (!found.length) return null;
  return html`<span class="helper">${found.map(
    (p) => html`
    <button type="button" key=${p.id} onClick=${() => fill(line.id, p)}><span>${p.text}</span>
      <small>${format(p.price)}</small></button>`,
  )}</span>`;
}
