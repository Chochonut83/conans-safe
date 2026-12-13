// Demo store: keeps everything on this device only (used until Firebase is connected).
import { applyCounts, cleanCounts, emptyCounts, totalOf, sumCounts } from './money.js';

const KEY = 'conans-safe.demo.v1';
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function createLocalStore() {
  let data;
  try {
    data = JSON.parse(localStorage.getItem(KEY)) || null;
  } catch {
    data = null;
  }
  if (!data) data = { envelopes: {}, log: [] };
  const listeners = new Set();

  const snapshot = () => ({
    envelopes: Object.values(data.envelopes).sort((a, b) => a.createdAt - b.createdAt),
    log: [...data.log].sort((a, b) => b.clientTs - a.clientTs),
  });
  const save = () => {
    localStorage.setItem(KEY, JSON.stringify(data));
    const s = snapshot();
    listeners.forEach((fn) => fn(s));
  };
  const safeTotalWith = (id, counts) =>
    totalOf(sumCounts(Object.values(data.envelopes).map((e) => (e.id === id ? counts : e.counts))));
  const addLog = (entry) => {
    const e = { id: uid(), clientTs: Date.now(), ...entry };
    data.log.push(e);
    return e;
  };

  return {
    mode: 'demo',
    subscribe(fn) {
      listeners.add(fn);
      fn(snapshot());
      return () => listeners.delete(fn);
    },
    async createEnvelope(name, kind) {
      const id = uid();
      data.envelopes[id] = { id, name, kind, counts: emptyCounts(), createdAt: Date.now() };
      addLog({ type: 'envelope_created', envelopeId: id, envelopeName: name, kind, counts: emptyCounts(), amount: 0 });
      save();
      return id;
    },
    async renameEnvelope(id, name) {
      const env = data.envelopes[id];
      if (!env) throw new Error('That envelope no longer exists.');
      const from = env.name;
      env.name = name;
      addLog({ type: 'envelope_renamed', envelopeId: id, envelopeName: name, from, counts: emptyCounts(), amount: 0 });
      save();
    },
    async removeEnvelope(id) {
      const env = data.envelopes[id];
      if (!env) return;
      if (totalOf(env.counts) > 0) throw new Error('Empty it first — only empty envelopes can be removed.');
      delete data.envelopes[id];
      addLog({ type: 'envelope_removed', envelopeId: id, envelopeName: env.name, counts: emptyCounts(), amount: 0 });
      save();
    },
    async move(type, envelopeId, counts, note) {
      const env = data.envelopes[envelopeId];
      if (!env) throw new Error('That envelope no longer exists.');
      const c = cleanCounts(counts);
      const next = applyCounts(env.counts, c, type === 'deposit' ? 1 : -1, env.name);
      env.counts = next;
      const entry = addLog({
        type,
        direction: type === 'deposit' ? 'in' : 'out',
        envelopeId,
        envelopeName: env.name,
        counts: c,
        amount: totalOf(c),
        note: note || '',
        envelopeBalanceAfter: totalOf(next),
        safeBalanceAfter: safeTotalWith(envelopeId, next),
      });
      save();
      return entry;
    },
    async reverse(logId, note) {
      const orig = data.log.find((l) => l.id === logId);
      if (!orig) throw new Error('Entry not found.');
      if (orig.reversedBy) throw new Error('This entry was already corrected.');
      if (orig.type !== 'deposit' && orig.type !== 'withdraw') throw new Error('Only deposits and withdrawals can be corrected.');
      const env = data.envelopes[orig.envelopeId];
      if (!env) throw new Error(`"${orig.envelopeName}" was removed, so this entry can't be corrected.`);
      const sign = orig.type === 'deposit' ? -1 : 1;
      const next = applyCounts(env.counts, orig.counts, sign, env.name);
      env.counts = next;
      const entry = addLog({
        type: 'reversal',
        direction: sign > 0 ? 'in' : 'out',
        reverses: orig.id,
        originalType: orig.type,
        envelopeId: env.id,
        envelopeName: env.name,
        counts: cleanCounts(orig.counts),
        amount: orig.amount,
        note: note || '',
        envelopeBalanceAfter: totalOf(next),
        safeBalanceAfter: safeTotalWith(env.id, next),
      });
      orig.reversedBy = entry.id;
      save();
      return entry;
    },
    async resetDemo() {
      data = { envelopes: {}, log: [] };
      save();
    },
  };
}
