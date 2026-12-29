import { longDate, shortDate } from './dates.js';
import { discountOn, format, pricePaper, sum, worth } from './money.js';
import { LATE } from './reports.js';
import { inWords } from './words.js';

// Turns a saved record into what is printed. All five designs draw this one shape,
// so a new design never has to know how money works.

const ITEMS = { table: 'items', heads: ['Description', 'Quantity', 'Price', 'Amount'] };
const PLAIN = { table: 'plain', heads: ['Description', 'Amount'] };

function lessText(off) {
  if (!off?.value) return '';
  return off.kind === 'percent' ? `less ${off.value}%` : `less ${format(off.value)}`;
}

const frame = (record, more) => ({
  no: '',
  facts: [],
  totals: [],
  asides: [],
  notes: [],
  sign: null,
  ...ITEMS,
  design: record.design,
  colour: record.colour,
  from: record.from,
  to: record.to,
  title: record.title,
  ...more,
});

// Section titles, their lines and, when there are several sections, a sum for each.
function itemRows(sections, ticked) {
  const withSums = sections.length > 1;
  let n = 0;
  return sections.flatMap((section) => [
    ...(section.title || section.isNew
      ? [{ row: 'section', id: section.id, title: section.title }]
      : []),
    ...section.lines.map((line) => ({
      ...line,
      row: 'line',
      n: (n += 1),
      ticked: ticked.includes(line.id),
      amount: line.net,
      less: lessText(line.off),
    })),
    ...(withSums
      ? [{ row: 'sum', id: `${section.id}-sum`, title: section.title, amount: section.net }]
      : []),
  ]);
}

function moneyLines(record, priced) {
  const { off, rate, from } = record;
  const parts = [];
  if (priced.wholeOff || priced.tax) parts.push(['Subtotal', priced.net]);
  if (priced.wholeOff)
    parts.push([off.kind === 'percent' ? `Discount ${off.value}%` : 'Discount', -priced.wholeOff]);
  if (priced.tax) parts.push([`${from.taxName || 'Tax'} ${rate}%`, priced.tax]);
  return parts;
}

const notesOf = (record, payTitle = 'How to pay') => [
  ...(record.notes ? [{ title: 'Terms', text: record.notes }] : []),
  ...(record.from.payTo && payTitle
    ? [{ title: payTitle, text: record.from.payTo, pay: true }]
    : []),
];

export function quotePaper(record, ticked = []) {
  const priced = pricePaper(record, ticked);
  const options = record.sections
    .flatMap((s) => s.lines)
    .filter((line) => line.optional)
    .map((l) => l.id);
  const all = pricePaper(record, options);
  return frame(record, {
    kind: 'quote',
    heading: 'Quotation',
    no: record.no,
    version: record.version > 1 ? record.version : null,
    facts: [
      ['Date', longDate(record.date)],
      ['Valid until', longDate(record.until)],
    ],
    body: itemRows(priced.sections, ticked),
    totals: moneyLines(record, priced),
    grand: ['Total', priced.total],
    asides: options.length > ticked.length ? [['With every option', all.total]] : [],
    words: inWords(priced.total),
    notes: notesOf(record),
    sign: [record.from.name, record.to?.name ?? ''],
  });
}

export function changePaper(record) {
  const priced = pricePaper(record);
  const takes = record.takes.map((take) => ({
    row: 'line',
    id: `take-${take.line}`,
    text: take.text,
    detail: 'Taken out of the order',
    qty: take.qty,
    unit: take.unit,
    price: null,
    amount: -take.total,
  }));
  // A credit note may have lowered the price of this work before. That part cannot come off twice.
  const lowered = record.base - priced.base + sum(record.takes, (take) => take.total);
  const already = {
    row: 'line',
    id: 'take-lowered',
    text: 'Price lowered before',
    detail: 'A credit note already took this off',
    qty: null,
    price: null,
    amount: lowered,
  };
  return frame(record, {
    kind: 'change',
    heading: 'Change order',
    no: record.no,
    facts: [
      ['Date', longDate(record.date)],
      ['Order', record.orderNo],
    ],
    body: [...itemRows(priced.sections, []), ...takes, ...(lowered ? [already] : [])],
    totals: [
      ['Agreed before', record.before],
      ['This change', record.base],
      ...(record.tax ? [[record.from.taxName || 'Tax', record.tax]] : []),
    ],
    grand: ['New agreed total', record.after],
    words: inWords(record.after),
    notes: notesOf(record, null),
    sign: [record.from.name, record.to?.name ?? ''],
  });
}

export function invoicePaper(record) {
  const facts = [
    ['Date', longDate(record.date)],
    ['Pay by', longDate(record.due)],
  ];
  const common = { kind: 'invoice', heading: 'Invoice', no: record.no, notes: notesOf(record) };
  if (record.sections) {
    const priced = pricePaper(record);
    return frame(record, {
      ...common,
      facts,
      body: itemRows(priced.sections, []),
      totals: moneyLines(record, priced),
      grand: ['Total to pay', priced.total],
      words: inWords(priced.total),
    });
  }
  return frame(record, {
    ...common,
    words: inWords(record.total),
    facts: [...facts, ['Order', record.part.orderNo]],
    ...partOfOrder(record),
  });
}

// A few earlier invoices fit beside the total. More of them become rows, because rows can go on over many pages.
function earlierInvoices(before) {
  if (before.length <= 6) {
    const less = ({ no, text, amount }) => [`Less ${no}, ${text.toLowerCase()}`, -amount];
    return { rows: [], less: before.map(less) };
  }
  const row = { row: 'line', unit: '', qty: null, price: null };
  return {
    rows: [
      { row: 'section', id: 'before', title: 'Already invoiced' },
      ...before.map(({ no, text, amount }) => ({
        ...row,
        id: no,
        text: no,
        detail: text,
        amount: -amount,
      })),
    ],
    less: [['Already invoiced', -sum(before, (old) => old.amount)]],
  };
}

function partOfOrder(record) {
  const { part, label, base, tax, total } = record;
  const taxName = `${record.from.taxName || 'Tax'} ${record.rate}%`;
  if (part.lines) {
    const lines = part.lines.map((line, i) => ({
      ...line,
      row: 'line',
      n: i + 1,
      amount: line.total,
      detail: line.total === worth(line.price, line.qty) ? '' : 'With the agreed discount',
    }));
    const { rows, less } = earlierInvoices(part.before);
    return {
      body: [...lines, ...rows],
      totals: [
        ...(part.cut
          ? [
              ['Work', part.base + part.cut.amount],
              [`Price lowered, ${part.cut.notes.join(', ')}`, -part.cut.amount],
            ]
          : []),
        ...(part.tax
          ? [
              ['Subtotal', part.base],
              [less.length ? `${taxName}, whole order` : taxName, part.tax],
            ]
          : []),
        ...(less.length ? [['Agreed total', part.agreed], ...less] : []),
      ],
      grand: ['Total to pay', total],
      // The tax above is for all the invoices of this order together. The client books only this part.
      asides:
        part.tax && less.length
          ? [
              ['This invoice without tax', base],
              [`${taxName} in this invoice`, tax],
            ]
          : [],
    };
  }
  const what = part.percent
    ? `${part.percent}% of the agreed total of ${format(part.agreed)} Ks`
    : `Part of the agreed total of ${format(part.agreed)} Ks`;
  return {
    ...PLAIN,
    body: [
      {
        row: 'line',
        id: 'part',
        text: label,
        detail: `${what}\nQuotation ${part.quoteNo}`,
        cells: [base],
      },
    ],
    totals: tax
      ? [
          ['Subtotal', base],
          [taxName, tax],
        ]
      : [],
    grand: ['Total to pay', total],
    asides: [['Left to invoice after this', part.left]],
  };
}

export function creditPaper(record) {
  return frame(record, {
    kind: 'credit',
    heading: 'Credit note',
    no: record.no,
    facts: [
      ['Date', longDate(record.date)],
      ['For invoice', record.invoiceNo],
    ],
    ...PLAIN,
    body: [
      {
        row: 'line',
        id: 'credit',
        text: record.reason,
        cells: [record.base],
        detail: `Taken off invoice ${record.invoiceNo} of ${format(record.invoiceTotal)} Ks`,
      },
    ],
    totals: record.tax
      ? [
          ['Subtotal', record.base],
          [`${record.from.taxName || 'Tax'} ${record.rate}%`, record.tax],
        ]
      : [],
    grand: ['Credit', record.total],
    words: inWords(record.total),
    notes: record.back
      ? [
          {
            title: 'Already paid',
            text: `${format(record.back)} Ks of this was already paid. We keep it as your credit.`,
          },
        ]
      : [],
  });
}

export function receiptPaper(record, ways) {
  const rest = record.rest
    ? [{ row: 'line', id: 'rest', text: 'Kept as your credit', cells: ['', '', record.rest] }]
    : [];
  return frame(record, {
    kind: 'receipt',
    heading: 'Receipt',
    no: record.no,
    title: '',
    table: 'receipt',
    heads: ['Paid for', 'Date', 'Still open', 'Paid'],
    facts: [
      ['Date', longDate(record.date)],
      ['Paid with', ways[record.way]],
      ...(record.ref ? [['Slip number', record.ref]] : []),
    ],
    body: [
      ...record.papers.map((p) => ({
        row: 'line',
        id: p.no,
        text: p.no,
        detail: p.text,
        cells: [longDate(p.date), p.left, p.amount],
      })),
      ...rest,
    ],
    // Somebody could show an old copy as a proof, so every new print says that it is not valid.
    void: record.undone && `Payment taken back on ${longDate(record.undone.date)}`,
    grand: ['Received', record.amount],
    words: inWords(record.amount),
    sign: [record.from.name, ''],
  });
}

export function statementPaper({ from, to, design, colour, first, last, sheet, groups, credit }) {
  const start = {
    row: 'line',
    id: 'start',
    text: 'Balance before',
    cells: [shortDate(first), '', '', sheet.start],
  };
  return frame(
    { from, to, design, colour, title: '' },
    {
      kind: 'statement',
      heading: 'Statement',
      table: 'statement',
      heads: ['What', 'Date', 'Added', 'Taken off', 'Balance'],
      facts: [
        ['From', longDate(first)],
        ['To', longDate(last)],
      ],
      body: [
        start,
        ...sheet.rows.map((move, i) => ({
          row: 'line',
          id: `m${i}`,
          text: move.no || move.text,
          detail: move.no && move.text,
          cells: [
            shortDate(move.date),
            move.amount > 0 ? move.amount : '',
            move.amount < 0 ? -move.amount : '',
            move.balance,
          ],
        })),
      ],
      totals: [
        ...groups
          .map((amount, i) => [i ? `Late ${LATE[i].toLowerCase()}` : 'Not late yet', amount])
          .filter(([, amount]) => amount),
        ...(credit ? [['Your credit with us', -credit]] : []),
      ],
      grand: sheet.end < 0 ? ['In your favour', -sheet.end] : ['You owe today', sheet.end],
      words: inWords(Math.abs(sheet.end)),
      notes: from.payTo ? [{ title: 'How to pay', text: from.payTo, pay: true }] : [],
    },
  );
}

// A line is worth 0 until its price and quantity are clear. The screen shows the same number as the paper.
export const lineAmount = (line) => {
  const gross = worth(line.price ?? 0, line.qty ?? 0);
  return gross - discountOn(gross, line.off);
};
