# Expo-Web-Auslieferung in Render und Cloudflare

Paket D enthält den Build, den Auslieferungsschalter und die Edge Function. Die Einstellungen der laufenden Dienste und die Umschaltung gehören zu Paket E.

## Render

Der bestehende kostenlose Node-Webdienst wird im Dashboard verwaltet. `web/render.yaml` dokumentiert die Einstellungen. Aus der Repo-Wurzel gelten Build `bash scripts/build-website-expo.sh` und Start `npm --prefix web start`. Bei bereits gesetztem Root Directory `web` lauten die Befehle `bash ../scripts/build-website-expo.sh` und `npm start`. Node 24 verwenden. Die Build-Filter bei der Umschaltung um `app/**`, `supabase/functions/_shared/**` und `scripts/build-website-expo.sh` ergänzen. `web/**` und `gemeinsam/**` bleiben im Filter.

Der Build braucht `SUPABASE_URL`, `SUPABASE_ANON_KEY` und die öffentliche `TURNSTILE_SITE_KEY`. Optional kann `EXPO_PUBLIC_TURNSTILE_SITE_KEY` den Schlüssel für den Expo-Build überschreiben. Turnstile muss den Browser-Host erlauben. Die bestehenden Upload-Secrets bleiben auf dem Render-Dienst. `ALL_MEDIA_EXPO_WEB=1` schaltet die Auslieferung von `app/dist` ein. Die bisherige Website startet mit fehlendem Schalter oder `0`. Das Bundle braucht dieselbe Supabase-Instanz für Browser und Express.

Der aktuelle Browser-Login bleibt in `all-media-sitzung` auf derselben Herkunft. Beim ersten Expo-Start lädt die App das Profil der von Supabase bestätigten Sitzung und übernimmt passende gesicherte Zweitkonten. Erst danach wird das bisherige Zweitkontenfach entfernt. Beim Zurückschalten steht der laufende Login auf derselben Herkunft weiter zur Verfügung. Schon in Expo übernommene Zweitkonten müssen auf der alten Website erneut hinzugefügt werden. Reset bleibt eine eigene, ungespeicherte Wiederherstellungssitzung.

## Supabase Edge Function

`supabase functions deploy medien-unterschreiben --project-ref <Projekt>` aus der Repo-Wurzel. Die Funktion braucht aus den bestehenden Bunny-Einstellungen nur das Secret `BUNNY_TOKEN_KEY`. Sie nutzt Supabase Auth und die vorhandenen RPCs im Nutzerkontext. Die öffentliche Medienadresse ist `https://medien.all-media.app`. Produktive CORS-Herkunft ist `https://all-media.app`. `MEDIEN_WEB_TEST_ORIGIN` dient einer ausdrücklich gesetzten lokalen Prüfumgebung und bleibt in Produktion leer. Die Funktion liefert immer `Cache-Control: no-store`. Upload, Löschung, Instants und individuell protokollierte Moderationsabrufe bleiben auf ihren Express-Routen.

## Cloudflare Cache Rules

In Paket E Regeln für den bereits vorhandenen Proxy setzen. Erst breit wirkende Regeln prüfen. Bei mehreren Treffern gilt die letzte passende Cache-Regel. Diese Regeln am Ende platzieren.

1. **Expo-Ressourcen zwischenspeichern.** Cache eligibility auf **Eligible for cache** setzen, für Edge TTL die Cache-Control-Header respektieren und ohne Header umgehen. Browser TTL vom Origin übernehmen.

   ```text
   (http.host eq "all-media.app" and http.request.method in {"GET" "HEAD"}
    and http.request.uri.query eq ""
    and not any(http.request.headers.names[*] eq "authorization")
    and http.cookie eq ""
    and (http.request.uri.path eq "/"
         or starts_with(http.request.uri.path, "/_expo/static/")
         or starts_with(http.request.uri.path, "/assets/")
         or http.request.uri.path eq "/favicon.ico"))
   ```

2. **Authentifizierte und dynamische Antworten ausschließen.** Cache eligibility auf **Bypass cache** setzen. Pfadwerte für Express-Groß-/Kleinschreibung absichern.

   ```text
   (http.host eq "all-media.app" and
    (not (http.request.method in {"GET" "HEAD"})
     or any(http.request.headers.names[*] eq "authorization")
     or http.cookie ne ""
     or http.request.uri.query ne ""
     or lower(http.request.uri.path) eq "/api"
     or starts_with(lower(http.request.uri.path), "/api/")
     or lower(http.request.uri.path) in {"/reset-password" "/reset-password.html" "/captcha"}))
   ```

Ein Cache-Treffer erlaubt den Start ohne eine Render-Anfrage. Der erste Miss, die HTML-Neuvalidierung nach fünf Minuten und nicht gecachte Linkpfade können Render weiterhin wecken. Das gilt auch für Upload und Wiederherstellung über die bestehende Express-Seite. Schutz und Erreichbarkeit haben dort Vorrang. Kein bezahlter Render-Tarif und keine Wach-Pings.

Für Paket E im Browser prüfen, dass Turnstile und CDN-CORS mit der Zielherkunft funktionieren. Nach dem Umschalten `/` und `/favicon.ico` bei Cloudflare gezielt leeren. Zwei anonyme Aufrufe derselben Startseite und desselben JS-Bundles aus der gleichen Edge-Region müssen nach dem ersten Befüllen einen Treffer ergeben. Gegenprobe mit Auth-Header, Cookie, API-Anfrage und Reset. Für Rückkehr Schalter deaktivieren, Cache-Regeln deaktivieren und die Startseite erneut leeren.

Quellen [Render-Monorepos](https://render.com/docs/monorepo-support), [Cloudflare Cache Rules](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/), [Cloudflare Turnstile-CSP](https://developers.cloudflare.com/turnstile/reference/content-security-policy/), [Supabase-Authentifizierung für Edge Functions](https://supabase.com/docs/guides/functions/auth-legacy-jwt).
