// Demo store: keeps everything on this device only (used until Firebase is connected).
import { applyCounts, cleanCounts, emptyCounts, totalOf, sumCounts, diffCounts } from './money.js';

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
    async transfer(fromId, toId, counts, note) {
      const from = data.envelopes[fromId];
      const to = data.envelopes[toId];
      if (!from || !to) throw new Error('That envelope no longer exists.');
      if (fromId === toId) throw new Error('Pick two different envelopes.');
      const c = cleanCounts(counts);
      from.counts = applyCounts(from.counts, c, -1, from.name);
      to.counts = applyCounts(to.counts, c, 1, to.name);
      const entry = addLog({
        type: 'transfer', direction: 'move',
        envelopeId: fromId, envelopeName: from.name, toEnvelopeId: toId, toEnvelopeName: to.name,
        counts: c, amount: totalOf(c), note: note || '',
        envelopeBalanceAfter: totalOf(from.counts), toBalanceAfter: totalOf(to.counts),
        safeBalanceAfter: totalOf(sumCounts(Object.values(data.envelopes).map((e) => e.counts))),
      });
      save();
      return entry;
    },
    async reverse(logId, note) {
      const orig = data.log.find((l) => l.id === logId);
      if (!orig) throw new Error('Entry not found.');
      if (orig.reversedBy) throw new Error('This entry was already corrected.');
      if (!['deposit', 'withdraw', 'transfer'].includes(orig.type)) throw new Error('Only deposits, withdrawals and moves can be corrected.');
      if (orig.type === 'transfer') {
        // put the bills back: out of the destination, into the source
        const src = data.envelopes[orig.toEnvelopeId];
        const dst = data.envelopes[orig.envelopeId];
        if (!src || !dst) throw new Error('One of those envelopes was removed, so this move can\'t be corrected.');
        src.counts = applyCounts(src.counts, orig.counts, -1, src.name);
        dst.counts = applyCounts(dst.counts, orig.counts, 1, dst.name);
        const entry = addLog({
          type: 'reversal', direction: 'move', reverses: orig.id, originalType: 'transfer',
          envelopeId: src.id, envelopeName: src.name, toEnvelopeId: dst.id, toEnvelopeName: dst.name,
          counts: cleanCounts(orig.counts), amount: orig.amount, note: note || '',
          envelopeBalanceAfter: totalOf(src.counts), toBalanceAfter: totalOf(dst.counts),
          safeBalanceAfter: totalOf(sumCounts(Object.values(data.envelopes).map((e) => e.counts))),
        });
        orig.reversedBy = entry.id;
        save();
        return entry;
      }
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
    async countCheck(envelopeId, actual, note) {
      const env = data.envelopes[envelopeId];
      if (!env) throw new Error('That envelope no longer exists.');
      const a = cleanCounts(actual);
      const expected = cleanCounts(env.counts);
      const d = diffCounts(expected, a);
      if (d.changed) env.counts = a;
      const entry = addLog({
        type: 'count_check', direction: d.net > 0 ? 'in' : d.net < 0 ? 'out' : 'none',
        envelopeId, envelopeName: env.name, expected, actual: a, plus: d.plus, minus: d.minus,
        matched: !d.changed, counts: emptyCounts(), amount: Math.abs(d.net), note: note || '',
        envelopeBalanceAfter: totalOf(a), safeBalanceAfter: safeTotalWith(envelopeId, a),
      });
      save();
      return entry;
    },
    async setGoal(envelopeId, goal) {
      const env = data.envelopes[envelopeId];
      if (!env) throw new Error('That envelope no longer exists.');
      env.goal = goal;
      addLog({ type: 'goal_set', direction: 'none', envelopeId, envelopeName: env.name, goal, counts: emptyCounts(), amount: 0 });
      save();
    },
    async fetchAllLog() {
      return snapshot().log;
    },
    async resetDemo() {
      data = { envelopes: {}, log: [] };
      save();
    },
  };
}
