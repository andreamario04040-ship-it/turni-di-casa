/* L'UNICO file da compilare a mano.
   I valori si prendono da console.firebase.google.com → Impostazioni progetto →
   «Le tue app» → app web → Configurazione SDK.
   Questi valori sono pubblici per natura: non sono una password. Chi protegge
   i dati sono le regole di Firestore (vedi README) e il codice di casa. */

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyC2FIlrRqXVvruLuNYJ1DzOXU-_G_skOLI",
  authDomain: "app-turni-casa.firebaseapp.com",
  projectId: "app-turni-casa",
  storageBucket: "app-turni-casa.firebasestorage.app",
  messagingSenderId: "857763152404",
  appId: "1:857763152404:web:0391bb18162626ebb79d01"
};

/* Chiave pubblica VAPID, solo per le notifiche push.
   Lasciala vuota se non le attivi: l'app funziona lo stesso. */
export const VAPID_PUBLIC_KEY = "BHMFj_M-O5uwVVF8DO4CFq0sUwMAviNCChz0_uoz_5nlv1HlByA6hSNkNUbFakjadu-hJkZQVqklC4iRcSDux-M";
