import { html, useState } from '../vendor/preact-htm.js';
import { longDate, shortDate } from '../engine/dates.js';
import { format, shareInOrder, sum } from '../engine/money.js';
import { receiptPaper } from '../engine/paper.js';
import * as rules from '../engine/rules/index.js';
import { creditOf, openInvoices, openOf } from '../engine/state.js';
import { cx, DateField, Ks, Main, Money, Pick, Rolling, Sheet, Switch, Text } from './parts.js';
import { Pages, printPaper } from './paper/pages.js';
import { problemWith, useForm, useOffice } from './store.js';

// One payment can close several invoices. It fills the earliest due date first, and every amount can be changed.
export function PaySheet({ client, invoice, onClose }) {
  const { book, today, say } = useOffice();
  const { send, busy, old } = useForm(rules.pay, client);
  const open = openInvoices(book, client).map((i) => ({ ...i, open: openOf(i) }));
  const chosen = open.find((i) => i.id === invoice);
  const [amount, setAmount] = useState(chosen?.open ?? sum(open, (i) => i.open));
  const [byHand, setByHand] = useState(invoice ? { [invoice]: chosen?.open ?? 0 } : null);
  const [form, setForm] = useState({ date: today, way: 'bank', ref: '' });
  const [keepRest, setKeepRest] = useState(false);
  const [saved, setSaved] = useState(null);
  const set = (key) => (value) => setForm((old) => ({ ...old, [key]: value }));
  if (saved) return html`<${ReceiptSheet} id=${saved} onClose=${onClose} />`;

  const order = chosen ? [chosen, ...open.filter((i) => i !== chosen)] : open;
  const shares = byHand
    ? open
        .map((i) => ({ invoice: i.id, amount: byHand[i.id] ?? 0 }))
        .filter((s) => s.amount)
    : shareInOrder(amount, order).shares;
  const shareOf = (id) => shares.find((s) => s.invoice === id)?.amount ?? 0;
  const rest = amount - sum(shares, (s) => s.amount);
  const input = { client, amount, shares, keepRest, ...form };
  const typeAmount = (n) => {
    setAmount(n);
    setByHand(null);
    setKeepRest(false);
  };
  const setShare = (id, n) => {
    setByHand({ ...Object.fromEntries(shares.map((s) => [s.invoice, s.amount])), [id]: n });
    setKeepRest(false);
  };
  const missing = busy ? '' : old || problemWith(rules.pay, book, input);
  const save = async () => {
    const id = await send(input);
    if (!id) return;
    say('Payment saved');
    setSaved(id);
  };

  return html`<${Sheet} title=${`Payment from ${book.clients[client].name}`} onClose=${onClose} wide>
    <div class="payment">
      <div class="pay-in">
        <${Money} label="They paid" value=${amount} onInput=${typeAmount} class="number big" autofocus />
        <div class="field"><span>How</span>
          <${Pick} label="How they paid" value=${form.way} onPick=${set('way')}
          options=${Object.entries(rules.WAYS)} /></div>
        <div class="two"><${DateField} label="On" value=${form.date} max=${today} onInput=${set('date')} />
          <${Text} label="Slip number" value=${form.ref} onInput=${set('ref')} maxlength="60" /></div>
      </div>
      <div class="pay-for"><h3>This money closes</h3>
        <ul class="shares">${order.map((i) => {
          const part = shareOf(i.id);
          return html`<li key=${i.id} class=${cx(part === i.open && 'closed', part > 0 && 'some')}
            style=${`--part:${part / i.open}`}>
            <span><b>${i.no}</b><small>due ${shortDate(i.due)}, ${format(i.open)} open</small></span>
            <${Money} value=${part} most=${i.open} onInput=${(n) => setShare(i.id, n)}
              aria-label=${`Amount for ${i.no}`} /></li>`;
        })}
        ${!order.length && html`<li class="quiet none">Nothing is open.</li>`}</ul>
        <p class=${cx('rest', rest < 0 && 'alert')}>
          <span>${rest < 0 ? 'Shared too much' : 'Not for an invoice'}</span>
          <${Rolling} of=${Math.abs(rest)} /></p>
        ${rest > 0 && html`<${Switch} label=${`Keep ${format(rest)} Ks as credit`} on=${keepRest}
          onChange=${setKeepRest} />`}
      </div>
    </div>
    <${Main} missing=${missing} busy=${busy} onClick=${save}>Save payment<//>
  <//>`;
}

export function PaperSheet({ title, paper, logo, onClose, children }) {
  return html`<${Sheet} title=${title} onClose=${onClose} wide>
    <div class="side-by-side">${children}<button class="second"
      onClick=${printPaper}>Print or PDF</button></div>
    <div class="paper-in"><${Pages} paper=${paper} logo=${logo} /></div>
  <//>`;
}

export function ReceiptSheet({ id, onClose }) {
  const { book } = useOffice();
  const [undoing, setUndoing] = useState(false);
  const payment = book.payments.get(id);
  if (!payment) return null;
  if (undoing) return html`<${UndoSheet} payment=${payment} onClose=${onClose} />`;
  return html`<${PaperSheet} title=${payment.no} paper=${receiptPaper(payment, rules.WAYS)}
    logo=${book.logos[payment.from.logo]} onClose=${onClose}>
    ${
      payment.undone
        ? html`<p class="alert">Taken back on ${longDate(payment.undone.date)}. ${payment.undone.reason}</p>`
        : html`<button class="text danger" onClick=${() => setUndoing(true)}>This payment is wrong</button>`
    }
  <//>`;
}

function UndoSheet({ payment, onClose }) {
  const { book, today, say } = useOffice();
  const { send, busy, old } = useForm(rules.undoPay, payment.client);
  const { fromInvoices, fromCredit } = rules.whereIs(book, payment);
  const [reason, setReason] = useState('');
  const input = { payment: payment.id, reason, date: today };
  const save = async () => {
    if (!(await send(input))) return;
    say(`${payment.no} was taken back`);
    onClose();
  };
  return html`<${Sheet} title=${`Take back ${payment.no}?`} onClose=${onClose}>
    ${fromInvoices > 0 && html`<p>The invoices open again for <${Ks} of=${fromInvoices} />.</p>`}
    ${fromCredit > 0 && html`<p><${Ks} of=${fromCredit} /> comes out of their credit. The credit of a client is one pot, so this can also be money from another payment.</p>`}
    <p class="quiet">The receipt stays in your list with your reason. A new print of it says void.</p>
    <${Text} label="What went wrong?" value=${reason} onInput=${setReason}
      placeholder="Typed for the wrong client" autofocus />
    <${Main} missing=${busy ? '' : old || problemWith(rules.undoPay, book, input)} busy=${busy}
      onClick=${save}>Take it back<//>
  <//>`;
}

// Uses the credit of a client for open invoices, or writes down that the money went back.
export function CreditSheet({ client, onClose }) {
  const { book, today, say } = useOffice();
  const [way, setWay] = useState('use');
  const use = useForm(rules.useCredit, client);
  const back = useForm(rules.refund, client);
  const credit = creditOf(book, client);
  const [amount, setAmount] = useState(credit);
  const [how, setHow] = useState('bank');
  const { shares } = shareInOrder(
    credit,
    openInvoices(book, client).map((i) => ({ id: i.id, open: openOf(i) })),
  );
  const isUse = way === 'use';
  const input = isUse ? { client, shares, date: today } : { client, amount, way: how, date: today };
  const { send, busy, old } = isUse ? use : back;
  const rule = isUse ? rules.useCredit : rules.refund;
  const save = async () => {
    if (!(await send(input))) return;
    say(isUse ? 'Credit used' : 'Written down');
    onClose();
  };
  return html`<${Sheet} title="Credit" onClose=${onClose}>
    <p class="figure"><${Rolling} of=${credit} /></p>
    <${Pick} label="What to do" value=${way} onPick=${setWay} options=${[
      ['use', 'Pay invoices with it'],
      ['back', 'Give it back'],
    ]} />
    ${
      isUse
        ? html`<ul class="plain-list">${shares.map((s) => html`<li key=${s.invoice}>
          <span>${book.invoices.get(s.invoice).no}</span><${Ks} of=${s.amount} /></li>`)}</ul>`
        : html`<${Money} label="You gave back" value=${amount} onInput=${setAmount} />
        <${Pick} label="How" value=${how} onPick=${setHow} options=${Object.entries(rules.WAYS)} />`
    }
    <${Main} missing=${busy ? '' : old || problemWith(rule, book, input)} busy=${busy}
      onClick=${save}>${isUse ? 'Use the credit' : 'Save'}<//>
  <//>`;
}
