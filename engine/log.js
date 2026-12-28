import { checkEntries } from './ledger.js';
import { apply, emptyBook, rebuild } from './state.js';

// Keeps the records in the browser (IndexedDB) and gives the screen an office that is always up to date.
// Drafts have their own drawer, because a draft may change and a record may not.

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

  const tell = () => listeners.forEach((listener) => listener());
  const oneAtATime = (work) => navigator.locks.request(name, work);

  // Reads only what is new, for example an invoice sent from another tab.
  async function catchUp() {
    const transaction = db.transaction(['records', 'drafts']);
    const store = transaction.objectStore('records');
    const range = IDBKeyRange.lowerBound(lastKey, true);
    const [keys, records, pencil] = await Promise.all([
      wait(store.getAllKeys(range)),
      wait(store.getAll(range)),
      wait(transaction.objectStore('drafts').getAll()),
    ]);
    records.forEach((record) => apply(book, record));
    lastKey = Math.max(lastKey, keys.at(-1) ?? 0);
    drafts = pencil;
    tell();
  }

  // "strict" waits for the disk, so a power cut cannot lose a sent paper.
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

  tabs.onmessage = ({ data }) => (data === 'reset' ? location.reload() : catchUp());
  await catchUp();

  return {
    get book() {
      return book;
    },
    get drafts() {
      return drafts;
    },
    isEmpty: () => !book.seen.size,

    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    // Checks the rule against the newest office, saves the record, then shows it.
    // A sent draft leaves its drawer in the same step, so it is never in both places.
    run: (rule, input, id = crypto.randomUUID(), { drop } = {}) =>
      oneAtATime(async () => {
        await catchUp();
        if (book.seen.has(id)) return id;
        const record = { id, at: Date.now(), ...rule(book, input) };
        checkEntries(record);
        await write([record], { drop });
        await catchUp();
        tabs.postMessage('new');
        return id;
      }),

    // A draft that was sent in another tab must not come back.
    saveDraft: (draft) =>
      oneAtATime(async () => {
        if (book.seen.has(draft.id)) return;
        await write([], { pencil: [{ ...draft, at: draft.at ?? Date.now() }] });
        await catchUp();
        tabs.postMessage('new');
      }),
    dropDraft: (id) =>
      oneAtATime(async () => {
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
    replaceWith: ({ records, drafts: pencil }) =>
      oneAtATime(async () => {
        rebuild(records);
        await write(records, { clear: true, pencil });
        book = emptyBook();
        lastKey = 0;
        await catchUp();
        tabs.postMessage('reset');
      }),
  };
}
