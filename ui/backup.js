import { html, useRef, useState } from '../vendor/preact-htm.js';
import { fromBackup, toBackup } from '../engine/backup.js';
import { longDate, today as dayOf } from '../engine/dates.js';
import * as rules from '../engine/rules/index.js';
import { buildSample } from '../samples/build.js';
import { COMPANIES } from '../samples/companies.js';
import { many, Sheet } from './parts.js';
import { useOffice } from './store.js';

const dateOf = (at) => longDate(dayOf(new Date(at)));

async function download(log, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([toBackup(await log.everything())], { type: 'application/json' }),
  );
  const short = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  link.download = `${short || 'office'}-${dayOf()}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

// Asks once more, then replaces the office. "seen" is what was stored when the question was asked.
function useReplace(log, say) {
  const busy = useRef(false);
  const [question, setQuestion] = useState(null);
  const ask = async (more) => setQuestion({ ...more, seen: await log.mark() });
  async function choose(event) {
    const [picked] = event.target.files;
    event.target.value = '';
    if (!picked) return;
    try {
      const content = fromBackup(await picked.text());
      await ask({
        title: 'Bring back this backup?',
        text: `${picked.name} is from ${content.name}, with ${many(content.records.length, 'record')} up to ${dateOf(content.until)}. It replaces everything that is here now.${content.isChecked ? '' : ' This is an old file without a check sum, so a changed word or cost inside cannot be found. Use it only if you know where it comes from.'}`,
        button: 'Replace everything',
        content,
      });
    } catch (error) {
      say(error.message, 'bad');
    }
  }
  async function replace() {
    if (busy.current) return;
    busy.current = true;
    try {
      await log.replaceWith(question.content, question.seen);
      location.hash = '/today';
      location.reload();
    } catch (error) {
      busy.current = false;
      setQuestion(null);
      if (error instanceof rules.NotAllowed) return say(error.message, 'bad');
      console.error(error);
      say('Nothing was changed. Check the space on this computer and try again.', 'bad');
    }
  }
  const sheet =
    question &&
    html`<${Sheet} title=${question.title} onClose=${() => setQuestion(null)}>
      <p>${question.text}</p><button class="main" onClick=${replace}>${question.button}</button><//>`;
  const pick = html`<label class="second file">Bring back a backup<input type="file"
    accept="application/json,.json" onChange=${choose} /></label>`;
  return { ask, pick, sheet };
}

export function Backup() {
  const { log, book, company, act, say } = useOffice();
  const { ask, pick, sheet } = useReplace(log, say);
  async function save() {
    await download(log, book.settings.name);
    // The browser does not tell me if the file was really kept, so the date is only of the download.
    await act(rules.backup, {});
  }
  const again = () =>
    ask({
      title: 'Start again?',
      text: 'Your own papers in this sample go away. Save a backup first if you want to keep them.',
      button: 'Start again with the sample',
      content: buildSample(COMPANIES[company]),
    });
  return html`<section><h2>Backup</h2>
    <p>${book.backupAt ? `You last downloaded a backup on ${dateOf(book.backupAt)}. Look in your downloads that it is there.` : 'No backup yet.'} Everything lives in this browser, so save a file every week and keep it on another device.</p>
    <div class="side-by-side"><button class="second" onClick=${save}>Save a backup</button>${pick}</div>
    ${COMPANIES[company] && html`<button class="text danger" onClick=${again}>Start again with the sample</button>`}
    ${sheet}
  </section>`;
}

// The records are there, but they do not add up any more. Nothing is lost while this screen is open.
export function Rescue({ log, company }) {
  const [message, setMessage] = useState('');
  const { ask, pick, sheet } = useReplace(log, setMessage);
  const save = () =>
    download(log, `${company}-cannot-open`).catch((error) => {
      console.error(error);
      setMessage('The browser cannot read the records. Close it, open it again and try once more.');
    });
  const again = () =>
    ask({
      title: 'Start again?',
      text: 'Everything in this sample goes away.',
      button: 'Start again with the sample',
      content: buildSample(COMPANIES[company]),
    });
  return html`<main class="page rescue"><h1>This office could not open</h1>
    <p>Something in the saved records does not add up, so I stopped before showing wrong amounts. First save what is here. Then bring back your last backup.</p>
    ${message && html`<p class="alert" role="alert">${message}</p>`}
    <div class="side-by-side"><button class="second" onClick=${save}>Save what is here</button>${pick}
      <button class="second" onClick=${() => location.reload()}>Try to open it again</button></div>
    ${COMPANIES[company] && html`<button class="text danger" onClick=${again}>Start again with the sample</button>`}
    ${sheet}
  </main>`;
}
