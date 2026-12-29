import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { isDate } from '../engine/dates.js';
import { format } from '../engine/money.js';
import { readNumber } from '../engine/readnumber.js';
import { ICONS } from './icons.js';

export const cx = (...names) => names.filter(Boolean).join(' ');
export const Icon = ({ name }) =>
  html`<svg class="icon" viewBox="0 0 256 256" aria-hidden="true"><path d=${ICONS[name]} /></svg>`;
export const many = (n, one, more = `${one}s`) => `${format(n)} ${n === 1 ? one : more}`;
export const Ks = ({ of }) => html`<span class="ks">${format(of)}<small> Ks</small></span>`;
export const isCalm = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden;

// The browser's own dialog traps focus and closes with Escape, so I don't write that myself.
export function Sheet({ title, onClose, children, wide }) {
  const box = useRef();
  useEffect(() => {
    const dialog = box.current;
    const before = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      // Back to the button that opened it, so people with a keyboard do not start again from the top.
      setTimeout(() => document.activeElement === document.body && before?.focus());
    };
  }, []);
  const outside = (event) => event.target === box.current && onClose();
  const cancel = (event) => {
    event.preventDefault();
    onClose();
  };
  return html`
    <dialog ref=${box} class=${cx('sheet', wide && 'wide')} aria-label=${title} onCancel=${cancel}
      onMouseDown=${outside}>
      <div class="sheet-in">
        <header class="sheet-top">
          <h2>${title}</h2>
          <button class="round" onClick=${onClose} aria-label="Close"><${Icon} name="close" /></button>
        </header>
        ${children}
      </div>
    </dialog>`;
}

export function Field({ label, hint, wrong, children }) {
  return html`<label class="field">
    <span>${label}</span>${children}
    ${wrong ? html`<small class="alert" role="alert">${wrong}</small>` : hint && html`<small>${hint}</small>`}</label>`;
}

export function Text({ label, value, onInput, hint, lines, ...rest }) {
  const type = (e) => onInput(e.target.value);
  return html`<${Field} label=${label} hint=${hint}>
    ${
      lines
        ? html`<textarea rows=${lines} value=${value} onInput=${type} ...${rest}></textarea>`
        : html`<input value=${value} onInput=${type} autocomplete="off" ...${rest} />`
    }
  <//>`;
}

// One field for all numbers. It keeps what was typed until the field is left, because "12." is not finished.
// Something unclear stays there in red and counts as "unclear", so nobody saves a number they did not mean.
// That is 0 in a form. In a draft it is null, because a draft can be closed and the red field with it.
export function useNumber(props) {
  const { value, onInput, decimals = 0, most, showZero = decimals > 0, unclear = 0 } = props;
  const [typed, setTyped] = useState(null);
  const [strict, setStrict] = useState(false);
  const options = { decimals, most };
  const wrong = typed === null ? '' : readNumber(typed, { ...options, strict }).wrong;
  const text = decimals ? String : format;
  const field = {
    value: typed ?? (value || (showZero && value === 0) ? text(value) : ''),
    inputmode: decimals ? 'decimal' : 'numeric',
    autocomplete: 'off',
    placeholder: '0',
    'aria-invalid': wrong ? 'true' : null,
    onInput: (event) => {
      const next = event.target.value;
      // My own commas move while somebody types. A comma from a person or from a paste must be right.
      const own = event.data?.includes(',') || /Paste|Drop/.test(event.inputType);
      const isStrict = Boolean(own || (strict && next));
      const read = readNumber(next, { ...options, strict: isStrict });
      const isWhole = !decimals && read.value !== null && !read.wrong && !next.includes('.');
      setTyped(isWhole ? format(read.value) : next);
      setStrict(isStrict && !isWhole);
      onInput(read.wrong ? unclear : (read.value ?? 0), read.value === null);
    },
    onBlur: () => !wrong && setTyped(null),
  };
  return { field, wrong };
}

function NumberField({ label, hint, value, onInput, decimals, most, showZero, unclear, ...rest }) {
  const { field, wrong } = useNumber({ value, onInput, decimals, most, showZero, unclear });
  return html`<${Field} label=${label} hint=${hint} wrong=${wrong}>
    <input class="number" ...${field} ...${rest} />
  <//>`;
}

// Shows 45,600 while the value stays a plain number.
export const Money = (props) => html`<${NumberField} ...${props} />`;
export const Decimal = (props) => html`<${NumberField} decimals=${2} ...${props} />`;

// Without a last day, the browser lets people type the year 122026. A cleared field gives an empty date,
// and the rules refuse it. The old date must not be saved when nobody can see it.
export function DateField({ label, value, onInput, max, ...rest }) {
  return html`<${Field} label=${label}>
    <input type="date" value=${value} max=${max ?? '2099-12-31'}
      onInput=${(e) => onInput(isDate(e.target.value) ? e.target.value : '')} ...${rest} />
  <//>`;
}

export function Select({ label, value, onChange, options }) {
  return html`<${Field} label=${label}>
    <select value=${value} onChange=${(e) => onChange(e.target.value)}>
      ${options.map(([id, name]) => html`<option value=${id} selected=${id === value}>${name}</option>`)}
    </select>
  <//>`;
}

// A row of choices where one is always on.
export function Pick({ label, value, onPick, options, small }) {
  return html`<div class=${cx('pick', small && 'small')} role="group" aria-label=${label}>
    ${options.map(
      ([id, name, count]) => html`
      <button type="button" key=${id} aria-pressed=${id === value} onClick=${() => onPick(id)}>
        ${name}${count != null && html`<small>${count}</small>`}</button>`,
    )}
  </div>`;
}

export function Switch({ label, on, onChange }) {
  return html`<label class="switch"><input type="checkbox" checked=${on}
    onChange=${(e) => onChange(e.target.checked)} />
    <i></i><span>${label}</span></label>`;
}

// The main button. When it cannot work yet, it stays readable and says what is missing.
export function Main({ missing, busy, onClick, children }) {
  const press = ({ currentTarget }) => {
    const unclear = currentTarget
      .closest('dialog, .desk, .page')
      ?.querySelector('[aria-invalid=true]');
    if (unclear) return unclear.focus();
    if (!missing && !busy) onClick();
  };
  return html`<div class="main-box">
    <button type="button" class="main" aria-disabled=${Boolean(missing || busy)} onClick=${press}>
      ${children}</button>
    ${missing && html`<p class="missing" role="status">${missing}</p>`}
  </div>`;
}

export const Empty = ({ title, children }) =>
  html`<div class="empty"><p class="empty-title">${title}</p>${children}</div>`;

export function Search({ value, onInput, label }) {
  return html`<label class="find"><${Icon} name="search" />
    <input type="search" value=${value} onInput=${(e) => onInput(e.target.value)} placeholder=${label}
      aria-label=${label} />
  </label>`;
}

// Counts up or down to the new amount, so the eye sees that something changed.
export function Rolling({ of }) {
  const [shown, setShown] = useState(of);
  const from = useRef(of);
  useEffect(() => {
    if (isCalm()) {
      from.current = of;
      return setShown(of);
    }
    const start = performance.now();
    const first = from.current;
    let frame;
    const step = (now) => {
      const t = Math.min(1, (now - start) / 320);
      from.current = Math.round(first + (of - first) * (1 - (1 - t) ** 3));
      setShown(from.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [of]);
  return html`<${Ks} of=${shown} />`;
}
