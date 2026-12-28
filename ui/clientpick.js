import { html, useState } from '../vendor/preact-htm.js';
import * as rules from '../engine/rules/index.js';
import { owedBy } from '../engine/state.js';
import { Icon, Ks, Main, Pick, Search, Sheet, Text } from './parts.js';
import { problemWith, useForm, useOffice } from './store.js';

export function ClientForm({ client, name = '', onDone, onClose }) {
  const { book } = useOffice();
  const [form, setForm] = useState(
    client ?? {
      id: crypto.randomUUID(),
      name,
      contact: '',
      address: '',
      phone: '',
      email: '',
      terms: book.settings.terms,
    },
  );
  const { send, busy } = useForm(rules.client);
  const set = (key) => (value) => setForm((old) => ({ ...old, [key]: value }));
  const save = async () => (await send(form)) && onDone(form.id);
  // While this form closes, the new name is already in the list. That is not a mistake.
  const missing = busy ? '' : problemWith(rules.client, book, form);
  return html`<${Sheet} title=${client ? 'Client details' : 'New client'} onClose=${onClose}>
    <${Text} label="Company or person" value=${form.name} onInput=${set('name')} autofocus maxlength="80" />
    <div class="two">
      <${Text} label="Who we talk to" value=${form.contact} onInput=${set('contact')} />
      <${Text} label="Phone" value=${form.phone} onInput=${set('phone')} inputmode="tel" />
    </div>
    <${Text} label="Address" value=${form.address} onInput=${set('address')} lines="2" />
    <${Text} label="Email" value=${form.email} onInput=${set('email')} inputmode="email" />
    <div class="field"><span>Usually pays within</span>
      <${Pick} label="Days to pay" value=${Number(form.terms)} onPick=${set('terms')}
        options=${Object.entries(rules.TERMS).map(([days, text]) => [Number(days), text])} /></div>
    <${Main} missing=${missing} busy=${busy} onClick=${save}>${client ? 'Save' : 'Add client'}<//>
  <//>`;
}

export function ClientPicker({ onPick, onClose }) {
  const { book } = useOffice();
  const [find, setFind] = useState('');
  const [isNew, setNew] = useState(false);
  if (isNew)
    return html`<${ClientForm} name=${find} onDone=${onPick} onClose=${() => setNew(false)} />`;
  const wanted = find.toLowerCase();
  const list = Object.values(book.clients)
    .filter((c) => !c.away && `${c.name} ${c.contact} ${c.phone}`.toLowerCase().includes(wanted))
    .sort((a, b) => a.name.localeCompare(b.name));
  return html`<${Sheet} title="Who is it for?" onClose=${onClose}>
    <${Search} label="Find a client" value=${find} onInput=${setFind} />
    <ul class="list pick-list">
      ${list.map(
        (client) => html`<li key=${client.id}><button class="item" onClick=${() => onPick(client.id)}>
        <span class="item-main"><b>${client.name}</b><small>${client.contact}</small></span>
        ${owedBy(book, client.id) > 0 && html`<span class="item-side">
          <small>owes</small> <${Ks} of=${owedBy(book, client.id)} /></span>`}
      </button></li>`,
      )}
      ${!list.length && html`<li class="quiet none">No client with this name yet.</li>`}
    </ul>
    <button class="second" onClick=${() => setNew(true)}>
      <${Icon} name="plus" />${find && !list.length ? `Add ${find}` : 'New client'}</button>
  <//>`;
}
