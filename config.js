// Konfiguration der Klassen-Board-App (siehe ANLEITUNG.md)
//
// BACKEND:
//   "auto"     = Firebase, wenn unten eingetragen; Schulserver, wenn die App von server.js
//                ausgeliefert wird; sonst Demo-Modus (nur auf einem Gerät).
//   "firebase" | "selfhost" | "demo" = fest wählen
window.KB_CONFIG = {
  BACKEND: "auto",

  // Aus der Firebase-Konsole: Projekteinstellungen > Allgemein > Meine Apps > Web-App > Konfiguration
  FIREBASE: {
    apiKey: "",
    authDomain: "",
    projectId: "",
    appId: ""
  },

  // Nur nötig, wenn die App woanders liegt als der Schulserver (sonst leer lassen)
  SERVER_URL: ""
};
