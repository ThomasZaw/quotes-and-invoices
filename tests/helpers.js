import assert from 'node:assert/strict';
import { today } from '../engine/dates.js';
import { newDraft } from '../engine/drafts.js';
import * as rules from '../engine/rules/index.js';
import { apply, emptyBook } from '../engine/state.js';

export const DAY = today();
export const refuses = (work, words) =>
  assert.throws(work, (error) => error instanceof rules.NotAllowed && words.test(error.message));

let n = 0;
export const line = (price, qty = 1, more = {}) => ({
  id: `l${(n += 1)}`,
  text: `Item ${n}`,
  detail: '',
  qty,
  unit: 'pcs',
  price,
  off: null,
  cost: null,
  optional: false,
  ...more,
});
export const section = (...lines) => ({ id: `s${(n += 1)}`, title: '', lines });

// A small office with two clients, no tax and nothing sent yet.
export function smallOffice(settings = {}) {
  const book = emptyBook();
  const records = [];
  const run = (rule, input, id = `r${records.length + 1}`) => {
    const record = { id, at: Date.now() + records.length, ...rule(book, input) };
    records.push(record);
    apply(book, record);
    return id;
  };
  run(rules.settings, {
    name: 'Test office',
    rate: 0,
    terms: 7,
    validDays: 14,
    design: 'margin',
    colour: '#111111',
    look: 'studio',
    quoteNote: '',
    invoiceNote: '',
    payTo: '',
    signer: 'May',
    phone: '09',
    ...settings,
  });
  run(rules.client, { id: 'a', name: 'Alpha' });
  run(rules.client, { id: 'b', name: 'Beta' });
  const draft = (kind, more) => newDraft(kind, book.settings, DAY, { client: 'a', ...more });
  const agree = (lines, more = {}) => {
    const quote = run(rules.quote, draft('quote', { sections: [section(...lines)], ...more }));
    return run(rules.accept, { quote, version: 1, ticked: [], date: DAY });
  };
  const bill = (order, more) => run(rules.orderInvoice, { order, date: DAY, terms: 7, ...more });
  const sell = (price, more = {}) =>
    run(rules.invoice, draft('invoice', { sections: [section(line(price))], ...more }));
  const pay = (amount, shares = [], more = {}) =>
    run(rules.pay, {
      client: 'a',
      amount,
      date: DAY,
      way: 'cash',
      shares,
      keepRest: true,
      ...more,
    });
  return { book, records, run, draft, agree, bill, sell, pay };
}
