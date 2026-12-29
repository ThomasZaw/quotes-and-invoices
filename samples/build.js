import { addDays, addMonths, monthOf, today as dayOf } from '../engine/dates.js';
import { newDraft, newLine } from '../engine/drafts.js';
import { shareInOrder } from '../engine/money.js';
import * as rules from '../engine/rules/index.js';
import { apply, emptyBook, latest, openInvoices, openOf } from '../engine/state.js';

// Makes about eight months of believable work for a sample company, always ending today.
// It uses the real rules, so the sample can never show something the program would refuse.

const DAYS = 240;

// The same seed gives the same office, which makes tests and screenshots repeatable.
function dice(seed) {
  let state = seed;
  const next = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const upTo = (n) => Math.floor(next() * n);
  // Fisher and Yates: every order is equally likely, and the same in every browser.
  function shuffle(list) {
    const mixed = [...list];
    for (let i = mixed.length - 1; i > 0; i -= 1) {
      const other = upTo(i + 1);
      [mixed[i], mixed[other]] = [mixed[other], mixed[i]];
    }
    return mixed;
  }
  return { next, upTo, shuffle, pick: (list) => list[upTo(list.length)] };
}

export function buildSample(info, now = new Date()) {
  const today = dayOf(now);
  const { settings } = info;
  const { next, upTo, shuffle, pick } = dice(settings.name.length * 7919 + 25);
  const book = emptyBook();
  const records = [];
  const agenda = new Map();
  let day = addDays(today, -DAYS);
  let made = 0;
  const forgotten = new Set();

  const on = (date, work) => {
    if (date <= today) agenda.set(date, [...(agenda.get(date) ?? []), work]);
  };
  const later = (days, work) => on(addDays(day, days), work);

  function run(rule, input) {
    made += 1;
    const id = `sample-${made}`;
    // Nine in the morning in Yangon, and one second later for every record. Today's records are a little
    // in the past, but never yesterday.
    const start = Date.parse(`${day}T00:00:00+06:30`);
    const morning = start + 9 * 60 * 60 * 1000 + made * 1000;
    const record = {
      id,
      at: Math.min(morning, Math.max(start, now.getTime() - 60000) + made),
      ...rule(book, input),
    };
    records.push(record);
    apply(book, record);
    return id;
  }

  const line = ([text, detail, qty, unit, price, cost, option], n) => ({
    ...newLine(),
    id: `line-${made}-${n}`,
    text,
    detail,
    qty,
    unit,
    price,
    cost,
    optional: option === 'option',
  });
  const sectionsOf = (list) => {
    let n = 0;
    return list.map(([title, lines], s) => ({
      id: `section-${made}-${s}`,
      title,
      lines: lines.map((l) => line(l, (n += 1))),
    }));
  };
  const draftOf = (kind, more) => newDraft(kind, book.settings, day, more);
  const clientInfo = (id) => info.clients.find((client) => client.id === id);

  function setUp() {
    run(rules.settings, settings);
    for (const { habit, ...client } of info.clients) run(rules.client, client);
    for (const [client, title, lines, date] of info.monthly) {
      const from = addMonths(monthOf(today), -4);
      const sections = sectionsOf([['', lines]]);
      const { terms } = clientInfo(client);
      const id = run(
        rules.repeat,
        draftOf('repeat', { client, title, sections, day: date, from, terms }),
      );
      for (let i = 0; i < 5; i += 1) {
        const month = addMonths(from, i);
        // The newest month waits, so there is something to do on the first screen.
        if (i < 4)
          on(`${month}-${String(date).padStart(2, '0')}`, () => {
            run(rules.issueRepeat, { repeat: id, month, date: day });
            payLater(client);
          });
      }
    }
  }

  // Every client has a habit: this many days after the last day, they come and pay what is due.
  function payLater(client) {
    const { habit } = clientInfo(client);
    const invoice = [...book.invoices.values()].at(-1);
    const wait = Math.max(1, invoice.terms + habit + upTo(5) - 2);
    later(wait, () => payNow(client, invoice));
  }

  function payNow(client, invoice) {
    if (openOf(invoice) === 0) return;
    const due = openInvoices(book, client).filter(
      (i) => i.due <= invoice.due && !forgotten.has(i.id),
    );
    const all = due.reduce((total, i) => total + openOf(i), 0);
    const chance = next();
    let amount = all;
    if (chance < 0.14 && all > 400000) amount = Math.round((all * 0.6) / 50000) * 50000;
    else if (chance < 0.2) amount = Math.ceil(all / 100000) * 100000;
    const { shares } = shareInOrder(
      amount,
      due.map((i) => ({ id: i.id, open: openOf(i) })),
    );
    run(rules.pay, {
      client,
      amount,
      shares,
      date: day,
      way: pick(['bank', 'bank', 'kbz', 'wave', 'cash']),
      ref: String(400000 + made * 97 + upTo(97)),
      keepRest: true,
    });
    if (amount < all) later(12, () => payNow(client, invoice));
  }

  function offer(client, [title, sections], answer = pick(['yes', 'yes', 'no', 'later'])) {
    const off = next() < 0.25 ? { kind: 'percent', value: pick([3, 5, 7.5]) } : null;
    const quote = run(
      rules.quote,
      draftOf('quote', { client, title, sections: sectionsOf(sections), off }),
    );
    if (answer === 'wait') return;
    const wait = 2 + upTo(settings.validDays - 4);
    if (answer === 'no')
      later(wait, () =>
        run(rules.decline, { quote, version: 1, reason: pick(info.lost), date: day }),
      );
    if (answer === 'later') later(Math.ceil(wait / 2), () => secondVersion(quote));
    if (answer === 'yes') later(wait, () => sayYes(quote));
  }

  function secondVersion(quote) {
    const old = latest(book.quotes.get(quote));
    const { client, title, sections, notes } = old;
    const off = { kind: 'percent', value: 5 };
    run(
      rules.quote,
      draftOf('quote', { client, title, sections, notes, off, quote, after: old.version }),
    );
    later(3 + upTo(5), () => sayYes(quote));
  }

  function sayYes(quote) {
    const paper = latest(book.quotes.get(quote));
    const options = paper.sections
      .flatMap((s) => s.lines)
      .filter((l) => l.optional && next() < 0.5);
    const order = run(rules.accept, {
      quote,
      version: paper.version,
      ticked: options.map((l) => l.id),
      date: day,
    });
    const bill = (kind, percent, label) => {
      run(rules.orderInvoice, {
        order,
        kind,
        percent,
        label,
        date: day,
        terms: clientInfo(paper.client).terms,
        notes: settings.invoiceNote,
      });
      payLater(paper.client);
    };
    bill('deposit', 50, 'Deposit');
    later(18 + upTo(12), () =>
      bill('stage', 30, pick(['Design approved', 'Half of the work done'])),
    );
    if (next() < 0.3) later(24, () => addWork(order));
    later(38 + upTo(20), () => bill('final'));
  }

  function addWork(order) {
    const { client, title } = book.orders.get(order);
    const extra = [
      'Extra work asked on site',
      'Written down before we started it.',
      1,
      'job',
      180000 + upTo(8) * 45000,
      90000,
    ];
    run(
      rules.change,
      draftOf('change', { order, client, title, sections: sectionsOf([['', [extra]]]) }),
    );
  }

  function sellGoods(client) {
    const goods = shuffle(info.goods).slice(0, 4 + upTo(9));
    const lines = goods.map(([text, detail, unit, price, cost]) => [
      text,
      detail,
      unit === 'viss' ? 5 + upTo(40) / 2 : 1 + upTo(9),
      unit,
      price,
      cost,
    ]);
    const { terms } = clientInfo(client);
    run(
      rules.invoice,
      draftOf('invoice', {
        client,
        title: 'Goods delivered',
        sections: sectionsOf([['', lines]]),
        terms,
      }),
    );
    payLater(client);
  }

  function priceList(client, answer) {
    const goods = info.goods.slice(upTo(8), 14 + upTo(8));
    const lines = goods.map(([text, detail, unit, price, cost]) => [
      text,
      detail,
      5 + upTo(20),
      unit,
      Math.round((price * 0.96) / 100) * 100,
      cost,
    ]);
    offer(client, ['Prices for a monthly order', [['', lines]]], answer);
  }

  // Money that is on its way, so not everything on the first screen is late.
  function justDelivered(client) {
    const [title, all] = info.jobs.at(-1);
    const sections = all.map(([name, lines]) => [name, lines.filter((l) => l[6] !== 'option')]);
    run(
      rules.invoice,
      draftOf('invoice', { client, title, terms: 7, sections: sectionsOf(sections) }),
    );
  }

  // Every office has a few old invoices that nobody pays.
  function forget(client, title, lines) {
    const { terms } = clientInfo(client);
    forgotten.add(
      run(
        rules.invoice,
        draftOf('invoice', { client, title, terms, sections: sectionsOf([['', lines]]) }),
      ),
    );
  }

  function mistake() {
    const invoice = [...book.invoices.values()]
      .filter((i) => openOf(i) > 200000 && i.kind !== 'deposit')
      .at(-1);
    if (!invoice) return;
    const amount = Math.round(openOf(invoice) / 10 / 5000) * 5000;
    run(rules.creditNote, {
      invoice: invoice.id,
      amount,
      meaning: 'cheaper',
      reason: 'Small damage, price lowered as agreed',
      date: day,
    });
  }

  on(day, setUp);
  for (let ago = DAYS - 2; ago > 1; ago -= info.pace) {
    const client = pick(info.clients).id;
    on(addDays(today, -ago), () => {
      if (!info.goods) return offer(client, pick(info.jobs), ago < 14 ? 'wait' : undefined);
      return next() < 0.15 ? priceList(client, ago < 10 ? 'wait' : undefined) : sellGoods(client);
    });
  }
  for (const [ago, ...invoice] of info.forgotten)
    on(addDays(today, -ago), () => forget(...invoice));
  on(addDays(today, -52), mistake);
  if (!info.goods) on(addDays(today, -15), () => offer(info.clients[0].id, info.jobs[1], 'yes'));
  if (!info.goods) on(addDays(today, -3), () => justDelivered(info.clients[3].id));
  on(addDays(today, -4), () =>
    info.goods
      ? priceList(info.clients[4].id, 'wait')
      : offer(info.clients[2].id, info.jobs[0], 'wait'),
  );

  for (; day <= today; day = addDays(day, 1)) {
    for (let work = agenda.get(day); work?.length;) work.shift()();
  }
  day = today;
  return { records, drafts: [firstDraft()] };

  // A half-written paper, so the visitor can finish it instead of starting from nothing.
  function firstDraft() {
    const client = info.clients[0].id;
    if (info.goods) {
      const lines = info.goods
        .slice(0, 5)
        .map(([text, detail, unit, price, cost], i) => [text, detail, 3 + i, unit, price, cost]);
      return draftOf('invoice', {
        id: 'sample-draft',
        client,
        title: 'Goods delivered',
        sections: sectionsOf([['', lines]]),
        at: now.getTime(),
      });
    }
    const [title, sections] = info.jobs[1];
    return draftOf('quote', {
      id: 'sample-draft',
      client,
      title,
      sections: sectionsOf(sections),
      at: now.getTime(),
    });
  }
}
