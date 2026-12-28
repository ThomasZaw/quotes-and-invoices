import { Component, html, render, useEffect, useState } from '../vendor/preact-htm.js';
import { openOffice } from '../engine/log.js';
import * as rules from '../engine/rules/index.js';
import { emptyBook } from '../engine/state.js';
import { buildSample } from '../samples/build.js';
import { COMPANIES } from '../samples/companies.js';
import { Rescue } from './backup.js';
import { Clients } from './clients.js';
import { Editor } from './editor.js';
import { Invoices } from './invoices.js';
import { Orders } from './orders.js';
import { Icon, Sheet } from './parts.js';
import { Quotes } from './quotes.js';
import { Reports } from './reports.js';
import { Setup } from './setup.js';
import { OfficeProvider, useOffice } from './store.js';
import { Today } from './today.js';

const PAGES = {
  today: ['Today', Today],
  quotes: ['Quotations', Quotes],
  orders: ['Orders', Orders],
  invoices: ['Invoices', Invoices],
  clients: ['Clients', Clients],
  reports: ['Reports', Reports],
  setup: ['Setup', Setup],
};
const MORE = ['reports', 'setup'];

// If one page breaks, the rest of the office must stay open.
class Safe extends Component {
  state = {};
  componentDidCatch(error) {
    console.error(error);
    this.setState({ broken: true });
  }
  render({ children }, { broken }) {
    if (!broken) return children;
    return html`<div class="page"><h1>This page had a problem</h1>
      <p>Everything you saved is safe. Load the page again to go on.</p>
      <button class="main" onClick=${() => location.reload()}>Load again</button></div>`;
  }
}

function wear({ look }) {
  document.documentElement.dataset.look = look;
  const colour = getComputedStyle(document.documentElement).getPropertyValue('--menu').trim();
  document.querySelector('meta[name=theme-color]').content = colour;
}

function App() {
  const { book, place, go } = useOffice();
  const [more, setMore] = useState(false);
  const { settings } = book;
  const isDraft = place.page === 'draft';
  const page = PAGES[place.page] ? place.page : 'today';
  const [, Page] = isDraft ? ['', Editor] : PAGES[page];

  useEffect(() => {
    wear(settings);
    document.title = settings.name;
  }, [settings.look, settings.name]);

  const link = (id) => html`<button key=${id} data-page=${id} class=${MORE.includes(id) ? 'wide-only' : ''}
    aria-current=${!isDraft && page === id ? 'page' : null}
    onClick=${() => go(id)}>${PAGES[id][0]}</button>`;
  return html`<div class="app">
    <nav class="menu" aria-label="Main">
      <p class="mark">${settings.name}</p>
      ${Object.keys(PAGES).map(link)}
      <button class="only-phone" aria-current=${MORE.includes(page) ? 'page' : null}
        onClick=${() => setMore(true)} aria-label="Reports and setup"><${Icon} name="more" /></button>
    </nav>
    <main key=${isDraft ? place.id : page}><${Safe}><${Page} id=${place.id} /><//></main>
    ${
      more &&
      html`<${Sheet} title="More" onClose=${() => setMore(false)}>${MORE.map(
        (id) => html`
      <button class="second" key=${id} onClick=${() => {
        setMore(false);
        go(id);
      }}>${PAGES[id][0]}</button>`,
      )}<//>`
    }
  </div>`;
}

// The first record of an empty office.
const ownOffice = () => ({
  records: [
    { id: crypto.randomUUID(), at: Date.now(), ...rules.settings(emptyBook(), { name: 'My company' }) },
  ],
  drafts: [],
});

async function start() {
  const root = document.querySelector('#app');
  const wanted = new URLSearchParams(location.search).get('company');
  // "own" is a real office: no sample papers, every number starts at 1.
  const company = COMPANIES[wanted] || wanted === 'own' ? wanted : 'studio';
  try {
    const log = await openOffice(`zx-papers-${company}`);
    if (log.broken) return render(html`<${Rescue} log=${log} company=${company} />`, root);
    const isOwn = company === 'own';
    const isNew = await log.startWith(isOwn ? ownOffice : () => buildSample(COMPANIES[company]));
    if (isNew && isOwn) location.hash = '/setup';
    // Ask the browser not to clean up our records when the disk is full.
    navigator.storage?.persist?.();
    // The look must be there before the first screen, or a dark office flashes white.
    wear(log.book.settings);
    render(html`<${OfficeProvider} log=${log} company=${company}><${App} /><//>`, root);
  } catch (error) {
    console.error(error);
    root.textContent = 'The office could not open. Close other tabs of it and load the page again.';
  }
  navigator.serviceWorker?.register('offline.js');
}
start();
