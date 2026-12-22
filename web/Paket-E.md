# Paket E: Prüfung und Umschaltung der Website aus der App

Ergänzt [Paket-D.md](Paket-D.md). Dort stehen Build, Schalter, Edge Function und die Texte der Cache-Regeln.

## Prüfläufe über testIDs

Alle Läufe finden Bedienelemente über `testID` (im Browser `data-testid`), Rollen oder Beschriftungen, nie über Klassen oder interne Funktionen.

| Datei | Zweck |
|---|---|
| `app/test/expo-web-adapter.cjs` | Fenster (390 × 844 und 1440 × 900), Anmeldung, Navigation, SQL-Gegenprobe |
| `app/test/expo-web-abnahme.cjs` | Anmeldung, Sitzung, Kontowechsel, Browser-Zurück, Recht, Teilen, Medien, Reset, Moderation |
| `app/test/expo-web-laeufe.cjs` | 29 Funktionsgruppen, `ERSETZT` nennt je Gruppe die abgedeckten alten Läufe |
| `app/test/expo-web-turnstile.cjs` | Echtes Turnstile, Edge Function, CDN und Karte unter `https://all-media.app` |
| `app/test/expo-web-live.cjs` | Nur nach der Umschaltung: Upload bis Bunny und Passwort-Reset mit echter Mail |

```sh
ALL_MEDIA_EXPO_WEB=1 scripts/lokale-supabase/pruefen-lokal.sh test:expo-web
ALL_MEDIA_EXPO_WEB=1 scripts/lokale-supabase/pruefen-lokal.sh test:expo-web-laeufe
NUR=story,suche GROESSE=handy …                    # einzelne Gruppen
TESTHOST=https://….onrender.com npm run test:expo-web-turnstile   # vor der Umschaltung
TESTHOST=live npm run test:expo-web-turnstile                     # danach
```

Stand von 49 Oberflächenläufen der bisherigen Website: `feinschliff` ist gar nicht umgestellt. Von den übrigen 48 hat jeder mindestens eine Gruppe, die Tiefe ist unterschiedlich. Es fehlen vor allem: Sperrseite und Ruhezeiten (`bildschirmzeit`), Warteseite und Zustimmung der Eltern (`elternnummer`), Insight, Umfrage, Bearbeiten und Zurücknehmen (`handbuch`), Mitteilung nach einer Markierung (`markieren`), Speichern einer Zahlungsmethode (`e16-5-zahlung`). Die alten Läufe bleiben, solange `web/public` als Rückweg dient.

## Befunde

- **Anfragebremse.** Mit `trust proxy = 1` sah Express auf Render eine interne Adresse. Mehrere Besucher teilten sich 300 Anfragen je Minute. `web/server/anschluss.js` nimmt auf Render `CF-Connecting-IP`. Einen vom Besucher gesetzten Wert weist Cloudflare ab (Fehler 1000). Nach dem Einschalten des eigenen Proxys einmal nachmessen.
- **Zustände für Vorlesehilfen.** `react-native-web` übersetzt `accessibilityState` nicht. `Druck.tsx` setzt im Browser die passenden `aria`-Attribute.
- **Hinweis „Testzugang“** auf der Anmeldung erscheint nur noch ohne Supabase.
- **Chat-Fotos (offen, Altbestand).** Bisherige Website und App speichern bei einem Foto im Chat nur die Nachricht, nicht das Bild (bisherige Website: `eigenesMediumSichern` legt es in den `localStorage` des eigenen Browsers). Die Gegenseite sieht „Foto“. Paket E ändert das nicht. Vor einem Upload ist zu entscheiden, ob Bilder in verschlüsselten Zweierchats unverschlüsselt gespeichert werden dürfen.

## Umschalten

**Stand 22.12.2026, 07:10 Uhr:** Schritte 1 bis 3 sind erledigt (Henrik: Ja), `all-media.app` liefert die Website aus der App. Schritte 4 bis 7 warten auf die Cloudflare-Rechte. Bis dahin braucht der erste Aufruf nach 15 Minuten Ruhe rund 12 Sekunden.

Wiederherstellungspunkt der Live-Website ist der Deploy von `47a5a3bf`.

1. Edge Function `medien-unterschreiben` und Secret `BUNNY_TOKEN_KEY` sind eingerichtet.
2. **Vor dem Push nach `main`**, denn der löst sofort einen Live-Deploy aus: beim Dienst `all-media-website` (Root `web`) setzen: Build `bash ../scripts/build-website-expo.sh`, Start `npm start`, `NODE_VERSION=24`, `ALL_MEDIA_EXPO_WEB=0`. Build-Filter um `app/**`, `supabase/functions/_shared/**` und `scripts/build-website-expo.sh` ergänzen. Dann den Zweig nach `main` übernehmen, den Deploy abwarten und die bisherige Website prüfen.
3. `ALL_MEDIA_EXPO_WEB=1` setzen, deployen, `TESTHOST=live` laufen lassen. Dazu live mit einem Poolkonto prüfen, was vorher nicht belegbar war: ein Upload, der bei Bunny ankommt (danach löschen), und eine Reset-Mail, deren Link auf `https://all-media.app/reset-password` führt.
4. In Cloudflare **SSL/TLS auf Full** stellen, erst danach den Proxy für `all-media.app` einschalten. Er ist heute aus, ohne ihn wirken Cache-Regeln nicht. `medien.all-media.app` und die Mail-Einträge bleiben ohne Proxy.
5. Die beiden Cache-Regeln aus Paket D anlegen, `/` und `/favicon.ico` leeren.
6. Nachweis: `/` zweimal abrufen (zweiter Aufruf `HIT`). Mindestens 16 Minuten keine Anfrage an Render, dann `/` abrufen: `HIT` mit `Age` über 0. Direkt danach eine nicht gecachte API-Route: rund 12 Sekunden belegen, dass Render schlief.
7. Gegenprobe: `/` mit `Authorization`, `/` mit Cookie, `/api/konfiguration` und `/reset-password` dürfen nie `HIT` liefern. Aus zwei Netzen `/api/konfiguration` abrufen: `RateLimit-Remaining` muss getrennt zählen.

Nach dem Einschalten der Cache-Regeln braucht **jeder** spätere Deploy von `main` ein Leeren von `/` und `/favicon.ico`. Sonst verweist bis zu eine Stunde altes HTML auf ein Bundle, das es nicht mehr gibt.

Der Cloudflare-Token braucht für 4 bis 7 zusätzlich Zone Settings: Edit, Cache Rules: Edit und Cache Purge: Purge.

## Zurückrollen

Auslöser: Anmeldung, Medien, Upload, Reset oder Rechtstexte gestört, Besucher teilen sich die Anfragebremse, eine authentifizierte Antwort mit `HIT`, oder (erst nach Schritt 5) kein `HIT` bei schlafendem Render.

1. Cache-Regeln deaktivieren, Proxy ausschalten, `/` leeren.
2. `ALL_MEDIA_EXPO_WEB=0` und neu deployen. Startet der Build nicht, in Render auf den Deploy von `47a5a3bf` zurückgehen (vorher Build und Start wieder auf `npm install` und `npm start`).
3. Startseite, Anmeldung und `/reset-password` der bisherigen Website prüfen.

Der aktive Login bleibt erhalten. In die neue Website übernommene Zweitkonten müssen auf der bisherigen neu hinzugefügt werden.

## Kosten

Render Free: 750 Stunden im Monat für alle Dienste zusammen, 5 GB Bandbreite, 500 Build-Minuten. Bei hinterlegter Zahlungsmethode kann Mehrverbrauch kosten. Keine Wach-Pings, keine dritte eigene Domain anlegen.
