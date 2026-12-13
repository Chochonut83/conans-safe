// Firebase store: email sign-in + Firestore, synced to the cloud and cached for offline viewing.
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  EmailAuthProvider,
  reauthenticateWithCredential,
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  onSnapshot,
  query,
  orderBy,
  limit,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { applyCounts, cleanCounts, emptyCounts, totalOf, sumCounts } from './money.js';

const LOG_LIMIT = 2000;

const friendly = (err) => {
  const code = err?.code || '';
  const map = {
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'No account with that email yet — tap "Create account".',
    'auth/email-already-in-use': 'That email already has an account — sign in instead.',
    'auth/weak-password': 'Use at least 6 characters for the password.',
    'auth/invalid-email': 'That email address doesn\'t look right.',
    'auth/too-many-requests': 'Too many tries. Wait a minute and try again.',
    'auth/network-request-failed': 'No internet connection.',
    'auth/operation-not-allowed': 'Email sign-in isn\'t turned on in Firebase yet (Authentication → Sign-in method → Email/Password).',
    'permission-denied': 'Firebase refused the request. Check that the Firestore rules from the repo are published.',
    unavailable: 'You\'re offline. Connect to the internet to save changes.',
  };
  return new Error(map[code] || err?.message || 'Something went wrong.');
};

export function createFirebaseStore(config) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });

  let latestEnvelopes = [];
  const base = () => {
    const u = auth.currentUser;
    if (!u) throw new Error('Not signed in.');
    return `users/${u.uid}`;
  };
  const safeTotalWith = (id, counts) =>
    totalOf(sumCounts(latestEnvelopes.map((e) => (e.id === id ? counts : e.counts))));

  const wrap = (fn) => async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      throw e?.code ? friendly(e) : e;
    }
  };

  return {
    mode: 'cloud',

    // ---- account ----
    onAuth: (fn) => onAuthStateChanged(auth, fn),
    user: () => auth.currentUser,
    signIn: wrap((email, pw) => signInWithEmailAndPassword(auth, email, pw)),
    signUp: wrap((email, pw) => createUserWithEmailAndPassword(auth, email, pw)),
    resetPassword: wrap((email) => sendPasswordResetEmail(auth, email)),
    signOut: () => signOut(auth),
    verifyPassword: wrap(async (pw) => {
      const u = auth.currentUser;
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, pw));
    }),

    // ---- data ----
    subscribe(fn, onError) {
      const b = base();
      let envs = null;
      let log = null;
      const emit = () => envs && log && fn({ envelopes: envs, log });
      const u1 = onSnapshot(
        query(collection(db, b, 'envelopes'), orderBy('createdAt')),
        (s) => {
          envs = s.docs.map((d) => ({ id: d.id, ...d.data() }));
          latestEnvelopes = envs;
          emit();
        },
        (e) => onError?.(friendly(e))
      );
      const u2 = onSnapshot(
        query(collection(db, b, 'log'), orderBy('clientTs', 'desc'), limit(LOG_LIMIT)),
        (s) => {
          log = s.docs.map((d) => {
            const x = d.data();
            return { id: d.id, ...x, serverTs: x.ts?.toMillis?.() || null };
          });
          emit();
        },
        (e) => onError?.(friendly(e))
      );
      return () => {
        u1();
        u2();
      };
    },

    createEnvelope: wrap(async (name, kind) => {
      const b = base();
      const envRef = doc(collection(db, b, 'envelopes'));
      const logRef = doc(collection(db, b, 'log'));
      await runTransaction(db, async (tx) => {
        tx.set(envRef, { name, kind, counts: emptyCounts(), createdAt: Date.now() });
        tx.set(logRef, {
          type: 'envelope_created', envelopeId: envRef.id, envelopeName: name, kind,
          counts: emptyCounts(), amount: 0, clientTs: Date.now(), ts: serverTimestamp(),
        });
      });
      return envRef.id;
    }),

    renameEnvelope: wrap(async (id, name) => {
      const b = base();
      const envRef = doc(db, b, 'envelopes', id);
      const logRef = doc(collection(db, b, 'log'));
      await runTransaction(db, async (tx) => {
        const s = await tx.get(envRef);
        if (!s.exists()) throw new Error('That envelope no longer exists.');
        tx.update(envRef, { name });
        tx.set(logRef, {
          type: 'envelope_renamed', envelopeId: id, envelopeName: name, from: s.data().name,
          counts: emptyCounts(), amount: 0, clientTs: Date.now(), ts: serverTimestamp(),
        });
      });
    }),

    removeEnvelope: wrap(async (id) => {
      const b = base();
      const envRef = doc(db, b, 'envelopes', id);
      const logRef = doc(collection(db, b, 'log'));
      await runTransaction(db, async (tx) => {
        const s = await tx.get(envRef);
        if (!s.exists()) return;
        if (totalOf(s.data().counts) > 0) throw new Error('Empty it first — only empty envelopes can be removed.');
        tx.delete(envRef);
        tx.set(logRef, {
          type: 'envelope_removed', envelopeId: id, envelopeName: s.data().name,
          counts: emptyCounts(), amount: 0, clientTs: Date.now(), ts: serverTimestamp(),
        });
      });
    }),

    move: wrap(async (type, envelopeId, counts, note) => {
      const b = base();
      const c = cleanCounts(counts);
      const envRef = doc(db, b, 'envelopes', envelopeId);
      const logRef = doc(collection(db, b, 'log'));
      let entry;
      await runTransaction(db, async (tx) => {
        const s = await tx.get(envRef);
        if (!s.exists()) throw new Error('That envelope no longer exists.');
        const env = s.data();
        const next = applyCounts(env.counts, c, type === 'deposit' ? 1 : -1, env.name);
        entry = {
          type,
          direction: type === 'deposit' ? 'in' : 'out',
          envelopeId,
          envelopeName: env.name,
          counts: c,
          amount: totalOf(c),
          note: note || '',
          envelopeBalanceAfter: totalOf(next),
          safeBalanceAfter: safeTotalWith(envelopeId, next),
          clientTs: Date.now(),
          ts: serverTimestamp(),
        };
        tx.update(envRef, { counts: next });
        tx.set(logRef, entry);
      });
      return { id: logRef.id, ...entry };
    }),

    reverse: wrap(async (logId, note) => {
      const b = base();
      const origRef = doc(db, b, 'log', logId);
      const newRef = doc(collection(db, b, 'log'));
      await runTransaction(db, async (tx) => {
        const os = await tx.get(origRef);
        if (!os.exists()) throw new Error('Entry not found.');
        const orig = os.data();
        if (orig.reversedBy) throw new Error('This entry was already corrected.');
        if (orig.type !== 'deposit' && orig.type !== 'withdraw') throw new Error('Only deposits and withdrawals can be corrected.');
        const envRef = doc(db, b, 'envelopes', orig.envelopeId);
        const es = await tx.get(envRef);
        if (!es.exists()) throw new Error(`"${orig.envelopeName}" was removed, so this entry can't be corrected.`);
        const env = es.data();
        const sign = orig.type === 'deposit' ? -1 : 1;
        const next = applyCounts(env.counts, orig.counts, sign, env.name);
        tx.update(envRef, { counts: next });
        tx.set(newRef, {
          type: 'reversal',
          direction: sign > 0 ? 'in' : 'out',
          reverses: logId,
          originalType: orig.type,
          envelopeId: orig.envelopeId,
          envelopeName: env.name,
          counts: cleanCounts(orig.counts),
          amount: orig.amount,
          note: note || '',
          envelopeBalanceAfter: totalOf(next),
          safeBalanceAfter: safeTotalWith(orig.envelopeId, next),
          clientTs: Date.now(),
          ts: serverTimestamp(),
        });
        tx.update(origRef, { reversedBy: newRef.id });
      });
    }),
  };
}
