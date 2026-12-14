// Canadian bills tracked by Conan's Safe, largest first. Colours follow the real notes.
export const BILLS = [
  { key: 'b100', value: 100, label: '$100', color: '#a8743e', photo: './bills/b100.jpg' },
  { key: 'b50', value: 50, label: '$50', color: '#c8473d', photo: './bills/b50.jpg' },
  { key: 'b20', value: 20, label: '$20', color: '#3f9a5a', photo: 'https://live.staticflickr.com/7087/7129211887_2a307a3561_b.jpg' },
  { key: 'b10', value: 10, label: '$10', color: '#8a5bb5', photo: 'https://live.staticflickr.com/65535/8693039429_c512be1b6d_b.jpg' },
  { key: 'b5', value: 5, label: '$5', color: '#3b82c4', photo: 'https://live.staticflickr.com/65535/8693039417_427c833f9f_b.jpg' },
];
// Bill photos: Bank of Canada official image gallery (non-commercial use, shown unaltered, credited).
export const PHOTO_CREDIT_URL = 'https://www.bankofcanada.ca/banknotes/image-gallery';

export const emptyCounts = () => ({ b100: 0, b50: 0, b20: 0, b10: 0, b5: 0 });

export const cleanCounts = (c = {}) => {
  const out = emptyCounts();
  for (const b of BILLS) {
    const n = Math.floor(Number(c[b.key]) || 0);
    out[b.key] = n > 0 ? n : 0;
  }
  return out;
};

export const totalOf = (c = {}) => BILLS.reduce((s, b) => s + (c[b.key] || 0) * b.value, 0);
export const billCountOf = (c = {}) => BILLS.reduce((s, b) => s + (c[b.key] || 0), 0);

/** Difference between what the app thinks is there and what was physically counted. */
export function diffCounts(expected, actual) {
  const plus = emptyCounts();
  const minus = emptyCounts();
  for (const b of BILLS) {
    const d = (actual[b.key] || 0) - (expected[b.key] || 0);
    if (d > 0) plus[b.key] = d;
    if (d < 0) minus[b.key] = -d;
  }
  const changed = BILLS.some((b) => plus[b.key] || minus[b.key]);
  return { plus, minus, net: totalOf(actual) - totalOf(expected), changed };
}

export const sumCounts = (list) => {
  const out = emptyCounts();
  for (const c of list) for (const b of BILLS) out[b.key] += c?.[b.key] || 0;
  return out;
};

/**
 * Add (sign = 1) or remove (sign = -1) bills from a holder.
 * Throws a readable error instead of ever letting a count go below zero.
 */
export function applyCounts(current, delta, sign, holderName) {
  const next = cleanCounts(current);
  for (const b of BILLS) {
    const d = delta[b.key] || 0;
    const v = next[b.key] + sign * d;
    if (v < 0) {
      const have = next[b.key];
      throw new Error(
        `"${holderName}" only has ${have} × ${b.label} bill${have === 1 ? '' : 's'} — you tried to take out ${d}.`
      );
    }
    next[b.key] = v;
  }
  return next;
}

const cad = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
export const money = (n) => cad.format(n || 0);

export const LOG_LABELS = {
  deposit: 'Deposit',
  withdraw: 'Withdrawal',
  transfer: 'Move',
  count_check: 'Count check',
  goal_set: 'Goal',
  reversal: 'Correction',
  envelope_created: 'Created',
  envelope_renamed: 'Renamed',
  envelope_removed: 'Removed',
};

export const KIND_LABEL = { envelope: 'Envelope', band: 'Band' };
