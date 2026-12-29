import { checkEntries } from './ledger.js';
import { NotAllowed } from './rules/check.js';
import { addTo, replay, tryOut } from './replay.js';
import { checkBook, emptyBook, lastMoney } from './state.js';

// Keeps the records in the browser (IndexedDB) and gives the screen an office that is always up to date.
// Drafts have their own drawer, because a draft may change and a record may not.

export const OLD_FORM =
  'The money of this client changed in another window. Close this form and open it again.';
export const NEW_WORK =
  'Somebody worked in another window after you opened this question. Look at it first, then try again.';
const REPLACED = 'This office was replaced in another window. Load the page again.';
const OTHER_DRAFT = 'This draft was changed in another window. Look at it again.';

const wait = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const finished = (transaction) =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });

function openDatabase(name) {
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => {
    const records = request.result.createObjectStore('records', { autoIncrement: true });
    records.createIndex('id', 'id', { unique: true });
    request.result.createObjectStore('drafts', { keyPath: 'id' });
  };
  return wait(request);
}

export async function openOffice(name) {
  const db = await openDatabase(name);
  const tabs = new BroadcastChannel(name);
  const listeners = new Set();
  let book = emptyBook();
  let drafts = [];
  let lastKey = 0;
  let firstKey;
  let broken = null;

  const tell = () => listeners.forEach((listener) => listener());
  const oneAtATime = (work) => navigator.locks.request(name, work);

  // Reads only what is new, for example an invoice made in another tab.
  async function catchUp() {
    const transaction = db.transaction(['records', 'drafts']);
    const store = transaction.objectStore('records');
    const range = IDBKeyRange.lowerBound(lastKey, true);
    const [[first], keys, records, pencil] = await Promise.all([
      wait(store.getAllKeys(undefined, 1)),
      wait(store.getAllKeys(range)),
      wait(store.getAll(range)),
      wait(transaction.objectStore('drafts').getAll()),
    ]);
    // A restore gives every record a new key. If the first one is another one, all I know is old.
    if (firstKey !== undefined && first !== firstKey) {
      globalThis.location?.reload();
      throw new NotAllowed(REPLACED);
    }
    try {
      addTo(book, records);
    } catch (error) {
      // The office was open and then the disk gave something wrong. Loading again shows the way out.
      if (firstKey !== undefined) globalThis.location?.reload();
      throw error;
    }
    firstKey = first;
    lastKey = Math.max(lastKey, keys.at(-1) ?? 0);
    drafts = pencil;
    tell();
  }

  // "strict" asks the browser to wait for the disk before it says "saved". It is a wish, not a promise.
  async function write(records, { drop, clear, pencil = [] } = {}) {
    const transaction = db.transaction(['records', 'drafts'], 'readwrite', {
      durability: 'strict',
    });
    const store = transaction.objectStore('records');
    const drawer = transaction.objectStore('drafts');
    if (clear) {
      store.clear();
      drawer.clear();
    }
    for (const record of records) store.add(record);
    for (const draft of pencil) drawer.put(draft);
    if (drop) drawer.delete(drop);
    await finished(transaction);
  }

  // What is stored now, in a few letters. A question like "Replace everything?" is about one mark.
  async function mark() {
    const transaction = db.transaction(['records', 'drafts']);
    const [keys, pencil] = await Promise.all([
      wait(transaction.objectStore('records').getAllKeys()),
      wait(transaction.objectStore('drafts').getAll()),
    ]);
    return JSON.stringify([keys.at(-1) ?? 0, pencil.map(({ id, at }) => [id, at])]);
  }

  tabs.onmessage = ({ data }) => {
    if (data === 'reset') location.reload();
    else if (!broken) catchUp().catch(console.error);
  };
  try {
    await catchUp();
    checkBook(book);
  } catch (error) {
    // The records are there but they do not add up. The screen offers a download and a restore.
    console.error(error);
    broken = error;
  }

  return {
    get book() {
      return book;
    },
    get drafts() {
      return drafts;
    },
    get broken() {
      return broken;
    },
    mark,

    // Fills a new office once. If two windows open it together, the second one keeps what is there.
    startWith: (make) =>
      oneAtATime(async () => {
        await catchUp();
        if (book.seen.size) return false;
        const { records, drafts: pencil } = make();
        replay(records);
        await write(records, { pencil });
        await catchUp();
        tabs.postMessage('new');
        return true;
      }),

    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    // Checks the rule against the newest office, saves the record, then shows it.
    // since: the client of a form and their last money record when the form opened. If it is another one
    // now, somebody worked in a second window, and the form shows old numbers.
    // still: looks at the newest office and says what is not true any more, or nothing.
    // draft: the draft this paper is made from. It leaves its drawer in the same step.
    run: (rule, input, id = crypto.randomUUID(), { since, still, draft } = {}) =>
      oneAtATime(async () => {
        await catchUp();
        if (book.seen.has(id)) return id;
        if (since && since.last !== lastMoney(book, since.client)) throw new NotAllowed(OLD_FORM);
        if (draft && draft.at !== drafts.find((stored) => stored.id === draft.id)?.at)
          throw new NotAllowed(OTHER_DRAFT);
        const wrong = still?.(book);
        if (wrong) throw new NotAllowed(wrong);
        const record = { id, at: Date.now(), ...rule(book, input) };
        checkEntries(record);
        try {
          tryOut(book, record);
        } catch (error) {
          console.error(error);
          throw new NotAllowed(
            'This was not saved, because it could not be opened again. Check every field.',
          );
        }
        await write([record], { drop: draft?.id });
        await catchUp();
        tabs.postMessage('new');
        return id;
      }),

    addDraft: (draft) =>
      oneAtATime(async () => {
        await catchUp();
        await write([], { pencil: [{ ...draft, at: Date.now() }] });
        await catchUp();
        tabs.postMessage('new');
      }),

    // Changes the newest draft in the drawer, not the copy on one screen. So two windows can write
    // on two parts of a paper, and a draft that was finished or deleted never comes back.
    changeDraft: (id, change) =>
      oneAtATime(async () => {
        await catchUp();
        const old = drafts.find((draft) => draft.id === id);
        if (!old) return null;
        const next = { ...change(old), id, at: Math.max(Date.now(), old.at + 1) };
        await write([], { pencil: [next] });
        await catchUp();
        tabs.postMessage('new');
        return next;
      }),
    // at: the draft as it was when the question was asked. Words that came later are not thrown away.
    dropDraft: (id, at) =>
      oneAtATime(async () => {
        await catchUp();
        const newest = drafts.find((draft) => draft.id === id);
        if (at && newest && newest.at !== at) throw new NotAllowed(OTHER_DRAFT);
        await write([], { drop: id });
        await catchUp();
        tabs.postMessage('new');
      }),

    async everything() {
      const transaction = db.transaction(['records', 'drafts']);
      const [records, pencil] = await Promise.all(
        ['records', 'drafts'].map((store) => wait(transaction.objectStore(store).getAll())),
      );
      return { records, drafts: pencil };
    },

    // The new records are built into a full office first. If anything is wrong, nothing is replaced.
    // seen: the mark from when the question was asked. New work after that is never thrown away.
    replaceWith: ({ records, drafts: pencil }, seen) =>
      oneAtATime(async () => {
        replay(records);
        if (seen && seen !== (await mark())) throw new NotAllowed(NEW_WORK);
        await write(records, { clear: true, pencil });
        book = emptyBook();
        lastKey = 0;
        firstKey = undefined;
        broken = null;
        await catchUp();
        tabs.postMessage('reset');
      }),
  };
}
