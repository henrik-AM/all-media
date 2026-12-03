/*
 * Einstellungen 16.11., Kasten 4 (E16-4) — Website.
 *
 *   openSicherheitscode(art)   Spenden-PIN, Entsperrcode, Passwort nach EINEM
 *                              Schema (Q12, Q14, Q21): Stand → Schritt 1
 *                              bisheriger Code → Schritt 2 neu + Wiederholung
 *   openZweiFaktor()           Zwei-Faktor einrichten, Ersatz-App, ausschalten (Q22)
 *   openGeraete()              echte Anmeldungen, abmelden (Q15)
 *   Info-i                     [data-erklaerung] an Einstellungszeilen (Q29, Q30)
 *   tuerPruefen()              vor dem Laden: Code nötig oder Gerät abgemeldet?
 *
 * Läuft nach app.js und benutzt dessen Helfer (openSheet, esc, toast, state,
 * bootstrap, bz, bzLaden, ICONS). Regeln und Sätze: gemeinsam/sicherheit.js
 * (window.Sicherheit). Datenbank: SUPABASE_SCHEMA_141_sicherheit_e16_4.sql.
 * Gegenstücke in der App: app/components/SicherheitscodeSheet.tsx,
 * ZweiFaktorSheet.tsx, GeraeteSheet.tsx, ZweiFaktorSperre.tsx.
 */
(function () {
  'use strict';
  const S = window.Sicherheit;
  const A = () => window.Anmeldung;
  // Ohne Supabase (Prüfattrappe) gibt es keinen Client — die Blätter zeigen dann den Grund.
  const db = async () => {
    const c = await A()?.aufbauen?.().catch(() => null);
    if (!c) throw new Error('Nicht angemeldet');
    return c;
  };

  // ----------------------------------------------------------------- Bausteine

  const feld = (id, label, { ziffern = false, offen = false, laenge = 128 } = {}) => `
    <label class="geheim-feld">
      <span class="geheim-feld__label">${esc(label)}</span>
      <span class="geheim-feld__reihe">
        <input id="${id}" class="geheim-feld__eingabe" type="${offen ? 'text' : 'password'}" maxlength="${laenge}"
          autocomplete="${ziffern ? 'one-time-code' : 'off'}" ${ziffern ? 'inputmode="numeric" pattern="[0-9]*"' : ''}
          autocapitalize="off" spellcheck="false" aria-label="${esc(label)}" />
        ${offen ? '' : `<button type="button" class="geheim-feld__auge" data-auge="${id}" aria-label="${esc(label)} anzeigen">${ICONS.eye || '👁'}</button>`}
      </span>
    </label>`;
  const kopf = (schritt, titel, text) => `
    <div class="geheim-kopf">
      ${schritt ? `<div class="geheim-kopf__schritt" data-geheim-schritt>${esc(schritt)}</div>` : ''}
      <div class="geheim-kopf__titel">${esc(titel)}</div>
      ${text ? `<div class="geheim-kopf__text">${esc(text)}</div>` : ''}
    </div>`;
  const status = (an, titel, text) => `
    <div class="einst-karte geheim-status" data-geheim-status>
      <span class="geheim-status__icon ${an ? 'is-an' : ''}">${an ? ICONS.lock || '' : ICONS.lock || ''}</span>
      <span class="geheim-status__text"><strong>${esc(titel)}</strong><span>${esc(text)}</span></span>
    </div>`;
  const zeile = (aktion, text, hinweis, gefahr = false) => `
    <button class="item einst-zeile geheim-aktion ${gefahr ? 'item--danger' : ''}" data-geheim-aktion="${esc(aktion)}">
      <span class="item__label">${esc(text)}${hinweis ? `<span class="geheim-aktion__hinweis">${esc(hinweis)}</span>` : ''}</span>
      <span class="row__chevron">${ICONS.chevron}</span>
    </button>`;
  const hinweis = (t) => `<p class="einst-fuss geheim-hinweis">${esc(t)}</p>`;
  const titel = (t) => `<div class="einst-frei geheim-gruppe">${esc(t)}</div>`;
  const meldung = () => `<div class="geheim-meldung" data-geheim-meldung aria-live="polite"></div>`;
  const knopf = (id, text) => `<button class="prof__btn is-primary geheim-knopf" id="${id}">${esc(text)}</button>`;
  const leise = (id, text) => `<button class="linkbtn geheim-leise" id="${id}">${esc(text)}</button>`;

  function augenBinden(wurzel) {
    wurzel.querySelectorAll('[data-auge]').forEach((b) =>
      b.addEventListener('click', () => {
        const e = wurzel.querySelector('#' + b.dataset.auge);
        if (e) e.type = e.type === 'password' ? 'text' : 'password';
      })
    );
  }

  function melde(wurzel, text, gut = false) {
    const m = wurzel.querySelector('[data-geheim-meldung]');
    if (!m) return;
    m.textContent = text || '';
    m.classList.toggle('is-gut', Boolean(gut));
  }

  const wert = (wurzel, id) => wurzel.querySelector('#' + id)?.value || '';

  async function hat2fa() {
    try {
      const c = await db();
      const { data } = await c.auth.mfa.listFactors();
      return (data?.totp || []).some((f) => f.status === 'verified');
    } catch {
      return false;
    }
  }

  async function pinStatus() {
    const c = await db().catch(() => null);
    if (!c) return { gesetzt: false, gesperrt: false };
    const { data } = await c.rpc('spendencode_status');
    return { gesetzt: Boolean(data?.gesetzt), gesperrt: Boolean(data?.gesperrt) };
  }

  function rpcGrund(data, error) {
    if (error) {
      const m = error.message || '';
      if (/zwei_faktor_noetig/.test(m)) return { ok: false, grund: 'zwei_faktor', fehler: 'Bestätige zuerst mit dem Code aus deiner Authenticator-App.' };
      return { ok: false, grund: 'fehler', fehler: m };
    }
    return data || { ok: false };
  }

  // ----------------------------------------------- Spenden-PIN / Code / Passwort

  const TITEL = { spendenpin: 'Spenden-PIN', entsperrcode: 'Sicherheits-/Entsperrcode', passwort: 'Passwort ändern' };
  const ZIEL_ART = {
    pin_setzen: 'spendenpin', pin_aendern: 'spendenpin', pin_vergessen: 'spendenpin',
    code_setzen: 'entsperrcode', code_aendern: 'entsperrcode', code_vergessen: 'entsperrcode', code_koppeln: 'entsperrcode',
    passwort_aendern: 'passwort',
  };

  function openSicherheitscode(art) {
    const lage = { ansicht: 'laden', ziel: null, pin: null, zf: false, bisher: '', passwort: '', code2fa: '', erfolg: '' };
    return openSheet(
      TITEL[art],
      `<div class="sheet__body geheim" data-geheim="${art}"><div class="geheim-laden">…</div></div>`,
      (sheet, zu) => {
        const body = sheet.querySelector('[data-geheim]');
        const eigenerCode = () => Boolean(bz.stand?.eigener_code);
        const kopplung = () => S.kopplung({ pinGesetzt: Boolean(lage.pin?.gesetzt), eigenerCode: eigenerCode() });
        const zielArt = () => (lage.ziel ? ZIEL_ART[lage.ziel] : art);
        const schritte = () =>
          lage.ziel === 'code_koppeln'
            ? ['bisher']
            : S.schritte(!['pin_setzen', 'code_setzen'].includes(lage.ziel), /vergessen$/.test(lage.ziel || ''));
        const schrittText = (w) => S.schrittText(Math.max(0, schritte().indexOf(w)), schritte().length);

        const starten = (z) => {
          lage.ziel = z;
          lage.bisher = lage.passwort = lage.code2fa = '';
          if (['pin_aendern', 'code_aendern', 'code_koppeln', 'passwort_aendern'].includes(z)) return zeige('bisher');
          if (/vergessen$/.test(z)) return zeige('passwort');
          zeige('neu');
        };

        const fertig = async (text) => {
          lage.erfolg = text;
          await Promise.all([bzLaden().catch(() => null), art === 'passwort' ? null : pinStatus().then((p) => (lage.pin = p)).catch(() => null)]);
          zeige('fertig');
          if (typeof renderSettings === 'function' && state.area === 'settings') renderSettings();
        };

        const zurueckZuSchritt1 = (text) => {
          zeige(/vergessen$/.test(lage.ziel || '') ? 'passwort' : 'bisher');
          melde(body, text);
        };

        async function abschliessen() {
          const neu = wert(body, 'gNeu');
          const wdh = wert(body, 'gWdh');
          const za = zielArt();
          if (lage.ziel !== 'code_koppeln') {
            const f = S.neuPruefe(za, neu, wdh);
            if (f) return melde(body, f);
          }
          const k = body.querySelector('#gSpeichern') || body.querySelector('#gWeiter');
          if (k) k.disabled = true;
          melde(body, '');
          try {
            // Entsperrcode läuft über den Server; nur PIN und Passwort brauchen den Client.
            const c = /^code_/.test(lage.ziel) ? null : await db();
            switch (lage.ziel) {
              case 'pin_setzen':
              case 'pin_aendern':
              case 'pin_vergessen': {
                if (lage.ziel === 'pin_vergessen') {
                  const b = await A().passwortBestaetigen(lage.passwort, lage.code2fa);
                  if (!b.ok) return zurueckZuSchritt1(b.fehler);
                }
                const { data, error } = await c.rpc('spendencode_setzen', {
                  p_neu: neu,
                  p_bisher: lage.ziel === 'pin_aendern' ? lage.bisher : null,
                });
                const a = rpcGrund(data, error);
                if (!a.ok) {
                  const text = a.fehler || window.Zahlung.grundText(a.grund, a.verbleibend);
                  if (a.grund === 'bisher_falsch' || a.grund === 'gesperrt' || a.grund === 'neu_anmelden') return zurueckZuSchritt1(text);
                  return melde(body, text);
                }
                const gekoppelt = kopplung() === 'gekoppelt';
                return fertig(
                  lage.ziel === 'pin_setzen'
                    ? eigenerCode() ? 'Spenden-PIN festgelegt.' : 'Spenden-PIN festgelegt. Sie entsperrt auch die Bildschirmzeit.'
                    : lage.ziel === 'pin_vergessen' ? 'Neue Spenden-PIN gespeichert.'
                    : gekoppelt ? 'Spenden-PIN geändert — auch als Entsperrcode.' : 'Spenden-PIN geändert.'
                );
              }
              case 'code_setzen':
              case 'code_aendern':
              case 'code_vergessen': {
                if (lage.ziel === 'code_vergessen') {
                  const b = await A().passwortBestaetigen(lage.passwort, lage.code2fa);
                  if (!b.ok) return zurueckZuSchritt1(b.fehler);
                }
                // Über den Server wie bisher (/api/entsperrcode → entsperrcode_setzen).
                const a = await api('/api/entsperrcode', { neu, bisher: lage.ziel === 'code_aendern' ? lage.bisher : null });
                if (!a.ok) {
                  if (a.grund === 'bisher_falsch' || a.grund === 'bisher_fehlt') return zurueckZuSchritt1(bzMeldungText(a));
                  return melde(body, a.fehler || bzMeldungText(a));
                }
                return fertig(lage.ziel === 'code_setzen' ? 'Eigener Entsperrcode festgelegt. Die Spenden-PIN ist davon getrennt.' : 'Entsperrcode geändert.');
              }
              case 'code_koppeln': {
                // R2 Befund 7: PIN-Bestand und Code in einer Transaktion (Schema 146).
                const k = await db();
                const { data, error } = await k.rpc('entsperrcode_koppeln', { p_bisher: lage.bisher });
                const a = rpcGrund(data, error);
                if (!a.ok) return a.grund === 'keine_pin' ? melde(body, a.meldung) : zurueckZuSchritt1(a.meldung || a.fehler || bzMeldungText(a));
                return fertig('Gekoppelt: Deine Spenden-PIN ist jetzt auch dein Entsperrcode.');
              }
              case 'passwort_aendern': {
                const a = await A().passwortAendern(lage.bisher, neu, lage.code2fa);
                if (!a.ok) {
                  if (a.grund === 'passwort' || a.grund === 'zwei_faktor') return zurueckZuSchritt1(a.fehler);
                  return melde(body, a.fehler);
                }
                return fertig('Passwort geändert. Auf deinen anderen Geräten bist du jetzt abgemeldet.');
              }
            }
          } catch (e) {
            melde(body, e?.message || 'Das hat nicht geklappt');
          } finally {
            if (k) k.disabled = false;
          }
        }

        async function uebernehmen() {
          const code = wert(body, 'gUebernehmen');
          if (!code) return melde(body, 'Bitte deinen Entsperrcode eingeben');
          const c = await db();
          const { data, error } = await c.rpc('spendencode_aus_entsperrcode', { p_code: code });
          const a = rpcGrund(data, error);
          if (!a.ok) {
            body.querySelector('#gUebernehmen').value = '';
            return melde(body, a.meldung || a.fehler || 'Das hat nicht geklappt');
          }
          fertig('Dein Entsperrcode ist jetzt auch deine Spenden-PIN. Beide sind gekoppelt.');
        }

        function zeige(ansicht) {
          lage.ansicht = ansicht;
          const za = zielArt();
          const R = S.ARTEN[za];
          let html = '';
          if (ansicht === 'uebersicht' && art === 'spendenpin') {
            const g = Boolean(lage.pin?.gesetzt);
            html =
              status(g, g ? 'Spenden-PIN festgelegt' : 'Noch keine Spenden-PIN', 'Gibt deine Zahlungsmethode bei jeder Spende frei. Nur du kennst sie.') +
              hinweis(S.KOPPLUNG_TEXT[kopplung()]) +
              (bzKinderZahl() && kopplung() === 'gekoppelt' ? hinweis(S.KOPPLUNG_TEXT.eltern) : '') +
              titel('Aktionen') +
              `<div class="einst-karte">${
                !g
                  ? zeile('pin_setzen', 'Spenden-PIN festlegen', eigenerCode() ? 'Neue PIN, getrennt von deinem Entsperrcode' : 'Wird auch dein Entsperrcode') +
                    (eigenerCode() ? zeile('uebernehmen', 'Entsperrcode als Spenden-PIN verwenden', 'Ein Code für beides — danach gekoppelt') : '')
                  : zeile('pin_aendern', 'Spenden-PIN ändern', 'Erst die bisherige, dann die neue PIN') +
                    zeile('pin_vergessen', 'PIN vergessen?', 'Mit deinem Passwort eine neue festlegen')
              }</div>` +
              meldung();
          } else if (ansicht === 'uebersicht' && art === 'entsperrcode') {
            const k = kopplung();
            html =
              status(
                k !== 'keiner',
                k === 'gekoppelt' ? 'Gekoppelt mit der Spenden-PIN' : k === 'eigen' ? 'Eigener Entsperrcode' : 'Noch kein Code',
                'Entsperrt die Bildschirmzeit, wenn ein Limit erreicht ist.'
              ) +
              hinweis(S.KOPPLUNG_TEXT[k]) +
              (bzKinderZahl() && k !== 'keiner' ? hinweis(S.KOPPLUNG_TEXT.eltern) : '') +
              titel('Aktionen') +
              `<div class="einst-karte">${
                k === 'keiner'
                  ? zeile('pin_setzen', 'Spenden-PIN festlegen und als Code nutzen', 'Ein Code für Spenden und Bildschirmzeit') +
                    zeile('code_setzen', 'Eigenen Entsperrcode festlegen', 'Getrennt von der Spenden-PIN')
                  : k === 'gekoppelt'
                  ? zeile('pin_aendern', 'Code ändern — Spenden-PIN mit ändern', 'Bleibt gekoppelt: ein neuer Code für beides') +
                    zeile('code_setzen', 'Eigenen Entsperrcode festlegen', 'Löst die Kopplung; die Spenden-PIN bleibt') +
                    zeile('pin_vergessen', 'Code vergessen?', 'Mit deinem Passwort eine neue Spenden-PIN festlegen')
                  : zeile('code_aendern', 'Code ändern', 'Erst der bisherige, dann der neue Code') +
                    zeile('code_vergessen', 'Code vergessen?', 'Mit deinem Passwort einen neuen festlegen') +
                    (lage.pin?.gesetzt
                      ? zeile('code_koppeln', 'Mit der Spenden-PIN koppeln', 'Dein eigener Code wird gelöscht; die Spenden-PIN entsperrt')
                      : zeile('uebernehmen', 'Als Spenden-PIN verwenden', 'Dein Code wird auch deine Spenden-PIN'))
              }</div>` +
              meldung();
          } else if (ansicht === 'bisher' || ansicht === 'passwort') {
            const vergessen = ansicht === 'passwort';
            const istPw = za === 'passwort';
            html =
              kopf(
                schrittText(ansicht),
                vergessen ? 'Bestätige dein Passwort' : lage.ziel === 'code_koppeln' ? 'Bisherigen Entsperrcode bestätigen' : `${R.bisher} eingeben`,
                vergessen
                  ? `Dann legst du ${za === 'spendenpin' ? 'eine neue Spenden-PIN' : 'einen neuen Entsperrcode'} fest.`
                  : lage.ziel === 'code_koppeln'
                  ? 'Danach entsperrt deine Spenden-PIN die Bildschirmzeit.'
                  : istPw ? 'Zur Sicherheit erst dein jetziges Passwort.' : 'Zur Sicherheit erst der bisherige Code.'
              ) +
              (vergessen ? feld('gPasswort', 'Passwort') : feld('gBisher', lage.ziel === 'code_koppeln' ? 'Bisheriger Entsperrcode' : R.bisher, { laenge: R.laenge })) +
              (lage.zf && (vergessen || istPw) ? feld('g2fa', 'Code aus deiner Authenticator-App', { ziffern: true, offen: true, laenge: 6 }) : '') +
              meldung() +
              `<div class="sheet__footer geheim-fuss">${knopf('gWeiter', lage.ziel === 'code_koppeln' ? 'Koppeln' : 'Weiter')}
                ${!vergessen && lage.ziel !== 'passwort_aendern' ? leise('gVergessen', za === 'spendenpin' ? 'PIN vergessen?' : 'Code vergessen?') : ''}
                ${art !== 'passwort' ? leise('gZurueck', 'Zurück') : ''}</div>`;
          } else if (ansicht === 'neu') {
            html =
              kopf(
                schrittText('neu'),
                lage.ziel === 'pin_setzen' ? 'Spenden-PIN festlegen' : lage.ziel === 'code_setzen' ? 'Eigenen Entsperrcode festlegen' : `${R.neu} festlegen`,
                lage.ziel === 'pin_setzen' && !eigenerCode()
                  ? 'Deine Spenden-PIN entsperrt auch die Bildschirmzeit — du kannst später einen eigenen Code wählen.'
                  : 'Zweimal eingeben, damit sich kein Tippfehler einschleicht.'
              ) +
              feld('gNeu', R.neu, { laenge: R.laenge }) +
              feld('gWdh', R.wdh, { laenge: R.laenge }) +
              `<ul class="geheim-pruef" data-geheim-pruef>
                 <li data-p="regel">${esc(R.regel)}</li>
                 <li data-p="gleich">Beide Eingaben stimmen überein</li>
               </ul>` +
              meldung() +
              `<div class="sheet__footer geheim-fuss">${knopf('gSpeichern', 'Speichern')}${leise('gZurueck2', 'Zurück')}</div>`;
          } else if (ansicht === 'uebernehmen') {
            html =
              kopf('', 'Entsperrcode als Spenden-PIN', 'Gib deinen Entsperrcode ein. Er wird deine Spenden-PIN, und beide sind danach gekoppelt. Er braucht 6 bis 16 Buchstaben oder Ziffern.') +
              feld('gUebernehmen', 'Dein Entsperrcode', { laenge: 64 }) +
              meldung() +
              `<div class="sheet__footer geheim-fuss">${knopf('gUebernehmenOk', 'Übernehmen')}${leise('gZurueck', 'Zurück')}</div>`;
          } else if (ansicht === 'fertig') {
            html =
              status(true, 'Gespeichert', lage.erfolg) +
              `<div class="sheet__footer geheim-fuss">${knopf('gFertig', art === 'passwort' ? 'Fertig' : 'Zur Übersicht')}</div>`;
          } else {
            html = '<div class="geheim-laden">…</div>';
          }
          body.innerHTML = html;
          augenBinden(body);

          body.querySelectorAll('[data-geheim-aktion]').forEach((b) =>
            b.addEventListener('click', () => {
              const z = b.dataset.geheimAktion;
              if (z === 'uebernehmen') return zeige('uebernehmen');
              starten(z);
            })
          );
          const weiter = () => {
            melde(body, '');
            if (ansicht === 'bisher') lage.bisher = wert(body, 'gBisher');
            if (ansicht === 'passwort') lage.passwort = wert(body, 'gPasswort');
            lage.code2fa = wert(body, 'g2fa');
            if (ansicht === 'bisher' && !lage.bisher) return melde(body, `Bitte ${R.bisher} eingeben`);
            if (ansicht === 'passwort' && !lage.passwort) return melde(body, 'Bitte dein Passwort eingeben');
            if (lage.zf && (ansicht === 'passwort' || lage.ziel === 'passwort_aendern')) {
              const f = S.totpPruefe(lage.code2fa);
              if (f) return melde(body, f);
            }
            if (lage.ziel === 'code_koppeln') return abschliessen();
            zeige('neu');
          };
          body.querySelector('#gWeiter')?.addEventListener('click', weiter);
          body.querySelectorAll('#gBisher, #gPasswort, #g2fa').forEach((e) => e.addEventListener('keydown', (ev) => ev.key === 'Enter' && weiter()));
          body.querySelector('#gVergessen')?.addEventListener('click', () => starten(za === 'spendenpin' ? 'pin_vergessen' : 'code_vergessen'));
          body.querySelector('#gZurueck')?.addEventListener('click', () => zeige('uebersicht'));
          body.querySelector('#gZurueck2')?.addEventListener('click', () =>
            zeige(schritte().length > 1 ? (/vergessen$/.test(lage.ziel) ? 'passwort' : 'bisher') : art === 'passwort' ? 'bisher' : 'uebersicht')
          );
          body.querySelector('#gSpeichern')?.addEventListener('click', abschliessen);
          body.querySelector('#gUebernehmenOk')?.addEventListener('click', uebernehmen);
          body.querySelector('#gUebernehmen')?.addEventListener('keydown', (ev) => ev.key === 'Enter' && uebernehmen());
          body.querySelector('#gFertig')?.addEventListener('click', () => {
            if (art === 'passwort') {
              toast(lage.erfolg);
              return zu();
            }
            lage.ziel = null;
            zeige('uebersicht');
          });
          // Live abhaken: Regel erfüllt, Wiederholung gleich (Q12: „den PIN wiederholen“).
          const pruef = body.querySelector('[data-geheim-pruef]');
          if (pruef) {
            const neuEl = body.querySelector('#gNeu');
            const wdhEl = body.querySelector('#gWdh');
            const sp = body.querySelector('#gSpeichern');
            const aktual = () => {
              melde(body, '');
              const n = neuEl.value;
              const w = wdhEl.value;
              pruef.querySelector('[data-p="regel"]').classList.toggle('is-ok', Boolean(n) && !R.pruefe(n));
              pruef.querySelector('[data-p="gleich"]').classList.toggle('is-ok', Boolean(n) && R.gleich(n, w));
              sp.disabled = Boolean(S.neuPruefe(za, n, w));
            };
            neuEl.addEventListener('input', aktual);
            wdhEl.addEventListener('input', aktual);
            wdhEl.addEventListener('keydown', (ev) => ev.key === 'Enter' && abschliessen());
            aktual();
          }
          body.querySelector('input')?.focus();
        }

        (async () => {
          try {
            const [p, zf] = await Promise.all([art === 'passwort' ? null : pinStatus(), hat2fa(), bzLaden().catch(() => null)]);
            lage.pin = p;
            lage.zf = zf;
          } catch (e) {
            melde(body, e?.message || 'Laden hat nicht geklappt');
          }
          if (art === 'passwort') starten('passwort_aendern');
          else zeige('uebersicht');
        })();
      },
      { schliessen: true, hoch: true }
    );
  }

  // -------------------------------------------------------------- Zwei-Faktor

  function openZweiFaktor() {
    const lage = { faktoren: [], einrichtung: null, entfernen: null, erfolg: '' };
    let beimZumachen = null;
    return openSheet(
      'Zwei-Faktor-Anmeldung',
      `<div class="sheet__body geheim" data-zwei-faktor><div class="geheim-laden">…</div></div>`,
      (sheet) => {
        const body = sheet.querySelector('[data-zwei-faktor]');
        const aktiv = () => lage.faktoren.filter((f) => f.status === 'verified');

        async function laden() {
          const c = await db();
          const { data, error } = await c.auth.mfa.listFactors();
          if (error) throw new Error(S.mfaFehler(error.message));
          const alle = (data?.all || []).filter((f) => f.factor_type === 'totp');
          for (const f of alle.filter((x) => x.status !== 'verified')) {
            await c.auth.mfa.unenroll({ factorId: f.id }).catch(() => null);
          }
          lage.faktoren = alle.filter((f) => f.status === 'verified');
        }

        async function starten() {
          const c = await db();
          const { data, error } = await c.auth.mfa.enroll({
            factorType: 'totp',
            friendlyName: `${aktiv().length ? 'Ersatz-App' : 'Authenticator-App'} ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
            issuer: 'All Media',
          });
          if (error) return melde(body, S.mfaFehler(error.message));
          lage.einrichtung = { factorId: data.id, qr: data.totp.qr_code, geheim: data.totp.secret, uri: data.totp.uri };
          zeige('verbinden');
        }

        async function abbrechen() {
          if (lage.einrichtung) {
            const c = await db();
            await c.auth.mfa.unenroll({ factorId: lage.einrichtung.factorId }).catch(() => null);
            lage.einrichtung = null;
          }
        }

        async function bestaetigen() {
          const code = S.totpNormal(wert(body, 'zfCode'));
          const f = S.totpPruefe(code);
          if (f) return melde(body, f);
          const c = await db();
          const { error } = await c.auth.mfa.challengeAndVerify({ factorId: lage.einrichtung.factorId, code });
          if (error) {
            body.querySelector('#zfCode').value = '';
            return melde(body, S.mfaFehler(error.message));
          }
          lage.einrichtung = null;
          lage.erfolg = aktiv().length
            ? 'Ersatz-App verbunden. Jede deiner Apps erzeugt jetzt gültige Codes.'
            : 'Zwei-Faktor-Anmeldung ist an. Ab jetzt fragt jede neue Anmeldung nach dem Code.';
          await laden();
          zeige('fertig');
        }

        async function ausschalten() {
          const code = S.totpNormal(wert(body, 'zfAusCode'));
          const f = S.totpPruefe(code);
          if (f) return melde(body, f);
          const c = await db();
          const ziele = lage.entfernen === 'alle' || aktiv().length <= 1 ? aktiv() : [lage.entfernen];
          // Mit dem Code bestätigen (irgendeine der Apps), dann entfernen.
          let ok = false;
          let letzter = null;
          for (const fa of aktiv()) {
            const { error } = await c.auth.mfa.challengeAndVerify({ factorId: fa.id, code });
            if (!error) {
              ok = true;
              break;
            }
            letzter = error.message;
          }
          if (!ok) {
            body.querySelector('#zfAusCode').value = '';
            return melde(body, S.mfaFehler(letzter));
          }
          for (const fa of ziele) {
            const { error } = await c.auth.mfa.unenroll({ factorId: fa.id });
            if (error) return melde(body, S.mfaFehler(error.message));
          }
          await c.auth.refreshSession().catch(() => null);
          lage.erfolg = ziele.length === lage.faktoren.length
            ? 'Zwei-Faktor-Anmeldung ist aus. Dein Konto ist jetzt nur durch dein Passwort geschützt.'
            : `„${ziele[0].friendly_name.replace(/ \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/, '')}“ entfernt.`;
          lage.entfernen = null;
          await laden();
          zeige('fertig');
        }

        function zeige(ansicht) {
          const n = aktiv().length;
          let html = '';
          if (ansicht === 'uebersicht') {
            html =
              status(
                n > 0,
                n ? 'Zwei-Faktor-Anmeldung ist an' : 'Zwei-Faktor-Anmeldung ist aus',
                n
                  ? `Jede neue Anmeldung braucht den Code aus ${n === 1 ? 'deiner Authenticator-App' : `einer deiner ${n} Apps`}.`
                  : 'Schütze dein Konto zusätzlich mit einem Code aus einer Authenticator-App.'
              ) +
              hinweis(S.INFO.zweiFaktor) +
              (n
                ? titel('Verbundene Apps') +
                  `<div class="einst-karte">${aktiv()
                    .map((f) =>
                      zeile(
                        'entf:' + f.id,
                        f.friendly_name.replace(/ \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/, ''),
                        `verbunden ${S.zeitText(f.created_at).replace('gerade aktiv', 'gerade eben')} · antippen zum Entfernen`
                      )
                    )
                    .join('')}</div>`
                : '') +
              titel(n ? 'Verwalten' : 'Einrichten') +
              `<div class="einst-karte">${zeile('einrichten', n ? 'Ersatz-App hinzufügen' : 'Zwei-Faktor einrichten', n ? 'Für den Fall, dass dein Handy verloren geht' : 'Dauert etwa eine Minute')}${
                n ? zeile('aus', 'Zwei-Faktor ausschalten', 'Nur mit einem gültigen Code', true) : ''
              }</div>` +
              (n === 1
                ? hinweis('Tipp: Verbinde eine Ersatz-App (z. B. auf einem Tablet oder in einem Passwortmanager mit Sicherung). Ohne sie und ohne dein Handy kommst du nur noch über die Kontakt-E-Mail aus dem Impressum an dein Konto.')
                : '') +
              meldung();
          } else if (ansicht === 'verbinden') {
            const e = lage.einrichtung;
            html =
              kopf('Schritt 1 von 2', 'Authenticator-App verbinden', 'Scanne den Code mit deiner Authenticator-App oder gib den Schlüssel dort von Hand ein.') +
              `<div class="geheim-qr"><img src="${esc(e.qr)}" alt="QR-Code für deine Authenticator-App" width="190" height="190" data-zf-qr /></div>
               <div class="geheim-schluessel" data-zf-schluessel>${esc(S.schluesselGruppen(e.geheim))}</div>
               <div class="geheim-zeile-knoepfe"><button class="linkbtn" id="zfKopieren">Schlüssel kopieren</button></div>` +
              meldung() +
              `<div class="sheet__footer geheim-fuss">${knopf('zfWeiter', 'Weiter')}${leise('zfAbbrechen', 'Abbrechen')}</div>`;
          } else if (ansicht === 'bestaetigen') {
            html =
              kopf('Schritt 2 von 2', 'Code eingeben', 'Gib den 6-stelligen Code ein, den deine Authenticator-App jetzt zeigt.') +
              feld('zfCode', 'Code', { ziffern: true, offen: true, laenge: 6 }) +
              meldung() +
              `<div class="sheet__footer geheim-fuss">${knopf('zfBestaetigen', 'Bestätigen und einschalten')}${leise('zfZurueck', 'Zurück')}</div>`;
          } else if (ansicht === 'aus') {
            const alle = lage.entfernen === 'alle' || n <= 1;
            html =
              kopf(
                '',
                alle ? 'Zwei-Faktor ausschalten' : 'App entfernen',
                alle
                  ? 'Bestätige mit dem aktuellen Code aus deiner Authenticator-App. Danach reicht zum Anmelden wieder dein Passwort.'
                  : 'Bestätige mit dem aktuellen Code aus einer deiner Authenticator-Apps.'
              ) +
              feld('zfAusCode', 'Code', { ziffern: true, offen: true, laenge: 6 }) +
              meldung() +
              `<div class="sheet__footer geheim-fuss">${knopf('zfAusOk', alle ? 'Ausschalten' : 'Entfernen')}${leise('zfZurueck', 'Zurück')}</div>`;
          } else if (ansicht === 'fertig') {
            html = status(true, 'Erledigt', lage.erfolg) + `<div class="sheet__footer geheim-fuss">${knopf('zfFertig', 'Zur Übersicht')}</div>`;
          }
          body.innerHTML = html;
          body.querySelectorAll('[data-geheim-aktion]').forEach((b) =>
            b.addEventListener('click', () => {
              const a = b.dataset.geheimAktion;
              melde(body, '');
              if (a === 'einrichten') return void starten();
              if (a === 'aus') {
                lage.entfernen = 'alle';
                return zeige('aus');
              }
              if (a.startsWith('entf:')) {
                lage.entfernen = aktiv().find((f) => f.id === a.slice(5)) || 'alle';
                return zeige('aus');
              }
            })
          );
          body.querySelector('#zfKopieren')?.addEventListener('click', async () => {
            try {
              await navigator.clipboard.writeText(lage.einrichtung.geheim);
              melde(body, 'Schlüssel kopiert', true);
            } catch {
              melde(body, 'Kopieren ging nicht — markiere den Schlüssel von Hand.');
            }
          });
          body.querySelector('#zfWeiter')?.addEventListener('click', () => zeige('bestaetigen'));
          body.querySelector('#zfAbbrechen')?.addEventListener('click', async () => {
            await abbrechen();
            zeige('uebersicht');
          });
          body.querySelector('#zfZurueck')?.addEventListener('click', () => zeige(lage.einrichtung ? 'verbinden' : 'uebersicht'));
          body.querySelector('#zfBestaetigen')?.addEventListener('click', bestaetigen);
          body.querySelector('#zfCode')?.addEventListener('keydown', (ev) => ev.key === 'Enter' && bestaetigen());
          body.querySelector('#zfAusOk')?.addEventListener('click', ausschalten);
          body.querySelector('#zfAusCode')?.addEventListener('keydown', (ev) => ev.key === 'Enter' && ausschalten());
          body.querySelector('#zfFertig')?.addEventListener('click', () => zeige('uebersicht'));
          body.querySelector('input')?.focus();
        }

        laden()
          .then(() => zeige('uebersicht'))
          .catch((e) => {
            zeige('uebersicht');
            melde(body, e?.message || 'Laden hat nicht geklappt');
          });
        // Halb eingerichtet geschlossen: nicht liegen lassen.
        beimZumachen = abbrechen;
      },
      { schliessen: true, hoch: true, beimSchliessen: () => void beimZumachen?.() }
    );
  }

  // ------------------------------------------------------------------- Geräte

  function openGeraete() {
    let frage = null;
    return openSheet(
      'Geräteverknüpfung',
      `<div class="sheet__body geheim" data-geraete><div class="geheim-laden">…</div></div>`,
      (sheet) => {
        const body = sheet.querySelector('[data-geraete]');
        let liste = [];

        async function laden() {
          const c = await db();
          const { data, error } = await c.rpc('meine_geraete');
          const a = rpcGrund(null, error);
          if (error) throw new Error(a.fehler);
          liste = (data || []).map((s) => S.geraetZeile(s));
        }

        const zeileHtml = (z) => `
          <div class="item einst-zeile geraet" data-geraet="${esc(z.aktuell ? 'dieses' : z.id)}">
            <span class="item__label">${esc(z.name)}
              <span class="geheim-aktion__hinweis">${esc([z.aktuell ? 'Dieses Gerät' : z.neben, z.seit, z.zweiFaktor ? 'mit Zwei-Faktor' : ''].filter(Boolean).join(' · '))}</span>
            </span>
            ${z.aktuell ? '' : `<button class="linkbtn ${frage === z.id ? 'is-gefahr' : ''}" data-abmelden="${esc(z.id)}">${frage === z.id ? 'Wirklich?' : 'Abmelden'}</button>`}
          </div>`;

        function zeige(fehler = '', erfolg = '') {
          const dieses = liste.find((z) => z.aktuell);
          const andere = liste.filter((z) => !z.aktuell);
          body.innerHTML =
            hinweis(S.INFO.geraete) +
            titel('Dieses Gerät') +
            `<div class="einst-karte">${dieses ? zeileHtml(dieses) : '<div class="geheim-leer">—</div>'}</div>` +
            titel(`Weitere Geräte (${andere.length}${andere.length >= 49 ? '+' : ''})`) +
            `<div class="einst-karte">${andere.length ? andere.map(zeileHtml).join('') : `<div class="geheim-leer" data-geraete-leer>${esc(S.GERAETE_TEXT.leer)}</div>`}</div>` +
            (andere.length > 1
              ? `<div class="geheim-fuss">${knopf('gerAlle', frage === 'alle' ? 'Wirklich alle anderen abmelden?' : S.GERAETE_TEXT.alleAndern)}</div>`
              : '') +
            meldung() +
            titel('Gerät verknüpfen') +
            hinweis(S.GERAETE_TEXT.verknuepfen) +
            (fehler ? `<div class="geheim-fuss">${leise('gerNochmal', 'Erneut versuchen')}</div>` : '');
          if (fehler) melde(body, fehler);
          if (erfolg) melde(body, erfolg, true);
          body.querySelectorAll('[data-abmelden]').forEach((b) =>
            b.addEventListener('click', async () => {
              const id = b.dataset.abmelden;
              if (frage !== id) {
                frage = id;
                return zeige();
              }
              frage = null;
              b.disabled = true;
              const c = await db();
              const { data, error } = await c.rpc('geraet_abmelden', { p_id: id });
              const a = rpcGrund(data, error);
              if (!a.ok) {
                return zeige(
                  a.fehler ||
                    (a.grund === 'nicht_gefunden' ? 'Dieses Gerät ist schon abgemeldet.' : a.grund === 'dieses_geraet' ? 'Dieses Gerät meldest du über „Abmelden“ ab.' : 'Das hat nicht geklappt.')
                );
              }
              await laden().catch(() => null);
              zeige('', S.GERAETE_TEXT.abgemeldet);
            })
          );
          body.querySelector('#gerAlle')?.addEventListener('click', async () => {
            if (frage !== 'alle') {
              frage = 'alle';
              return zeige();
            }
            frage = null;
            const c = await db();
            const { error } = await c.auth.signOut({ scope: 'others' });
            if (error) return zeige(error.message);
            await laden().catch(() => null);
            zeige('', S.GERAETE_TEXT.alleAbgemeldet);
          });
          body.querySelector('#gerNochmal')?.addEventListener('click', () => laden().then(() => zeige()).catch((e) => zeige(e.message)));
        }

        laden()
          .then(() => zeige())
          .catch((e) => zeige(e?.message || 'Laden hat nicht geklappt'));
      },
      { schliessen: true, hoch: true }
    );
  }

  // ------------------------------------------------------------------ Info-i

  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-erklaerung]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const name = b.dataset.erklaerung;
    // Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): „Privates Profil“ (gemeinsam/folgen.js).
    const text = name === 'Kontakte abgleichen' ? S.INFO.kontakteAbgleich : name === 'Bildschirmsperre' ? S.INFO.bildschirmsperre : name === 'Privates Profil' ? window.Folgen?.ERKLAERUNG_PRIVAT || '' : '';
    if (!text) return;
    openSheet(name, `<div class="sheet__body"><p class="sheet__text" data-erklaerung-text>${esc(text)}</p></div>`, null, { schliessen: true });
  }, true);

  // --------------------------------------------------------------------- Tür

  /*
   * Vor dem Laden (bootstrap): braucht die Sitzung den Code, oder wurde das
   * Gerät abgemeldet? Dann die Tür statt einer leeren Seite. Gibt true
   * zurück, wenn die Tür steht — bootstrap() läuft nach dem Code neu.
   */
  async function tuerPruefen() {
    let c;
    try {
      c = await db();
      if (!c) return false;
    } catch {
      return false;
    }
    let lage = 'frei';
    try {
      const { data: stufe } = await c.auth.mfa.getAuthenticatorAssuranceLevel();
      if (stufe && stufe.nextLevel === 'aal2' && stufe.currentLevel !== 'aal2') lage = 'code';
      else {
        const ich = A().nutzer()?.id;
        const { error } = await c.from('profiles').select('id').eq('id', ich).limit(1);
        if (error && /sitzung_beendet/.test(error.message || '')) lage = 'beendet';
        else if (error && /zwei_faktor_noetig/.test(error.message || '')) lage = 'code';
      }
    } catch {
      return false;
    }
    if (lage === 'frei') return false;
    zeigeTuer(lage);
    return true;
  }

  function zeigeTuer(lage) {
    document.body.classList.remove('is-startet');
    document.body.classList.add('ist-abgemeldet');
    const ziel = document.querySelector('#main');
    if (!ziel) return;
    const mail = A().nutzer()?.email || '';
    ziel.innerHTML =
      lage === 'code'
        ? `<div class="startfehler" id="zweiFaktorTuer">
             <div class="startfehler__symbol">${ICONS.shield || ICONS.lock}</div>
             <div class="startfehler__titel">Zwei-Faktor-Anmeldung</div>
             <div class="startfehler__text">Gib den 6-stelligen Code aus deiner Authenticator-App ein${mail ? ` (Konto ${esc(mail)})` : ''}.</div>
             <input class="freigabe__feld" id="zfTuerCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="Code aus deiner Authenticator-App" />
             <div class="startfehler__grund is-fehler" id="zfTuerMeldung" aria-live="polite"></div>
             <button class="btn btn--primary" id="zfTuerOk">Bestätigen</button>
             <div class="startfehler__text geheim-klein">Kein Zugriff auf deine Authenticator-App? Nutze eine verbundene Ersatz-App. Sonst melde dich ab und schreib an die Kontakt-E-Mail aus dem Impressum.</div>
             <button class="linkbtn" id="zfTuerAbmelden">Abmelden</button>
           </div>`
        : `<div class="startfehler" id="sitzungBeendet">
             <div class="startfehler__symbol">${ICONS.lock}</div>
             <div class="startfehler__titel">Abgemeldet</div>
             <div class="startfehler__text">Dieses Gerät wurde von einem anderen Gerät aus abgemeldet. Melde dich neu an, um weiterzumachen.</div>
             <button class="btn btn--primary" id="zfTuerAbmelden">Zur Anmeldung</button>
           </div>`;
    const abmelden = async () => {
      await A().abmelden().catch(() => null);
      window.KryptoWeb?.vergessen();
      bootstrap();
    };
    document.querySelector('#zfTuerAbmelden')?.addEventListener('click', abmelden);
    const ok = async () => {
      const code = document.querySelector('#zfTuerCode').value;
      const knopfEl = document.querySelector('#zfTuerOk');
      knopfEl.disabled = true;
      const a = await A().zweiterFaktor(code);
      knopfEl.disabled = false;
      if (!a.ok) {
        document.querySelector('#zfTuerCode').value = '';
        document.querySelector('#zfTuerMeldung').textContent = a.fehler || 'Der Code stimmt nicht.';
        return;
      }
      bootstrap();
    };
    document.querySelector('#zfTuerOk')?.addEventListener('click', ok);
    document.querySelector('#zfTuerCode')?.addEventListener('keydown', (e) => e.key === 'Enter' && ok());
    document.querySelector('#zfTuerCode')?.focus();
  }

  /*
   * Kommt die Seite nach einer Weile zurück (anderer Tab), einmal nachsehen:
   * auf einem anderen Gerät abgemeldet oder Zwei-Faktor eingeschaltet?
   */
  let zuletzt = 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !A()?.angemeldet?.()) return;
    if (Date.now() - zuletzt < 30_000) return;
    zuletzt = Date.now();
    if (document.querySelector('#zweiFaktorTuer, #sitzungBeendet')) return;
    await tuerPruefen();
  });

  window.SicherheitWeb = { openSicherheitscode, openZweiFaktor, openGeraete, tuerPruefen };
})();
