import { sum } from './money.js';

// Double entry in one small file. Every record that touches money writes entries that add up to zero.
// owed: what clients owe us. credit: money of theirs that we still hold. Both are kept per client.
// last: the newest record that moved money or changed a price for this client, so an open form can see that it is old.

export function entries(client, parts) {
  return Object.entries(parts)
    .filter(([, amount]) => amount)
    .map(([account, amount]) => ({ account, client, amount }));
}

export function checkEntries(record) {
  if (sum(record.entries ?? [], (entry) => entry.amount) !== 0) {
    throw new Error(`Record ${record.id} does not add up.`);
  }
}

export function touch(book, client, id) {
  const own = (book.clientAccounts[client] ??= { owed: 0, credit: 0, last: '' });
  own.last = id;
  return own;
}

export function post(book, record) {
  for (const { account, client, amount } of record.entries ?? []) {
    book.accounts[account] = (book.accounts[account] ?? 0) + amount;
    const own = touch(book, client, record.id);
    if (account === 'owed' || account === 'credit') own[account] += amount;
  }
}
