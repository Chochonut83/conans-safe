// Biometric lock using the phone's own fingerprint / face unlock (WebAuthn platform authenticator).
// Nothing biometric ever leaves the phone: Android checks the fingerprint and only tells the app "yes".
const KEY = 'conans-safe.bio.credential';

const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));

export async function biometricsAvailable() {
  try {
    return !!(window.PublicKeyCredential &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()));
  } catch {
    return false;
  }
}

export const biometricsEnrolled = () => !!localStorage.getItem(KEY);
export const forgetBiometrics = () => localStorage.removeItem(KEY);

export async function enrollBiometrics(label = 'Conan') {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: rand(32),
      rp: { name: "Conan's Safe" },
      user: { id: rand(16), name: label, displayName: label },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'discouraged',
      },
      timeout: 60000,
      attestation: 'none',
    },
  });
  if (!cred) throw new Error('Fingerprint setup was cancelled.');
  localStorage.setItem(KEY, toB64(cred.rawId));
}

export async function unlockWithBiometrics() {
  const id = localStorage.getItem(KEY);
  if (!id) throw new Error('Fingerprint unlock is not set up on this phone.');
  const res = await navigator.credentials.get({
    publicKey: {
      challenge: rand(32),
      allowCredentials: [{ type: 'public-key', id: fromB64(id), transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60000,
    },
  });
  if (!res) throw new Error('Unlock cancelled.');
  return true;
}
