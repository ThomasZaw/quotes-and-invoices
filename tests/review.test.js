import { disk } from './fakebrowser.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autosave, edited } from '../engine/autosave.js';
import { fromBackup, toBackup } from '../engine/backup.js';
import {
  addDays,
  addMonths,
  lastMonth,
  monthOf,
  startOf,
  today,
  untilMidnight,
} from '../engine/dates.js';
import {
  copyOf,
  draftTotal,
  lastDay,
  moveTo,
  newDraft,
  nextVersion,
  readDraft,
  repeatOf,
  takeOut,
} from '../engine/drafts.js';
import { changesOf, OVERTAKEN, problemOf, type } from '../engine/edits.js';
import { NEW_WORK, OLD_FORM, openOffice } from '../engine/log.js';
import { sum } from '../engine/money.js';
import { paginate, shorter } from '../engine/pages.js';
import { changePaper, invoicePaper, receiptPaper, statementPaper } from '../engine/paper.js';
import { readNumber } from '../engine/readnumber.js';
import { factsOf, reminderText, toneFor } from '../engine/remind.js';
import { replay } from '../engine/replay.js';
import { ageing, expected, profit, statement, wonAndLost } from '../engine/reports.js';
import * as rules from '../engine/rules/index.js';
import {
  checkBook,
  creditOf,
  emptyBook,
  lastMoney,
  latest,
  openInvoices,
  orderStatus,
  owedBy,
  reminderFor,
} from '../engine/state.js';
import { buildSample } from '../samples/build.js';
import { COMPANIES } from '../samples/companies.js';
import { DAY, line, refuses, section, smallOffice } from './helpers.js';

// One test for each mistake that a second reviewer found. Every test fails without its fix.

// ---- Backup

function backupOf(change) {
  const { records, draft, sell, run } = smallOffice();
  const invoice = sell(1000);
  run(rules.creditNote, { invoice, amount: 100, reason: 'x', meaning: 'again', date: DAY });
  const file = {
    records: structuredClone(records),
    drafts: [{ ...draft('quote', { sections: [section(line(5))] }), at: 1 }],
  };
  change(file, file.records.find((record) => record.type === 'invoice').data);
  return () => fromBackup(toBackup(file));
}

test('a backup with a changed price, reference, date or id is refused', () => {
  assert.equal(backupOf(() => {})().records.length, 5);
  const wrong = {
    price: (file, invoice) => (invoice.sections[0].lines[0].price = 9000),
    'paper name': (file, invoice) => (invoice.to.name = 'Another client'),
    client: (file, invoice) => (invoice.client = 'nobody'),
    date: (file, invoice) => (invoice.due = '2026-02-31'),
    settings: ({ records }) => (records[0].data.validDays = 'soon'),
    id: ({ records }) => (records[3].id = ''),
    'same id twice': ({ records }) => (records[4].id = records[3].id),
    time: ({ records }) => (records[3].at = 'yesterday'),
    type: ({ records }) => (records[3].type = 'toString'),
    record: ({ records }) => (records[2] = null),
  };
  for (const [name, change] of Object.entries(wrong))
    assert.throws(backupOf(change), /damaged/, name);
});

test('a backup with a broken draft is refused, and such a draft does not break a screen', () => {
  const wrong = [
    ({ drafts }) => (drafts[0].sections = [{ lines: [null] }]),
    ({ drafts }) => (drafts[0].sections = [null]),
    ({ drafts }) => (drafts[0].sections = 'none'),
    ({ drafts }) => (drafts[0].id = 5),
    ({ drafts }) => drafts.push(null),
    (file) => (file.drafts = 'none'),
  ];
  for (const change of wrong) assert.throws(backupOf(change), /damaged/);
  const { book, draft } = smallOffice();
  const odd = readDraft(book, draft('quote', { sections: [{ lines: [null] }, null] }), DAY);
  assert.equal(odd.sections[0].lines[0].qty, 1);
});

test('an office with only a name has every setting the screens need', () => {
  const { book, run } = smallOffice();
  assert.ok(Object.keys(rules.DEFAULTS).every((key) => key in emptyBook().settings));
  refuses(() => run(rules.settings, { validDays: 0 }), /1 to 365/);
  assert.equal(newDraft('quote', emptyBook().settings, DAY).until, addDays(DAY, 30));
  const start = { id: 'a', at: Date.now(), ...rules.settings(emptyBook(), { name: 'New' }) };
  assert.equal(fromBackup(toBackup({ records: [start], drafts: [] })).records.length, 1);
  assert.equal(book.settings.taxName, 'Commercial tax');
});

test('all three samples come back from a backup', () => {
  for (const info of Object.values(COMPANIES)) {
    const sample = buildSample(info);
    assert.deepEqual(fromBackup(toBackup(sample)).records.length, sample.records.length);
  }
});

// ---- Drafts and two windows. The fake browser never passes messages, so every window is out of date.

let offices = 0;
async function twoWindows() {
  const name = `test-${(offices += 1)}`;
  const one = await openOffice(name);
  await one.run(rules.settings, { name: 'Test' });
  await one.run(rules.client, { id: 'a', name: 'Alpha' });
  const draft = newDraft('invoice', one.book.settings, DAY, {
    client: 'a',
    sections: [section(line(100000))],
  });
  await one.addDraft(draft);
  return { one, two: await openOffice(name), id: draft.id, name };
}

test('two windows can write on one draft and both changes stay', async () => {
  const { one, two, id } = await twoWindows();
  await Promise.all([
    one.changeDraft(id, (draft) => ({ ...draft, title: 'From one' })),
    two.changeDraft(id, (draft) => ({ ...draft, notes: 'From two' })),
  ]);
  const { drafts } = await one.everything();
  assert.deepEqual([drafts[0].title, drafts[0].notes], ['From one', 'From two']);
});

test('a finished or deleted draft does not come back from another window', async () => {
  const { one, two, id } = await twoWindows();
  const [draft] = one.drafts;
  await one.run(rules.invoice, draft, id, { draft });
  assert.equal(await two.changeDraft(id, (old) => ({ ...old, title: 'Late' })), null);
  assert.equal((await one.everything()).drafts.length, 0);

  const second = await twoWindows();
  await second.one.dropDraft(second.id);
  assert.equal(await second.two.changeDraft(second.id, (old) => old), null);
  const [gone] = second.two.drafts.length ? second.two.drafts : [{ ...draft, id: second.id }];
  await assert.rejects(second.two.run(rules.invoice, gone, gone.id, { draft: gone }), /changed/);
});

test('a draft that somebody changed cannot be finished without looking', async () => {
  const { one, two, id } = await twoWindows();
  const [old] = two.drafts;
  await one.changeDraft(id, (draft) => ({ ...draft, title: 'New title' }));
  await assert.rejects(
    two.run(rules.invoice, old, id, { draft: old }),
    /changed in another window/,
  );
  await two.run(rules.invoice, two.drafts[0], id, { draft: two.drafts[0] });
  assert.equal(two.book.invoices.get(id).title, 'New title');
});

test('saving goes on after the disk was full, and nothing is lost', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { one, id } = await twoWindows();
  const states = [];
  const saver = autosave({
    write: (change) => one.changeDraft(id, change),
    onSaved() {},
    onState: (state) => states.push(state),
    wait: 5,
  });
  disk.full = true;
  saver.add({ title: 'Written while the disk was full' });
  await saver.save();
  assert.equal(states.at(-1), 'failed');
  assert.ok(saver.isWaiting());
  disk.full = false;
  saver.add({ notes: 'Written later' });
  await saver.save();
  assert.equal(states.at(-1), 'saved');
  assert.ok(!saver.isWaiting());
  const [draft] = (await one.everything()).drafts;
  assert.deepEqual(
    [draft.title, draft.notes],
    ['Written while the disk was full', 'Written later'],
  );

  disk.full = true;
  saver.add({ title: 'Nobody writes any more' });
  await saver.save();
  disk.full = false;
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal((await one.everything()).drafts[0].title, 'Nobody writes any more');
});

test('a change is made on top of the newest draft, not instead of it', () => {
  const add = (word) => (draft) => ({ words: [...draft.words, word] });
  assert.deepEqual([add('a'), add('b')].reduce(edited, { id: 1, words: [] }).words, ['a', 'b']);
});

test('two windows cannot record the same payment', async () => {
  const { one, two, id } = await twoWindows();
  await one.run(rules.invoice, one.drafts[0], id, { draft: one.drafts[0] });
  const form = { client: 'a', amount: 50000, way: 'bank', date: DAY, ref: 'A1' };
  const input = { ...form, shares: [{ invoice: id, amount: 50000 }] };
  const three = await openOffice(`test-${offices}`);
  const since = { client: 'a', last: lastMoney(three.book, 'a') };
  await three.run(rules.pay, input, 'first', { since });
  // A part payment, so the invoice still has room for it and only "since" can see the second one.
  const again = { ...input, ref: '' };
  await assert.rejects(two.run(rules.pay, again, 'second', { since }), { message: OLD_FORM });
  assert.equal(await three.run(rules.pay, input, 'first', { since }), 'first');
  assert.deepEqual([two.book.accounts.money, owedBy(two.book, 'a')], [50000, 50000]);
});

test('money without an invoice becomes credit only when somebody says so', () => {
  const { book, sell, pay } = smallOffice();
  const id = sell(1000);
  const shares = [{ invoice: id, amount: 1000 }];
  refuses(() => pay(1500, shares, { keepRest: false }), /500 Ks that no invoice needs/);
  pay(1000, shares, { keepRest: false });
  refuses(() => pay(1000, [], { keepRest: false }), /1,000 Ks that no invoice needs/);
  assert.equal(creditOf(book, 'a'), 0);
});

test('one slip number is one payment', () => {
  const { run, pay } = smallOffice();
  const first = pay(100, [], { way: 'kbz', ref: 'ab12' });
  refuses(() => pay(100, [], { way: 'kbz', ref: ' AB12 ' }), /already on receipt R-/);
  pay(100, [], { way: 'wave', ref: 'ab12' });
  pay(100, [], { way: 'kbz' });
  pay(100, [], { way: 'kbz' });
  run(rules.undoPay, { payment: first, reason: 'Wrong client', date: DAY });
  pay(100, [], { way: 'kbz', ref: 'ab12' });
});

// ---- Money rules

const aboutLate = (book, more) => ({
  client: book.clients.a,
  settings: book.settings,
  invoices: openInvoices(book, 'a'),
  today: DAY,
  credit: creditOf(book, 'a'),
  earlier: reminderFor(book, openInvoices(book, 'a')),
  ...more,
});

test('a reminder takes off the credit, and nobody is asked for money we already hold', () => {
  const { book, sell, pay, run } = smallOffice();
  sell(100000, { date: addDays(DAY, -60) });
  pay(30000);
  for (const tone of rules.TONES)
    assert.match(reminderText(aboutLate(book, { tone })), /credit with us: 30,000[^]*70,000 Ks/);
  pay(70000);
  refuses(() => run(rules.remind, { client: 'a', tone: 'firm', date: DAY }), /Use the credit/);
});

test('the last reminder is a choice, and it names an earlier one only when there was one', () => {
  assert.equal(toneFor(500), 'firm');
  const { book, sell, run } = smallOffice();
  sell(1000, { date: addDays(DAY, -60) });
  assert.doesNotMatch(reminderText(aboutLate(book, { tone: 'final' })), /wrote/);
  run(rules.remind, { client: 'a', tone: 'friendly', date: DAY });
  assert.match(reminderText(aboutLate(book, { tone: 'final' })), /We wrote to you on/);
});

const totalsAddUp = (paper) => {
  const rows = sum(paper.body, (row) => row.amount ?? 0);
  const work = sum(
    paper.body.filter((row) => row.amount > 0),
    (row) => row.amount,
  );
  const amountOf = (name) => paper.totals.find(([label]) => label.startsWith(name))?.[1];
  return { rows, work, amountOf };
};

test('the final invoice explains a price that a credit note made lower', () => {
  for (const rate of [0, 5]) {
    const { book, agree, bill, run } = smallOffice({ rate });
    const id = agree([line(100000)]);
    const deposit = bill(id, { kind: 'deposit', amount: 40000 });
    const note = run(rules.creditNote, {
      invoice: deposit,
      amount: 10000,
      reason: 'x',
      meaning: 'cheaper',
      date: DAY,
    });
    const record = book.invoices.get(bill(id, { kind: 'final' }));
    const paper = invoicePaper(record);
    const { work, amountOf } = totalsAddUp(paper);
    assert.ok(paper.totals.some(([label]) => label.includes(book.credits.get(note).no)));
    assert.equal(work, amountOf('Work'));
    const lower = amountOf('Price lowered');
    const tax = amountOf('Commercial tax') ?? 0;
    assert.equal(work + lower + tax, amountOf('Agreed total'));
    assert.equal(amountOf('Agreed total') + amountOf('Less'), paper.grand[1]);
    // A later credit note must not change this paper.
    run(rules.creditNote, {
      invoice: record.id,
      amount: 100,
      reason: 'x',
      meaning: 'cheaper',
      date: DAY,
    });
    assert.deepEqual(invoicePaper(record), paper);
  }
});

test('a change order cannot leave tax that no invoice can ask for', () => {
  const { book, run, draft, agree, bill } = smallOffice({ rate: 5 });
  const goods = line(1, 100000);
  const id = agree([goods]);
  const order = book.orders.get(id);
  const invoice = bill(id, { kind: 'stage', amount: 104999 });
  const less = () =>
    run(
      rules.change,
      draft('change', { order: id, sections: [], takes: [{ line: goods.id, qty: 1 }] }),
    );
  refuses(less, /tax on the invoices/);
  run(rules.creditNote, { invoice, amount: 1000, reason: 'x', meaning: 'again', date: DAY });
  less();
  bill(id, { kind: 'final' });
  assert.equal(
    sum(order.invoices, (i) => i.tax - i.creditedTax),
    order.tax,
  );
  checkBook(book);
  order.tax += 1;
  order.base -= 1;
  assert.throws(() => checkBook(book), /different tax/);
});

test('letters stay with the first kind of paper that used them', () => {
  const { run, sell, pay } = smallOffice();
  sell(100);
  const letters = { invoice: 'NEW', receipt: 'INV' };
  refuses(() => run(rules.settings, { letters }), /INV belongs to invoices/);
  run(rules.settings, { letters: { invoice: 'NEW' } });
  sell(100);
  run(rules.settings, { letters: { invoice: 'INV' } });
  pay(1);
});

test('nothing that moves money can be from tomorrow', () => {
  const { run, draft, sell, agree, bill } = smallOffice();
  const date = addDays(DAY, 1);
  const quote = run(rules.quote, draft('quote', { date, sections: [section(line(5))] }));
  const invoice = sell(100);
  const order = agree([line(100)]);
  const future = [
    () => sell(100, { date }),
    () => bill(order, { kind: 'final', date }),
    () => run(rules.creditNote, { invoice, amount: 5, reason: 'x', meaning: 'again', date }),
    () => run(rules.change, draft('change', { order, date, sections: [section(line(5))] })),
    () => run(rules.accept, { quote, version: 1, date }),
    () => run(rules.decline, { quote, version: 1, reason: 'x', date }),
  ];
  for (const work of future) refuses(work, /in the future/);
});

test('a percent or an amount, never the other one by accident', () => {
  const { book, agree } = smallOffice();
  const order = book.orders.get(agree([line(100000)]));
  assert.equal(rules.amountFor(order, { kind: 'stage', percent: 0, amount: 25000 }), 0);
  assert.equal(rules.amountFor(order, { kind: 'stage', percent: 10, amount: 25000 }), 10000);
  assert.equal(rules.amountFor(order, { kind: 'stage', amount: 25000 }), 25000);
  refuses(() => rules.amountFor(order, { kind: 'stage', percent: 1.234 }), /between 0 and 100/);
});

test('typed and pasted numbers are read right or refused with words', () => {
  const whole = {
    '45,600': 45600,
    '45,600.00': 45600,
    '45,600.00 Ks': 45600,
    ' 45600 ': 45600,
    '၁၂၃၄၅': 12345,
    '၄၅,၆၀၀': 45600,
    '45,6007': 456007,
    '1,234,567': 1234567,
    0: 0,
  };
  for (const [text, value] of Object.entries(whole))
    assert.deepEqual(readNumber(text), { value, wrong: '' }, text);
  for (const text of [
    '-5000',
    '45.600,00',
    '45,600.50',
    '12 000',
    'abc',
    '1e5',
    '.',
    '9999999999999',
  ])
    assert.ok(readNumber(text).wrong && readNumber(text).value === 0, text);

  const part = (text, more) => readNumber(text, { decimals: 3, ...more });
  assert.equal(part('1,000').value, 1000);
  assert.equal(part('1,000.5').value, 1000.5);
  assert.equal(part('၁၂.၅').value, 12.5);
  assert.equal(part('12.').value, 12);
  for (const text of ['1,5', '1.2345', '1,00', '-1']) assert.ok(part(text).wrong, text);
  assert.match(part('101', { most: 100 }).wrong, /100 at most/);
  assert.equal(readNumber('').value, null);
});

test('taking a payment back says how much comes from invoices and how much from the credit', () => {
  const { book, sell, pay } = smallOffice();
  const id = pay(130, [{ invoice: sell(100), amount: 100 }]);
  const { fromInvoices, fromCredit } = rules.whereIs(book, book.payments.get(id));
  assert.deepEqual([fromInvoices, fromCredit], [100, 30]);
});

test('a cost of zero is a cost, and an empty cost is not', () => {
  const { book, sell } = smallOffice();
  sell(0, { sections: [section(line(500, 1, { cost: 0 }))] });
  sell(0, { sections: [section(line(500, 1, { cost: null }))] });
  const { jobs, unknown, profit: made } = profit(book, DAY, DAY);
  assert.deepEqual([jobs.length, unknown.length, made], [1, 1, 500]);
});

// ---- Every month, dates and answers

function monthly(day = 1, months = 2) {
  const office = smallOffice();
  const from = addMonths(monthOf(DAY), -months);
  const plan = { day, from, sections: [section(line(100000))], terms: 7 };
  const id = office.run(rules.repeat, office.draft('repeat', plan));
  return { ...office, id, from };
}

test('months that nobody invoiced yet stay in the expected money', () => {
  const { book, run, id, from } = monthly();
  const weekly = () => sum(expected(book, DAY, 2).weeks, (week) => week.monthly);
  const waiting = rules.monthsDue(book.repeats[id], DAY).length;
  assert.equal(waiting, 3);
  const before = weekly();
  assert.ok(before >= 300000);
  run(rules.issueRepeat, { repeat: id, month: from, date: DAY });
  assert.equal(weekly(), before - 100000);
});

test('a stopped monthly invoice still has its old months, and an old draft cannot start it again', () => {
  const { book, run, id, from } = monthly();
  const old = repeatOf(book.repeats[id], book.settings, DAY);
  run(rules.stopRepeat, { repeat: id, date: DAY });
  const waiting = () => rules.monthsDue(book.repeats[id], DAY).length;
  assert.equal(waiting(), 3);
  assert.equal(
    sum(expected(book, DAY, 8).weeks, (week) => week.monthly),
    300000,
  );
  refuses(() => run(rules.repeat, old), /was stopped/);
  run(rules.issueRepeat, { repeat: id, month: from, date: DAY });
  run(rules.skipRepeat, { repeat: id, month: addMonths(from, 1), reason: 'x', date: DAY });
  assert.equal(waiting(), 1);
});

test('two windows cannot both change a monthly invoice', () => {
  const { book, run, id } = monthly();
  const [one, two] = [1, 2].map(() => repeatOf(book.repeats[id], book.settings, DAY));
  run(rules.repeat, one);
  refuses(() => run(rules.repeat, two), /another window/);
});

test('the day and the period move on at midnight', () => {
  assert.equal(untilMidnight(new Date('2026-12-31T23:59:00+06:30')), 60000);
  assert.equal(startOf('2026-12-31', 1), '2026-12-01');
  assert.equal(startOf('2027-01-01', 1), '2027-01-01');
  assert.equal(startOf('2027-01-01', 6), '2026-08-01');
  assert.equal(startOf('2028-02-29', 12), '2027-03-01');
});

test('an answer is only for the version and the quotation that waits', () => {
  const { book, run, draft } = smallOffice();
  const date = addDays(DAY, -30);
  const lines = { date, until: addDays(DAY, -1), sections: [section(line(1000))] };
  const quote = run(rules.quote, draft('quote', lines));
  run(rules.quote, draft('quote', { ...lines, quote, after: 1 }));
  const no = { quote, reason: 'x', date: DAY };
  refuses(() => run(rules.decline, { ...no, version: 1 }), /Version 2 is the newest/);
  run(rules.decline, { ...no, version: 2 });
  refuses(() => run(rules.accept, { quote, version: 2, date: DAY }), /already closed/);
  assert.equal(latest(book.quotes.get(quote)).version, 2);
});

// ---- Papers

test('a receipt that was taken back says void', () => {
  const { book, run, pay } = smallOffice();
  const payment = pay(100);
  const paper = () => receiptPaper(book.payments.get(payment), rules.WAYS);
  assert.ok(!paper().void);
  run(rules.undoPay, { payment, reason: 'Wrong client', date: DAY });
  assert.match(paper().void, /taken back/);
});

test('a statement does not call a credit note a payment', () => {
  const { book, sell, run } = smallOffice();
  const invoice = sell(100000);
  run(rules.creditNote, { invoice, amount: 20000, reason: 'x', meaning: 'cheaper', date: DAY });
  const sheet = statement(book, 'a', DAY, DAY);
  assert.deepEqual([sheet.added, sheet.takenOff, sheet.end], [100000, 20000, 80000]);
  const { settings: from } = book;
  const paper = statementPaper({ from, first: DAY, last: DAY, sheet, groups: [], credit: 0 });
  assert.deepEqual(paper.heads.slice(2), ['Added', 'Taken off', 'Balance']);
});

test('sixty earlier invoices become rows, so they can go on over many pages', () => {
  const { book, agree, bill } = smallOffice({ rate: 5 });
  const id = agree([line(1000000)]);
  for (let i = 0; i < 60; i += 1) bill(id, { kind: 'stage', amount: 10000, label: `Part ${i}` });
  const paper = invoicePaper(book.invoices.get(bill(id, { kind: 'final' })));
  assert.equal(paper.body.filter((row) => row.amount < 0).length, 60);
  assert.ok(paper.totals.length <= 5);
  const { work, amountOf } = totalsAddUp(paper);
  assert.equal(work, amountOf('Subtotal'));
  assert.equal(amountOf('Agreed total') + amountOf('Already invoiced'), paper.grand[1]);
});

test('a very long note is cut between sentences, and no word is lost', () => {
  const text = 'We come on Monday and look at the wall. '.repeat(75).trim();
  const parts = shorter(text);
  assert.ok(parts.every((part) => part.length <= 600 && part.endsWith('.')));
  assert.equal(parts.join(' '), text);
  assert.equal(shorter('a'.repeat(1500)).join(''), 'a'.repeat(1500));
  const rooms = { first: 300, next: 500, head: 20 };
  assert.ok(
    paginate(
      parts.map(() => ({ height: 140 })),
      rooms,
    ).length > 1,
  );
  const { book, run } = smallOffice();
  run(rules.settings, { payTo: 'A bank\n'.repeat(40) });
  assert.equal(book.settings.payTo.split('\n').length, 8);
});

test('the sample does not charge for tiles and wood on the same floor', () => {
  const text = JSON.stringify(COMPANIES.site.jobs);
  assert.match(text, /Wood pattern[^\]]*only the extra price/);
});

// ---- The second look, 29 December 2026

test('a restore never throws away work that came after the question', async () => {
  const { one, two } = await twoWindows();
  const old = await one.everything();
  const seen = await one.mark();
  await two.run(rules.client, { id: 'b', name: 'Beta' });
  await assert.rejects(one.replaceWith(old, seen), { message: NEW_WORK });
  assert.equal((await one.everything()).records.length, 3);

  const again = await one.mark();
  const both = await Promise.allSettled([one.replaceWith(old, again), two.replaceWith(old, again)]);
  assert.deepEqual(both.map(({ status }) => status), ['fulfilled', 'rejected']);
});

test('a window that missed a restore cannot save into the new office', async () => {
  const { one, two, id } = await twoWindows();
  await one.replaceWith({ records: [(await one.everything()).records[0]], drafts: [] });
  const [draft] = two.drafts;
  await assert.rejects(two.run(rules.invoice, draft, id), /replaced in another window/);
  await assert.rejects(two.addDraft(draft), /replaced/);
  await assert.rejects(two.changeDraft(id, (old) => old), /replaced/);
  assert.equal((await one.everything()).records.length, 1);
});

test('two windows that open a new office together fill it once', async () => {
  const name = `test-${(offices += 1)}`;
  const windows = await Promise.all([openOffice(name), openOffice(name)]);
  const make = () => buildSample(COMPANIES.studio);
  const filled = await Promise.all(windows.map((log) => log.startWith(make)));
  assert.deepEqual(filled, [true, false]);
  assert.equal((await windows[0].everything()).records.length, make().records.length);
});

test('an old form saves only what was typed, on top of the newest', () => {
  const opened = { payTo: 'KBZPay 1', phone: '09 1', name: 'Test' };
  const newest = { ...opened, payTo: 'KBZPay 2' };
  const typed = type(type({}, opened, 'phone', '09'), opened, 'phone', '09 2');
  assert.deepEqual([changesOf(typed), problemOf(typed, newest)], [{ phone: '09 2' }, '']);
  assert.deepEqual(changesOf(type(typed, opened, 'phone', '09 1')), {});
  const both = type(typed, opened, 'payTo', 'KBZPay 3');
  assert.equal(problemOf(both, newest), OVERTAKEN);
  assert.equal(problemOf(both, { ...opened, payTo: 'KBZPay 3' }), '');
});

test('a change order counts as new money for a form that is open', () => {
  const { book, run, draft, agree } = smallOffice();
  const order = agree([line(100000)]);
  const before = lastMoney(book, 'a');
  run(rules.change, draft('change', { order, takes: [], sections: [section(line(5000))] }));
  assert.notEqual(lastMoney(book, 'a'), before);
});

test('what the screen saw is checked again on the newest office', async () => {
  const { one, two } = await twoWindows();
  await one.run(rules.settings, { terms: 30 });
  const still = ({ settings }) => (settings.terms === 7 ? '' : 'The days changed.');
  await assert.rejects(two.run(rules.settings, { rate: 5 }, 'x', { still }), /days changed/);
});

test('a record that cannot be opened again is not saved', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { one } = await twoWindows();
  const bad = [
    () => ({ type: 'settings', data: { validDays: 'soon' } }),
    () => ({ type: 'client', data: { id: 'x', name: '' } }),
  ];
  for (const rule of bad) await assert.rejects(one.run(rule, {}), /not saved/);
  assert.equal((await one.everything()).records.length, 2);
});

test('an office that cannot open still gives its records and takes a backup', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { one, name } = await twoWindows();
  const good = await one.everything();
  await one.replaceWith({ records: good.records, drafts: [] });
  // A record from outside the rules, like a damaged disk would leave behind.
  const request = indexedDB.open(name);
  await new Promise((resolve) => (request.onsuccess = resolve));
  const transaction = request.result.transaction(['records'], 'readwrite');
  transaction.objectStore('records').add({ id: 'bad', at: 1, type: 'invoice', data: {} });
  await new Promise((resolve) => (transaction.oncomplete = resolve));

  const log = await openOffice(name);
  assert.ok(log.broken);
  assert.equal((await log.everything()).records.length, 3);
  await log.replaceWith(good, await log.mark());
  assert.equal(log.broken, null);
  assert.equal(log.book.settings.name, 'Test');
});

test('every changed value in a new backup is found, and old files without a sum still open', () => {
  const text = toBackup(buildSample(COMPANIES.studio));
  assert.ok(fromBackup(text));
  const change = (work) => {
    const file = JSON.parse(text);
    work(file);
    return () => fromBackup(JSON.stringify(file));
  };
  const quote = ({ records }) => records.find((record) => record.type === 'quote').data;
  const wrong = [
    (file) => (quote(file).sections[0].lines[0].cost = 1),
    (file) => (quote(file).title = 'Another title'),
    (file) => (file.records[0].at -= 1000),
    (file) => (file.drafts[0].sections[0].lines[0].price += 1),
  ];
  for (const work of wrong) assert.throws(change(work), /damaged/, String(work));
  assert.ok(change((file) => delete file.sum)());

  // Without a sum, a draft must still be readable as it is, and only once.
  const old = [
    (file) => (file.drafts[0].sections[0].lines[0].price = '5000'),
    (file) => file.drafts.push(file.drafts[0]),
    (file) => (quote(file).sections[0].lines[0].id = null),
    (file) => (quote(file).colour = 'red;'),
  ];
  for (const work of old)
    assert.throws(
      change((file) => {
        delete file.sum;
        work(file);
      }),
      /damaged/,
      String(work),
    );
});

test('a number that is not clear is never a zero price', () => {
  for (const text of ['45.000', '1.000', '18.500'])
    assert.match(readNumber(text).wrong, /without a point/, text);
  for (const text of ['1,5', '12,50', '1,2345'])
    assert.ok(readNumber(text, { strict: true }).wrong, text);
  assert.equal(readNumber('18,000.00', { strict: true }).value, 18000);
  assert.equal(readNumber('1.000', { decimals: 3 }).value, 1);

  const { book, draft, run } = smallOffice();
  const save = (more, paper = {}) => () =>
    run(rules.quote, draft('quote', { sections: [section({ ...line(500), ...more })], ...paper }));
  refuses(save({ price: null }), /Check the price/);
  refuses(save({ price: null, text: '' }), /no name/);
  refuses(save({ qty: null }), /Check the/);
  refuses(save({ off: { kind: 'percent', value: null } }), /discount/);
  refuses(save({}, { rate: null }), /[Tt]ax/);
  const raw = draft('quote', { rate: null, sections: [section(line(null, null))] });
  const read = readDraft(book, raw, DAY);
  const [{ price, qty }] = read.sections[0].lines;
  assert.deepEqual([read.rate, price, qty], [null, null, null]);
});

test('a long description is refused with words, not cut off', () => {
  const { book, draft, run } = smallOffice();
  const save = (rows) => {
    const detail = Array.from({ length: rows }, (_, i) => `Part ${i}`).join('\n');
    return run(rules.quote, draft('quote', { sections: [section(line(5, 1, { detail }))] }));
  };
  const kept = book.quotes.get(save(14)).versions[0].sections[0].lines[0].detail;
  assert.equal(kept.split('\n').length, 14);
  refuses(() => save(15), /14 lines at most/);
});

test('the day is the day in Yangon on every computer', () => {
  assert.equal(today(new Date('2026-12-31T17:29:00Z')), '2026-12-31');
  assert.equal(today(new Date('2026-12-31T17:30:00Z')), '2027-01-01');
  assert.equal(untilMidnight(new Date('2026-12-31T17:30:00Z')), 24 * 60 * 60 * 1000);
});

test('last month is the whole month before this one', () => {
  assert.deepEqual(lastMonth('2027-01-01'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(lastMonth('2028-03-31'), { from: '2028-02-01', to: '2028-02-29' });
});

test('a reminder from an office with only a name has no empty comma', () => {
  const { book, sell } = smallOffice({ signer: '', phone: '' });
  sell(1000, { date: addDays(DAY, -30) });
  const text = reminderText(aboutLate(book, { tone: 'friendly' }));
  assert.ok(text.endsWith('\nTest office') && !text.includes(', \n'), text);
});

// ---- The last round, 29 December 2026

const backOf = ({ records }, ...drafts) =>
  fromBackup(toBackup({ records, drafts: drafts.map((draft) => ({ ...draft, at: 1 })) }));

test('a quantity that is not clear stays unclear after loading again and in a backup', () => {
  const office = smallOffice();
  const raw = office.draft('invoice', { sections: [section({ ...line(85000), qty: null })] });
  const read = readDraft(office.book, raw, DAY);
  assert.equal(read.sections[0].lines[0].qty, null);
  refuses(() => rules.invoice(office.book, read), /Check the quantity/);
  assert.equal(draftTotal(office.book, read), 0);
  assert.equal(backOf(office, raw).drafts.length, 1);
});

// Changes what the browser keeps, like a damaged disk would.
async function damage(name, work) {
  const request = indexedDB.open(name);
  await new Promise((resolve) => (request.onsuccess = resolve));
  const read = request.result.transaction(['records']).objectStore('records').getAll();
  await new Promise((resolve) => (read.onsuccess = resolve));
  const transaction = request.result.transaction(['records'], 'readwrite');
  const store = transaction.objectStore('records');
  store.clear();
  work(read.result);
  read.result.forEach((record) => store.add(record));
  await new Promise((resolve) => (transaction.oncomplete = resolve));
}

test('a saved invoice with another price than its total does not open', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { one, id, name } = await twoWindows();
  await one.run(rules.invoice, one.drafts[0], id, { draft: one.drafts[0] });
  assert.equal((await openOffice(name)).broken, null);
  await damage(name, (records) => (records.at(-1).data.sections[0].lines[0].price = 900000));
  assert.ok((await openOffice(name)).broken);
});

test('a wrong record from another window does not get into an open office', async () => {
  const { two, name } = await twoWindows();
  const wrong = { id: 'bad', at: Date.now(), ...rules.invoice(two.book, two.drafts[0]) };
  wrong.data.sections[0].lines[0].price = 900000;
  const request = indexedDB.open(name);
  await new Promise((resolve) => (request.onsuccess = resolve));
  const transaction = request.result.transaction(['records'], 'readwrite');
  transaction.objectStore('records').add(wrong);
  await new Promise((resolve) => (transaction.oncomplete = resolve));
  await assert.rejects(two.run(rules.client, { id: 'z', name: 'Zed' }), /does not follow/);
  assert.equal(two.book.invoices.size, 0);
});

test('a draft that no screen can calculate is refused in a backup', () => {
  const office = smallOffice();
  const wrong = [
    { off: { kind: 'amount', value: 1.5 } },
    { off: { kind: 'percent', value: 120 } },
    { rate: 7.777 },
    { colour: 'red;display:none' },
    { sections: [section({ ...line(5), qty: 1.23456 })] },
  ];
  for (const more of wrong)
    assert.throws(
      () => backOf(office, office.draft('invoice', { sections: [section(line(85000))], ...more })),
      /damaged/,
      JSON.stringify(more),
    );
  // An unfinished one is fine.
  for (const more of [{ off: { kind: 'amount', value: null } }, { rate: null }, { date: '' }])
    assert.ok(backOf(office, office.draft('invoice', more)));
  const raw = office.draft('invoice', { off: { kind: 'amount', value: 1.5 }, colour: 'red;' });
  const read = readDraft(office.book, raw, DAY);
  assert.deepEqual([read.off.value, read.colour], [null, '#111111']);
});

test('a monthly invoice keeps its client, and old months keep their price', () => {
  const { book, run, id, from } = monthly();
  const next = (more) => ({ ...repeatOf(book.repeats[id], book.settings, DAY), ...more });
  const dearer = () => next({ sections: [section(line(200000))] });
  refuses(() => run(rules.repeat, next({ client: 'b' })), /is for Alpha/);
  refuses(() => run(rules.repeat, next({ from: monthOf(DAY) })), /first month stays/);
  refuses(() => run(rules.repeat, dearer()), /Make or skip/);
  refuses(() => run(rules.repeat, next({ day: 28 })), /Make or skip/);
  for (const month of rules.monthsDue(book.repeats[id], DAY))
    run(rules.skipRepeat, { repeat: id, month, reason: 'x', date: DAY });
  run(rules.repeat, dearer());
  assert.equal(book.repeats[id].skipped[from], 'x');
});

test('two windows can take different lines out of one order', async () => {
  const { one, two, name } = await twoWindows();
  const [desk, chair] = [line(100000), line(50000)];
  const { settings } = one.book;
  const quote = await one.run(
    rules.quote,
    newDraft('quote', settings, DAY, { client: 'a', sections: [section(desk, chair)] }),
  );
  const order = await one.run(rules.accept, { quote, version: 1, date: DAY });
  const draft = newDraft('change', settings, DAY, { order, sections: [] });
  await one.addDraft(draft);
  await Promise.all([
    one.changeDraft(draft.id, (old) => ({ ...old, ...takeOut(desk.id, 1)(old) })),
    two.changeDraft(draft.id, (old) => ({ ...old, ...takeOut(chair.id, 1)(old) })),
  ]);
  const three = await openOffice(name);
  const stored = three.drafts.find(({ id }) => id === draft.id);
  assert.equal(draftTotal(three.book, readDraft(three.book, stored, DAY)), -150000);
});

test('an unclear part of an order is not the same as nothing', () => {
  const { book, draft, agree } = smallOffice();
  const desk = line(1000, 5);
  const order = agree([desk]);
  const raw = draft('change', { order, sections: [section(line(5))], ...takeOut(desk.id, null)({ takes: [] }) });
  const read = readDraft(book, raw, DAY);
  assert.equal(read.takes[0].qty, null);
  refuses(() => rules.change(book, read), /Check how much/);
});

test('money and work cannot be older than their paper', () => {
  const { book, run, draft, agree, bill, sell, pay } = smallOffice();
  const before = addDays(DAY, -30);
  const invoice = sell(100000);
  const shares = [{ invoice, amount: 100000 }];
  refuses(() => pay(100000, shares, { date: before }), /Older money is credit/);
  pay(100000, [], { date: before });
  refuses(() => run(rules.useCredit, { client: 'a', shares, date: before }), /Older money/);
  run(rules.useCredit, { client: 'a', shares, date: DAY });
  assert.equal(owedBy(book, 'a'), 0);
  const order = agree([line(1000)]);
  refuses(() => bill(order, { kind: 'final', date: before }), /cannot be older/);
  const extra = { order, date: before, sections: [section(line(5))] };
  refuses(() => run(rules.change, draft('change', extra)), /cannot be older/);
});

test('papers from before a new rule still open', () => {
  const office = smallOffice();
  const invoice = office.sell(1000);
  const { records } = office;
  office.pay(1000, [{ invoice, amount: 1000 }]);
  const before = addDays(DAY, -30);
  const paid = structuredClone(records.at(-1));
  // Yesterday's version let this through: a payment that is older than its invoice.
  paid.data.date = before;
  const book = replay([...records.slice(0, -1), withNumber(paid, before)]);
  assert.equal(book.invoices.get(invoice).paid, 1000);
  refuses(() => rules.repeat(book, office.draft('repeat', { sections: [section(line(5, 1, { optional: true }))] })), /optional/);
});
// A receipt of last year has a number of last year.
function withNumber(record, date) {
  const year = date.slice(0, 4);
  record.number.year = typeof record.number.year === 'number' ? Number(year) : year;
  record.number.no = record.data.no = record.data.no.replace(/\d{4}/, year);
  return record;
}

test('the final invoice says how much tax is in this one', () => {
  const { book, agree, bill } = smallOffice({ rate: 5 });
  const order = agree([line(1000000)]);
  bill(order, { kind: 'deposit', percent: 50 });
  const record = book.invoices.get(bill(order, { kind: 'final' }));
  const paper = invoicePaper(record);
  assert.deepEqual(paper.asides, [
    ['This invoice without tax', 500000],
    ['Commercial tax 5% in this invoice', 25000],
  ]);
  assert.ok(paper.totals.some(([label, tax]) => /whole order/.test(label) && tax === 50000));
});

test('a change order after a credit note adds up row by row', () => {
  const { book, agree, bill, run, draft } = smallOffice();
  const desk = line(100000);
  const order = agree([desk]);
  const invoice = bill(order, { kind: 'deposit', amount: 20000 });
  run(rules.creditNote, { invoice, amount: 20000, reason: 'x', meaning: 'cheaper', date: DAY });
  const takes = [{ line: desk.id, qty: 1 }];
  const id = run(rules.change, draft('change', { order, takes, sections: [] }));
  const paper = changePaper(book.changes.get(id));
  const [before, change] = paper.totals.map(([, amount]) => amount);
  assert.equal(sum(paper.body, (row) => row.amount), change);
  assert.equal(before + change, paper.grand[1]);
  assert.equal(orderStatus(book.orders.get(order)), 'cancelled');
});

test('credit is not expected a second time', () => {
  const { book, sell, pay } = smallOffice();
  sell(100000);
  sell(50000, { date: addDays(DAY, -60) });
  pay(120000);
  const plan = expected(book, DAY);
  assert.deepEqual([plan.late, sum(plan.weeks, (w) => w.open), plan.held], [0, 30000, 120000]);
  assert.equal(ageing(book, DAY).total, 150000);
});

test('an old question cannot skip or stop a monthly invoice that changed', () => {
  const { book, run, id, from } = monthly();
  run(rules.repeat, { ...repeatOf(book.repeats[id], book.settings, DAY), title: 'New title' });
  const old = { repeat: id, after: 1, month: from, reason: 'x', date: DAY };
  for (const rule of [rules.skipRepeat, rules.stopRepeat, rules.issueRepeat])
    refuses(() => run(rule, old), /another window/);
  run(rules.stopRepeat, { ...old, after: 2, date: `${from}-15` });
  refuses(() => run(rules.skipRepeat, { ...old, after: 2, month: addMonths(from, 1) }), /stopped/);
});

test('a draft that changed after the question is not deleted', async () => {
  const { one, two, id } = await twoWindows();
  const [{ at }] = one.drafts;
  await two.changeDraft(id, (draft) => ({ ...draft, title: 'More work' }));
  await assert.rejects(one.dropDraft(id, at), /changed in another window/);
  assert.equal(one.drafts[0].title, 'More work');
  await one.dropDraft(id, one.drafts[0].at);
  assert.equal(one.drafts.length, 0);
});

test('a copy keeps the days to pay, and a copy for another client has no client', () => {
  const { book, sell, draft, run } = smallOffice();
  const invoice = book.invoices.get(sell(1000, { terms: 30 }));
  const copy = copyOf(invoice, 'invoice', book.settings, DAY);
  assert.deepEqual([copy.terms, copy.client], [30, 'a']);
  const quote = book.quotes.get(run(rules.quote, draft('quote', { sections: [section(line(5))] })));
  assert.equal(copyOf(latest(quote), 'quote', book.settings, DAY).client, null);
});

test('a lost quotation stays in its month after a new offer', () => {
  const { book, run, draft } = smallOffice();
  const [first, answer] = [addDays(DAY, -50), addDays(DAY, -40)];
  const offer = { date: first, until: DAY, sections: [section(line(45000))] };
  const quote = run(rules.quote, draft('quote', offer));
  run(rules.decline, { quote, version: 1, reason: 'Too expensive', date: answer });
  run(rules.quote, nextVersion(book.quotes.get(quote), book.settings, DAY));
  const { lost, waiting, reasons } = wonAndLost(book, first, answer, DAY);
  assert.deepEqual([lost.count, lost.amount, waiting.count], [1, 45000, 1]);
  assert.equal(reasons[0].reason, 'Too expensive');
});

test('a new version keeps the client and is not older', () => {
  const { book, run, draft } = smallOffice();
  const date = addDays(DAY, 5);
  const quote = run(rules.quote, draft('quote', { date, until: date, sections: [section(line(5))] }));
  const next = nextVersion(book.quotes.get(quote), book.settings, DAY);
  assert.equal(next.date, date);
  refuses(() => run(rules.quote, { ...next, date: DAY }), /cannot be older/);
  refuses(() => run(rules.quote, { ...next, client: 'b' }), /is for Alpha/);
  refuses(() => run(rules.decline, { quote, version: 1, reason: 'x', date: DAY }), /cannot say no/);
});

test('the next monthly paper is the oldest one that waits', () => {
  const plan = { from: '2026-12', day: 25, done: {}, skipped: {} };
  assert.equal(rules.nextMonth(plan, '2027-01-01'), '2026-12');
  assert.equal(rules.nextMonth({ ...plan, done: { '2026-12': 'x' } }, '2027-01-01'), '2027-01');
  assert.equal(rules.nextMonth({ ...plan, from: '2027-03' }, '2027-01-01'), '2027-03');
});

test('invoice 999 is paid before invoice 1000', () => {
  const { book, run, sell } = smallOffice();
  run(rules.skipNumbers, { series: 'invoice', next: 999, reason: 'x', date: DAY });
  const [first, second] = [sell(5), sell(5)];
  assert.deepEqual(openInvoices(book, 'a').map(({ id }) => id), [first, second]);
});

test('a record from tomorrow is refused', () => {
  const office = smallOffice();
  office.sell(1000);
  const records = structuredClone(office.records);
  records.at(-1).at -= 24 * 60 * 60 * 1000;
  assert.throws(() => replay(records), /future|follow/);
});

test('credit without an invoice is still in the report', () => {
  const { book, pay } = smallOffice();
  pay(500000);
  assert.deepEqual(ageing(book, DAY).credits, [{ client: 'a', amount: 500000 }]);
});

test('own words in a reminder are old when the day or the money changes', () => {
  const { book, sell } = smallOffice();
  sell(100000, { date: addDays(DAY, -30) });
  sell(200000);
  const facts = (today) => factsOf({ invoices: openInvoices(book, 'a'), today, credit: 0 });
  assert.equal(facts(DAY), facts(DAY));
  assert.notEqual(facts(DAY), facts(addDays(DAY, 8)));
});

test('a cleared date is not the old date', () => {
  const { book, draft } = smallOffice();
  const raw = { ...draft('quote', { sections: [section(line(5))] }), ...moveTo('')({}) };
  const read = readDraft(book, raw, DAY);
  assert.equal(read.date, '');
  refuses(() => rules.quote(book, read), /Check the date/);
  const plan = readDraft(book, draft('repeat', { from: '', sections: [section(line(5))] }), DAY);
  refuses(() => rules.repeat(book, plan), /first month/);
  const moved = moveTo('2026-12-10')({ date: '2026-12-01', until: '2026-12-05' });
  assert.deepEqual(moved, { date: '2026-12-10', until: '2026-12-14' });
});

test('a first row that is too tall starts on the second page', () => {
  const room = { first: 300, next: 500, head: 20 };
  const row = (height, glue) => ({ height, row: true, glue });
  assert.deepEqual(paginate([row(370, true), { height: 100 }], room), [[], [0, 1]]);
  assert.deepEqual(paginate([row(400, true), { height: 100 }], room), [[], [0], [1]]);
  // Nothing can hold this one. It is there once, and the program does not go on forever.
  assert.deepEqual(paginate([row(900)], room), [[0]]);
});

test('an old backup without a sum says that it was not checked fully', () => {
  const office = smallOffice();
  const text = toBackup({ records: office.records, drafts: [] });
  assert.equal(fromBackup(text).isChecked, true);
  const { sum: _, ...old } = JSON.parse(text);
  assert.equal(fromBackup(JSON.stringify(old)).isChecked, false);
});

test('a description that is too long is refused, and a monthly invoice has no options', () => {
  const { run, draft } = smallOffice();
  const save = (rule, kind, more) => () =>
    run(rule, draft(kind, { sections: [section(line(5, 1, more))] }));
  refuses(save(rules.quote, 'quote', { detail: 'a'.repeat(901) }), /900 letters/);
  refuses(save(rules.repeat, 'repeat', { optional: true }), /optional/);
});

// ---- After a tester tried to break the last round

// Every value that a date field gives while somebody types 01 15 2027 over 29 December 2026.
const TYPING = ['', '2026-01-29', '2026-01-01', '2026-01-15', '0002-01-15', '0020-01-15', '0202-01-15'];

test('typing a date keeps the number of days a price is open, also after loading again', () => {
  const { book, draft } = smallOffice();
  const type = (from, dates) =>
    dates.reduce((old, date) => readDraft(book, { ...old, ...moveTo(date)(old) }, DAY), from);
  const start = draft('quote', { date: '2026-12-29', until: '2027-01-12' });
  const end = type(start, [...TYPING, '2027-01-15']);
  assert.deepEqual([end.date, end.until], ['2027-01-15', '2027-01-29']);
  assert.equal(type(start, ['', '', '2027-01-15']).until, '2027-01-29');
  // A last day that somebody chose while the date was empty stays.
  const chosen = { ...type(start, ['']), ...lastDay('2027-02-20') };
  assert.equal(type(chosen, ['2027-01-15']).until, '2027-02-20');
});

test('credit that is left also pays the monthly invoices that come', () => {
  const { book, run, draft, pay, sell } = smallOffice();
  const from = addMonths(monthOf(DAY), 1);
  const plan = { from, day: 1, sections: [section(line(100000))] };
  run(rules.repeat, draft('repeat', plan));
  run(rules.repeat, draft('repeat', { ...plan, client: 'b' }));
  const coming = () => {
    const { weeks, held } = expected(book, DAY, 8);
    return [sum(weeks, (w) => w.monthly), held];
  };
  const [before] = coming();
  pay(100000);
  assert.deepEqual(coming(), [before - 100000, 100000]);
  // An open invoice is there now, so the credit pays it first.
  sell(70000);
  assert.deepEqual(coming(), [before - 30000, 100000]);
});

test('a draft with a price that is far too big still comes back from a backup', () => {
  const office = smallOffice();
  const raw = office.draft('invoice', { sections: [section(line(9770001002, 950000))] });
  assert.equal(backOf(office, raw).drafts.length, 1);
  refuses(() => rules.invoice(office.book, raw), /too big/);
});
