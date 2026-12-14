# Conan's Safe

A private, fingerprint-locked app for counting Canadian cash: **$100, $50, $20, $10 and $5** bills, kept in named **envelopes and bands**, with a timestamped history of every deposit, withdrawal and correction.

It installs to your Android home screen as an app (with the safe icon), and syncs to Firebase so a lost phone doesn't lose your counts.

## Tabs

| Tab | What it does |
| --- | --- |
| **Safe** | Grand total, total count and value for each bill, and your envelopes and bands. Tap one to see its breakdown, rename it, or remove it once it's empty. |
| **Deposit** | Pick an envelope or band (or make a new one), enter how many of each bill, review, then confirm. |
| **Withdraw** | Same steps for taking money out. You can't take out more of a bill than the envelope holds. |
| **Log** | Every change with its date and time, the bills involved, your note, and the envelope and safe balance afterwards. Filter by in, out, corrections or envelope. Tap an entry to **correct** it. |

## Security

- **Fingerprint unlock** uses Android's own fingerprint, face or screen-lock check (WebAuthn). Your fingerprint never leaves the phone.
- **Auto-lock** after 30 seconds in the background or 5 minutes without a tap. The screen blurs in the app switcher.
- **Firebase sign-in** (email and password) owns the data. The Firestore rules (`firestore.rules`) let only that account read or write it.
- **Tamper-evident history.** Log entries can't be edited or deleted. A mistake is fixed with a correction entry, and the original stays in the history marked "Corrected".

## One-time Firebase setup (about 5 minutes, works on a phone)

1. Open https://console.firebase.google.com and **create a project** (e.g. `conans-safe`). Google Analytics isn't needed.
2. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable → Save.**
3. **Build → Firestore Database → Create database.** Pick a Canadian location (`northamerica-northeast1`, Montréal) and start in **production mode**.
4. Go to **Firestore → Rules**, replace everything with the contents of [`firestore.rules`](firestore.rules), change `OWNER_EMAIL` to the email you sign in with (only that account can open the safe), and tap **Publish**. Deploys never change the rules; they're only managed here.
5. Go to **Project settings (gear) → General → Your apps → Web (`</>`)**, register an app called "Conan's Safe" (no hosting checkbox needed), and copy the `firebaseConfig` block.
6. Paste that config into `src/config.js` (already done for the `conan-safe` project). You can also set it as a repository variable named `FIREBASE_CONFIG` instead (**Settings → Secrets and variables → Actions → Variables**).
7. After you create your own account in the app, go to **Authentication → Settings → User actions** and turn off **Enable create (sign-up)** so no one else can make an account.

Without a config, the app runs in **demo mode**: it fully works, but the data stays only on that phone.

### Optional: also host on Firebase Hosting

On **Project settings → Service accounts → Generate new private key**, add the downloaded JSON as a repository **secret** named `FIREBASE_SERVICE_ACCOUNT`. Each push then also deploys to `https://<project-id>.web.app`. If that step fails with a permissions error, open Google Cloud **IAM** for the project and give the `firebase-adminsdk` service account the **Firebase Admin** role.

## Install on Android

Open the app link in **Chrome**, then tap **⋮ → Add to Home screen → Install**. Open it from the home screen and sign in. When you turn on **fingerprint unlock**, Android shows its own fingerprint prompt.

> Fingerprint unlock is tied to the web address it was set up on. If you switch between the GitHub Pages link and the Firebase link, set it up once on each.

## Development

```bash
npm install
npm run dev      # local dev server
npm run build    # production build in dist/
```

The code is plain JavaScript and Vite, with no framework:
- `src/main.js` — screens and interactions
- `src/store-firebase.js` / `src/store-local.js` — cloud and demo storage (same interface, both using transactions so counts can't go negative)
- `src/lock.js` — fingerprint lock
- `src/money.js` — bills, totals and the no-overdraw check
