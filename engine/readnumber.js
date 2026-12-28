import { format, LIMIT } from './money.js';

const MYANMAR = '၀၁၂၃၄၅၆၇၈၉';

// Reads a number the way people type or paste it: 45,600 or 45,600.00 Ks or ၄၅၆၀၀.
// When it is not clear, "wrong" says why and the value is 0. I never guess with money.
export function readNumber(typed, { decimals = 0, most = LIMIT } = {}) {
  const refuse = (wrong) => ({ value: 0, wrong });
  const text = typed
    .replace(/[၀-၉]/g, (digit) => MYANMAR.indexOf(digit))
    .replace(/(ks|mmk|kyats?)\s*$/i, '')
    .trim();
  if (!text) return { value: null, wrong: '' };

  // Kyats have no decimals, so there a comma can only be between thousands, also while somebody types.
  // In other fields 1,000 is clear but 1,5 is not.
  const isGrouped = decimals ? /^\d{1,3}(,\d{3})+(\.\d*)?$/ : /^\d[\d,]*$|^\d{1,3}(,\d{3})+\.\d*$/;
  const plain = isGrouped.test(text) ? text.replaceAll(',', '') : text;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(plain))
    return refuse(`Use only numbers, like ${decimals ? '1,000 or 12.5' : '45,600'}.`);

  const behind = plain.split('.')[1]?.replace(/0+$/, '') ?? '';
  if (behind.length > decimals)
    return refuse(
      decimals ? `Not more than ${decimals} numbers after the point.` : 'Whole numbers only.',
    );
  const value = Number(plain);
  return value > most ? refuse(`${format(most)} at most.`) : { value, wrong: '' };
}
