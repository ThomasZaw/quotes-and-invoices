import { rebuild } from './state.js';

const APP = 'quotes-and-invoices';

export const toBackup = ({ records, drafts }) =>
  JSON.stringify({ app: APP, version: 1, records, drafts });

export function fromBackup(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This file is not a backup.');
  }
  if (file?.app !== APP || !Array.isArray(file.records))
    throw new Error('This file is not a backup.');
  if (file.version !== 1) throw new Error('This backup is from a newer version.');
  try {
    if (!rebuild(file.records).settings.name) throw new Error();
  } catch {
    throw new Error('This backup is damaged. Nothing was changed.');
  }
  const drafts = Array.isArray(file.drafts) ? file.drafts.filter((draft) => draft?.id) : [];
  return { records: file.records, drafts };
}
