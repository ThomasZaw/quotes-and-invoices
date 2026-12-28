import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, addMonths, dayInMonth, isDate, mondayOf } from '../engine/dates.js';
import { newDraft, readDraft } from '../engine/drafts.js';
import { paginate } from '../engine/pages.js';
import { reminderText, toneFor } from '../engine/remind.js';
import { ageing, expected, lateGroup, profit, statement, wonAndLost } from '../engine/reports.js';
import * as rules from '../engine/rules/index.js';
import { apply, openInvoices, owedBy } from '../engine/state.js';
import { DAY, line, refuses, section, smallOffice } from './helpers.js';

const YEAR = DAY.slice(0, 4);

test('dates do not slip', () => {
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addMonths('2026-11', 3), '2027-02');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(dayInMonth('2027-02', 31), '2027-02-28');
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  assert.ok(!isDate('2026-02-30') && !isDate('soon') && !isDate(null));
});

test('numbers never repeat, and a gap is written down', () => {
  const { book, run, sell } = smallOffice();
  sell(100);
  run(rules.skipNumbers, {
    series: 'invoice',
    next: 120,
    reason: 'Our paper book ended at 119',
    date: DAY,
  });
  const id = sell(100);
  assert.equal(book.invoices.get(id).no, `INV-${YEAR}-120`);
  const row = book.numbers[`invoice-${YEAR}`];
  assert.deepEqual(row.gaps, [{ from: 2, to: 119, reason: 'Our paper book ended at 119' }]);
  refuses(
    () => run(rules.skipNumbers, { series: 'invoice', next: 121, reason: 'x', date: DAY }),
    /higher than 121/,
  );
  assert.throws(
    () =>
      apply(book, {
        id: 'x',
        at: 1,
        type: 'backup',
        number: { series: 'invoice', year: YEAR, count: 120, no: 'INV' },
      }),
    /out of order/,
  );
});

test('every year starts again at 1', () => {
  const { book, sell } = smallOffice();
  sell(100);
  const old = book.invoices.get(sell(100, { date: '2020-12-31' }));
  assert.equal(old.no, 'INV-2020-001');
});

test('two kinds of paper cannot use the same letters', () => {
  const { run } = smallOffice();
  refuses(() => run(rules.settings, { letters: { quote: 'A', invoice: 'a' } }), /same letters/);
});

test('late days fall in the right group', () => {
  const groups = [0, 1, 30, 31, 60, 61, 90, 91, 400].map(lateGroup);
  assert.deepEqual(groups, [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  const { book, sell } = smallOffice();
  const owed = [
    [7, 100],
    [8, 200],
    [37, 400],
    [38, 800],
    [98, 1600],
  ];
  for (const [ago, price] of owed) sell(price, { date: addDays(DAY, -ago), terms: 7 });
  assert.deepEqual(ageing(book, DAY).groups, [100, 600, 800, 0, 1600]);
});

test('a statement ends with what the client owes', () => {
  const { book, sell, pay, run } = smallOffice();
  const id = sell(1000, { date: addDays(DAY, -40) });
  sell(500, { date: addDays(DAY, -5) });
  pay(300, [{ invoice: id, amount: 300 }], { date: addDays(DAY, -20) });
  run(rules.creditNote, {
    invoice: id,
    amount: 100,
    reason: 'Broken',
    meaning: 'cheaper',
    date: DAY,
  });
  const all = statement(book, 'a', '2000-01-01', DAY);
  assert.equal(all.end, owedBy(book, 'a'));
  const month = statement(book, 'a', addDays(DAY, -10), DAY);
  assert.deepEqual([month.start, month.added, month.takenOff, month.end], [700, 500, 100, 1100]);
});

test('reports: won, lost, expected and profit', () => {
  const { book, run, draft, agree, bill, sell } = smallOffice({ rate: 5 });
  const order = agree([line(1000, 2, { cost: 600 })]);
  agree([line(500)]);
  const lost = run(rules.quote, draft('quote', { sections: [section(line(4000))] }));
  run(rules.decline, { quote: lost, version: 1, reason: 'Too expensive', date: DAY });
  const answers = wonAndLost(book, DAY, DAY, DAY);
  assert.deepEqual([answers.won.amount, answers.lost.amount], [2625, 4200]);
  assert.equal(answers.reasons[0].reason, 'Too expensive');

  bill(order, { kind: 'deposit', percent: 50 });
  sell(1000, { date: addDays(DAY, -20) });
  const plan = expected(book, DAY);
  assert.equal(plan.late, 1050);
  assert.equal(plan.weeks[1].open, 1050);
  assert.equal(plan.notInvoiced, 1050 + 525);

  const money = profit(book, addDays(DAY, -30), DAY);
  assert.deepEqual(
    [money.sales, money.cost, money.profit, money.unknown.length],
    [2000, 1200, 800, 2],
  );
});

test('a reminder names the late papers only, in three tones', () => {
  const { book, sell } = smallOffice();
  sell(1500, { date: addDays(DAY, -20) });
  sell(9999);
  const about = {
    client: book.clients.a,
    settings: book.settings,
    invoices: openInvoices(book, 'a'),
    today: DAY,
  };
  const texts = rules.TONES.map((tone) => reminderText({ tone, ...about }));
  assert.equal(new Set(texts).size, 3);
  for (const text of texts) {
    assert.match(text, /1,500 Ks/);
    assert.doesNotMatch(text, /9,999/);
  }
  assert.deepEqual([1, 20, 60].map(toneFor), ['friendly', 'firm', 'firm']);
});

test('pages: the head repeats, nothing is cut and totals are never alone', () => {
  const rooms = { first: 300, next: 500, head: 20 };
  const row = (height = 40) => ({ height, row: true });
  for (let count = 1; count < 60; count += 1) {
    const blocks = Array.from({ length: count }, () => row());
    blocks.at(-1).glue = true;
    blocks.push({ height: 150 }, { height: 60 });
    const pages = paginate(blocks, rooms);
    assert.deepEqual(
      pages.flat(),
      blocks.map((_, i) => i),
    );
    pages.forEach((page, i) => {
      const used =
        page.reduce((sum, index) => sum + blocks[index].height, 0) +
        (page.some((k) => blocks[k].row) ? 20 : 0);
      assert.ok(used <= (i ? 500 : 300), `${count} rows: page ${i + 1} is too full`);
    });
    const withTotals = pages.find((page) => page.includes(count));
    assert.ok(withTotals.includes(count - 1), `${count} rows: the totals are alone`);
  }
});

test('pages: a section title stays with its first line', () => {
  const blocks = [
    { height: 250, row: true },
    { height: 30, row: true, glue: true },
    { height: 40, row: true },
  ];
  assert.deepEqual(paginate(blocks, { first: 310, next: 500, head: 20 }), [[0], [1, 2]]);
});

test('a broken or old draft does not break the screen', () => {
  const { book } = smallOffice();
  const good = newDraft('quote', book.settings, DAY, { client: 'a' });
  assert.equal(readDraft(book, { ...good, client: 'gone' }, DAY).client, null);
  assert.equal(readDraft(book, { ...good, quote: 'gone' }, DAY), null);
  assert.equal(readDraft(book, null, DAY), null);
  const odd = readDraft(
    book,
    {
      id: 'x',
      kind: 'quote',
      date: 'soon',
      off: 5,
      sections: [{ lines: [{ price: 'free', qty: 'two' }] }],
    },
    DAY,
  );
  assert.deepEqual(
    [odd.date, odd.off, odd.sections[0].lines[0].price, odd.sections[0].lines[0].qty],
    [DAY, null, 0, 1],
  );
});
