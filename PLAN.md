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
press Make -> check the rules -> save one record with a number -> balance, reports and paper change together
```

The id of a form is made when it opens, so a double tap saves once. The paper keeps its own copy of the company and client details.

No list of records is trusted, not from the disk, a backup or another window. Every record goes through its own rule again, and must come out exactly the same. A backup file also has a sum of everything in it, for the parts that no rule can check. The sum finds damage. It does not stop a person who wants to cheat. An old file without a sum still opens, after a warning.

A new rule never closes an old office. It stops new work only, and the records from before it still open.

A new record is tried on a copy of the office first. If it could not be opened again tomorrow, it is not saved.

## Money rules

- Money is a whole number of kyats. Quantities can have three decimals, percents two.
- A line and the tax round to the nearest kyat. A percent discount rounds down.
- A discount on everything is shared over the lines so the parts add up exactly.
- The tax of an order is shared over its invoices the same way. The final invoice takes what is left.
- All invoices of one order together can never be more than the agreed total.
- Every record that touches money writes entries that add up to zero, or it is not saved.
- A payment fills the invoice with the earliest due date first, and every share can be changed.
- Money that no invoice needs becomes credit only when you say so. One slip number is one payment.
- The credit of a client is one pot. Money in it no longer belongs to one receipt.
- A reminder takes off the credit first. The last reminder is always your choice, never automatic.
- A change order cannot make the tax lower than what the invoices already asked for.
- Only a quotation can have a date in the future. The day is the day in Yangon, also on a computer with another time zone.
- A number that is not clear, like 45.000, is never read as 45 or as 0. The paper waits until it is clear.
- An invoice and a change order are never older than the yes. Money from before an invoice is credit, and you use it later.
- Credit pays the open invoices first in the report of expected money, then the monthly ones that come, so nobody counts it twice.
- A final invoice shows the tax of the whole order and, under the total, the tax of this invoice alone.
- A running monthly invoice keeps its client and its first month. Its lines, price, tax and day change only when no old month waits.
- A new version of a quotation keeps the client and is never older than the one before.
- A number is given when a paper is finished. It is never used twice, and a skipped number needs a reason.
- Number letters stay with the first kind of paper that used them.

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
| The computer stops while saving | The paper is saved whole or not at all. The draft is still there |
| A draft cannot be saved | It says so, keeps your words and tries again every few seconds |
| Two windows change one draft | Both changes stay, or the later one if both typed in the same field. A finished or deleted draft does not come back |
| A draft changes while the delete question is open | It is not deleted. Look at it again |
| A number or a date is not clear | It stays empty or red, also after loading again, and the paper cannot be finished |
| Somebody prints from the writing form on a phone | One sentence is printed. Costs and profit are not |
| Two windows change the company or a client | Only the typed fields are saved. If both typed in the same field, the second one is told |
| The order changes while a change order or invoice is open | It is refused until you have seen the new total |
| Two windows record the same payment | The second one is refused, and you open the form again |
| The price is wrong on a finished invoice | A credit note takes it off. The invoice stays in the list |
| A payment was typed for the wrong client | Take it back with a reason. The receipt number stays used |
| Its credit was already used | It can be taken back only while the pot still has enough. The form shows both parts first |
| The client says yes after the last day | It asks before the old price is used |
| Somebody works while the restore question is open | The restore is refused, so new work is not lost |
| The saved records cannot be opened | A screen offers to download them and to bring back a backup |
| A backup file is broken | It is refused, and nothing is replaced |
| Browser data deleted | Only a backup file brings it back |

## Not built

- Taking back a use of credit or a refund. Only a payment can be taken back. So these two ask once more before they save
- Two computers with one office, passwords, staff rights
- Closing the day: counting the cash and each wallet against the receipts
- Old debts from before the first day, and a credit limit for a client
- Delivery notes, and goods that come back by number of pieces
- Lists for an accountant: sales, tax, credit notes and receipts of a month
- A boss who must say yes to a refund, a big discount or a credit note
- A credit note names an amount, not the lines it is for
- Undo for a deleted line. It asks first
- Another currency, and the text of the papers in Burmese
- More than 8 lines in "How to pay" and 14 lines in one description. The form says so

## Done means

The rules are tested by `npm test`. The screens and the PDF pages were checked in Chrome with separate scripts.

- [x] Rules have tests: rounding, sharing, tax, versions, options, change orders, credit, numbers, late groups, monthly dates, backup
- [x] After 10,000 random actions that worked, the books balance and no order is invoiced too much
- [x] Every rule that the second review changed has a test that fails without the fix
- [x] A whole day works on screen at 1280 and at 390 px, and the screens match the records after each job
- [x] Double tap, two windows, full disk, midnight, broken draft, broken backup, reload in the middle, no internet
- [x] Five designs and all seven papers printed to PDF, with 1 to 60 lines, 60 earlier invoices and very long notes. No row lost, no page too full
- [x] The same with the longest names and addresses, eight payment lines and amounts over 4,000,000,000 Ks. No number is broken over two lines
- [x] No sideways scroll at 360, 390, 768, 1280 and 1440 px
- [ ] Printed on a real printer
- [x] Every main page opens in WebKit, the engine of Safari, at computer and iPhone size
- [ ] Used on a real phone, and in Firefox
- [x] A second review of the code, by another AI (Codex)
- [x] A third look, with a failing test or a browser script before each fix
- [x] A last round on a second review by Codex, 29 faults, checked in Chrome and WebKit
- [ ] A review by an accountant
