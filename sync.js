/* Cloud sync through Firebase (free Spark plan).
   Local storage is always the source of truth on each device; Firebase is used to
   exchange changes. Every record carries a timestamp (ts) and the newest wins. */
(function () {
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const S = {
    enabled: !!window.FIREBASE_CONFIG,
    ready: false, user: null, status: 'off', error: '',
    onRemote: null, onStatus: null,
    _db: null, _auth: null, _queue: {}, _timer: null, _unsubs: []
  };

  function load(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
      document.head.appendChild(s);
    });
  }
  function setStatus(st, err) {
    S.status = st; S.error = err || '';
    if (S.onStatus) S.onStatus(st, S.error);
  }

  S.init = async function (onRemote, onStatus) {
    S.onRemote = onRemote; S.onStatus = onStatus;
    if (!S.enabled) { setStatus('off'); return; }
    try {
      setStatus('loading');
      await load(SDK + 'firebase-app-compat.js');
      await Promise.all([load(SDK + 'firebase-auth-compat.js'), load(SDK + 'firebase-firestore-compat.js')]);
      firebase.initializeApp(window.FIREBASE_CONFIG);
      S._auth = firebase.auth();
      S._db = firebase.firestore();
      try { await S._db.enablePersistence({ synchronizeTabs: true }); } catch (e) { /* private mode / multiple tabs */ }
      try { await S._auth.getRedirectResult(); } catch (e) { setStatus('error', e.message); }
      S.ready = true;
      S._auth.onAuthStateChanged(u => {
        S.user = u;
        S._unsubs.forEach(f => f()); S._unsubs = [];
        if (u) { setStatus('syncing'); S._listen(); }
        else setStatus('signedout');
      });
    } catch (e) {
      // Offline at first launch or blocked: app keeps working locally.
      setStatus('unavailable', e.message);
    }
  };

  S._ref = function (name) { return S._db.collection('users').doc(S.user.uid).collection('data').doc(name); };
  S._tests = function () { return S._db.collection('users').doc(S.user.uid).collection('tests'); };

  S._listen = function () {
    S._unsubs.push(S._db.collection('users').doc(S.user.uid).collection('data').onSnapshot(qs => {
      qs.docChanges().forEach(ch => { if (ch.type !== 'removed' && S.onRemote) S.onRemote(ch.doc.id, ch.doc.data()); });
      setStatus(qs.metadata.hasPendingWrites ? 'syncing' : 'synced');
    }, err => setStatus('error', err.message)));
    S._unsubs.push(S._tests().onSnapshot(qs => {
      const out = {};
      qs.docChanges().forEach(ch => { if (ch.type !== 'removed') out[ch.doc.id] = ch.doc.data(); });
      if (S.onRemote && Object.keys(out).length) S.onRemote('tests', out);
    }, err => setStatus('error', err.message)));
    // upload local history once after sign-in so a new device shares what it already has
    if (S.onRemote) S.onRemote('__pushAll');
  };

  /* queue a change: kind = document name in users/{uid}/data (e.g. 'ans_3', 'meta_a', 'settings') or 'test'.
     Answers/notes are sharded by the first hex digit of the question id to stay well under Firestore's per-document index limits. */
  S.push = function (kind, key, value) {
    if (!S.enabled || !S.user) return;
    const k = kind + '\u0000' + key;
    S._queue[k] = { kind, key, value };
    clearTimeout(S._timer);
    S._timer = setTimeout(S.flush, 1500);
  };

  S.flush = async function () {
    if (!S.user) return;
    const q = S._queue; S._queue = {};
    const docs = {};
    const batch = S._db.batch();
    let n = 0;
    for (const k in q) {
      const { kind, key, value } = q[k];
      if (kind === 'test') { batch.set(S._tests().doc(key), value); n++; continue; }
      docs[kind] = docs[kind] || {};
      // build nested object for merge
      const parts = key.split('.');
      let o = docs[kind];
      for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]] = o[parts[i]] || {};
      o[parts[parts.length - 1]] = value;
    }
    for (const name in docs) { batch.set(S._ref(name), docs[name], { merge: true }); n++; }
    if (!n) return;
    try { setStatus('syncing'); await batch.commit(); setStatus('synced'); }
    catch (e) { setStatus('error', e.message); Object.assign(S._queue, q); }
  };

  S.pushAll = function (state) {
    if (!S.user) return;
    const docs = {};
    const put = (doc, path, v) => { const d = docs[doc] = docs[doc] || {}; if (path.length === 1) d[path[0]] = v; else { d[path[0]] = d[path[0]] || {}; d[path[0]][path[1]] = v; } };
    Object.keys(state.ans || {}).forEach(id => put('ans_' + id[0], [id], state.ans[id]));
    ['marks', 'notes', 'hl', 'dec'].forEach(k => Object.keys(state[k] || {}).forEach(id => put('meta_' + id[0], [k, id], state[k][id])));
    docs.settings = { v: state.settings || {} };
    const writes = Object.keys(docs).map(n => b => b.set(S._ref(n), docs[n], { merge: true }));
    Object.keys(state.tests || {}).forEach(id => { if (!state.tests[id].ephemeral) writes.push(b => b.set(S._tests().doc(id), state.tests[id])); });
    // Firestore batches hold at most 500 writes
    const jobs = [];
    for (let i = 0; i < writes.length; i += 400) { const b = S._db.batch(); writes.slice(i, i + 400).forEach(w => w(b)); jobs.push(b.commit()); }
    return Promise.all(jobs).then(() => setStatus('synced')).catch(e => setStatus('error', e.message));
  };

  S.signInGoogle = function () {
    const p = new firebase.auth.GoogleAuthProvider();
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    return standalone ? S._auth.signInWithRedirect(p) : S._auth.signInWithPopup(p).catch(e => {
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') return S._auth.signInWithRedirect(p);
      throw e;
    });
  };
  S.signInEmail = (e, p) => S._auth.signInWithEmailAndPassword(e, p);
  S.signUpEmail = (e, p) => S._auth.createUserWithEmailAndPassword(e, p);
  S.signOut = () => S._auth.signOut();

  window.Sync = S;
})();
