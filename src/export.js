// Backup: the whole safe and its full history as an Excel file (also opens in Google Sheets / Numbers).
import writeExcelFile from 'write-excel-file/browser';
import { BILLS, totalOf, billCountOf, sumCounts, LOG_LABELS, KIND_LABEL } from './money.js';

const CAD = '"$"#,##0';
const head = (v) => ({ value: v, fontWeight: 'bold', backgroundColor: '#E8D9B0' });
const cash = (v) => (v == null ? null : { value: v, format: CAD });
const when = (t) => (t ? { value: new Date(t), format: 'yyyy-mm-dd hh:mm:ss' } : null);

// Signed change per bill for one log line (what happened to that envelope's bills).
function billChanges(l) {
  if (l.type === 'count_check') return BILLS.map((b) => (l.plus?.[b.key] || 0) - (l.minus?.[b.key] || 0));
  const sign = l.direction === 'out' ? -1 : 1;
  return BILLS.map((b) => sign * (l.counts?.[b.key] || 0));
}

function safeChange(l) {
  if (l.direction === 'in') return l.amount || 0;
  if (l.direction === 'out') return -(l.amount || 0);
  return 0;
}

export async function exportBackup({ envelopes, log, account, mode }) {
  const now = new Date();
  const all = sumCounts(envelopes.map((e) => e.counts));

  const summary = [
    [{ value: "Conan's Safe — backup", fontWeight: 'bold', fontSize: 14 }],
    ['Created', { value: now, format: 'yyyy-mm-dd hh:mm:ss' }],
    ['Account', account || (mode === 'demo' ? 'Demo (this phone only)' : '')],
    ['Safe total', cash(totalOf(all))],
    ['Bills in safe', billCountOf(all)],
    ['Envelopes & bands', envelopes.length],
    ['Log entries', log.length],
    [],
    [head('Bill'), head('Count'), head('Value')],
    ...BILLS.map((b) => [b.label, all[b.key], cash(all[b.key] * b.value)]),
    [head('Total'), head(billCountOf(all)), { ...head(totalOf(all)), format: CAD }],
  ];

  const envSheet = [
    [head('Name'), head('Type'), ...BILLS.map((b) => head(b.label)), head('Bills'), head('Total'), head('Goal'), head('Created')],
    ...envelopes.map((e) => [
      e.name,
      KIND_LABEL[e.kind] || 'Envelope',
      ...BILLS.map((b) => e.counts?.[b.key] || 0),
      billCountOf(e.counts),
      cash(totalOf(e.counts)),
      e.goal ? cash(e.goal) : null,
      when(e.createdAt),
    ]),
  ];

  const logSheet = [
    [
      head('Date & time'), head('Type'), head('Envelope / band'), head('Moved to'), head('Change to safe'), head('Amount'),
      ...BILLS.map((b) => head(b.label)), head('Note'), head('Envelope after'), head('Safe after'), head('Status'), head('Entry ID'),
    ],
    ...[...log]
      .sort((a, b) => (a.serverTs || a.clientTs) - (b.serverTs || b.clientTs))
      .map((l) => [
        when(l.serverTs || l.clientTs),
        l.type === 'count_check' ? (l.matched ? 'Count check (matched)' : 'Count check (adjusted)') : LOG_LABELS[l.type] || l.type,
        l.envelopeName || '',
        l.toEnvelopeName || null,
        cash(safeChange(l)),
        cash(l.amount || 0),
        ...billChanges(l),
        l.note || (l.type === 'goal_set' ? (l.goal ? `Goal $${l.goal}` : 'Goal removed') : null),
        cash(l.envelopeBalanceAfter),
        cash(l.safeBalanceAfter),
        l.reversedBy ? 'Corrected' : l.reverses ? 'Correction' : null,
        l.id,
      ]),
  ];

  const w = (n) => ({ width: n });
  const blob = await writeExcelFile([
    { sheet: 'Summary', data: summary, columns: [w(20), w(22), w(14)] },
    { sheet: 'Envelopes', data: envSheet, columns: [w(22), w(10), ...BILLS.map(() => w(7)), w(7), w(11), w(11), w(19)] },
    { sheet: 'Log', data: logSheet, columns: [w(19), w(22), w(20), w(18), w(13), w(11), ...BILLS.map(() => w(7)), w(26), w(13), w(12), w(11), w(22)] },
  ]).toBlob();

  const name = `Conans-Safe-backup-${now.toISOString().slice(0, 10)}.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return name;
}
