# Klassen-Board – Anleitung

Eine Web-App (PWA) für LP und SuS. SuS treten mit einem 6-stelligen Code oder QR-Code bei, ohne Konto und ohne Namen. Sie können ToDos abhaken (nur auf ihrem Gerät gespeichert), an Umfragen teilnehmen und Timer sehen oder selbst starten. Boards erstellen und ändern kann nur die LP.

## Was die App kann

| Block | LP | SuS |
|---|---|---|
| Text / Aufgabe | Markdown + LaTeX (`$x^2$`, `$$\int_0^1 x\,dx$$`, Chemie `$\ce{H2O}$`) | lesen |
| ToDo-Liste | Aufgaben mit Arbeitssymbol (79 Symbole von OpenMoji, suchbar) | abhaken, Fortschrittsbalken |
| Umfrage | Einfach-/Mehrfachauswahl, Skala, Freitext (Wortwolke), richtige Antwort markieren, öffnen/schliessen, Ergebnis zeigen, neue Runde | abstimmen, Ergebnis sehen, wenn freigegeben |
| Timer | Start/Pause/+1 min für alle | sieht LP-Timer live oder startet eigenen Timer |
| Diagramm | Funktionsgraph (`x^2`, `sin(x)`, `e^x` …), Balken, Linie, Kreis, Punktwolke | sehen |
| Gruppen | Namenslisten pro Klasse, Regeln „X nicht mit Y“, nach Gruppengrösse oder Anzahl Gruppen. Namen und Regeln bleiben **nur auf deinem Gerät** | sehen nur „Gruppe 1: 3 Personen“, ausser du gibst die Namen ausdrücklich frei |
| Bild | Bild-URL | sehen |
| Link | Adresse + Titel, als grosse Schaltfläche | antippen |
| Video / Einbetten | YouTube-/Vimeo-Link, Webseite (GeoGebra, PhET, LearningApps …) oder Einbettungscode `<iframe …>` | ansehen, interagieren |
| Punktetafel | Teams anlegen, Punkte mit +/− (Schritt 1/5/10) | Punktestand live |

**Live-Anzeige:** Oben im Editor und in der Präsentation siehst du immer ein grünes Band „LIVE“ (mit grünem Bildschirmrahmen) oder ein graues Band „NICHT GETEILT“. Neue Boards sind zuerst nicht geteilt. Ist ein Board nicht geteilt, sehen SuS nur einen Wartebildschirm. Einzelne Blöcke kannst du zusätzlich mit 👁 für SuS ausblenden.

**Klassenzimmer-Code (empfohlen):** In „Meine Boards“ erstellst du einmal einen festen 5-stelligen Code. SuS scannen ihn einmal (QR), danach zeigt ihre App beim Öffnen automatisch das Board, das du gerade teilst. Teilst du ein anderes Board, wechseln alle Geräte von selbst. Beendest du das Teilen, sehen sie „Gerade nichts geteilt“. Für Firebase müssen die Firestore-Regeln den Abschnitt `rooms` enthalten (siehe `firebase/firestore.rules`).

**Aussehen:** Im Editor unten unter „🎨 Aussehen“ wählst du einen Hintergrund: Muster (Karopapier, Formeln …), Schiefertafel, Tiere, Jahreszeiten, Festtage (Weihnachten, Ostern, Halloween …) oder Landschaften (Berge, Meer, Wald, Nordlicht …), eine eigene Farbe oder ein eigenes Bild (wird automatisch verkleinert).

**Ordner:** In „Meine Boards“ legst du links farbige Ordner an (z. B. pro Thema). Mit dem Auswahlfeld beim Board verschiebst du es, mit ⧉ kopierst du ein Board (z. B. für eine Parallelklasse). Bei Firebase sind die Ordner auf allen deinen Geräten gleich, sonst nur auf diesem Gerät.

**Datenschutz bei Gruppen:** Namenslisten liegen im Browser deines Geräts. Auf einem anderen Gerät (z. B. dem Schul-PC am Beamer) siehst du die Namen nur, wenn du die Gruppen dort einteilst. Tipp: Gruppen direkt am Beamer-PC einteilen.

**Präsentieren:** „▶ Präsentieren“ zeigt das Board gross für den Beamer, mit Code und QR-Code. Ein Klick auf den QR-Code vergrössert ihn.

## Drei Betriebsarten (in `config.js`)

1. **Demo**: ohne Einrichtung. Funktioniert nur zwischen Tabs auf *einem* Gerät. Nur zum Ausprobieren.
2. **Firebase**: gratis, Server in Zürich. Siehe unten.
3. **Schulserver**: ein Befehl, keine Zusatzpakete. Siehe unten.

Die App selbst besteht nur aus statischen Dateien. Der Ordner `server/` wird nur für den Schulserver gebraucht.

---

## A) Firebase einrichten (ca. 20 Minuten)

1. Auf <https://console.firebase.google.com> mit einem Google-Konto ein **neues Projekt** anlegen (Google Analytics: aus).
2. **Firestore**: Menü *Build → Firestore Database → Datenbank erstellen*. Standort **`europe-west6 (Zürich)`** wählen. Der Standort lässt sich später nicht ändern! Modus: *Produktionsmodus*.
3. **Regeln**: In Firestore auf *Regeln* klicken, den Inhalt von `firebase/firestore.rules` einfügen, **`DEINE.EMAIL@schule.ch` durch deine E-Mail ersetzen** und *Veröffentlichen*.
4. **Anmeldung**: *Build → Authentication → Jetzt starten*. Unter *Anmeldemethode* aktivieren:
   - **E-Mail/Passwort** (für dich)
   - **Anonym** (für die SuS, damit jedes Gerät nur einmal abstimmt. Es werden keine Personendaten erfasst.)
5. **Dein Konto**: *Authentication → Nutzer → Nutzer hinzufügen*: deine E-Mail (gleiche wie in Schritt 3) und ein Passwort.
6. **Web-App registrieren**: Zahnrad → *Projekteinstellungen → Allgemein → Meine Apps → Web (`</>`)*. Namen eingeben, *Firebase Hosting* nicht ankreuzen. Aus der angezeigten `firebaseConfig` die Werte `apiKey`, `authDomain`, `projectId`, `appId` in `config.js` unter `FIREBASE` eintragen.
7. Die App hochladen (siehe C). Unter *Authentication → Einstellungen → Autorisierte Domains* die Domain deiner App hinzufügen (z. B. `klassenboard.netlify.app`).

Der `apiKey` ist kein Geheimnis. Er darf in `config.js` stehen, die Sicherheit kommt aus den Regeln aus Schritt 3.

**Gratis-Grenzen (Spark-Tarif):** 50'000 Lesezugriffe und 20'000 Schreibzugriffe pro Tag. Eine Umfrage mit 25 SuS braucht grob 700 Lesezugriffe. Für eine Lehrperson reicht das gut.

## B) Schulserver (statt Firebase)

Voraussetzung: Node.js ab Version 18 auf dem Server. Keine weiteren Pakete nötig.

```bash
cd klassenboard
CREATE_PASSWORD=EinGeheimesPasswort PORT=8080 node server/server.js
```

- App öffnen: `http://<server>:8080`. Die App erkennt den Schulserver automatisch (`BACKEND: "auto"`).
- `CREATE_PASSWORD`: Nur wer es kennt, darf Boards erstellen. Die App fragt einmal danach.
- Daten liegen in `server/data/boards.json`. Boards ohne Änderung werden nach 180 Tagen gelöscht (`MAX_AGE_DAYS`).
- Für die Installation als App auf Handys braucht es **HTTPS**. Die Informatik stellt den Server dafür üblicherweise hinter einen Reverse-Proxy (nginx, Caddy). Bei nginx für `/api/` das Puffern ausschalten (`proxy_buffering off;`), sonst kommen Live-Updates verzögert.
- Beim Schulserver liegt dein Bearbeitungsrecht als Schlüssel im Browser. Unter „Meine Boards → Boards auf anderes Gerät übertragen“ nimmst du es auf ein zweites Gerät mit.

## C) App online stellen (für Firebase)

Die App ist ein Ordner mit statischen Dateien. Einfachste Variante:

- **Netlify Drop**: <https://app.netlify.com/drop> öffnen und den Ordner `klassenboard` hineinziehen (Gratis-Konto nötig, damit die Seite bleibt).
- Alternativen: Firebase Hosting, GitHub Pages, Cloudflare Pages oder der Webserver der Schule.

## Für die SuS

1. Link oder QR-Code öffnen, oder auf der Startseite den Code eingeben.
2. Installieren: **iPhone/iPad**: Safari → Teilen → „Zum Home-Bildschirm“. **Android**: Chrome → ⋮ → „App installieren“. **Laptop**: Chrome/Edge → Symbol in der Adresszeile.
3. Die App merkt sich den letzten Code.

## Grenzen (bewusst so gebaut)

- Wer den Gerätespeicher löscht oder ein Zweitgerät nimmt, kann nochmals abstimmen. Für anonyme Klassenumfragen ist das in Ordnung, für Prüfungen ist die App nicht gedacht.
- Bilder werden nicht hochgeladen, nur über eine URL eingebunden.
- Die Häkchen der SuS werden nicht an die LP übermittelt (so gewünscht).
