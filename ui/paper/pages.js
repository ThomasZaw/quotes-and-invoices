import { html, useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact-htm.js';
import { paginate } from '../../engine/pages.js';
import { cx, Icon } from '../parts.js';
import { blocksOf, TableHead } from './blocks.js';
import { DESIGNS } from './designs.js';

const WIDTH = 793.7; // 210 mm in CSS pixels
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const heightOf = (element) => element.getBoundingClientRect().height;

// Draws a paper as real A4 pages. A hidden copy is measured first, then the rows are put on pages.
// The screen and the printer use these same pages, so what you see is what prints.
export function Pages({ paper, logo, edit, tick }) {
  const design = DESIGNS[paper.design];
  const { Head, Later, Foot, skipPay } = design;
  // 1: no room in the side column for the payment lines. 2: also smaller letters.
  const [full, setFull] = useState(0);
  const inHead = skipPay && !full;
  const blocks = blocksOf(paper, { edit, tick, skipPay: inHead });
  const plain = edit ? blocksOf(paper, { skipPay: inHead }) : blocks;
  const measure = useRef();
  const outside = useRef();
  const [pages, setPages] = useState(() => [blocks.map((_, i) => i)]);
  // A row taller than a whole page. The rules refuse it, but a draft can have one while somebody writes.
  const [isTall, setTall] = useState(false);
  const [width, setWidth] = useState(0);
  const scale = width ? Math.min(1, width / WIDTH) : 1;
  const isVisible = width > 0;
  const [fonts, setFonts] = useState(0);

  useEffect(() => {
    const again = () => setFonts((n) => n + 1);
    document.fonts.ready.then(again);
    document.fonts.addEventListener('loadingdone', again);
    return () => document.fonts.removeEventListener('loadingdone', again);
  }, []);

  useLayoutEffect(() => {
    // A paper in a dialog has no size until the dialog opens.
    if (!isVisible) return;
    const [first, next, all] = measure.current.children;
    setFull(fullOf(first.querySelector('.rail')));
    const roomOf = (page) => heightOf(page.querySelector('.p-body')) - 1;
    const [head, ...rows] = [...all.querySelector('.p-body').children].map(heightOf);
    const sized = plain.map((block, i) => ({ height: rows[i], row: block.row, glue: block.glue }));
    setTall(sized.some((block) => block.height > roomOf(next)));
    const now = paginate(sized, { first: roomOf(first), next: roomOf(next), head });
    if (!same(now, pages)) setPages(now);
  }, [paper, fonts, design, isVisible, full]);

  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) =>
      requestAnimationFrame(() => setWidth(entry.contentRect.width)),
    );
    watch.observe(outside.current);
    return () => watch.disconnect();
  }, []);

  useKeepFocus(outside, pages);

  const sheet = (inside, key, name) =>
    html`<section class=${cx('a4', name)} key=${key}>${inside}</section>`;
  const put = (index) => html`<div class="b" key=${blocks[index].key}>${blocks[index].node}</div>`;
  const known = upTo(pages, blocks.length);
  const look = {
    'data-design': paper.design,
    'data-table': paper.table,
    style: { '--c': paper.colour },
  };

  return html`<div class="paper-place" ref=${outside} style=${`--scale:${scale}`}>
    <div ...${look} class=${cx('pages', edit && 'editing', isTall && 'tall')}>
      ${known.map((page, i) =>
        sheet(
          html`
        ${i ? html`<${Later} paper=${paper} />` : html`<${Head} paper=${paper} logo=${logo} edit=${edit}
          full=${full} />`}
        <div class="p-body">
          ${page.some((index) => blocks[index].row) && html`<div role="table" aria-label=${paper.heading}>
            <${TableHead} paper=${paper} />${page.filter((index) => blocks[index].row).map(put)}</div>`}
          ${page.filter((index) => !blocks[index].row).map(put)}
        </div>
        <${Foot} paper=${paper} page=${i + 1} pages=${known.length} />
        ${paper.void && html`<p class="void"><strong>Void</strong>${paper.void}</p>`}`,
          i,
          i ? 'later' : 'first',
        ),
      )}
    </div>
    <div class="measure" aria-hidden="true" inert><div ref=${measure} class="pages" ...${look}>
      ${sheet(html`<${Head} paper=${paper} logo=${logo} /><div class="p-body"></div>
        <${Foot} paper=${paper} page="1" pages="1" />`, 'first', 'first')}
      ${sheet(html`<${Later} paper=${paper} /><div class="p-body"></div>
        <${Foot} paper=${paper} page="1" pages="1" />`, 'next', 'later')}
      ${sheet(
        html`<div class="p-body"><${TableHead} paper=${paper} />
        ${plain.map((block) => html`<div class="b" key=${block.key}>${block.node}</div>`)}</div>`,
        'all',
        'endless',
      )}
    </div></div>
  </div>`;
}

function fullOf(column) {
  if (!column) return 0;
  const over = column.scrollHeight - column.clientHeight - 1;
  const pay = column.querySelector('.pay');
  return over <= 0 ? 0 : over <= (pay ? heightOf(pay) : 0) ? 1 : 2;
}

// Between a new line and the next measuring, the pages know too many or too few rows.
function upTo(pages, count) {
  const kept = pages.map((page) => page.filter((index) => index < count));
  for (let index = kept.flat().length; index < count; index += 1) kept.at(-1).push(index);
  return kept.filter((page, i) => !i || page.length);
}

// When a row moves to the next page, the browser makes a new field and the cursor is lost.
// I remember where the person was writing and put the cursor back.
function useKeepFocus(place, pages) {
  const last = useRef(null);
  useEffect(() => {
    const remember = ({ target }) => {
      if (target.dataset?.at) last.current = { at: target.dataset.at, spot: target.selectionStart };
    };
    const forget = ({ target, relatedTarget }) =>
      target.isConnected && relatedTarget && (last.current = null);
    const box = place.current;
    ['focusin', 'input', 'keyup', 'click'].forEach((type) => box.addEventListener(type, remember));
    box.addEventListener('focusout', forget);
    return () => {
      ['focusin', 'input', 'keyup', 'click'].forEach((type) =>
        box.removeEventListener(type, remember),
      );
      box.removeEventListener('focusout', forget);
    };
  }, []);
  useLayoutEffect(() => {
    if (!last.current || document.activeElement !== document.body) return;
    const field = place.current.querySelector(`.pages [data-at="${CSS.escape(last.current.at)}"]`);
    field?.focus({ preventScroll: false });
    field?.setSelectionRange?.(last.current.spot, last.current.spot);
  }, [pages]);
}

export const PrintButton = () =>
  html`<button class="second" onClick=${printPaper}><${Icon} name="print" />Print or PDF</button>`;

export async function printPaper() {
  await document.fonts.ready;
  print();
}
