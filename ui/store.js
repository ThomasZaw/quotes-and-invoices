import {
  createContext,
  html,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
} from '../vendor/preact-htm.js';
import { today, untilMidnight } from '../engine/dates.js';
import { OLD_FORM } from '../engine/log.js';
import { NotAllowed } from '../engine/rules/index.js';
import { lastMoney } from '../engine/state.js';

const Office = createContext();
export const useOffice = () => useContext(Office);

const readPlace = () => {
  const [page = 'today', id = ''] = location.hash.replace(/^#\/?/, '').split('/');
  return { page: page || 'today', id };
};

export function OfficeProvider({ log, company, children }) {
  const [, refresh] = useReducer((n) => n + 1, 0);
  const [place, setPlace] = useState(readPlace);
  const [message, setMessage] = useState(null);
  const says = useRef();

  useEffect(() => log.listen(refresh), []);

  // Midnight changes what is late. A sleeping computer misses it, so I also look when somebody comes back.
  useEffect(() => {
    let timer;
    const newDay = () => {
      refresh();
      clearTimeout(timer);
      timer = setTimeout(newDay, untilMidnight() + 1000);
    };
    newDay();
    addEventListener('visibilitychange', newDay);
    return () => {
      clearTimeout(timer);
      removeEventListener('visibilitychange', newDay);
    };
  }, []);

  // The address of the page keeps the place, so loading again or going back works as people expect.
  useEffect(() => {
    const moved = () => setPlace(readPlace());
    addEventListener('hashchange', moved);
    return () => removeEventListener('hashchange', moved);
  }, []);

  useEffect(() => {
    if (!message) return;
    // A popover that opens last lies above every sheet, so an error is never hidden behind a form.
    says.current.hidePopover();
    says.current.showPopover();
    const timer = setTimeout(() => setMessage(null), message.kind === 'bad' ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [message]);

  const say = (text, kind = 'good') => setMessage({ text, kind });
  const go = (page, id = '') => (location.hash = id ? `/${page}/${id}` : `/${page}`);

  // Like "go", but without a new step for the Back button.
  const show = (page, id) => {
    history.replaceState(null, '', `#/${page}/${id}`);
    setPlace(readPlace());
  };

  // Runs one rule. The answer is the id of the record, or null when it was not saved.
  async function act(rule, input, id, options) {
    try {
      return await log.run(rule, input, id, options);
    } catch (error) {
      say(explain(error), 'bad');
      return null;
    }
  }

  const value = {
    log,
    company,
    book: log.book,
    drafts: log.drafts,
    today: today(),
    place,
    go,
    show,
    act,
    say,
  };
  return html`<${Office.Provider} value=${value}>
    ${children}
    <div class="says" popover="manual" ref=${says} role="status" aria-live="polite">
      ${message && html`<div class=${`say ${message.kind}`} key=${message.text}>${message.text}</div>`}
    </div>
  <//>`;
}

// What the person reads when something could not be saved.
export function explain(error) {
  if (error instanceof NotAllowed) return error.message;
  console.error(error);
  return 'This was not saved. Check the space on this computer and try again.';
}

// One id for one form. Tapping twice saves once.
// "send" gives the id of the saved record, or null, so the form stays open when something is wrong.
// A form about money also names its client. If their money changes in another window, "old" says so
// and nothing is saved until the form is opened again with the new amounts.
export function useForm(rule, client) {
  const { act, book } = useOffice();
  const id = useRef(crypto.randomUUID());
  const [since] = useState(() => client && { client, last: lastMoney(book, client) });
  const [busy, setBusy] = useState(false);
  const send = async (input, still) => {
    if (busy) return null;
    setBusy(true);
    const saved = await act(rule, input, id.current, { since, still });
    setBusy(false);
    // The next one is a new one, also when the form stays open.
    if (saved) id.current = crypto.randomUUID();
    return saved;
  };
  const isOld = since && !busy && !book.seen.has(id.current) && lastMoney(book, client) !== since.last;
  return { send, busy, old: isOld ? OLD_FORM : '' };
}

// What a rule would say if we saved now. The screen shows it before anyone taps the button.
export function problemWith(rule, book, input) {
  try {
    rule(book, input);
    return '';
  } catch (error) {
    if (error instanceof NotAllowed) return error.message;
    throw error;
  }
}
