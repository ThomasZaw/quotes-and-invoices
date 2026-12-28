import { html, useEffect, useState } from '../vendor/preact-htm.js';
import { cx, Empty, Ks, Pick, Search } from './parts.js';
import { useOffice } from './store.js';

// The list on the left and one paper beside it. On a phone the paper takes the whole screen.
export function Split({
  page,
  title,
  tools,
  filters,
  filter,
  setFilter,
  items,
  id,
  empty,
  below,
  children,
}) {
  const { show } = useOffice();
  const [find, setFind] = useState('');
  const wanted = find.trim().toLowerCase();
  const first = items.find((item) => !item.isDraft)?.key;
  useEffect(() => {
    // Beside the list there is room for a paper, so show the first one. The Back button skips this step.
    if (id || !first || !matchMedia('(min-width: 761px)').matches) return;
    show(page, first);
  }, [id, first]);
  const shown = wanted ? items.filter((item) => item.words.toLowerCase().includes(wanted)) : items;
  return html`<div class=${cx('split', id && 'has-open')}>
    <section class="stack" aria-label=${title}>
      <header class="stack-top"><h1>${title}</h1>${tools}</header>
      ${filters && html`<${Pick} small label="Show" value=${filter} onPick=${setFilter}
        options=${filters} />`}
      ${(items.length > 6 || find) && html`<${Search} label="Client, number or title" value=${find}
        onInput=${setFind} />`}
      <ul class="list">${shown.map((item) => html`<li key=${item.key}>
        <${Item} item=${item} isOpen=${item.key === id} /></li>`)}</ul>
      ${!shown.length && (wanted ? html`<p class="quiet none">Nothing found for “${find}”.</p>` : empty)}
      ${below}
    </section>
    <section class="open">${children || html`<${Empty} title="Choose one from the list" />`}</section>
  </div>`;
}

function Item({ item, isOpen }) {
  return html`<button class="item" aria-current=${isOpen ? 'true' : null} onClick=${item.open}>
    <span class="item-main"><b>${item.name}</b><small>${item.line}</small></span>
    <span class="item-side">${item.amount !== null && html`<${Ks} of=${item.amount} />`}
      <small class=${item.tone}>${item.note}</small></span>
  </button>`;
}
