/* Promemoria serale.
   Gira su GitHub Actions una volta al giorno: legge i turni da Firestore con lo
   STESSO motore della pagina (../engine.js), guarda chi ha ancora qualcosa da
   fare oggi e manda una notifica push al suo telefono.

   Variabili d'ambiente attese:
     CASA_CODES    codici delle case, separati da virgola
     VAPID_PUBLIC  chiave pubblica VAPID
     VAPID_PRIVATE chiave privata VAPID
     VAPID_SUBJECT facoltativa, es. mailto:qualcuno@example.com
*/

const fs = require('fs');
const path = require('path');
const webpush = require('web-push');
const { initializeApp } = require('firebase/app');
const { getAuth, signInAnonymously } = require('firebase/auth');
const {
  getFirestore, doc, collection, getDoc, getDocs, deleteDoc
} = require('firebase/firestore');

const E = require('../engine.js');

/* --- configurazione Firebase: la leggiamo dallo stesso file che usa la pagina --- */
function leggiConfig() {
  const testo = fs.readFileSync(path.join(__dirname, '..', 'firebase-config.js'), 'utf8');
  const m = testo.match(/FIREBASE_CONFIG\s*=\s*(\{[\s\S]*?\})\s*;/);
  if (!m) throw new Error('firebase-config.js: non trovo FIREBASE_CONFIG');
  return new Function('return ' + m[1])();
}

const CASE = (process.env.CASA_CODES || '').split(',').map(s => s.trim()).filter(Boolean);
const PUB = process.env.VAPID_PUBLIC || '';
const PRIV = process.env.VAPID_PRIVATE || '';

async function main() {
  if (!CASE.length) { console.log('Nessun codice casa in CASA_CODES: non c\'è niente da fare.'); return; }
  if (!PUB || !PRIV) { console.log('Chiavi VAPID mancanti: non mando niente.'); return; }

  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:turni@example.com', PUB, PRIV);

  const app = initializeApp(leggiConfig());
  await signInAnonymously(getAuth(app));
  const db = getFirestore(app);

  for (const casa of CASE) {
    try { await unaCasa(db, casa); }
    catch (e) { console.error('casa', casa, '→', e.message); }
  }
}

async function unaCasa(db, casa) {
  const radice = 'case/' + casa;

  const cfgSnap = await getDoc(doc(db, radice + '/config/house'));
  if (!cfgSnap.exists()) { console.log(casa, '→ nessuna configurazione, salto'); return; }
  const cfg = cfgSnap.data();
  if (!cfg.tasks || !cfg.tasks.length) cfg.tasks = E.DEFAULT_TASKS;
  if (!cfg.startWeek) cfg.startWeek = E.todayKey();

  const settimane = {};
  const ws = await getDocs(collection(db, radice + '/weeks'));
  ws.forEach(d => { settimane[d.id] = d.data(); });

  const chiave = E.todayKey();
  const carry = E.ledgerUpTo(cfg, settimane, chiave);
  const pl = E.planWeek(cfg, chiave, settimane[chiave], carry);
  const oggi = E.todayDow();

  const iscritti = await getDocs(collection(db, radice + '/push'));
  if (iscritti.empty) { console.log(casa, '→ nessun telefono registrato'); return; }

  const nonConfermata = !(settimane[chiave] && settimane[chiave].confirmed);

  for (const d of iscritti.docs) {
    const s = d.data();
    if (!s.endpoint || !s.keys) continue;

    const miei = pl.rows.filter(r =>
      r.who === s.membro && !r.done && (r.day === oggi || r.scope === 'free'));

    let titolo = null, corpo = null;
    if (miei.length) {
      const conGiorno = miei.filter(r => r.day === oggi).map(r => r.task.name);
      const quandoServe = miei.filter(r => r.scope === 'free').map(r => r.task.name);
      titolo = conGiorno.length ? 'Oggi tocca a te' : 'Da fare questa settimana';
      corpo = conGiorno.concat(quandoServe.length ? ['quando serve: ' + quandoServe.join(', ')] : [])
                       .join(' · ');
    } else if (nonConfermata && oggi === 0) {
      titolo = 'Chi c\'è questa settimana?';
      corpo = 'Nessuno ha ancora confermato le presenze: i turni partono da lì.';
    }

    if (!titolo) { console.log(casa, '→', s.membro || '?', 'niente da ricordare'); continue; }

    const payload = JSON.stringify({ title: titolo, body: corpo, url: './' });
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload);
      console.log(casa, '→', s.membro || '?', 'inviata:', corpo);
    } catch (err) {
      const code = err && err.statusCode;
      if (code === 404 || code === 410) {
        await deleteDoc(doc(db, radice + '/push/' + d.id));
        console.log(casa, '→ iscrizione scaduta, rimossa');
      } else {
        console.error(casa, '→ invio fallito:', code, err && err.body);
      }
    }
  }
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
