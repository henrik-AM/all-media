/* Rückkehrseite für beide Clients. Keine Anmeldung aus dem Kontenwähler
 * übernehmen: nur ein Recovery-Link darf dieses Formular freischalten.
 * Die Recovery-Sitzung bleibt im Arbeitsspeicher, getrennt vom Websitekonto.
 */
(async function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  // Vor jedem Netzaufruf aus Adresszeile/aktuellem Verlauf entfernen.
  history.replaceState(null, '', location.pathname);
  let client;
  let fertig = false;
  const ungueltig = () => {
    $('status').textContent = 'Dieser Link ist ungültig oder abgelaufen. Bitte fordere einen neuen Link an.';
    $('passwort-formular').hidden = true;
    $('hilfe').hidden = false;
  };
  try {
    if (hash.has('error') || query.has('error') ||
        (!query.has('code') && !(hash.get('type') === 'recovery' && hash.get('access_token') && hash.get('refresh_token')))) {
      ungueltig();
      return;
    }
    const antwort = await fetch('/api/konfiguration', { cache: 'no-store' });
    if (!antwort.ok) throw new Error('Konfiguration fehlt');
    const konfig = await antwort.json();
    if (!konfig.konfiguriert) throw new Error('Anmeldung fehlt');
    // PKCE nur im auslösenden Browser: dessen Verifier darf gelesen werden,
    // aber dessen normale Sitzung darf weder ersetzt noch abgemeldet werden.
    const standardKey = 'all-media-sitzung-code-verifier';
    const speicher = new Map();
    // persistSession aktiviert diesen Speicheradapter; Map bleibt nur im RAM.
    const storage = {
      getItem: (key) => key.endsWith('-code-verifier') ? localStorage.getItem(standardKey) : speicher.get(key) || null,
      setItem: (key, value) => speicher.set(key, value),
      removeItem: (key) => { if (key.endsWith('-code-verifier')) localStorage.removeItem(standardKey); else speicher.delete(key); },
    };
    client = window.supabase.createClient(konfig.supabaseUrl, konfig.supabaseKey, {
      auth: { detectSessionInUrl: false, persistSession: true, autoRefreshToken: false,
        storageKey: 'all-media-password-recovery', storage,
        flowType: query.has('code') ? 'pkce' : 'implicit' },
    });
    const ergebnis = query.has('code')
      ? await client.auth.exchangeCodeForSession(query.get('code'))
      : await client.auth.setSession({ access_token: hash.get('access_token'), refresh_token: hash.get('refresh_token') });
    if (ergebnis.error || !ergebnis.data.session) throw new Error('Recovery fehlt');
    const faktoren = await client.auth.mfa.listFactors();
    if (faktoren.error) throw new Error('Faktoren nicht lesbar');
    const totp = (faktoren.data.totp || []).filter((f) => f.status === 'verified');
    if (totp.length) {
      $('zwei-faktor').hidden = false;
      $('code').required = true;
      totp.forEach((f, i) => {
        const option = document.createElement('option');
        option.value = f.id;
        option.textContent = f.friendly_name || 'Bestätigungs-App ' + (i + 1);
        $('faktor').appendChild(option);
      });
    }
    $('regel').textContent = window.Passwort.REGEL_TEXT + '.';
    $('status').textContent = 'Lege dein neues Passwort fest.';
    $('passwort-formular').hidden = false;
    $('passwort-formular').addEventListener('submit', async (event) => {
      event.preventDefault();
      if (fertig || $('speichern').disabled) return;
      $('meldung').textContent = '';
      const passwort = $('passwort').value;
      const regel = window.Passwort.pruefe(passwort);
      if (regel) { $('meldung').textContent = regel; return; }
      if (passwort !== $('wiederholung').value) {
        $('meldung').textContent = 'Die Passwörter stimmen nicht überein'; return;
      }
      $('speichern').disabled = true;
      try {
        const geleakt = await window.Passwort.geleakt(passwort, async (wert) => {
          if (!window.crypto?.subtle) return '';
          const bytes = await window.crypto.subtle.digest('SHA-1', new TextEncoder().encode(wert));
          return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
        });
        if (geleakt) { $('meldung').textContent = window.Passwort.GELEAKT_TEXT; return; }
        if (totp.length) {
          const { error } = await client.auth.mfa.challengeAndVerify({ factorId: $('faktor').value, code: $('code').value.trim() });
          if (error) { $('meldung').textContent = 'Der Bestätigungscode stimmt nicht oder ist abgelaufen. Bitte versuche es erneut.'; return; }
        }
        const { error } = await client.auth.updateUser({ password: passwort });
        if (error) {
          if (['session_not_found', 'refresh_token_not_found', 'bad_jwt', 'reauthentication_needed'].includes(error.code) || error.status === 401 || error.status === 403) {
            ungueltig();
          } else {
            $('meldung').textContent = error.code === 'same_password' || /different from.*old password/i.test(error.message) ? 'Das ist dein bisheriges Passwort.'
              : 'Das Passwort konnte nicht gespeichert werden. ' + (window.Passwort.uebersetze(error.message) !== error.message
                ? window.Passwort.uebersetze(error.message) : 'Bitte versuche es erneut oder fordere einen neuen Link an.');
          }
          return;
        }
        fertig = true;
        $('passwort-formular').reset();
        $('passwort-formular').hidden = true;
        $('status').textContent = 'Dein Passwort wurde geändert.';
        $('app-hinweis').hidden = false;
        try {
          const abmeldung = await client.auth.signOut({ scope: 'local' });
          if (abmeldung.error) throw abmeldung.error;
        } catch {
          $('meldung').textContent = 'Die Recovery-Sitzung konnte nicht beim Server abgemeldet werden. Schließe diese Seite.';
        }
      } catch {
        $('meldung').textContent = 'Keine Verbindung. Bitte prüfe dein Netz und versuche es erneut.';
      } finally {
        $('speichern').disabled = false;
      }
    });
  } catch {
    ungueltig();
    if (client) await client.auth.signOut({ scope: 'local' }).catch(() => null);
  }
})();
