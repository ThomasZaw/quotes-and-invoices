import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isPercent,
  isQuantity,
  partOf,
  percentOf,
  pricePaper,
  share,
  shareOldestFirst,
  sum,
  taxOn,
  worth,
} from '../engine/money.js';
import { inWords } from '../engine/words.js';
import { line, section } from './helpers.js';

test('a quantity can have decimals, and the amount is still whole kyats', () => {
  assert.equal(worth(85000, 34.5), 2932500);
  assert.equal(worth(333, 0.5), 167);
  assert.equal(worth(1, 0.499), 0);
  assert.ok(isQuantity(0.1) && isQuantity(12.375));
  assert.ok(!isQuantity(0) && !isQuantity(1.0001) && !isQuantity(-1) && !isQuantity(NaN));
});

test('percent goes down, tax goes to the nearest kyat', () => {
  assert.equal(percentOf(999, 10), 99);
  assert.equal(percentOf(1000, 7.5), 75);
  assert.equal(taxOn(1010, 5), 51);
  assert.equal(taxOn(1009, 5), 50);
  assert.ok(isPercent(7.25) && !isPercent(7.255) && !isPercent(101));
});

test('shares always add up, also with very large amounts', () => {
  assert.deepEqual(share(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(share(0, [5, 5]), [0, 0]);
  assert.deepEqual(share(10, [0, 0]), [0, 0]);
  // With normal numbers this product is far above 2^53 and the last kyats would be wrong.
  const weights = [333333333333, 333333333334, 333333333333];
  assert.deepEqual(share(999999999999, weights), [333333333333, 333333333333, 333333333333]);
  for (let i = 1; i < 500; i += 1) {
    const parts = share(i * 7919, [i, i * 3 + 1, 17, 1]);
    assert.equal(sum(parts), i * 7919);
    assert.ok(parts.every((part) => part >= 0));
  }
});

test('an amount cut into steps gives every kyat back at the end', () => {
  for (const amount of [1, 100, 99999, 1234567]) {
    const steps = [333, 1, 420, 246];
    let before = 0;
    const parts = steps.map((take) => {
      const part = partOf(amount, 1000, before, take);
      before += take;
      return part;
    });
    assert.equal(sum(parts), amount);
  }
});

test('line discount, then the whole discount, then tax', () => {
  const priced = pricePaper({
    sections: [section(line(100000, 3, { off: { kind: 'percent', value: 10 } }), line(33333))],
    off: { kind: 'amount', value: 10000 },
    rate: 5,
  });
  assert.equal(priced.net, 303333);
  assert.equal(priced.base, 293333);
  assert.equal(priced.tax, 14667);
  assert.equal(priced.total, 308000);
  assert.equal(
    sum(priced.lines, (l) => l.total),
    priced.base,
  );
});

test('an option counts only when the client ticks it', () => {
  const extra = line(50000, 1, { optional: true });
  const paper = {
    sections: [section(line(100000), extra)],
    off: { kind: 'percent', value: 10 },
    rate: 0,
  };
  assert.equal(pricePaper(paper).total, 90000);
  assert.equal(pricePaper(paper, [extra.id]).total, 135000);
});

test('a discount can never make a price lower than zero', () => {
  const off = { kind: 'amount', value: 999999 };
  assert.equal(pricePaper({ sections: [section(line(500, 1, { off }))], off, rate: 5 }).total, 0);
});

test('a payment goes to the oldest invoice first', () => {
  const invoices = [
    { id: 'old', open: 300 },
    { id: 'new', open: 500 },
  ];
  assert.deepEqual(shareOldestFirst(400, invoices), {
    shares: [
      { invoice: 'old', amount: 300 },
      { invoice: 'new', amount: 100 },
    ],
    left: 0,
  });
  assert.equal(shareOldestFirst(1000, invoices).left, 200);
});

test('amounts in words', () => {
  const cases = {
    0: 'Zero kyats only',
    1: 'One kyat only',
    21: 'Twenty-one kyats only',
    100: 'One hundred kyats only',
    1005: 'One thousand and five kyats only',
    45600: 'Forty-five thousand six hundred kyats only',
    1000000: 'One million kyats only',
    3080515: 'Three million eighty thousand five hundred and fifteen kyats only',
    119000040: 'One hundred and nineteen million and forty kyats only',
    2000000000: 'Two billion kyats only',
  };
  for (const [amount, text] of Object.entries(cases)) assert.equal(inWords(Number(amount)), text);
});
