/* Strato dati su Firestore.
   Espone a app.js esattamente la stessa API che la pagina usava quando viveva
   dentro Claude (window.claude.use('db') → doc/collection/onSnapshot/set), così
   l'interfaccia e il motore sono rimasti invariati.

   Tutti i dati di una casa stanno sotto  case/<codice>/...
   Il codice di casa viaggia nel link (#codice) ed è il segreto condiviso: chi ce
   l'ha entra, chi non ce l'ha non sa nemmeno dove guardare. */

import { FIREBASE_CONFIG, VAPID_PUBLIC_KEY } from './firebase-config.js';

const V = '10.12.5';
const BASE = `https://www.gstatic.com/firebasejs/${V}`;

function configurato(){
  return FIREBASE_CONFIG && typeof FIREBASE_CONFIG.projectId === 'string'
      && FIREBASE_CONFIG.projectId.indexOf('DA_COMPILARE') < 0;
}

/* ---------- codice di casa ---------- */
function pulisci(s){
  return String(s||'').toLowerCase().trim()
    .normalize('NFD').replace(/[̀-ͯ]/g,'')
    .replace(/[^a-z0-9-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40);
}
function codiceCasa(){
  const h = pulisci(decodeURIComponent((location.hash||'').replace(/^#/,'')));
  if (h) { try { localStorage.setItem('turni.casa', h); } catch(e){} return h; }
  try { return pulisci(localStorage.getItem('turni.casa')); } catch(e){ return ''; }
}

function testo(s){
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function schermata(titolo, corpo){
  const d = document.createElement('div');
  d.className = 'wrap';
  d.innerHTML = '<div class="card"><div class="head"><div><div class="eyebrow">Turni di Casa</div>'
    + '<h2>' + titolo + '</h2></div></div><div class="body">' + corpo + '</div></div>';
  const app = document.getElementById('app');
  if (app) { app.innerHTML = ''; app.appendChild(d); } else { document.body.appendChild(d); }
  return d;
}

function chiediCodice(){
  const d = schermata('Il codice di casa',
    '<p class="small muted" style="margin:0 0 .7rem">Serve una parola che identifichi la vostra casa: '
    + 'tutti e quattro dovete usare la stessa. Chi riceve il link ce l\'ha già dentro, '
    + 'non deve scriverla.</p>'
    + '<div class="row"><input type="text" id="codiceIn" placeholder="es. via-sauro-12" '
    + 'style="flex:1;min-width:10rem" autocapitalize="off" autocorrect="off" spellcheck="false">'
    + '<button class="btn primary" id="codiceGo">Entra</button></div>'
    + '<p class="tiny muted" style="margin:.7rem 0 0">Se la casa esiste già, entri nei vostri turni. '
    + 'Se è nuova, parte la configurazione iniziale.</p>');
  const inp = d.querySelector('#codiceIn');
  const vai = () => {
    const c = pulisci(inp.value);
    if (c.length < 3) { inp.focus(); return; }
    try { localStorage.setItem('turni.casa', c); } catch(e){}
    location.hash = c;
    location.reload();
  };
  d.querySelector('#codiceGo').addEventListener('click', vai);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') vai(); });
  setTimeout(() => inp.focus(), 50);
}

/* ---------- adattatore Firestore → API della pagina ---------- */
function involucroDoc(snap){
  return {
    id: snap.id,
    exists: typeof snap.exists === 'function' ? snap.exists() : !!snap.exists,
    data(){ return snap.data(); },
    metadata: {
      fromCache: !!(snap.metadata && snap.metadata.fromCache),
      hasPendingWrites: !!(snap.metadata && snap.metadata.hasPendingWrites)
    }
  };
}

async function avvia(){
  if (!configurato()){
    schermata('Manca la configurazione di Firebase',
      '<p class="small muted" style="margin:0">Apri <b>firebase-config.js</b> e incolla i valori del '
      + 'tuo progetto Firebase. I passi esatti sono nel README del repository.</p>');
    window.__claudeResolve({ use: async () => null });
    return;
  }

  const [{ initializeApp }, fs, auth] = await Promise.all([
    import(`${BASE}/firebase-app.js`),
    import(`${BASE}/firebase-firestore.js`),
    import(`${BASE}/firebase-auth.js`)
  ]);

  const app = initializeApp(FIREBASE_CONFIG);

  let store;
  try {
    store = fs.initializeFirestore(app, {
      localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() })
    });
  } catch (e) {
    store = fs.getFirestore(app);   /* niente cache offline, ma funziona */
  }

  /* Accesso anonimo: serve solo perché le regole possano pretendere un utente.
     Se fallisce è inutile proseguire: Firestore rifiuterebbe ogni lettura e
     l'app sembrerebbe vuota invece che scollegata. Meglio dirlo chiaramente. */
  try {
    await auth.signInAnonymously(auth.getAuth(app));
  } catch (e) {
    const codice = (e && e.code) || '';
    const spiega = codice.indexOf('operation-not-allowed') >= 0 || codice.indexOf('configuration-not-found') >= 0
      ? 'Nella console Firebase, <b>Authentication → Sign-in method</b>, va abilitato il provider <b>Anonimo</b>.'
      : 'Controlla la connessione e la configurazione del progetto.';
    schermata('Accesso ai dati non riuscito',
      '<p class="small muted" style="margin:0 0 .5rem">' + spiega + '</p>'
      + '<p class="tiny muted" style="margin:0">Dettaglio tecnico: ' + testo(codice || String(e)) + '</p>');
    window.__claudeResolve({ use: async () => null });
    return;
  }

  const casa = codiceCasa();
  if (!casa) { chiediCodice(); window.__claudeResolve({ use: async () => null }); return; }
  const radice = 'case/' + casa;

  /* Se arriva il link di un'altra casa mentre l'app è già aperta, il browser
     cambia solo l'ancora e non ricarica niente: resteremmo sui turni vecchi. */
  window.addEventListener('hashchange', () => {
    const nuovo = pulisci(decodeURIComponent((location.hash || '').replace(/^#/, '')));
    if (nuovo && nuovo !== casa) {
      try { localStorage.setItem('turni.casa', nuovo); } catch (e) {}
      location.reload();
    }
  });

  const dbShim = {
    doc(path){
      const ref = fs.doc(store, radice + '/' + path);
      return {
        id: ref.id,
        path,
        get: async () => involucroDoc(await fs.getDoc(ref)),
        set: (data) => fs.setDoc(ref, data),
        onSnapshot(next, err){
          return fs.onSnapshot(ref, s => next(involucroDoc(s)), e => err && err({ code: e.code, message: e.message }));
        },
        collection(sub){ return dbShim.collection(path + '/' + sub); }
      };
    },
    collection(path){
      const ref = fs.collection(store, radice + '/' + path);
      return {
        path,
        doc(id){ return dbShim.doc(path + '/' + id); },
        onSnapshot(next, err){
          return fs.onSnapshot(ref, qs => {
            const docs = qs.docs.map(involucroDoc);
            next({
              docs, size: docs.length, empty: docs.length === 0,
              docChanges(){ return []; },
              metadata: {
                fromCache: !!(qs.metadata && qs.metadata.fromCache),
                hasPendingWrites: !!(qs.metadata && qs.metadata.hasPendingWrites)
              }
            });
          }, e => err && err({ code: e.code, message: e.message }));
        }
      };
    }
  };

  const userShim = {
    can: async () => true,
    canEdit: async () => true,
    isOwner: async () => true,
    id: async () => { try { return localStorage.getItem('turni.me') || null; } catch(e){ return null; } }
  };

  /* registrazione di un telefono per le notifiche push serali */
  window.__turni = {
    casa,
    link(){ return location.origin + location.pathname + '#' + casa; },
    vapid: VAPID_PUBLIC_KEY,
    async registraPush(reg, membro){
      if (!VAPID_PUBLIC_KEY) return false;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: b64ToUint8(VAPID_PUBLIC_KEY)
      });
      const j = sub.toJSON();
      const id = (j.endpoint || '').slice(-40).replace(/[^A-Za-z0-9_-]/g, '');
      await fs.setDoc(fs.doc(store, radice + '/push/' + id), {
        endpoint: j.endpoint, keys: j.keys, membro: membro || null, il: new Date().toISOString()
      });
      return true;
    }
  };

  window.__claudeResolve({
    use: async (nome) => nome === 'db' ? dbShim : (nome === 'user' ? userShim : null)
  });
}

function b64ToUint8(base64){
  const p = '='.repeat((4 - base64.length % 4) % 4);
  const s = (base64 + p).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

avvia().catch(err => {
  console.error(err);
  schermata('Non riesco a collegarmi ai dati',
    '<p class="small muted" style="margin:0">Controlla la configurazione di Firebase e la connessione. '
    + 'Dettaglio tecnico: ' + String((err && err.message) || err).slice(0, 200) + '</p>');
  if (window.__claudeResolve) window.__claudeResolve({ use: async () => null });
});
