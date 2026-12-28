import { html } from '../../vendor/preact-htm.js';
import { format, LIMIT } from '../../engine/money.js';
import { cx, useDecimal } from '../parts.js';

// Writing on the paper itself. The text lies under the field in the same box and the same font,
// so the row is exactly as tall as the printed one. The printer gets the text, the screen gets the field.

const EMPTY = '\u200b';

function Box({ value, className, children }) {
  return html`<span class=${cx('write', className)}>
    <span class="write-ink">${value || ''}${EMPTY}</span>${children}</span>`;
}

export function Write({ at, value, onInput, label, hint, longest = 120, lines, ...rest }) {
  const noBreaks = (text) => (lines ? text : text.replace(/\n+/g, ' '));
  return html`<${Box} value=${value}>
    <textarea data-at=${at} rows="1" value=${value} maxlength=${longest} placeholder=${hint}
      aria-label=${label}
      onInput=${(e) => onInput(noBreaks(e.target.value))} ...${rest}></textarea>
  <//>`;
}

export function WriteMoney({ at, value, onInput, label }) {
  const type = (e) =>
    onInput(Math.min(LIMIT, Number(e.target.value.replace(/\D/g, '').slice(0, 13))));
  return html`<${Box} value=${value ? format(value) : ''} className="right">
    <input data-at=${at} inputmode="numeric" value=${value ? format(value) : ''} placeholder="0"
      aria-label=${label} onInput=${type} />
  <//>`;
}

export function WriteDecimal({ at, value, onInput, label }) {
  const field = useDecimal(value, onInput);
  return html`<${Box} value=${field.value} className="right">
    <input data-at=${at} inputmode="decimal" maxlength="10" placeholder="0" aria-label=${label} ...${field} />
  <//>`;
}
