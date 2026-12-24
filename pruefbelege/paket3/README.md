# Paket 3 – Prüfstand vom 23.12.2026

Basis `origin/main` und beide Live-Website-Adressen: `5ad787f6`.

- Schema 118 liegt auf der Basis. Beide Live-CHECKs sind validiert und verlangen den eigenen Medienhost, den passenden Ordner und einen gültigen Dateinamen. Rein lesend gezählt: 0/1 gesetzte Avatare und 0/0 gesetzte Titelbilder fallen durch.
- Live-Rechte in `donations`: weder `anon` noch `authenticated` haben direkte INSERT-, UPDATE- oder DELETE-Rechte. `postgres` und `service_role` haben diese Rechte. Die vorhandene Datenbankfunktion legt Vormerkungen an, die keine bestätigten Zahlungen sind.
- Profilstand: Offline 9/9. Browser mit Attrappe 5/5, Karte und Detailblatt zeigen 2,50 € aus dem Datenbankabruf. Ein historischer Wert aus dem Profil zählt nicht mit.
- Live-Summe: Browser mit Attrappe 7/7 für Sende- und Zuschaueransicht. Die Anzeige nennt nur die vorgemerkte Summe. Der SQL-Entwurf besteht 6/6 Bedingungen in isoliertem PostgreSQL mit zwei Prüfidentitäten und nachgebauter Beitragssichtbarkeit. Die neu vergebene Schemanummer und die Prüfung am echten Supabase-Schema stehen aus. Die native Zuschaueransicht zeigt die Summe im Simulator mit Attrappe.
- Eltern-Blatt: 31/31 im Browser mit Attrappe und gestellter Uhr. Das offene Blatt wechselt auf 30 Minuten, nach dem Schließen stoppt der Abruf. Im iOS-Prüfgerät wechselt das vorgeöffnete Blatt mit Attrappe nach dem nächsten Abruf von 1 Std. auf 30 Min. Die offene Nutzungsanalyse zeigt trotz älterem Verlauf in Browser und Simulator 10 → 20 Minuten.
- Explorer-Rückweg gezielt mit Browser-Attrappe gemessen. In drei abwechselnden Basis/Paket-Paaren bleibt die Basis bei simuliertem Ausfall des zweiten Standortabrufs 3/3 auf der Fotoseite. Der Paketzweig stellt die Ortsseite 3/3 mit einem einzigen Abruf wieder her. Der vollständige Explorer-Lauf steht aus.
- Kommentare: 35/35 offline. Der Löschtest meldet DB-Fehler und versucht im Fehlerfall separat, ausschließlich die neu angelegten Prüfzeilen aufzuräumen. Die isolierte PostgreSQL-Probe mit den aus dem Repository übernommenen Kommentarauslösern erhält beide Antworten nach dem Löschen der Wurzel und endet nach dem Löschen des Beitrags mit 0 Beiträgen, 0 Kommentaren und 0 Mitteilungen. Die Ursache des früheren Fehlers 49/51 bleibt bis zum Lauf am vollständigen Schema unbestätigt.
- Kamera und Feinschliff: Browserprüfungen warten auf erfolgreiche Antworten und das Schließen des Formulars. Live-nahe Gegenläufe stehen aus.

## Abschluss 24.12.2026 (Claude, Zweig `claude/of2`, rebased auf `b5b1d775`)

- Schema 184 (`SUPABASE_SCHEMA_184_stream_spendenstand.sql`), Probe `app/test/_probe184.js` 13/13 in verworfener Transaktion gegen die lokale Supabase mit vier Konten.
- Echte lokale Datenbank statt Attrappe: Zuschauer in der App sieht 7,50 €, nach einer neuen Vormerkung 9,50 € ohne Neuladen (`ios-zuschauer-db.png`); Host in der App 7,50 € (`ios-host-db.png`); Zuschauer auf der Website 9,50 €.
- Offenes Eltern-Blatt lädt selbst nach: App 1 Std. → 30 Min. und 22 → 32 Min. (`ios-eltern-db-*.png`), Website 1 Std. → 30 Min. nach 90 s (`website-eltern-db.png`).
- `k28-kommentare` 51/51, `explorer` 21/21, `feinschliff` und `kamera` Exit 0, `bz-neuladen` 31/31, `live-spenden-bilder` 7/7, `spende-vorgemerkt` 9/9, `spende-vorgemerkt-bilder` 5/5.
- `app/tools/app-anmelden.js`: Falsches Passwort meldet „Invalid login credentials“ (Exit 1), kein „undefined“ mehr.

### Nach Codex-Runde 1 (alle 7 Befunde bestätigt und behoben)

- Probe 184 jetzt 19/19, `bz-neuladen` 33/33 (Aussetzer behält den Kind-Stand), `live-spenden-bilder` 8/8 (überholte Antwort).
- App: Speichern für Kind A hing 7 s, währenddessen Wechsel zu Kind B: A gespeichert, B zeigt weiter 3 Std. (`ios-kindwechsel-r1.png`). Privates Profil zeigt nur das Ziel, Zuschauer 7,50 €, Host 12,50 € (`ios-nach-r1.png`).
- Website: neues Foto am Ort, Explorer-Abruf fällt aus, „Zurück“ zeigt trotzdem die Ortsseite.
- Bewusst offen: `spendenstand(p_seit)` nimmt den Beginn weiter vom Aufrufer (Schema 71).
- Getrennter Fund: Ein ohne Text im Community-Kanal geteilter Beitrag ließ sich nicht löschen, CHECK `kanalnachricht_nicht_leer` brach mit 23514 ab. Am 24.12. mit dem Lauf einer Nachbarsitzung nachgestellt, live gilt derselbe CHECK (0 betroffene Zeilen). Schema 184 behebt es; Probe jetzt 22/22. Das frühere 49/51 von `k28-kommentare` ist damit nicht erklärt; der Lauf ist seitdem 51/51.

### Nach Codex-Runde 2 (alle 6 Befunde bestätigt und behoben)

- `bz-neuladen` 34/34 (Zugriff entzogen), `spende-vorgemerkt-bilder` 6/6 (Karte nach eigener Vormerkung).
- Website mit verzögerten Antworten: verlassene Ortsseite kommt nicht zurück; späte Summe von Stream A erscheint nicht in Stream B.
- App: Tageslimit gespeichert und sofort übernommen; nach Entzug der Elternschaft fällt das offene Blatt mit Grund auf die Kinderliste zurück (`ios-zugriff-entzogen-r2.png`).

### Nach Codex-Runde 3 (alle 5 Befunde bestätigt und behoben, danach keine Gegenprüfung mehr)

- `bz-neuladen` 38/38, `live-spenden-bilder` 9/9, `spende-vorgemerkt-bilder` 7/7; mit dem alten `app.js` wird `bz-neuladen` rot. `_attrappe.js` wartet jetzt auf asynchrone Antworten.
- Website: Foto hochgeladen, Ortsabruf ausgefallen, „Alle Fotos“ erneut geöffnet: neues Foto ist dabei (1 → 2).
- App: „Werktags“ 7 s lang beim Speichern festgehalten, inzwischen „Am Wochenende“ gedreht: Feld und Entwurf bleiben (`ios-entwurf-bleibt-r3.png`).
- App: Analyse offen, gestern wächst in der Datenbank: Gesamt 40 Min. → 1 Std. (`ios-analyse-gestern-r3.png`).
