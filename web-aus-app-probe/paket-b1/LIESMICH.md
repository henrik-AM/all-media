# Paket B Teil 1 – Beleg (15.12.2026)

Ablauf in einem Chrome-Profil (Chrome for Testing als normaler Prozess, Playwright nur per CDP angehängt):

1. `alt2.js`: alte Live-Website https://all-media.app, Konto all.media.prueflauf@web.de, echtes Turnstile
   (Kästchen geklickt) → angemeldet; localStorage hat `allmedia.krypto.geheim/geraet.<konto>`.
2. `alt4.js`: im Testpaar-Chat mit test@all-media.app gesendet → DB: krypto 2, Text leer, 108 Kuverts (`a7-gesendet.png`).
3. `abmelden.js`: nur die Sitzungsfächer der neuen App gelöscht, Schlüsselfächer bleiben.
4. `neu1.js`: `app/dist` (expo export -p web) unter https://all-media.app ausgeliefert (Route ersetzt nur die
   statischen Dateien; /api und /captcha gehen unverändert live durch). Anmeldung über die UI:
   Turnstile direkt in der Seite (`b2-captcha.png`), Token-POST 200 mit `captcha_token` und `sb_publishable_`,
   kein Aufruf von /api/konfiguration. Chat zeigt die Nachricht der alten Website im Klartext (`b4-chat.png`).
   krypto_schluessel des Kontos danach unverändert (34 Zeilen art 'web', dieselbe Gerätezeile).

Nicht gegangen: von Playwright selbst gestartetes Chromium (headless und sichtbar) → Turnstile-Fehler 600010.
Testpaar danach mit testpaarLoesen() zurückgesetzt.

5. Nach Merge von main (15.12.): App im Prüfgerät „All-Media Test“ (iOS, Expo Go), Konto test@: Nachricht gesendet → DB krypto 2,
   Text leer; nach App-Neustart lesbar (`nativ-nach-neustart.png`), keine Warnung „Gerätschlüssel nicht verfügbar“.
