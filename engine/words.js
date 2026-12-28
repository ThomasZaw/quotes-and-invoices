const SMALL = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const GROUPS = [
  [1e12, 'trillion'],
  [1e9, 'billion'],
  [1e6, 'million'],
  [1e3, 'thousand'],
];

function underThousand(n) {
  const words = [];
  if (n >= 100) words.push(SMALL[Math.floor(n / 100)], 'hundred');
  const rest = n % 100;
  if (rest && n >= 100) words.push('and');
  if (rest >= 20)
    words.push(TENS[Math.floor(rest / 10)] + (rest % 10 ? `-${SMALL[rest % 10]}` : ''));
  else if (rest) words.push(SMALL[rest]);
  return words.join(' ');
}

export function inWords(amount) {
  if (amount === 0) return 'Zero kyats only';
  const words = [];
  let left = amount;
  for (const [size, name] of GROUPS) {
    if (left >= size) words.push(underThousand(Math.floor(left / size)), name);
    left %= size;
  }
  // People say "one thousand and five", but "one thousand one hundred and five".
  if (left && left < 100 && words.length) words.push('and');
  if (left) words.push(underThousand(left));
  const text = words.join(' ');
  return `${text[0].toUpperCase()}${text.slice(1)} ${amount === 1 ? 'kyat' : 'kyats'} only`;
}
