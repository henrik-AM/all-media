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

## Stand 10.12.2026, mittags

- Supabase-CLI 3.6.0, Colima, `supabase start` (Postgres 17.12). `supabase/config.jsonc` aus `supabase init`.
- `einspielen.js --frisch`: **144/144**. Fünf Dateien laufen live außer Reihe und werden nachgeholt:
  23→nach 30, 92→nach 102, 94→nach 95, 97→nach 102, 99→nach 103.
- Vor Schema 7 legt das Skript die 8 Pool-Konten mit **denselben IDs wie live** an (`_kontenpool.js`), Passwörter aus `app/.env.local` des Hauptordners.
- `pruefen-lokal.sh` schreibt `app/.env.local` des Worktrees nur mit lokaler Adresse; Belegungsprüfung entfällt nur bei `PRUEF_ZIEL=lokal` + localhost.

| Lauf (lokal) | Ergebnis |
|---|---|
| test:rechte | 334/334 |
| test:datenbank | grün |
| test:angriffe | 58/60 |
| test:minderjaehrig | 10 rot |

Rot, Ursachen:
- **Dateien ≠ live:** Trigger-Funktionen aus Schema 44 (`mitteilung_bei_like`, `_folgen`, `_beitritt` …) haben lokal EXECUTE für PUBLIC.
  `alter default privileges in schema …` (23/37) nimmt das globale PUBLIC-Recht nicht weg; live wurde es offenbar von Hand entzogen, ohne Schemadatei.
- „Öffentlicher Community beitreten“ 42501 und die Eltern-Anfragen: vermutlich fehlender Testbestand (ungeprüft) (Testkonten ohne Telefonnummer, keine Beispiel-Communitys) — Plan Schritt 5.

## Geprüft (10.12.)

- Weiche gegen eine Attrappe: Zeilen → 201, Fehler → 400 `{message}`, `config/auth` → 501, Live-Adresse → Abbruch.
- `einspielen.js` ohne Docker → Abbruch mit Hinweis; Reihenfolge 144 Dateien (Basis, 2, 3 … 156).
- Syntax aller geänderten Prüfdateien (`node --check`).

## Offen

1. CLI installieren, `supabase start`, erster Einspiellauf; Fehlschläge auswerten (28 Dateien berühren `auth.users`, `storage.buckets` oder nennen das Live-Projekt).
2. Ungeprüft: Route `/pg/query` und Fehlerform von postgres-meta in der lokalen Supabase; Schlüsselnamen in `supabase status -o env` (PUBLISHABLE/SECRET oder ANON/SERVICE_ROLE — beide abgefangen).
3. Läufe über den Website-Server (Port 3000/Kontenpool): Server lädt `web/.env.local` → Live. Lokaler Serverstart mit lokaler Umgebung fehlt noch; solche Läufe nicht mit `pruefen-lokal.sh` starten.
4. `test:auth` liest Auth-Einstellungen über `/config/auth` — lokal gibt es das nicht (Weiche 501); Ersatz über `supabase/config.toml`.
5. Testkonten/Kontenpool, Buckets, Captcha-Umgehung, Mails (Inbucket/Mailpit), Realtime-Tagesablage, Bunny (Plan Schritt 5).
6. Danach `test:alles` lokal; Regel für beide KIs und Skill `neues-schema` (Plan Schritte 7–8) erst nach grünem Lauf.
7. Lokales Abbild entsteht aus den Dateien, nicht aus Live. Abweichungen (z. B. „live zusätzlich“ in SUPABASE_REIHENFOLGE.md, Schema 146) sind möglich; Gegenprobe per `test:schema`.
