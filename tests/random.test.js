import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromBackup, toBackup } from '../engine/backup.js';
import { addDays, addMonths, monthOf } from '../engine/dates.js';
import { sum } from '../engine/money.js';
import { invoicePaper, quotePaper } from '../engine/paper.js';
import { ageing, statement } from '../engine/reports.js';
import * as rules from '../engine/rules/index.js';
import {
  apply,
  checkBook,
  creditOf,
  emptyBook,
  latest,
  openInvoices,
  openOf,
  owedBy,
  rebuild,
} from '../engine/state.js';
import { buildSample } from '../samples/build.js';
import { COMPANIES } from '../samples/companies.js';
import { DAY, line, section, smallOffice } from './helpers.js';

// These things must be true in every office, at any moment, whatever people did.
function mustBeTrue(book) {
  checkBook(book);
  assert.equal(ageing(book, DAY).total, book.accounts.owed ?? 0);
  for (const client of Object.keys(book.clients)) {
    const { end } = statement(book, client, '2000-01-01', '2999-12-31');
    assert.equal(
      end,
      owedBy(book, client) - creditOf(book, client),
      'the statement and the ledger differ',
    );
  }
  const cash =
    sum(
      [...book.payments.values()].filter((p) => !p.undone),
      (p) => p.amount,
    ) - sum(book.refunds, (r) => r.amount);
  assert.equal(book.accounts.money ?? 0, cash);
  for (const row of Object.values(book.numbers)) {
    const used = [
      ...row.used.map((u) => u.count),
      ...row.gaps.flatMap((g) => Array.from({ length: g.to - g.from + 1 }, (_, i) => g.from + i)),
    ];
    assert.deepEqual(
      used.sort((a, b) => a - b),
      Array.from({ length: row.last }, (_, i) => i + 1),
    );
  }
  for (const order of book.orders.values()) {
    if (order.billed !== order.total || order.changes.length) continue;
    const taxes = sum(order.invoices, (i) => i.tax - i.creditedTax);
    assert.ok(
      Math.abs(taxes - order.tax) <= order.invoices.length,
      'the tax of the invoices drifted away',
    );
  }
}

test('all sample offices are correct on any day of the year', () => {
  for (const back of [0, 31, 59, 200, 364]) {
    for (const info of Object.values(COMPANIES)) {
      const now = new Date(`${addDays(DAY, -back)}T10:00:00`);
      const { records } = buildSample(info, now);
      const book = rebuild(records);
      mustBeTrue(book);
      assert.ok(book.invoices.size > 30 && book.quotes.size > 5);
      assert.ok(
        records.every(
          (record, i) => !i || record.at >= records[i - 1].at || record.at <= now.getTime(),
        ),
      );
    }
  }
});

test('10,000 random actions cannot break the money', () => {
  const { book } = smallOffice({ rate: 5 });
  let seed = 11;
  const upTo = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const pick = (list) => {
    if (!list.length) throw new rules.NotAllowed('There is nothing to choose from yet.');
    return list[upTo(list.length)];
  };
  const keys = (map) => [...map.keys()];
  const client = () => pick(['a', 'b']);
  const off = () =>
    pick([null, null, { kind: 'percent', value: 7.5 }, { kind: 'amount', value: upTo(9000) }]);
  const lines = () =>
    section(
      ...Array.from({ length: 1 + upTo(4) }, () =>
        line(upTo(2) ? upTo(99999) : upTo(90000000), (1 + upTo(9000)) / pick([1, 10, 1000]), {
          off: off(),
          optional: !upTo(4),
          cost: upTo(3) ? upTo(5000) : null,
        }),
      ),
    );
  const plain = () => section(line(upTo(999999), 1 + upTo(20), { off: off() }));
  const paper = (more) => ({
    client: client(),
    date: DAY,
    until: DAY,
    terms: pick([1, 7, 30]),
    off: off(),
    rate: pick([0, 5, 7.25]),
    takes: [],
    ...more,
  });
  const shares = (who, amount) => {
    let left = amount;
    return openInvoices(book, who)
      .filter(() => upTo(2))
      .map((invoice) => {
        const part = Math.min(left, upTo(4) ? openOf(invoice) : upTo(openOf(invoice) + 2));
        left -= part;
        return { invoice: invoice.id, amount: part };
      });
  };

  const actions = [
    () => rules.quote(book, paper({ sections: [lines(), lines()] })),
    () => {
      const quote = book.quotes.get(pick(keys(book.quotes)));
      return rules.quote(
        book,
        paper({ quote: quote.id, after: quote.versions.length, sections: [lines()] }),
      );
    },
    () => {
      const quote = book.quotes.get(pick(keys(book.quotes)));
      const options = latest(quote)
        .sections.flatMap((s) => s.lines)
        .filter((l) => l.optional && upTo(2));
      return rules.accept(book, {
        quote: quote.id,
        version: quote.versions.length,
        ticked: options.map((l) => l.id),
        date: DAY,
      });
    },
    () => rules.decline(book, { quote: pick(keys(book.quotes)), reason: 'No', date: DAY }),
    () => {
      const order = book.orders.get(pick(keys(book.orders)));
      const takes = upTo(2)
        ? [{ line: pick(order.lines).id, qty: (1 + upTo(3000)) / pick([1, 1000]) }]
        : [];
      return rules.change(
        book,
        paper({ order: order.id, takes, sections: upTo(3) ? [plain()] : [] }),
      );
    },
    () =>
      rules.orderInvoice(book, {
        order: pick(keys(book.orders)),
        kind: 'deposit',
        percent: pick([10, 30, 33.33, 50]),
        date: DAY,
        terms: 7,
      }),
    () =>
      rules.orderInvoice(book, {
        order: pick(keys(book.orders)),
        kind: 'stage',
        amount: upTo(900000),
        date: DAY,
        terms: 1,
      }),
    () =>
      rules.orderInvoice(book, {
        order: pick(keys(book.orders)),
        kind: 'final',
        date: DAY,
        terms: 30,
      }),
    () => rules.invoice(book, paper({ sections: [plain(), plain()] })),
    () => {
      const invoice = book.invoices.get(pick(keys(book.invoices)));
      const left = invoice.total - invoice.credited;
      return rules.creditNote(book, {
        invoice: invoice.id,
        amount: upTo(3) ? upTo(left + 2) : left,
        reason: 'x',
        meaning: pick(['again', 'cheaper']),
        date: DAY,
      });
    },
    () => {
      const who = client();
      const amount = pick([upTo(5000), upTo(5000000), owedBy(book, who)]);
      return rules.pay(book, {
        client: who,
        amount,
        way: 'bank',
        date: DAY,
        shares: shares(who, amount),
      });
    },
    () => {
      const who = client();
      return rules.useCredit(book, {
        client: who,
        date: DAY,
        shares: shares(who, creditOf(book, who)),
      });
    },
    () => rules.refund(book, { client: client(), amount: 1 + upTo(90000), way: 'cash', date: DAY }),
    () => rules.undoPay(book, { payment: pick(keys(book.payments)), reason: 'Wrong', date: DAY }),
    () =>
      rules.repeat(
        book,
        paper({ sections: [plain()], day: 1 + upTo(28), from: addMonths(monthOf(DAY), -upTo(9)) }),
      ),
    () =>
      rules.issueRepeat(book, {
        repeat: pick(Object.keys(book.repeats)),
        month: addMonths(monthOf(DAY), -upTo(9)),
        date: DAY,
      }),
    () =>
      rules.skipNumbers(book, {
        series: pick(['invoice', 'quote']),
        next: 1 + upTo(20000),
        reason: 'New book',
        date: DAY,
      }),
  ];

  const worked = new Map();
  for (let i = 0; i < 10000; i += 1) {
    const which = upTo(actions.length);
    let record;
    try {
      record = actions[which]();
    } catch (error) {
      if (error instanceof rules.NotAllowed) continue;
      throw error;
    }
    apply(book, { id: `x${i}`, at: Date.now() + i, ...record });
    worked.set(which, (worked.get(which) ?? 0) + 1);
    if (i % 100 === 0) mustBeTrue(book);
    if (record.type === 'quote' && record.data.sections.length) {
      assert.equal(quotePaper(record.data).grand[1], record.data.total);
    }
    if (record.type === 'invoice')
      assert.equal(invoicePaper(record.data).grand[1], record.data.total);
  }
  mustBeTrue(book);
  assert.equal(worked.size, actions.length, 'every kind of action must have worked at least once');
});

test('the same record twice counts once', () => {
  const { book, records, sell } = smallOffice();
  sell(1000);
  apply(book, records.at(-1));
  assert.equal(owedBy(book, 'a'), 1000);
  assert.equal(book.invoices.size, 1);
});

test('a backup comes back exactly, and a broken one is refused', () => {
  const sample = buildSample(COMPANIES.studio);
  const back = fromBackup(toBackup(sample));
  assert.deepEqual(rebuild(back.records).accounts, rebuild(sample.records).accounts);
  assert.equal(back.drafts.length, 1);
  assert.throws(() => fromBackup('hello'), /not a backup/);
  assert.throws(() => fromBackup('{"app":"zx-pos","version":1,"records":[]}'), /not a backup/);
  assert.throws(
    () => fromBackup('{"app":"quotes-and-invoices","version":2,"records":[]}'),
    /newer/,
  );

  const breakIt = (change) => {
    const broken = structuredClone(sample);
    change(broken.records);
    return () => fromBackup(toBackup(broken));
  };
  assert.throws(
    breakIt((list) => (list.find((r) => r.type === 'payment').entries[0].amount += 1)),
    /damaged/,
  );
  assert.throws(
    breakIt((list) => (list.find((r) => r.type === 'invoice').data.total += 1)),
    /damaged/,
  );
  assert.throws(
    breakIt((list) =>
      list.splice(
        list.findIndex((r) => r.type === 'invoice'),
        1,
      ),
    ),
    /damaged/,
  );
  assert.throws(
    breakIt((list) => list.splice(0)),
    /damaged/,
  );
  assert.deepEqual(rebuild([]).accounts, emptyBook().accounts);
});
