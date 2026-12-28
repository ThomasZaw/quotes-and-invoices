import { html, useState } from '../vendor/preact-htm.js';
import { changesOf, OVERTAKEN, problemOf, type } from '../engine/edits.js';
import * as rules from '../engine/rules/index.js';
import { owedBy } from '../engine/state.js';
import { Icon, Ks, Main, Pick, Search, Sheet, Text } from './parts.js';
import { problemWith, useForm, useOffice } from './store.js';

export function ClientForm({ client, name = '', onDone, onClose }) {
  const { book } = useOffice();
  const [blank] = useState(
    () => client ?? {
      id: crypto.randomUUID(),
      name,
      contact: '',
      address: '',
      phone: '',
      email: '',
      terms: book.settings.terms,
    },
  );
  const [typed, setTyped] = useState({});
  const { send, busy } = useForm(rules.client);
  // The fields that nobody touched show what is saved now, not what was there when the form opened.
  const now = client ? book.clients[client.id] : blank;
  const form = { ...now, ...changesOf(typed) };
  const set = (key) => (value) => setTyped((old) => type(old, now, key, value));
  const still = ({ clients }) =>
    client &&
    (problemOf(typed, clients[client.id]) || (clients[client.id] === now ? '' : OVERTAKEN));
  const save = async () => (await send(form, still)) && onDone(form.id);
  // While this form closes, the new name is already in the list. That is not a mistake.
  const missing = busy ? '' : problemOf(typed, now) || problemWith(rules.client, book, form);
  return html`<${Sheet} title=${client ? 'Client details' : 'New client'} onClose=${onClose}>
    <${Text} label="Company or person" value=${form.name} onInput=${set('name')} autofocus maxlength="80" />
    <div class="two">
      <${Text} label="Who we talk to" value=${form.contact} onInput=${set('contact')} maxlength="80" />
      <${Text} label="Phone" value=${form.phone} onInput=${set('phone')} maxlength="60" inputmode="tel" />
    </div>
    <${Text} label="Address" value=${form.address} onInput=${set('address')} maxlength="200" lines="2" />
    <${Text} label="Email" value=${form.email} onInput=${set('email')} maxlength="80" inputmode="email" />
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
