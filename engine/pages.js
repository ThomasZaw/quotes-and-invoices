// Decides what goes on which page. It only sees heights, so it can be tested without a browser.
// block: { height, row, glue }. "row" needs the table head above it. "glue" stays with the next block.

export function paginate(blocks, { first, next, head }) {
  const pages = [[]];
  let left = first;

  const openPage = () => {
    pages.push([]);
    left = next;
  };
  const headFor = (block) => (block.row && !hasRow(pages.at(-1)) ? head : 0);
  const hasRow = (page) => page.some((index) => blocks[index].row);

  const put = (index) => {
    left -= headFor(blocks[index]) + blocks[index].height;
    pages.at(-1).push(index);
  };

  // The first page has less room, so something big can also leave it empty and start on the second.
  const makeRoom = (needs) => {
    if (needs > left && (pages.at(-1).length || needs <= next)) openPage();
  };

  for (const group of groups(blocks)) {
    makeRoom(heightOf(group, blocks, headFor(blocks[group[0]]), head));
    for (const index of group) {
      // Only a group taller than a whole page is ever split.
      makeRoom(headFor(blocks[index]) + blocks[index].height);
      put(index);
    }
  }
  return pages;
}

function groups(blocks) {
  const list = [];
  let open = false;
  blocks.forEach((block, index) => {
    if (open) list.at(-1).push(index);
    else list.push([index]);
    open = Boolean(block.glue);
  });
  return list;
}

function heightOf(group, blocks, firstHead, head) {
  const startsLater = !blocks[group[0]].row && group.some((index) => blocks[index].row);
  return group.reduce(
    (total, index) => total + blocks[index].height,
    firstHead + (startsLater ? head : 0),
  );
}

// A block taller than a page would be cut off, so a very long paragraph becomes several.
// It breaks after a sentence, or at least between two words.
export function shorter(text, most = 600) {
  if (text.length <= most) return [text];
  const start = text.slice(0, most);
  const end = Math.max(start.lastIndexOf('. ') + 1, start.lastIndexOf('။') + 1);
  const at = end > most / 2 ? end : start.lastIndexOf(' ') > 0 ? start.lastIndexOf(' ') : most;
  return [text.slice(0, at).trim(), ...shorter(text.slice(at).trim(), most)];
}
