# Turni di Casa

App web per dividere i turni di casa fra coinquilini in modo equo: la quota di
ognuno dipende dai giorni in cui è davvero in casa, e quello che avanza si porta
avanti di settimana in settimana.

Gira su GitHub Pages (gratis) con Firestore per i dati condivisi (gratis).
Si aggiunge alla schermata Home del telefono e funziona anche senza rete.

---

## Com'è fatta

| File | A cosa serve |
|---|---|
| `index.html` | la pagina: stili, intestazione, contenitore |
| `engine.js` | **il motore**: presenze, punti, quote, recuperi, cicli. Nessun DOM: lo usano sia la pagina sia le notifiche |
| `app.js` | l'interfaccia: schede, turni, grafici, calendario |
| `db-firebase.js` | i dati su Firestore, con la stessa API che l'app usava prima |
| `firebase-config.js` | **l'unico file da compilare a mano** |
| `sw.js` | service worker: offline + ricezione delle notifiche |
| `manifest.webmanifest`, `icons/` | per l'installazione sulla schermata Home |
| `push/invia.js` | manda i promemoria serali usando `engine.js` |
| `.github/workflows/promemoria.yml` | fa partire `push/invia.js` ogni sera |

---

## Messa in funzione

### 1. Firebase (5 minuti)

1. Vai su [console.firebase.google.com](https://console.firebase.google.com) e crea un progetto
   (puoi disattivare Google Analytics, non serve).
2. **Firestore Database** → *Crea database* → modalità **produzione** → scegli la
   regione `eur3` o `europe-west`.
3. **Authentication** → *Inizia* → scheda *Sign-in method* → abilita **Anonimo**.
4. Rotella delle impostazioni → *Impostazioni progetto* → in fondo, **Le tue app** →
   icona `</>` (web) → dai un nome → **copia l'oggetto di configurazione**.
5. Incolla quei valori in `firebase-config.js`.

### 2. Regole di Firestore

In **Firestore Database → Regole**, incolla questo e pubblica:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /case/{codice}/{resto=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```

Chi protegge i vostri dati è **il codice di casa**: è la parola nel link
(`...#via-sauro-12`) e funziona come una chiave. Sceglietene uno non
indovinabile e non pubblicatelo in giro. Le regole impediscono l'accesso a chi
non è autenticato; il codice impedisce di finire nei turni di qualcun altro.

### 3. GitHub Pages

Già configurato: **Settings → Pages → Source: GitHub Actions**. Ogni `git push`
su `main` fa partire il workflow `pages.yml`, che pubblica in meno di un minuto
su `https://<utente>.github.io/<repository>/`.

> Su un account gratuito GitHub Pages funziona solo con repository **pubblici**.
> Nel codice non ci sono segreti: la configurazione Firebase è pubblica per
> natura, e il codice di casa non è nel repository.

### 4. Notifiche serali (facoltative)

L'app funziona benissimo anche senza. Se le vuoi:

1. Apri `CHIAVI-VAPID.txt` (resta sul tuo computer, non è nel repository).
2. Incolla la **chiave pubblica** in `firebase-config.js`, in `VAPID_PUBLIC_KEY`.
3. Nel repository: **Settings → Secrets and variables → Actions → New repository secret**,
   e crea:
   - `VAPID_PUBLIC` → la chiave pubblica
   - `VAPID_PRIVATE` → la chiave privata
   - `CASA_CODES` → il codice di casa (più case: separati da virgola)
   - `VAPID_SUBJECT` → `mailto:` seguito da un tuo indirizzo email
4. Scheda **Actions** → *Promemoria serale* → *Run workflow* per provarla subito.
5. Su ogni telefono: apri l'app, scheda **Casa**, accendi *Avvisi su questo telefono*.

**Su iPhone le notifiche arrivano solo se l'app è stata aggiunta alla schermata
Home** e aperta da lì: Apple non le concede a una scheda normale di Safari.
Su Android funzionano anche dal browser.

---

## Uso quotidiano

- **Il link da mandare** contiene il codice di casa: `https://.../#codice`.
  Dalla scheda *Casa* c'è il pulsante per copiarlo.
- Ogni lunedì l'app chiede chi c'è: si confermano le presenze e i turni si calcolano.
- Spuntare un turno lo fissa a chi l'ha fatto e **ricalcola il resto della settimana**.
- Il saldo in punti si porta avanti: chi fa di più ora farà di meno dopo.

## Come si calcola l'equità

1. Ogni compito vale dei punti, in base alla fatica.
2. La quota di ognuno è proporzionale ai giorni passati in casa.
3. I turni del giorno vanno solo a chi è in casa quel giorno.
4. Alla fine della settimana la differenza fra fatto e dovuto diventa un saldo,
   e la settimana dopo l'app serve per prima chi è in debito.
5. Chi è esente da un compito non lo riceve e non lo paga: si divide fra gli altri.
6. I lavori rari (ogni 2 settimane, una volta al mese) valgono tutti i loro punti
   nella settimana in cui toccano.
7. La levetta «si recupera» decide se chi manca deve rifarsi sotto al ritorno:
   accesa sulle pulizie, spenta sui piatti.
8. Ogni scambio fatto a mano diventa un vincolo e tutta la settimana si
   ridistribuisce intorno.

## Modifiche e aggiornamenti sui telefoni

Tutto è JavaScript senza framework e senza passaggi di build: si modificano i
file e si fa `git push`.

L'aggiornamento arriva da solo su ogni telefono, **alla prima riapertura
dell'app** (o al primo ritorno in primo piano). Funziona così:

1. Il workflow `pages.yml` stampa una versione nuova — identificativo del commit
   più data — dentro `index.html`, `sw.js` e `version.json`.
2. Cambiando `sw.js`, il browser riconosce un service worker nuovo, lo installa,
   gli dà subito il comando (`skipWaiting` + `clients.claim`) e cancella la
   cache della versione precedente.
3. L'app, all'avvio e quando torna in primo piano, legge `version.json` senza
   cache e si ricarica se non coincide con la propria versione.
4. Il service worker scarica i file con `cache: 'reload'`, altrimenti GitHub
   Pages continuerebbe a servire i vecchi per una decina di minuti.

Un freno impedisce più di una ricarica ogni 30 secondi, così un errore di
pubblicazione non può mandare l'app in ciclo. Se stai lavorando in locale la
versione resta `__VERSIONE__` e il controllo si disattiva da solo.
