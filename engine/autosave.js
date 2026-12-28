// Saves a draft while somebody writes. Changes wait in a row, so none is lost when a save fails.
// write gets one function that makes all the waiting changes. It answers with the new draft,
// or null when the draft was finished or deleted in another window.

export const edited = (draft, update) => ({
  ...draft,
  ...(typeof update === 'function' ? update(draft) : update),
});

export function autosave({ write, onSaved, onState, wait = 4000 }) {
  let row = [];
  let running = null;
  let timer;

  async function work() {
    clearTimeout(timer);
    onState('saving');
    try {
      while (row.length) {
        const now = [...row];
        const saved = await write((draft) => now.reduce(edited, draft));
        row = saved ? row.slice(now.length) : [];
        if (saved) onSaved(row.reduce(edited, saved));
      }
      onState('saved');
    } catch (error) {
      console.error(error);
      onState('failed');
      timer = setTimeout(save, wait);
    }
  }

  // Everybody who asks while a save is running gets the same answer.
  function save() {
    running ??= work().finally(() => (running = null));
    return running;
  }

  return {
    add(update) {
      row.push(update);
      save();
    },
    save,
    // The newest stored draft with the changes that are not saved yet.
    onTop: (draft) => row.reduce(edited, draft),
    isWaiting: () => row.length > 0,
    isBusy: () => running !== null,
  };
}
