import { html } from '../../vendor/preact-htm.js';
import { cx, useNumber } from '../parts.js';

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

export function WriteNumber({ at, label, ...number }) {
  const { field, wrong } = useNumber(number);
  return html`<${Box} value=${field.value} className="right">
    <input data-at=${at} aria-label=${label} ...${field} />
    ${wrong && html`<small class="wrong" role="alert">${wrong}</small>`}
  <//>`;
}
