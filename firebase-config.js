/* L'UNICO file da compilare a mano.
   I valori si prendono da console.firebase.google.com → Impostazioni progetto →
   «Le tue app» → app web → Configurazione SDK.
   Questi valori sono pubblici per natura: non sono una password. Chi protegge
   i dati sono le regole di Firestore (vedi README) e il codice di casa. */

export const FIREBASE_CONFIG = {
  apiKey: "DA_COMPILARE",
  authDomain: "DA_COMPILARE.firebaseapp.com",
  projectId: "DA_COMPILARE",
  storageBucket: "DA_COMPILARE.firebasestorage.app",
  messagingSenderId: "DA_COMPILARE",
  appId: "DA_COMPILARE"
};

/* Chiave pubblica VAPID, solo per le notifiche push.
   Lasciala vuota se non le attivi: l'app funziona lo stesso. */
export const VAPID_PUBLIC_KEY = "";
