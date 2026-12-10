# Prüfläufe auf lokaler Supabase

Plan und Begründung: Vault `02 Projekte/All Media/All-Media-Prueflaeufe-lokale-Supabase-Plan.md`.
Zweig `lokale-supabase`, Stand siehe unten.

## Ablauf

```bash
brew install supabase/tap/supabase          # einmalig (braucht Freigabe /opt/homebrew)
colima start --memory 6                     # Docker
supabase init && supabase start             # im Wurzelordner dieses Worktrees
node scripts/lokale-supabase/einspielen.js  # 144 Schemadateien, Fehlschläge ins Protokoll
scripts/lokale-supabase/pruefen-lokal.sh test:schema
```

**Nie** `supabase link`, `supabase db push` oder etwas mit `--linked` — das zielt auf das Live-Projekt.

## Bausteine

| Datei | Zweck |
|---|---|
| `einspielen.js` | Schemadateien per `docker exec psql` in den lokalen Container, eine Transaktion je Datei, Protokoll in `pruefstand/lokale-supabase/`. Kein Netzweg zu Live. |
| `sql-weiche.js` | Nimmt die `database/query`-Aufrufe der Prüfläufe an und reicht sie an postgres-meta (`/pg/query`) der lokalen Supabase weiter. Alles andere → 501. Bricht ab, wenn die Adresse nicht lokal ist. |
| `pruefen-lokal.sh` | Liest `supabase status -o env`, prüft auf 127.0.0.1/localhost, setzt alle Umgebungsnamen, ersetzt `SUPABASE_TOKEN` durch einen Platzhalter, startet die Weiche, ruft `npm run <lauf>` in `app/`. |

In `app/test/` lesen jetzt alle Aufrufe der Verwaltungs-API die Basis aus `SUPABASE_API_BASIS`
(Standard weiter `https://api.supabase.com`), und `SUPABASE_PROJEKT` dient als Rückfall, wenn die
Adresse kein `*.supabase.co` ist. Ohne die Umgebungsnamen verhält sich alles wie vorher.

## Stand 10.12.2026, abends

- Supabase-CLI 3.6.0, Colima (6 GB), `supabase start` (Postgres 17.12). `supabase/config.jsonc` aus `supabase init`, dazu TOTP-MFA an (test:e16-4-sicherheit).
- `einspielen.js --frisch`: 144 Schemadateien + `live-angleich.sql` + `testbestand-lokal.sql` + `lokal-medien.sql` + `medien-lokal.js`.
  Fünf Dateien laufen live außer Reihe und werden nachgeholt: 23→nach 30, 92→nach 102, 94→nach 95, 97→nach 102, 99→nach 103.
- Vor Schema 7 legt das Skript die 8 Pool-Konten mit **denselben IDs wie live** an (`_kontenpool.js`), Passwörter aus `app/.env.local` des Hauptordners.
- `pruefen-lokal.sh test:<lauf>` startet Weiche + Website-Server (Claude 3200/54399, Codex `KI_NAME=codex` 3300/54398; 3000 nie),
  `pruefen-lokal.sh -- <befehl>` für freie Befehle in `app/`. Vor `test:alles` spielt es `testbestand-lokal.sql` neu ein.

**test:alles lokal nach frischem Einspielen (HEAD, alles-7, 10.12.): 4324/4325, 131/135 Läufe grün.**
Vorher am handgepflegten Stand (alles-6) 133/135. In alles-7 zusätzlich rot, einzeln grün (Wackler im Gesamtlauf):
`e16-4-sicherheit` (Zeitüberschreitung `code_koppeln`; einzeln 2× 73/73), `aktionen` (Teilen: Startbeitrag null; einzeln grün).
- `auth`: lokal bewusst übersprungen — die Schalter stehen nur im Live-Dashboard (live: `SUPABASE_TOKEN=… npm run test:auth`, liest nur).
- `kasten8` 8.2 „Ort antippen öffnet die Standortseite“: Beitrag …013 trägt `location = 'Köln'`, `places` kennt nur „Rheinpark Köln“ (ort „Rheinpark“) —
  Bestand **live gleich** (nur lesend geprüft); ob der Lauf live ebenso rot ist, ist ungeprüft. Bestand oder Ortssuche anpassen: eigener Auftrag.

### Was lokal vom Live-Katalog abweicht (bewusst)

| Datei | Warum |
|---|---|
| `live-angleich.sql` | Live-Stand ohne Schemadatei: EXECUTE-Entzug Mitteilungs-Auslöser, zwei entfernte Regeln, ein entfernter Auslöser, `starter_inhalte()` |
| `testbestand-lokal.sql` | Pool-Handles, Telefonnummern aus `_kontenpool.js`, Zustimmungen (`einwilligungen`), Community „Laufen lokal“, Mitteilungen der Pool-Konten weg, erfundenes „echtes“ Konto `@echtlokal` |
| `lokal-medien.sql` | `medien_adresse()`/`medien_adresse_gueltig()` mit `http://127.0.0.1:54321`, Bestandsadressen umgeschrieben |
| `medien-lokal.js` | Platzhalter (graues PNG / `app/test/ersatzmedien`) für jede Medienadresse im Bestand; kein Download aus der Cloud |

Katalogvergleich (`katalog-vergleich.sh`): Rest-Abweichungen nur aus ungemergten Codex-Zweigen (Schema 157/158, `kontaktnummer_setzen`), pg_cron, Vault-Version, dazu die beiden Medienfunktionen oben.

### Änderungen außerhalb `scripts/` (wirken nur lokal)

- `app/test/*`: Verwaltungs-API über `SUPABASE_API_BASIS`, `SUPABASE_PROJEKT` als Rückfall; `_ki_belegung.js` ohne Belegung nur bei `PRUEF_ZIEL=lokal` + localhost; `_auth.js` überspringt lokal; `_bunny_einheit.js` Basis aus `SUPABASE_URL`.
- `web/server/app.js`: CSP `ws://` für http-Supabase; API-Bremse über `API_BREMSE_MAX` (Standard 300, lokal 3000).
- `gemeinsam/medienadresse.js`: `gespeichert()` nimmt zusätzlich `http://127.0.0.1|localhost` — nur, wenn das auch die eigene Basis ist.

## Offen

1. Merge nach `main` erst nach Henriks Ja.
2. Captcha, Mails (Mailpit), Realtime-Tagesablage, echte Bunny-Uploads: lokal nicht nachgebaut; die Läufe sind trotzdem grün (Prüfbrowser-Ersatz).
3. Neues Schema: lokal mit `einspielen.js --frisch` nachziehen, `katalog-vergleich.sh` (Skill `neues-schema`, Schritt 4.4).
