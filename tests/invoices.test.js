import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMonths, monthOf } from '../engine/dates.js';
import { sum } from '../engine/money.js';
import { invoicePaper } from '../engine/paper.js';
import * as rules from '../engine/rules/index.js';
import { checkBook, creditOf, leftToInvoice, openOf, owedBy } from '../engine/state.js';
import { DAY, line, refuses, section, smallOffice } from './helpers.js';

test('deposit, stage and final add up to the agreed total, tax included', () => {
  const { book, agree, bill } = smallOffice({ rate: 5 });
  const id = agree([line(1234567), line(33333, 0.5)]);
  const order = book.orders.get(id);
  const deposit = book.invoices.get(bill(id, { kind: 'deposit', percent: 50 }));
  assert.equal(deposit.total, Math.floor(order.total / 2));
  bill(id, { kind: 'stage', percent: 33.33 });
  bill(id, { kind: 'final' });
  assert.equal(
    sum(order.invoices, (i) => i.total),
    order.total,
  );
  assert.equal(
    sum(order.invoices, (i) => i.tax),
    order.tax,
  );
  refuses(() => bill(id, { kind: 'final' }), /already invoiced/);
});

test('an order is never invoiced for more than was agreed', () => {
  const { agree, bill } = smallOffice();
  const id = agree([line(1000)]);
  bill(id, { kind: 'deposit', amount: 600 });
  refuses(() => bill(id, { kind: 'stage', amount: 401 }), /change order/);
  refuses(() => bill(id, { kind: 'stage', percent: 50 }), /change order/);
  refuses(() => bill(id, { kind: 'stage', amount: 0 }), /how much/);
  bill(id, { kind: 'stage', amount: 400 });
});

test('the final invoice lists the work and takes off the earlier invoices', () => {
  const { book, agree, bill } = smallOffice({ rate: 5 });
  const id = agree([line(1000), line(3000)]);
  bill(id, { kind: 'deposit', percent: 50 });
  const paper = invoicePaper(book.invoices.get(bill(id, { kind: 'final' })));
  assert.equal(paper.body.length, 2);
  const [subtotal, tax, agreed, before] = paper.totals.map(([, amount]) => amount);
  assert.equal(subtotal + tax, agreed);
  assert.equal(agreed + before, paper.grand[1]);
});

test('one payment for several invoices, and the rest stays as credit', () => {
  const { book, sell, pay, run } = smallOffice();
  const [one, two] = [sell(1000), sell(500)];
  pay(1700, [
    { invoice: one, amount: 1000 },
    { invoice: two, amount: 200 },
  ]);
  assert.equal(openOf(book.invoices.get(one)), 0);
  assert.equal(openOf(book.invoices.get(two)), 300);
  assert.equal(creditOf(book, 'a'), 500);
  run(rules.useCredit, { client: 'a', date: DAY, shares: [{ invoice: two, amount: 300 }] });
  assert.equal(creditOf(book, 'a'), 200);
  assert.equal(owedBy(book, 'a'), 0);
  refuses(
    () => run(rules.refund, { client: 'a', amount: 201, way: 'cash', date: DAY }),
    /more credit/,
  );
  run(rules.refund, { client: 'a', amount: 200, way: 'cash', date: DAY });
  assert.equal(creditOf(book, 'a'), 0);
  checkBook(book);
});

test('money cannot be shared twice, too much, or to another client', () => {
  const { sell, pay } = smallOffice();
  const mine = sell(1000);
  const other = sell(1000, { client: 'b' });
  refuses(() => pay(2000, [{ invoice: mine, amount: 1001 }]), /needs less/);
  refuses(() => pay(500, [{ invoice: mine, amount: 600 }]), /more money than there is/);
  refuses(() => pay(500, [{ invoice: other, amount: 100 }]), /this client/);
  refuses(
    () =>
      pay(500, [
        { invoice: mine, amount: 100 },
        { invoice: mine, amount: 100 },
      ]),
    /there twice/,
  );
  refuses(() => pay(500, [{ invoice: mine, amount: -5 }]), /Check the amount/);
  refuses(() => pay(0), /how much/);
  refuses(() => pay(10, [], { date: '2999-01-01' }), /future/);
});

test('a credit note on a paid invoice becomes credit for the client', () => {
  const { book, sell, pay, run } = smallOffice({ rate: 5 });
  const id = sell(1000);
  pay(850, [{ invoice: id, amount: 850 }]);
  run(rules.creditNote, {
    invoice: id,
    amount: 500,
    reason: 'Broken',
    meaning: 'cheaper',
    date: DAY,
  });
  const invoice = book.invoices.get(id);
  assert.deepEqual([invoice.credited, invoice.paid, openOf(invoice)], [500, 550, 0]);
  assert.equal(creditOf(book, 'a'), 300);
  refuses(
    () =>
      run(rules.creditNote, { invoice: id, amount: 551, reason: 'x', meaning: 'again', date: DAY }),
    /more than what is left/,
  );
  run(rules.creditNote, {
    invoice: id,
    amount: 550,
    reason: 'All back',
    meaning: 'again',
    date: DAY,
  });
  assert.equal(invoice.creditedTax, invoice.tax);
  assert.equal(book.accounts.sales, 0);
  assert.equal(book.accounts.tax, 0);
  assert.equal(creditOf(book, 'a'), 850);
  checkBook(book);
});

test('a credit note on an order either frees the amount or lowers the price', () => {
  const { book, agree, bill, run } = smallOffice({ rate: 5 });
  const id = agree([line(1000)]);
  const order = book.orders.get(id);
  const invoice = bill(id, { kind: 'final' });
  run(rules.creditNote, {
    invoice,
    amount: 200,
    reason: 'Wrong amount',
    meaning: 'again',
    date: DAY,
  });
  assert.equal(leftToInvoice(order), 200);
  run(rules.creditNote, {
    invoice,
    amount: 100,
    reason: 'Late work',
    meaning: 'cheaper',
    date: DAY,
  });
  assert.deepEqual([leftToInvoice(order), order.total], [200, 950]);
  bill(id, { kind: 'final' });
  checkBook(book);
});

test('a payment typed by mistake can be taken back, while the client has enough credit', () => {
  const { book, sell, pay, run } = smallOffice();
  const [one, two] = [sell(1000), sell(500)];
  const payment = pay(1300, [{ invoice: one, amount: 1000 }]);
  run(rules.useCredit, { client: 'a', date: DAY, shares: [{ invoice: two, amount: 300 }] });
  refuses(
    () => run(rules.undoPay, { payment, reason: 'Wrong client', date: DAY }),
    /not have enough credit/,
  );
  pay(300);
  run(rules.undoPay, { payment, reason: 'Wrong client', date: DAY });
  assert.equal(openOf(book.invoices.get(one)), 1000);
  assert.equal(owedBy(book, 'a'), 1200);
  assert.equal(creditOf(book, 'a'), 0);
  refuses(() => run(rules.undoPay, { payment, reason: 'Again', date: DAY }), /already taken back/);
  checkBook(book);
});

test('a monthly invoice is made once for each month', () => {
  const { book, run, draft } = smallOffice();
  const from = addMonths(monthOf(DAY), -2);
  const lines = [section(line(900, 1, { text: 'Care for {month}' }))];
  const id = run(rules.repeat, draft('repeat', { day: 1, from, sections: lines, terms: 7 }));
  const plan = () => book.repeats[id];
  assert.equal(rules.monthsDue(plan(), DAY).length, 3);
  const issue = (month) => run(rules.issueRepeat, { repeat: id, month, date: DAY });
  const invoice = book.invoices.get(issue(from));
  assert.ok(!invoice.sections[0].lines[0].text.includes('{'));
  refuses(() => issue(from), /already invoiced/);
  refuses(() => issue(addMonths(monthOf(DAY), 1)), /too early/);
  run(rules.skipRepeat, { repeat: id, month: addMonths(from, 1), reason: 'Closed', date: DAY });
  refuses(() => issue(addMonths(from, 1)), /skip/);
  run(
    rules.repeat,
    draft('repeat', { repeat: id, after: 1, day: 1, from, sections: lines, terms: 30 }),
  );
  assert.deepEqual(rules.monthsDue(plan(), DAY), [monthOf(DAY)]);
  run(rules.stopRepeat, { repeat: id, date: `${from}-15` });
  assert.deepEqual(rules.monthsDue(plan(), DAY), []);
});

test('the example in PLAN.md is true', () => {
  const { book, agree, bill } = smallOffice({ rate: 5 });
  const id = agree([line(1333, 500), line(250001, 1.5)], { off: { kind: 'percent', value: 3 } });
  bill(id, { kind: 'deposit', percent: 33.33 });
  bill(id, { kind: 'stage', percent: 33.33 });
  bill(id, { kind: 'final' });
  const { total, invoices } = book.orders.get(id);
  assert.equal(total, 1060770);
  assert.deepEqual(
    invoices.map((i) => [i.base, i.tax, i.total]),
    [
      [336719, 16835, 353554],
      [336718, 16836, 353554],
      [336820, 16842, 353662],
    ],
  );
});
