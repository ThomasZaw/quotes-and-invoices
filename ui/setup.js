import { html, useState } from '../vendor/preact-htm.js';
import { addDays } from '../engine/dates.js';
import { changesOf, problemOf, type } from '../engine/edits.js';
import { quotePaper } from '../engine/paper.js';
import * as rules from '../engine/rules/index.js';
import { nextNumber, SERIES } from '../engine/numbers.js';
import { Backup } from './backup.js';
import { Colours } from './inspector.js';
import { Decimal, Main, Money, Pick, Select, Sheet, Text } from './parts.js';
import { DESIGNS } from './paper/designs.js';
import { Pages } from './paper/pages.js';
import { problemWith, useForm, useOffice } from './store.js';

const LOOKS = [
  ['studio', 'Studio'],
  ['site', 'Site office'],
  ['counter', 'Counter'],
];

export function Setup() {
  const { book, act, say } = useOffice();
  const { settings } = book;
  const [typed, setTyped] = useState({});
  const changed = changesOf(typed);
  const form = { ...settings, ...changed };
  const set = (key) => (value) => setTyped((old) => type(old, settings, key, value));
  const hasChanges = Object.keys(changed).length > 0;
  const save = async () => {
    const still = (newest) => problemOf(typed, newest.settings);
    if (!(await act(rules.settings, changed, undefined, { still }))) return;
    setTyped({});
    say('Saved. New papers use it, finished papers stay the same');
  };
  // On the paper there is room for 8. The rule cuts the rest, so I say it before.
  const tooLong =
    form.payTo.trim().split('\n').length > 8 ? 'How to pay can have 8 lines at most.' : '';
  const now = (change) => act(rules.settings, change);

  return html`<div class="page setup">
    <header class="page-top"><h1>Setup</h1></header>
    <section><h2>Your paper</h2><p
      class="quiet">For every new paper. You can still choose another one while you write.</p>
      <${PaperChoice} settings=${settings} onPick=${(design) => now({ design })} />
      <${Colours} value=${settings.colour} onPick=${(colour) => now({ colour })} />
      <${Logo} />
    </section>
    <section><h2>The screen</h2><${Pick} label="Look" value=${settings.look}
      onPick=${(look) => now({ look })} options=${LOOKS} /></section>
    <section><h2>Your company</h2>
      <div class="two"><${Text} label="Name" value=${form.name} onInput=${set('name')} maxlength="60" />
        <${Text} label="What you do" value=${form.line} onInput=${set('line')} maxlength="80" /></div>
      <div class="two"><${Text} label="Phone" value=${form.phone} onInput=${set('phone')} maxlength="60" />
        <${Text} label="Email" value=${form.email} onInput=${set('email')} maxlength="80" /></div>
      <${Text} label="Address" value=${form.address} onInput=${set('address')} maxlength="160" />
      <div class="two"><${Text} label="Who signs" value=${form.signer} onInput=${set('signer')} maxlength="60" />
        <${Text} label="How to pay" value=${form.payTo} onInput=${set('payTo')} lines="3"
        maxlength="300" hint="Printed on every paper that asks for money. 8 lines at most." /></div>
    </section>
    <section><h2>Money and words</h2>
      <div class="two"><${Decimal} label="Tax, %" value=${form.rate}
        onInput=${set('rate')} most=${100} unclear=${null} hint="0 if you add no tax." />
        <${Text} label="Name of the tax" value=${form.taxName} onInput=${set('taxName')} maxlength="30" /></div>
      <div class="two"><div class="field"><span>Days to pay</span>
        <${Pick} label="Days to pay" value=${form.terms} onPick=${set('terms')}
        options=${Object.entries(rules.TERMS).map(([d, t]) => [Number(d), t])} /></div>
        <${Money} label="A price is good for, days" value=${form.validDays} most=${365} unclear=${null}
          onInput=${set('validDays')} /></div>
      <${Text} label="Terms on a quotation" value=${form.quoteNote} onInput=${set('quoteNote')}
        lines="5" maxlength="1500" />
      <${Text} label="Note on an invoice" value=${form.invoiceNote} onInput=${set('invoiceNote')}
        lines="2" maxlength="600" />
    </section>
    <section><h2>Numbers</h2>
      <div class="letters">${Object.entries(SERIES).map(
        ([
          series,
          [name, letters],
        ]) => html`<${Text} key=${series} label=${name} value=${form.letters?.[series] ?? letters}
        onInput=${(text) => set('letters')({ ...form.letters, [series]: text.toUpperCase() })}
          maxlength="6" />`,
      )}</div>
      <${SkipNumbers} />
    </section>
    <${Backup} />
    ${
      hasChanges &&
      html`<div class="save-bar"><${Main} missing=${problemOf(typed, settings) || tooLong || problemWith(rules.settings, book, changed)}
        onClick=${save}>Save changes<//>
      <button class="text" onClick=${() => setTyped({})}>Undo them</button></div>`
    }
  </div>`;
}

// Five real pages with the company's own name, not pictures of pages.
function PaperChoice({ settings, onPick }) {
  const { book, today } = useOffice();
  const line = (id, text, detail, qty, unit, price) => ({ id, text, detail, qty, unit, price });
  const example = quotePaper({
    from: settings,
    to: { name: 'Your client', contact: 'Name', address: 'Street, Yangon' },
    no: nextNumber(book, 'quote', today).no,
    version: 1,
    date: today,
    until: addDays(today, settings.validDays),
    title: 'What the work is',
    off: null,
    rate: settings.rate,
    notes: settings.quoteNote,
    colour: settings.colour,
    sections: [
      {
        id: 's',
        title: '',
        lines: [
          line('a', 'First line', 'What is inside, in one or two sentences.', 1, 'set', 1200000),
          line('b', 'Second line', 'Sizes, colours and the number of days.', 12, 'days', 85000),
          line('c', 'Third line', '', 40, 'pieces', 14500),
        ],
      },
    ],
  });
  return html`<div class="papers" role="group" aria-label="Paper">${Object.entries(DESIGNS).map(
    ([id, design]) => html`
    <button key=${id} aria-pressed=${settings.design === id} onClick=${() => onPick(id)}>
      <span class="mini" aria-hidden="true"><${Pages} paper=${{ ...example, design: id }}
        logo=${book.logos[settings.logo]} /></span>
      <b>${design.name}</b><small>${design.about}</small></button>`,
  )}</div>`;
}

function Logo() {
  const { book, act, say } = useOffice();
  const picture = book.logos[book.settings.logo];
  const save = async (next) =>
    (await act(rules.logo, { picture: next })) &&
    say(next ? 'Logo saved' : 'Your name is back on the paper');
  const read = async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try {
      await save(await smallPicture(file));
    } catch {
      say('This file is not a picture. Choose a PNG or JPG.', 'bad');
    }
  };
  return html`<div class="logo-row">${picture && html`<img src=${picture} alt="Your logo" />`}
    <label class="second file">${picture ? 'Change the logo' : 'Add your logo'}
      <input type="file" accept="image/png,image/jpeg,image/webp" onChange=${read} /></label>
    ${picture && html`<button class="text" onClick=${() => save('')}>Use the name instead</button>`}</div>`;
}

// A photo from a phone can be 5 MB. 700 pixels are enough for a sharp logo on A4.
async function smallPicture(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 700 / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), {
    width: Math.round(image.width * scale),
    height: Math.round(image.height * scale),
  });
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.9);
}

function SkipNumbers() {
  const { book, today, say } = useOffice();
  const [isOpen, setOpen] = useState(false);
  return html`<button class="second" onClick=${() => setOpen(true)}>Start from another number</button>
    ${
      isOpen &&
      html`<${SkipSheet} book=${book} today=${today} onClose=${() => setOpen(false)} onDone=${() => {
        say('The next paper uses this number');
        setOpen(false);
      }} />`
    }`;
}

function SkipSheet({ book, today, onClose, onDone }) {
  const { send, busy } = useForm(rules.skipNumbers);
  const [series, setSeries] = useState('invoice');
  const [next, setNext] = useState(0);
  const [reason, setReason] = useState('');
  const input = { series, next, reason, date: today };
  return html`<${Sheet} title="Start from another number" onClose=${onClose}>
    <${Select} label="Paper" value=${series} onChange=${setSeries}
      options=${Object.entries(SERIES).map(([id, [name]]) => [id, name])} />
    <p class="quiet">The next one would be ${nextNumber(book, series, today).no}.</p>
    <${Money} label="Start from" value=${next} onInput=${setNext} most=${99999} />
    <${Text} label="Why?" value=${reason} onInput=${setReason} placeholder="Our paper book ended at 119" />
    <${Main} missing=${busy ? '' : problemWith(rules.skipNumbers, book, input)} busy=${busy}
      onClick=${async () => (await send(input)) && onDone()}>Use this number<//>
  <//>`;
}
