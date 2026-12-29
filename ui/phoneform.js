import { html } from '../vendor/preact-htm.js';
import { format } from '../engine/money.js';
import { lineAmount } from '../engine/paper.js';
import { Ending, LineTools, LookFields, MoneyFields, ProfitLine, WhenFields } from './inspector.js';
import { cx, Decimal, Icon, Ks, Money, Rolling, Text } from './parts.js';
import { useOffice } from './store.js';
import { Suggest } from './suggest.js';

// An A4 page is too small to write on with a thumb. On a phone the same draft is a list,
// and the paper is one tap away.
export function PhoneForm(tools) {
  const { draft, change, lines, active, add, pickClient, paper } = tools;
  const { book } = useOffice();
  const client = book.clients[draft.client];
  return html`<div class="phone-form">
    <button class="who-for" onClick=${pickClient} disabled=${!pickClient}>
      <small>For</small><b>${client?.name ?? 'Choose a client'}</b><${Icon} name="next" /></button>
    <${Text} label="Title" value=${draft.title} onInput=${(title) => change({ title })} maxlength="120"
      placeholder="What is this for?" />
    ${draft.sections.map(
      (section) => html`<section class="phone-section" key=${section.id}>
      ${
        (draft.sections.length > 1 || section.title || section.isNew) &&
        html`<input class="section-name" value=${section.title}
        onInput=${(e) => lines.setSection(section.id, { title: e.target.value })}
          placeholder="Section title" aria-label="Section title" maxlength="60" />`
      }
      ${section.lines.map((line) => html`<${PhoneLine} key=${line.id} line=${line}
        isOpen=${active === line.id} ...${tools} />`)}
    </section>`,
    )}
    <div class="adds">
      <button class="second" onClick=${() => add(draft.sections.at(-1)?.lines.at(-1)?.id)}>
        <${Icon} name="plus" />Line</button>
      <button class="second" onClick=${lines.addSection}><${Icon} name="plus" />Section</button>
    </div>
    <p class="side-total"><small>${paper.grand[0]}</small><strong>
      <${Rolling} of=${paper.grand[1]} /></strong></p>
    <${ProfitLine} draft=${draft} />
    <${MoneyFields} draft=${draft} change=${change} />
    <${WhenFields} draft=${draft} change=${change} />
    <${Text} label=${draft.kind === 'quote' ? 'Terms' : 'Note under the total'} value=${draft.notes}
      onInput=${(notes) => change({ notes })} lines="4" maxlength="3000" />
    <${LookFields} draft=${draft} change=${change} />
    <${Ending} ...${tools} />
  </div>
  <p class="print-note">Open the paper first, then print. This page shows your own costs.</p>`;
}

function PhoneLine(tools) {
  const { line, isOpen, lines, setActive, fill } = tools;
  const set = (key) => (value) => lines.set(line.id, { [key]: value });
  if (!isOpen) {
    return html`<button class=${cx('phone-line', line.optional && 'option')}
      onClick=${() => setActive(line.id)}>
      <span><b>${line.text || 'New line'}</b>
        <small>${line.qty ?? 'not clear'} ${line.unit} x ${line.price === null ? 'not clear' : format(line.price)}${line.optional ? ', option' : ''}</small></span>
      <${Ks} of=${lineAmount(line)} /></button>`;
  }
  return html`<div class="phone-line open">
    <${Text} label="What do you sell?" data-at=${`${line.id}-text`} value=${line.text}
      onInput=${set('text')} maxlength="120" />
    <${Suggest} line=${line} fill=${fill} />
    <div class="two">
      <${Decimal} label="Quantity" data-at=${`${line.id}-qty`} value=${line.qty} onInput=${set('qty')}
        decimals=${3} most=${1000000} unclear=${null} />
      <${Text} label="Unit" value=${line.unit} onInput=${set('unit')} maxlength="16"
        placeholder="days, bags" />
    </div>
    <${Money} label="Price for one" value=${line.price} onInput=${set('price')}
      unclear=${null} />
    <${LineTools} ...${tools} />
    <button class="text" onClick=${() => setActive(null)}>Close this line</button>
  </div>`;
}
