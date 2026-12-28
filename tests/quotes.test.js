import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays } from '../engine/dates.js';
import { quotePaper } from '../engine/paper.js';
import * as rules from '../engine/rules/index.js';
import { latest, leftToInvoice, quoteStatus } from '../engine/state.js';
import { DAY, line, refuses, section, smallOffice } from './helpers.js';

test('an edit after sending makes a new version, and the old one never changes', () => {
  const { book, run, draft } = smallOffice();
  const quote = run(rules.quote, draft('quote', { sections: [section(line(1000))] }));
  const before = JSON.stringify(quotePaper(book.quotes.get(quote).versions[0]));

  run(rules.client, { id: 'a', name: 'Alpha moved', address: 'New street' });
  run(rules.settings, { name: 'New name', design: 'block', payTo: 'Other bank' });
  run(rules.quote, draft('quote', { quote, after: 1, sections: [section(line(900))] }));

  const { versions } = book.quotes.get(quote);
  assert.equal(versions.length, 2);
  assert.equal(versions[1].no, versions[0].no);
  assert.equal(JSON.stringify(quotePaper(versions[0])), before);
  assert.equal(latest(book.quotes.get(quote)).to.name, 'Alpha moved');
});

test('two people cannot both write version 2', () => {
  const { run, draft } = smallOffice();
  const quote = run(rules.quote, draft('quote', { sections: [section(line(1000))] }));
  const second = draft('quote', { quote, after: 1, sections: [section(line(900))] });
  run(rules.quote, second);
  refuses(() => run(rules.quote, { ...second, id: 'other' }), /newer version/);
});

test('only the newest version can be accepted, once', () => {
  const { book, run, draft } = smallOffice();
  const quote = run(rules.quote, draft('quote', { sections: [section(line(1000))] }));
  run(rules.quote, draft('quote', { quote, after: 1, sections: [section(line(900))] }));
  refuses(() => run(rules.accept, { quote, version: 1, date: DAY }), /Version 2 is the newest/);
  const order = run(rules.accept, { quote, version: 2, date: DAY });
  assert.equal(book.orders.get(order).total, 900);
  refuses(() => run(rules.accept, { quote, version: 2, date: DAY }), /already accepted/);
  refuses(
    () => run(rules.quote, draft('quote', { quote, after: 2, sections: [section(line(1))] })),
    /change order/,
  );
});

test('a price that has ended needs a clear yes', () => {
  const { book, run, draft } = smallOffice();
  const date = addDays(DAY, -30);
  const quote = run(
    rules.quote,
    draft('quote', { date, until: addDays(DAY, -1), sections: [section(line(1000))] }),
  );
  assert.equal(quoteStatus(book.quotes.get(quote), DAY), 'expired');
  assert.equal(quoteStatus(book.quotes.get(quote), addDays(DAY, -1)), 'sent');
  refuses(() => run(rules.accept, { quote, version: 1, date: DAY }), /price has ended/);
  run(rules.accept, { quote, version: 1, date: DAY, late: true });
});

test('the ticked options become part of the order', () => {
  const { book, run, draft } = smallOffice({ rate: 5 });
  const [a, b, c] = [
    line(1000),
    line(300, 1, { optional: true }),
    line(700, 1, { optional: true }),
  ];
  const quote = run(rules.quote, draft('quote', { sections: [section(a, b, c)] }));
  refuses(() => run(rules.accept, { quote, version: 1, ticked: [a.id], date: DAY }), /Tick only/);
  const order = book.orders.get(
    run(rules.accept, { quote, version: 1, ticked: [c.id], date: DAY }),
  );
  assert.deepEqual(
    order.lines.map((l) => l.id),
    [a.id, c.id],
  );
  assert.equal(order.total, 1785);
});

test('a lost quotation can come back as a new version', () => {
  const { book, run, draft } = smallOffice();
  const quote = run(rules.quote, draft('quote', { sections: [section(line(1000))] }));
  refuses(() => run(rules.decline, { quote, version: 1, reason: ' ', date: DAY }), /reason/);
  run(rules.decline, { quote, version: 1, reason: 'Too expensive', date: DAY });
  refuses(
    () => run(rules.decline, { quote, version: 1, reason: 'Again', date: DAY }),
    /already closed/,
  );
  run(rules.quote, draft('quote', { quote, after: 1, sections: [section(line(800))] }));
  assert.equal(book.quotes.get(quote).status, 'sent');
});

test('bad papers are refused with words that help', () => {
  const { run, draft } = smallOffice();
  const send = (more) => () =>
    run(rules.quote, draft('quote', { sections: [section(line(1000))], ...more }));
  refuses(send({ client: null }), /Choose the client/);
  refuses(send({ sections: [section(line(0, 1, { text: '' }))] }), /at least one line/);
  refuses(send({ sections: [section(line(5, 1, { text: ' ' }))] }), /no name/);
  refuses(send({ sections: [section(line(5, 0))] }), /quantity/);
  refuses(send({ sections: [section(line(5.5))] }), /price/);
  refuses(send({ sections: [section(line(1e12, 2))] }), /too big/);
  refuses(send({ sections: [section(line(0))] }), /total is 0/);
  refuses(send({ until: addDays(DAY, -1) }), /before the date/);
  refuses(send({ off: { kind: 'percent', value: 120 } }), /between 0 and 100/);
});

test('a change order adds and takes away at the agreed price', () => {
  const { book, run, draft, agree, bill } = smallOffice({ rate: 5 });
  const [desk, lamp] = [line(1000, 10), line(500, 3)];
  const id = agree([desk, lamp], { off: { kind: 'percent', value: 10 } });
  const order = book.orders.get(id);
  assert.equal(order.total, 10868);

  const change = (takes, ...lines) =>
    draft('change', { order: id, takes, sections: lines.length ? [section(...lines)] : [] });
  run(rules.change, change([{ line: desk.id, qty: 4 }], line(200, 2)));
  assert.equal(order.base, 10350 - 3600 + 400);
  assert.equal(order.total, 7150 + 358);
  refuses(() => run(rules.change, change([{ line: desk.id, qty: 7 }])), /Only 6/);
  refuses(() => run(rules.change, change([])), /at least one line/);

  bill(id, { kind: 'final' });
  assert.equal(leftToInvoice(order), 0);
  refuses(() => run(rules.change, change([{ line: desk.id, qty: 1 }])), /credit note first/);
  run(rules.change, change([], line(1000)));
  assert.equal(leftToInvoice(order), 1050);
});
