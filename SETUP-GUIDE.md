# TUS QBank — Setup Guide (100% free)

**Soomaali** hoos ayaa ku jira · English steps are inside each section.

Waxaad u baahan tahay 3 tallaabo. Tallaabada 1 kaliya ayaa lagama maarmaan ah. Tallaabooyinka 2 iyo 3 waa bilaash.

| Tallaabo | Maxay kuu siinaysaa | Kharash |
|---|---|---|
| 1. Kombiyuutarka ku fur | Isla markiiba waad isticmaali kartaa (hal qalab) | Bilaash |
| 2. GitHub Pages | Link aad ka furto phone, iPad, laptop. App ahaan ayaad u "install" gareyn kartaa, offline-na wuu shaqeeyaa | Bilaash |
| 3. Firebase sync | Progress-ku wuu kuu raacayaa: laptop-ka 100 su'aal, iPad-ka ka sii wad | Bilaash (Spark plan, credit card looma baahna) |

---

## Tallaabada 1 — Kombiyuutarka ku tijaabi

App-ku wuxuu u baahan yahay "web server" yar (file:// si toos ah uma shaqeeyo, sababtoo ala browser-ku wuu xannibaa xogta).

1. Unzip garee `tus-qbank.zip`.
2. Fur Terminal / Command Prompt gudaha folder-ka `tus-qbank`.
3. Qor: `python -m http.server 8000` (Python waa inuu kuu jiraa — Windows: python.org).
4. Browser-ka ku fur: `http://localhost:8000`

*English: unzip, open a terminal in the folder, run `python -m http.server 8000`, open http://localhost:8000.*

---

## Tallaabada 2 — GitHub Pages (link bilaash ah oo qalab kasta ka shaqeeya)

1. Account bilaash ah ka samee **github.com**.
2. Riix **New repository** → magac sii, tusaale `tus-qbank` → dooro **Private** haddii aad rabto in code-ka la qariyo*.
   *Ogow: GitHub Pages wuxuu bilaash ku yahay **Public** repositories. Private repo + Pages waxay u baahan tahay GitHub Pro. Su'aalaha si toos ah looma raadin karo laakiin link-ga qofkii hayaa wuu furi karaa.
3. Gudaha repo-ga: **Add file → Upload files** → u jiid (drag) dhammaan waxa ku jira folder-ka `tus-qbank` (index.html, app.js, folder-ka `data`, `icons`, iwm.) → **Commit changes**.
4. **Settings → Pages** → *Source:* "Deploy from a branch" → *Branch:* `main` / `(root)` → **Save**.
5. 1–2 daqiiqo kadib link-gaagu waa: `https://<username>.github.io/tus-qbank/`

**App ahaan u rakib (install):**
- **iPhone / iPad (Safari):** fur link-ga → Share ⬆️ → **Add to Home Screen**.
- **Android (Chrome):** fur link-ga → ⋮ → **Install app**.
- **Laptop (Chrome/Edge):** icon-ka install ee address bar-ka.

Marka ugu horreysa oo internet jiro, app-ku wuxuu kaydsadaa dhammaan 9,442 su'aalood (≈1.2 MB download). Kadib **offline** ayuu shaqeeyaa.

*English: create a free GitHub account → new repository → upload all files of the folder → Settings → Pages → deploy from `main` / root. Your app lives at `https://<username>.github.io/<repo>/`. Use "Add to Home Screen" / "Install app" to install it.*

---

## Tallaabada 3 — Firebase sync (laptop ↔ iPad ↔ phone)

### 3a. Samee project
1. Tag **console.firebase.google.com** → Google account-kaaga ku gal.
2. **Create a project** → magac (tusaale `tus-qbank`) → Google Analytics **ha dooran** (Disable) → Create.
3. Project-ku wuxuu ku jiraa **Spark (free) plan** — credit card looma baahna.

### 3b. Ku dar Web App
1. Bogga project-ka → icon-ka **`</>` (Web)** → magac sii → **Register app** (Firebase Hosting ha dooran).
2. Waxaa kuu soo baxaya `const firebaseConfig = { apiKey: ..., ... }`. **Koobi garee.**
3. Fur file-ka **`config.js`** oo beddel `window.FIREBASE_CONFIG = null;` sidan:
```js
window.FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "tus-qbank-xxxx.firebaseapp.com",
  projectId: "tus-qbank-xxxx",
  storageBucket: "tus-qbank-xxxx.appspot.com",
  messagingSenderId: "...",
  appId: "..."
};
```
4. GitHub-ka dib ugu upload garee `config.js` (Add file → Upload files → replace).

### 3c. Shid Login
1. **Build → Authentication → Get started**.
2. **Sign-in method** → shid **Google** (support email dooro) iyo **Email/Password**.
3. **Settings → Authorized domains → Add domain** → ku dar `<username>.github.io`.

### 3d. Samee database
1. **Build → Firestore Database → Create database** → location kuu dhow (tusaale `eur3` ama `europe-west`) → **Start in production mode**.
2. **Rules** tab → ku beddel kan, kadib **Publish**:
```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```
Rule-kani wuxuu hubinayaa in xogtaada adiga kaliya arki karto.

### 3e. Isticmaal
- Qalab kasta: app-ka fur → **Settings & Sync** → **Sign in with Google** (ama email + password).
- **iPad/iPhone app (Home Screen) ahaan:** Google popup mararka qaar way xannibmaan — haddii sidaas dhacdo, isticmaal **Email/Password** (ugu kalsoon iPad-ka).
- Hal account oo kaliya ku gal qalab kasta. Test-ka aad laptop-ka ku **Suspend** gareyso, iPad-ka Dashboard-ka **Resume** ayuu ka soo muuqanayaa.

**Xadka bilaashka (Spark):** 50,000 akhris iyo 20,000 qoris maalintii — adiga oo kaliya ah weligaa ma gaari doontid.

*English: create Firebase project (Spark plan) → add Web app → paste config into `config.js` → enable Google + Email/Password auth and add `<username>.github.io` to Authorized domains → create Firestore in production mode and publish the rules above → sign in with the same account on each device.*

---

## Haddii aadan rabin account: Backup file
**Settings → Export backup** → file `.json` ayaa la soo dejinayaa → qalabka kale **Import backup**. Wax walba (jawaabaha, tests, notes, highlights) waa la isku daraa.

---

## Cusbooneysiin (marka explanations cusub la daro)
1. Files-ka cusub GitHub-ka ku upload garee (replace).
2. `sw.js` gudihiisa `VERSION` waa la beddelaa (tusaale `tusqb-v1.0.1`) si qalabyadu u soo dejiyaan nuqulka cusub.
3. App-ka laba jeer xir oo fur.

Progress-kaagu **ma lumayo** marka la cusbooneysiiyo — wuxuu ku kaydsan yahay qalabka iyo Firebase, ma aha files-ka.
