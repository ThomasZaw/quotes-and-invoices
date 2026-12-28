// What a person typed on a form about something that is already saved, like the company or a client.
// Only the typed fields are saved, on top of the newest ones. So a form that was open all morning
// can never bring back an old wallet number that it did not touch.
// typed: { phone: { value, was } }. "was" is what stood there when the person started to type.

const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

export const type = (typed, now, key, value) => ({
  ...typed,
  [key]: { value, was: key in typed ? typed[key].was : now[key] },
});

export const changesOf = (typed) =>
  Object.fromEntries(
    Object.entries(typed)
      .filter(([, { value, was }]) => !same(value, was))
      .map(([key, { value }]) => [key, value]),
  );

export const OVERTAKEN =
  'Somebody changed the same field in another window. Undo your change or open this again to see it.';

export const problemOf = (typed, now) =>
  Object.keys(changesOf(typed)).some(
    (key) => !same(now[key], typed[key].was) && !same(now[key], typed[key].value),
  )
    ? OVERTAKEN
    : '';
