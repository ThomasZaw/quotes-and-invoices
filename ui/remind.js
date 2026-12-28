import { html, useState } from '../vendor/preact-htm.js';
import { shortDate } from '../engine/dates.js';
import { reminderText, TONE_NAMES, toneFor } from '../engine/remind.js';
import { daysLate } from '../engine/reports.js';
import * as rules from '../engine/rules/index.js';
import { openInvoices } from '../engine/state.js';
import { Pick, Sheet, Text } from './parts.js';
import { useForm, useOffice } from './store.js';

// The words are ready to paste into Viber, Telegram or an email. Nothing is sent from here.
export function RemindSheet({ client, onClose }) {
  const { book, today, say } = useOffice();
  const { send } = useForm(rules.remind);
  const invoices = openInvoices(book, client);
  const oldest = Math.max(0, ...invoices.map((invoice) => daysLate(invoice, today)));
  const [tone, setTone] = useState(toneFor(oldest));
  const [own, setOwn] = useState(null);
  const about = { client: book.clients[client], settings: book.settings, invoices, today };
  const text = own ?? (oldest ? reminderText({ tone, ...about }) : '');
  const last = book.reminders.filter((r) => r.client === client).at(-1);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      document.querySelector('.reminder textarea').select();
      return say('Press copy on your keyboard. The words are selected.', 'bad');
    }
    if (await send({ client, tone, date: today })) say('Copied. Paste it into your chat');
    onClose();
  };
  return html`<${Sheet} title=${`Reminder for ${about.client.name}`} onClose=${onClose}>
    <${Pick} label="How it sounds" value=${tone} onPick=${(next) => {
      setTone(next);
      setOwn(null);
    }} options=${Object.entries(TONE_NAMES)} />
    ${last && html`<p
      class="quiet">Last reminder: ${TONE_NAMES[last.tone].toLowerCase()}, ${shortDate(last.date)}.</p>`}
    <div class="reminder"><${Text} label="Message" value=${text} onInput=${setOwn} lines="14" /></div>
    <button class="main" onClick=${copy}>Copy the words</button>
  <//>`;
}
