import { html } from '../../vendor/preact-htm.js';
import { format } from '../../engine/money.js';
import { Write } from './write.js';

// Five papers. Each one has its own head, its own later head and its own block of CSS in styles/papers.css.
// They all get the same facts, so choosing another paper never changes a number.

const Mark = ({ from, logo }) =>
  logo
    ? html`<img class="logo" src=${logo} alt=${from.name} />`
    : html`<span class="name">${from.name}</span>`;
const Address = ({ who }) =>
  html`<p class="address">
    ${[who.contact, who.address, who.phone, who.email].filter(Boolean).map((text) => html`<span>
    ${text}</span>`)}</p>`;
const number = (paper) =>
  html`<span class="no"><span class="digits">${paper.no || (paper.isDraft && 'Draft')}${paper.version && ','}</span>${paper.version && html` <span
    class="version">version ${paper.version}</span>`}</span>`;
const Facts = ({ paper }) =>
  html`<dl class="facts">${paper.facts.map(([label, value]) => html`<div><dt>${label}</dt>
    <dd>${value}</dd></div>`)}</dl>`;

function Title({ paper, edit }) {
  if (!edit) return paper.title ? html`<h2 class="title">${paper.title}</h2>` : null;
  return html`<h2 class="title"><${Write} at="title" value=${paper.title}
    onInput=${(title) => edit.paper({ title })} label="Title of this paper" hint="What is this for?" /></h2>`;
}

function Client({ paper, edit, label = 'For' }) {
  const inside = paper.to
    ? html`<strong>${paper.to.name}</strong><${Address} who=${paper.to} />`
    : html`<strong class="ask">Choose a client</strong>`;
  return html`<div class="client"><p class="label">${label}</p>
    ${edit?.pickClient ? html`<button type="button" class="client-pick" onClick=${edit.pickClient}
      aria-label="Choose the client">${inside}</button>` : inside}</div>`;
}

const Foot = ({ paper, page, pages }) => html`<footer class="p-foot">
  <span>${paper.from.name}${paper.no ? `, ${paper.heading.toLowerCase()} ${paper.no}` : ''}${paper.isDraft ? ', draft, not finished' : ''}</span>
  <span>Page ${page} of ${pages}</span></footer>`;

const Later = ({ paper }) => html`<header class="p-later"><strong>${paper.from.name}</strong>
  <span>${paper.heading} ${paper.no}</span><span>${paper.to?.name}</span></header>`;

const margin = {
  name: 'Margin',
  about: 'Quiet and modern. Titles stand in the margin.',
  Foot,
  Later,
  Head: ({ paper, logo, edit }) => html`<header class="p-head">
    <div class="who"><${Mark} from=${paper.from} logo=${logo} /><p>${paper.from.line}</p>
      <${Address} who=${{ ...paper.from, contact: '' }} /></div>
    <h1>${paper.heading}</h1>
    <div class="side">${number(paper)}<${Facts} paper=${paper} /></div>
    <${Client} paper=${paper} edit=${edit} />
    <${Title} paper=${paper} edit=${edit} />
  </header>`,
};

const engraved = {
  name: 'Engraved',
  about: 'Formal, with a drawn frame. For contracts and old houses.',
  Foot,
  Later,
  Head: ({ paper, logo, edit }) => html`<header class="p-head">
    <div class="who"><${Mark} from=${paper.from} logo=${logo} /><p>${paper.from.line}</p>
      <${Address} who=${{ ...paper.from, contact: '' }} /></div>
    <h1>${paper.heading}</h1>
    <${Client} paper=${paper} edit=${edit} label="To" />
    <div class="side">${(paper.no || paper.isDraft) && html`<p class="label">Number</p>`}${number(paper)}<${Facts} paper=${paper} /></div>
    <${Title} paper=${paper} edit=${edit} />
  </header>`,
};

const block = {
  name: 'Block',
  about: 'A full band of colour and one big number.',
  Foot,
  Later,
  Head: ({ paper, logo, edit }) => html`<header class="p-head">
    <div class="who"><${Mark} from=${paper.from} logo=${logo} />
      <p>${[paper.from.line, paper.from.phone].filter(Boolean).join(', ')}</p></div>
    <div class="side"><h1>${paper.heading}</h1>${number(paper)}</div>
    <p class="hero"><strong>${format(paper.grand[1])}</strong> Ks</p>
    <${Client} paper=${paper} edit=${edit} />
    <${Facts} paper=${paper} />
    <${Title} paper=${paper} edit=${edit} />
  </header>`,
};

const rail = {
  name: 'Side',
  about: 'Names, dates and payment in a soft column.',
  skipPay: true,
  Foot,
  Later: ({
    paper,
  }) => html`<header class="p-later"><div class="rail"><strong>${paper.from.name}</strong>
    <span>${paper.to?.name}</span></div><span>${paper.heading}</span><span>${paper.no}</span></header>`,
  // "full": the column has no room for the payment lines, so they stand with the terms.
  Head: ({ paper, logo, edit, full }) => html`<header class="p-head">
    <div class=${full > 1 ? 'rail tight' : 'rail'}>
      <${Mark} from=${paper.from} logo=${logo} /><p>${paper.from.line}</p>
      <${Client} paper=${paper} edit=${edit} />
      <${Facts} paper=${paper} />
      ${!full && paper.notes.filter((note) => note.pay).map((note) => html`<div class="pay">
        <p class="label">${note.title}</p><p>${note.text}</p></div>`)}
      <div class="ours"><p class="label">Talk to us</p>
        <${Address} who=${{ ...paper.from, contact: paper.from.signer }} /></div>
    </div>
    <h1>${paper.heading}</h1>${number(paper)}
    <${Title} paper=${paper} edit=${edit} />
  </header>`,
};

const docket = {
  name: 'Docket',
  about: 'Boxes and small rows. For long lists of goods.',
  Foot,
  Later,
  Head: ({ paper, logo, edit }) => html`<header class="p-head">
    <div class="who"><${Mark} from=${paper.from} logo=${logo} /><p>${paper.from.line}</p>
      <${Address} who=${{ ...paper.from, contact: '' }} /></div>
    <div class="side"><h1>${paper.heading}</h1>${number(paper)}</div>
    <${Client} paper=${paper} edit=${edit} label="Client" />
    <${Facts} paper=${paper} />
    <${Title} paper=${paper} edit=${edit} />
  </header>`,
};

export const DESIGNS = { margin, engraved, block, rail, docket };
export const COLOURS = {
  '#1d1d1f': 'Black',
  '#1e3a5f': 'Navy',
  '#0f4c45': 'Deep green',
  '#6d1f2c': 'Wine',
  '#b33a1c': 'Brick',
  '#75560f': 'Old gold',
  '#3f4d23': 'Olive',
  '#4b2b52': 'Plum',
};
