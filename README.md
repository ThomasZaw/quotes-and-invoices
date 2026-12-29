# Quotes and invoices

Write a quotation on the paper itself, turn it into invoices, and see who still owes you. For small companies that sell on credit. It runs in the browser, works without internet and needs no build.

![Writing a quotation directly on the page](docs/write.webp)

## Try it

```bash
npm start
```

Open http://localhost:8080 and choose an office. Each one has eight months of made-up work in it.
Or start an empty office with your own name.
Break anything you like, then use *Setup, Start again with the sample*.

| | |
|---|---|
| ![](docs/site.webp) **Kyun Pin Builders.** Long quotations and change orders | ![](docs/counter.webp) **Reed River Supply.** Many invoices, 30 days to pay |

## What it does

- **Quotations:** sections, options the client can tick, discounts, tax, versions, valid until
- **Orders:** deposit, stages and final invoice, never more than the client agreed. Extra work needs a change order
- **Payments:** part payments, one payment for many invoices, credit, credit notes, receipts
- **Late money:** who owes, how many days, a statement to print, a reminder to copy in three tones
- **Every month:** repeating invoices that wait until you press the button
- **Reports:** won and lost, money coming by week, estimated profit, and every number with its paper. This month, last month or up to a year

## Five papers

![The five paper designs](docs/papers.webp)

They print on A4. The table head repeats, a row is never cut, and the total never stands alone on a page.

## How it works

Every action is one record in a list, and records are never edited. A finished paper stays as it was; a change makes a new version.

```
engine/    the rules      check, then make one record
ui/        screens        ask a question, show the answer
ui/paper/  the papers     five designs, put on real A4 pages
samples/   three offices  names, prices, clients
styles/    the looks      base, pages, looks, papers
```

Start with these three files:

1. [engine/money.js](engine/money.js): how discount, tax and invoices are shared so nothing is lost
2. [engine/rules/invoices.js](engine/rules/invoices.js): why you can never invoice too much
3. [engine/pages.js](engine/pages.js): which row goes on which page

[PLAN.md](PLAN.md) has the money rules with an example in numbers, and what can go wrong.

## Make it yours

Name, logo, paper, ink, tax, terms and number letters are all in *Setup*. To ship your own office, copy one in `samples/companies.js`.
A new paper design is a head and a foot in `ui/paper/designs.js` and one block in `styles/papers.css`. Add its name to `DESIGNS` in `engine/rules/setup.js`.
The day changes at midnight in Yangon. For another country, change one number in `engine/dates.js`.
After you add a file, run `node tools/files.js` so it also works offline.

## Test it

```bash
npm test
```

One test does 10,000 random things in an office, then checks that the books still balance.
`tests/review.test.js` has one test for each mistake that a reviewer found in the rules.

## Know this before a real company uses it

- The data lives in one browser on one computer. Save a backup every week. Two windows on that computer are fine, two computers need a server.
- If the saved records are ever damaged, the office does not open. Every record is checked with its own rule at each start. It offers a download of what is there and takes back a backup.
- A backup has a check sum. It finds a damaged file, but it is no proof that nobody changed the file on purpose.
- There is no password and no staff rights. Anyone who can open the browser can read and change it.
- It sends nothing. You print or save the PDF, and you paste the reminder yourself.
- In the print window, switch off "Headers and footers" if your browser adds the web address.
- The tax line is only a percent. It is not tax advice.

## Licence

[MIT](LICENSE). Made by ZeonaX in Yangon. The companies and clients are made up.
Preact and htm are in `vendor/` (MIT and Apache 2.0), icons are Phosphor (MIT), and each font has its licence in `fonts/`.
