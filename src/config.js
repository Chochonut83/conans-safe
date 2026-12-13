// Firebase web config.
// Either set the GitHub repository variable FIREBASE_CONFIG (the build passes it in as
// VITE_FIREBASE_CONFIG), or paste the config object from the Firebase console into PASTED below.
// These values identify the project; they are not secrets. Your data is protected by
// Firebase sign-in plus the rules in firestore.rules.
const PASTED = ``;

function parseLoose(text) {
  if (!text || !text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    // Accept the JavaScript snippet Firebase shows: { apiKey: "…", authDomain: "…", … }
    const out = {};
    for (const m of text.matchAll(/(\w+)\s*:\s*["']([^"']+)["']/g)) out[m[1]] = m[2];
    return out.apiKey && out.projectId ? out : null;
  }
}

export const firebaseConfig = parseLoose(import.meta.env.VITE_FIREBASE_CONFIG) || parseLoose(PASTED);
