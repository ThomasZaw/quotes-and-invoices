import {
  createContext,
  html,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
} from '../vendor/preact-htm.js';
import { today } from '../engine/dates.js';
import { NotAllowed } from '../engine/rules/index.js';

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

  useEffect(() => log.listen(refresh), []);

  // The address of the page keeps the place, so loading again or going back works as people expect.
  useEffect(() => {
    const moved = () => setPlace(readPlace());
    addEventListener('hashchange', moved);
    return () => removeEventListener('hashchange', moved);
  }, []);

  useEffect(() => {
    if (!message) return;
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
      if (error instanceof NotAllowed) say(error.message, 'bad');
      else {
        console.error(error);
        say('This was not saved. Check the space on this computer and try again.', 'bad');
      }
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
    <div class="says" role="status" aria-live="polite">
      ${message && html`<div class=${`say ${message.kind}`} key=${message.text}>${message.text}</div>`}
    </div>
  <//>`;
}

// One id for one form. Tapping twice saves once.
// "send" gives the id of the saved record, or null, so the form stays open when something is wrong.
export function useForm(rule) {
  const { act } = useOffice();
  const id = useRef(crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const send = async (input) => {
    if (busy) return null;
    setBusy(true);
    const saved = await act(rule, input, id.current);
    setBusy(false);
    return saved;
  };
  return { send, busy };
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
