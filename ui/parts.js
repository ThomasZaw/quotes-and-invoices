import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { format, LIMIT } from '../engine/money.js';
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
    dialog.showModal();
    return () => dialog.close();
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

export function Field({ label, hint, children }) {
  return html`<label class="field">
    <span>${label}</span>${children}${hint && html`<small>${hint}</small>`}</label>`;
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

const onlyDigits = (text) => Math.min(LIMIT, Number(text.replace(/\D/g, '').slice(0, 13)));

// Shows 45,600 while the value stays a plain number.
export function Money({ label, value, onInput, hint, ...rest }) {
  return html`<${Field} label=${label} hint=${hint}>
    <input inputmode="numeric" class="number" value=${value ? format(value) : ''} placeholder="0"
      onInput=${(e) => onInput(onlyDigits(e.target.value))} autocomplete="off" ...${rest} />
  <//>`;
}

// "12." is not a number yet, so I keep what was typed until the field is left.
export function useDecimal(value, onInput) {
  const [typed, setTyped] = useState(null);
  return {
    value: typed ?? (value || value === 0 ? String(value) : ''),
    onInput: (event) => {
      const text = event.target.value.replace(',', '.').replace(/[^\d.]/g, '');
      setTyped(text);
      onInput(Number(text) || 0);
    },
    onBlur: () => setTyped(null),
  };
}

export function Decimal({ label, value, onInput, hint, ...rest }) {
  return html`<${Field} label=${label} hint=${hint}>
    <input inputmode="decimal" class="number"
      autocomplete="off" ...${useDecimal(value, onInput)} ...${rest} />
  <//>`;
}

export function DateField({ label, value, onInput, ...rest }) {
  return html`<${Field} label=${label}>
    <input type="date" value=${value}
      onInput=${(e) => e.target.value && onInput(e.target.value)} ...${rest} />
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
  return html`<div class="main-box">
    <button type="button" class="main" aria-disabled=${Boolean(missing || busy)}
      onClick=${() => !missing && !busy && onClick()}>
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
