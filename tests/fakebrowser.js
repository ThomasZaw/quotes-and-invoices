// The small part of IndexedDB, locks and tabs that engine/log.js uses, so its rules can be tested
// without a browser. It keeps clones like the real one. "disk.full" makes every write fail.

export const disk = { full: false };
const databases = new Map();

const answer = (work) => {
  const request = {};
  setTimeout(() => {
    request.result = work();
    request.onsuccess?.();
  });
  return request;
};

function openStore(rows, changes, { autoIncrement }) {
  const inside = (range) => [...rows].filter(([key]) => !range || key > range.above);
  const nextKey = () => Math.max(0, ...rows.keys()) + changes.length + 1;
  const put = (value) => {
    const key = autoIncrement ? nextKey() : value.id;
    const copy = structuredClone(value);
    changes.push(() => rows.set(key, copy));
  };
  return {
    createIndex() {},
    getAll: (range) => answer(() => inside(range).map(([, value]) => structuredClone(value))),
    getAllKeys: (range) => answer(() => inside(range).map(([key]) => key)),
    add: put,
    put,
    delete: (key) => changes.push(() => rows.delete(key)),
    clear: () => changes.push(() => rows.clear()),
  };
}

function openDatabase(stores) {
  return {
    createObjectStore(name, options) {
      stores.set(name, { rows: new Map(), options });
      return openStore(new Map(), [], options);
    },
    transaction() {
      const changes = [];
      const transaction = {
        objectStore: (name) => openStore(stores.get(name).rows, changes, stores.get(name).options),
      };
      setTimeout(() => {
        if (changes.length && disk.full) {
          transaction.error = new Error('The disk is full.');
          return transaction.onerror?.();
        }
        changes.forEach((change) => change());
        transaction.oncomplete?.();
      });
      return transaction;
    },
  };
}

globalThis.IDBKeyRange = { lowerBound: (above) => ({ above }) };
globalThis.indexedDB = {
  open(name) {
    const isNew = !databases.has(name);
    if (isNew) databases.set(name, new Map());
    const request = { result: openDatabase(databases.get(name)) };
    setTimeout(() => {
      if (isNew) request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  },
};

// Messages between windows never arrive here. The rules must be right even when a window hears nothing.
globalThis.BroadcastChannel = class {
  postMessage() {}
};

let last = Promise.resolve();
Object.defineProperty(globalThis.navigator, 'locks', {
  value: {
    request(name, work) {
      const turn = last.then(work);
      last = turn.catch(() => {});
      return turn;
    },
  },
});
