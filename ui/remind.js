import { html, useState } from '../vendor/preact-htm.js';
import { shortDate, today as dayOf } from '../engine/dates.js';
import { factsOf, reminderText, TONE_NAMES, toneFor } from '../engine/remind.js';
import { daysLate } from '../engine/reports.js';
import * as rules from '../engine/rules/index.js';
import { format } from '../engine/money.js';
import { creditOf, openInvoices, reminderFor } from '../engine/state.js';
import { Main, Pick, Sheet, Text } from './parts.js';
import { CreditSheet } from './pay.js';
import { problemWith, useForm, useOffice } from './store.js';

// The words are ready to paste into Viber, Telegram or an email. Nothing is sent from here.
export function RemindSheet({ client, onClose }) {
  const { book, today, say } = useOffice();
  const { send } = useForm(rules.remind);
  const [paying, setPaying] = useState(false);
  const invoices = openInvoices(book, client);
  const credit = creditOf(book, client);
  const oldest = Math.max(0, ...invoices.map((invoice) => daysLate(invoice, today)));
  const [tone, setTone] = useState(toneFor(oldest));
  const [own, setOwn] = useState(null);
  const about = {
    client: book.clients[client],
    settings: book.settings,
    invoices,
    today,
    credit,
    earlier: reminderFor(book, invoices),
  };
  const input = { client, tone, date: today };
  // Words that a person changed keep the old amount when somebody pays or a new day makes more late.
  const facts = factsOf(about);
  const isOld = own && own.facts !== facts;
  const missing = isOld
    ? 'The amounts or the day changed. Choose how it sounds to write the words again.'
    : problemWith(rules.remind, book, input);
  const text = own?.text ?? (missing ? '' : reminderText({ tone, ...about }));
  const last = book.reminders.filter((r) => r.client === client).at(-1);

  const copy = async () => {
    // The computer may have slept since this was drawn.
    if (dayOf() !== today) return say('It is a new day. Look at the words again.', 'bad');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      document.querySelector('.reminder textarea').select();
      return say('Press copy on your keyboard. The words are selected.', 'bad');
    }
    const still = (newest) =>
      factsOf({ today, credit: creditOf(newest, client), invoices: openInvoices(newest, client) }) === facts
        ? ''
        : 'The money of this client changed just now. Do not send these words, copy them again.';
    if (!(await send(input, still))) return;
    say('Copied. Paste it into your chat');
    onClose();
  };
  if (paying) return html`<${CreditSheet} client=${client} onClose=${() => setPaying(false)} />`;
  return html`<${Sheet} title=${`Reminder for ${about.client.name}`} onClose=${onClose}>
    <${Pick} label="How it sounds" value=${tone} onPick=${(next) => {
      setTone(next);
      setOwn(null);
    }} options=${Object.entries(TONE_NAMES)} />
    ${last && html`<p
      class="quiet">Last reminder: ${TONE_NAMES[last.tone].toLowerCase()}, ${shortDate(last.date)}.</p>`}
    ${credit > 0 && html`<div class="notice"><span>You hold <b>${format(credit)} Ks</b> of credit for them.</span>
      <button class="second" onClick=${() => setPaying(true)}>Use it first</button></div>`}
    ${tone === 'final' && !missing && html`<p>This one says that you stop new work and deliveries. Send it only if you mean it.</p>`}
    <div class="reminder"><${Text} label="Message" value=${text} 
      onInput=${(words) => setOwn({ text: words, facts })} lines="14" /></div>
    <${Main} missing=${missing} onClick=${copy}>Copy the words<//>
  <//>`;
}
