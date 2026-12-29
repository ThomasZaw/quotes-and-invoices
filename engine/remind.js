import { longDate } from './dates.js';
import { format, sum } from './money.js';
import { daysLate } from './reports.js';
import { openOf } from './state.js';

export const TONE_NAMES = { friendly: 'Friendly', firm: 'Firm', final: 'Last reminder' };
// The last reminder can end a friendship, so only a person can choose it.
export const toneFor = (days) => (days > 14 ? 'firm' : 'friendly');

const count = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;

// Everything in the words that can change while somebody writes: the day, what is late and the credit.
export const factsOf = ({ invoices, today, credit }) =>
  JSON.stringify([
    today,
    credit,
    invoices.filter((invoice) => invoice.due < today).map((invoice) => [invoice.no, openOf(invoice)]),
  ]);

// The words to send. Every tone names the papers, the amount and how to pay, so nobody has to ask.
// credit is money of the client that we hold. earlier is the last reminder about one of these invoices.
export function reminderText({ tone, client, settings, invoices, today, credit = 0, earlier }) {
  const late = invoices.filter((invoice) => invoice.due < today);
  const total = sum(late, openOf);
  const toPay = `${format(total - credit)} Ks`;
  const oldest = Math.max(...late.map((invoice) => daysLate(invoice, today)));
  const lines = late.map(
    (i) =>
      `${i.no}: ${format(openOf(i))} Ks, due ${longDate(i.due)} (${count(daysLate(i, today), 'day')} ago)`,
  );
  if (credit) lines.push(`Your credit with us: ${format(credit)} Ks`);
  const list = lines.join('\n');
  const one = late.length === 1;
  const name = client.contact || client.name;

  const before = earlier ? `We wrote to you on ${longDate(earlier.date)}. ` : '';

  const words = {
    friendly: [
      `Hello ${name},`,
      `I hope you are well. This is a small reminder about ${one ? 'one invoice' : `${late.length} invoices`} from us.`,
      list,
      `${credit ? 'What is left to pay' : 'The total'} is ${toPay}. If you already paid, thank you, and please send us the slip so we can close it.`,
    ],
    firm: [
      `Dear ${name},`,
      `${one ? 'The invoice below is' : 'The invoices below are'} past the agreed date.`,
      list,
      `Please pay ${toPay} within 3 days, or tell us the day we can expect it. If something is wrong with ${one ? 'the invoice' : 'an invoice'}, tell us today and we will fix it.`,
    ],
    final: [
      `Dear ${name},`,
      `${before}${one ? 'The invoice below is' : 'The invoices below are'} still open. ${one ? 'It' : 'The oldest'} is now ${count(oldest, 'day')} late.`,
      list,
      `Please pay the full amount of ${toPay} within 7 days. Until then we have to stop new work and deliveries. If you need to pay in parts, call us this week and we will agree on dates.`,
    ],
  };
  const pay = settings.payTo && `How to pay:\n${settings.payTo}`;
  const from = [settings.name, settings.phone].filter(Boolean).join(', ');
  return [...words[tone], pay, [settings.signer, from].filter(Boolean).join('\n')]
    .filter(Boolean)
    .join('\n\n');
}
