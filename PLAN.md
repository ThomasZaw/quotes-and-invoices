# Plan: quotations and invoices that run in the browser

**Who it is for:** a company of 1 to 5 people that sells work or goods on credit: a web studio, a printer, a builder, a wholesaler.
**Size:** one office on one computer. No server, no account, no internet needed.

## What it must do

| Area | Must have |
|---|---|
| Quotation | Write on the paper. Sections, options, line and total discount, tax, versions, valid until |
| Order | Yes makes an order. Change orders add work or take it out |
| Invoice | Deposit, stage, final, direct, monthly. 1, 7 or 30 days to pay |
| Payment | Part, many invoices at once, too much becomes credit, credit note, money back, take back a mistake |
| Late | 0, 1 to 30, 31 to 60, 61 to 90 and over 90 days. Statement and reminder |
| Reports | Won and lost, expected by week, profit where a cost was typed, all numbers |
| Print | Five designs on A4 over many pages |

## How the data works

Everything that happens is one record in a list. **Records are never edited.** Drafts are the only thing that can change, so they have their own drawer.

```
press Send -> check the rules -> save one record with a number -> balance, reports and paper change together
```

The id of a form is made when it opens, so a double tap saves once. The paper keeps its own copy of the company and client details.

## Money rules

- Money is a whole number of kyats. Quantities can have three decimals, percents two.
- A line and the tax round to the nearest kyat. A percent discount rounds down.
- A discount on everything is shared over the lines so the parts add up exactly.
- The tax of an order is shared over its invoices the same way. The final invoice takes what is left.
- All invoices of one order together can never be more than the agreed total.
- Every record that touches money writes entries that add up to zero, or it is not saved.
- A payment fills the oldest invoice first, and every share can be changed. The rest stays as credit.
- A number is given when a paper is sent. It is never used twice, and a skipped number needs a reason.

### One example in numbers

500 booklets at 1,333 and 1.5 signs at 250,001. The client gets 3% off, then 5% tax.

| | Ks |
|---|---|
| Booklets | 666,500 |
| Signs, 375,001.5 | 375,002 |
| Discount, 31,245.06 | -31,245 |
| Tax on 1,010,257, 50,512.85 | 50,513 |
| **Agreed total** | **1,060,770** |

| Invoice | Without tax | Tax | Total |
|---|---|---|---|
| Deposit, 33.33% | 336,719 | 16,835 | 353,554 |
| Stage, 33.33% | 336,718 | 16,836 | 353,554 |
| Final | 336,820 | 16,842 | 353,662 |
| Together | 1,010,257 | 50,513 | **1,060,770** |

## What can go wrong

| Problem | What happens |
|---|---|
| The computer stops while sending | The paper is saved whole or not at all. The draft is still there |
| Two tabs open | Only one can write at a time. It reads the other tab's records first |
| The price is wrong on a sent invoice | A credit note takes it off. The invoice stays in the list |
| A payment was typed for the wrong client | Take it back with a reason. The receipt number stays used |
| That payment was already used as credit | It says so and refuses, because the other part must be fixed first |
| The client says yes after the last day | It asks before the old price is used |
| A backup file is broken | It is checked completely before anything is replaced |
| Browser data deleted | Only a backup file brings it back |

## Done means

- [x] Rules have tests: rounding, sharing, tax, versions, options, change orders, credit, numbers, late groups, monthly dates, backup
- [x] After 10,000 random actions the books balance and no order is invoiced too much
- [x] A whole day works on screen at 1280 and at 390 px, and the screens match the records after each job
- [x] Double tap, two tabs, full disk, broken draft, broken backup, reload in the middle, no internet
- [x] Five designs and all seven papers printed to PDF, with 1 to 60 lines. No row lost, no page too full
- [x] No sideways scroll at 360, 390, 768, 1280 and 1440 px
- [ ] Printed on a real printer
- [ ] Used on a real phone, and in Safari and Firefox
- [ ] A second review by another person
