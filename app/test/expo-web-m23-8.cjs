/** M23-8: Chatlisten-Nachweis gegen lokale Supabase mit dem eigenen Kontenpaar. */
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { createClient } = require('@supabase/supabase-js');
const A = require('./expo-web-adapter.cjs');
const { SUPABASE, KONTO, id, text, sql, pruefe, warteAuf } = A;

async function bestand() {
  assert.match(SUPABASE, /^http:\/\/(127\.0\.0\.1|localhost):/);
  const admin = createClient(SUPABASE, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const pruef = KONTO.pruef.id;
  const partner = KONTO.partner.id;
  const sendungen = Array.from({ length: 5 }, () => randomUUID());
  const instantIds = [randomUUID(), randomUUID(), randomUUID()];
  const separator = randomUUID();
  const chatNeu = randomUUID();
  const los = 'm238-' + separator.slice(0, 8);
  const { data: neben, error: nebenFehler } = await admin.auth.admin.createUser({
    email: los + '@example.invalid', email_confirm: true, user_metadata: { name: 'Instant ohne Chat' },
  });
  if (nebenFehler) throw nebenFehler;
  const ohneChat = neben.user.id;
  const pfade = [partner, ohneChat, partner].map((i, index) => `instants/${i}/${los}-${index}.jpg`);
  const fotoPfad = `insights/${los}.jpg`;
  const videoPfad = `insights/${los}.mp4`;
  let chat = chatNeu;
  let kontaktNeu = false;
  let engerFreundNeu = false;
  const aufraeumen = async () => {
    await sql(`
      delete from public.instants where id in ('${instantIds.join("','")}');
      delete from public.insights where id in ('${sendungen.join("','")}');
      delete from public.chats where id = '${chatNeu}';
      ${engerFreundNeu ? `delete from public.enge_freunde where user_id='${pruef}' and freund_id='${partner}';` : ''}
      ${kontaktNeu ? `delete from public.contacts where user_id='${partner}' and contact_id='${pruef}';` : ''}
      select 1;
    `);
    const { error: medienFehler } = await admin.storage.from('media').remove([...pfade, fotoPfad, videoPfad]);
    const { error: kontoFehler } = await admin.auth.admin.deleteUser(ohneChat);
    if (medienFehler || kontoFehler) throw medienFehler || kontoFehler;
  };

  try {
    const [stand] = await sql(`select public.zweierchat('${pruef}','${partner}','messenger') as chat,
      exists(select 1 from public.contacts where user_id='${partner}' and contact_id='${pruef}') as kontakt,
      exists(select 1 from public.enge_freunde where user_id='${pruef}' and freund_id='${partner}') as enger_freund`);
    chat = stand.chat ?? chatNeu;
    kontaktNeu = !stand.kontakt;
    engerFreundNeu = !stand.enger_freund;
    const bild = await readFile(join(__dirname, 'ergebnisse-paket9/medien/instant.jpg'));
    const video = await readFile(join(__dirname, 'ergebnisse-paket9/medien/kurz.mp4'));
    for (const pfad of [...pfade, fotoPfad, videoPfad]) {
      const { error } = await admin.storage.from('media').upload(pfad, pfad === videoPfad ? video : bild, {
        contentType: pfad === videoPfad ? 'video/mp4' : 'image/jpeg',
      });
      if (error) throw error;
    }
    await sql(`
      update public.profiles set name='Instant ohne Chat', handle='@${los}' where id='${ohneChat}';
      insert into public.konto_alter(user_id, geburtsdatum, land, status)
        values ('${ohneChat}', '1990-01-01', 'DE', 'frei')
        on conflict (user_id) do update set geburtsdatum=excluded.geburtsdatum, status=excluded.status;
      insert into public.contacts(user_id,contact_id,status) values
        ('${partner}','${pruef}','friend'), ('${ohneChat}','${pruef}','friend')
        on conflict (user_id,contact_id) do nothing;
      ${stand.chat ? '' : `
        insert into public.chats(id, name, created_by, bereich) values ('${chat}','M23-8','${partner}','messenger');
        insert into public.chat_members(chat_id,user_id) values ('${chat}','${pruef}'), ('${chat}','${partner}');
      `}
      insert into public.insights(id, sender_id, media_url, media_type, einmal, created_at, ablauf_at, filter) values
        ('${sendungen[0]}','${partner}',public.medien_adresse('${fotoPfad}'),'image',true,now()-interval '2 minutes',now()+interval '1 hour',null),
        ('${sendungen[1]}','${partner}',public.medien_adresse('${videoPfad}'),'video',false,now()-interval '1 minute',now()+interval '1 hour','warm'),
        ('${sendungen[2]}','${pruef}',public.medien_adresse('${fotoPfad}'),'image',true,now()-interval '3 minutes',now()+interval '1 hour',null),
        ('${sendungen[3]}','${partner}',public.medien_adresse('${videoPfad}'),'video',true,now()-interval '4 minutes',now()-interval '1 second',null),
        ('${sendungen[4]}','${partner}',public.medien_adresse('${fotoPfad}'),'image',false,now()-interval '5 minutes',now()+interval '1 hour','warm');
      insert into public.insight_recipients(insight_id,user_id,gesehen_at) values
        ('${sendungen[0]}','${pruef}',null), ('${sendungen[1]}','${pruef}',null),
        ('${sendungen[2]}','${partner}',now()), ('${sendungen[3]}','${pruef}',null), ('${sendungen[4]}','${pruef}',now());
      insert into public.instants(id,absender,bild_pfad,text,created_at) values
        ('${instantIds[0]}','${partner}','${pfade[0]}','Instant im Chat',now()-interval '1 minute'),
        ('${instantIds[1]}','${ohneChat}','${pfade[1]}','Instant ohne Chat',now()),
        ('${instantIds[2]}','${partner}','${pfade[2]}','Zweites Instant im Chat',now());
      insert into public.instant_empfaenger(instant_id,empfaenger) values
        ('${instantIds[0]}','${pruef}'), ('${instantIds[1]}','${pruef}'), ('${instantIds[2]}','${pruef}');
      select 1;
    `);
    if (engerFreundNeu) {
      const client = createClient(SUPABASE, process.env.SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error: anmeldung } = await client.auth.signInWithPassword({
        email: KONTO.pruef.email, password: KONTO.pruef.passwort,
      });
      if (anmeldung) throw anmeldung;
      const { error } = await client.from('enge_freunde').insert({ user_id: pruef, freund_id: partner });
      if (error) throw error;
    }
    return { chat, ohneChat, sendungen, instantIds, aufraeumen };
  } catch (e) {
    await aufraeumen();
    throw e;
  }
}

async function chatliste(groesse) {
  const b = await bestand();
  try {
    const ctx = await A.fenster(groesse);
    const seite = await ctx.newPage();
    await A.anmelden(seite);
    await A.bereich(seite, 'messenger', 'chats');
    const filter = id(seite, 'instants-filter');
    const insight = id(seite, 'insight-' + b.chat);
    await text(seite, '3 ungeöffnete Instants').waitFor();
    pruefe('8.3 Ohne Filter lädt der Zähler kein Postfach', !ctx.protokoll.anfragen.some(r => r.url.includes('/rpc/instant_postfach')));
    const postfachRoute = '**/rest/v1/rpc/instant_postfach';
    await ctx.route(postfachRoute, route => route.fulfill({ status: 503, json: { message: 'Test: Postfach derzeit nicht erreichbar' } }));
    // Seit OF Allein 21 steht der Filter schon vor Chats und Storys da und rutscht mit ihnen nach unten: erst laden lassen.
    await insight.waitFor();
    await filter.click();
    await text(seite, 'Instants konnten nicht geladen werden').waitFor();
    pruefe('8.4 Abruffehler bleibt sichtbar und zeigt keinen leeren Bestand', /3 ungeöffnete Instants/.test(await filter.innerText()));
    await filter.click();
    await ctx.unroute(postfachRoute);
    await insight.waitFor();
    pruefe('8.1 Zwei neue Insights, der nächste ist ein Foto', /Foto-Insight.*2 neu/.test(await insight.getAttribute('aria-label')));
    pruefe('8.1 Optischer Marker und eigene Druckfläche', await insight.getByText('2 neu').isVisible());
    await A.bilder('m23-8-normal-' + groesse);
    let fehlenderVermerk = false;
    await ctx.route('**/rest/v1/insight_recipients?*', (route) => {
      if (route.request().method() !== 'PATCH' || fehlenderVermerk) return route.continue();
      fehlenderVermerk = true;
      return route.fulfill({ status: 503, json: { message: 'Test: erster Schreibversuch fehlgeschlagen' } });
    });
    await insight.click();
    await id(seite, 'insight-betrachter').waitFor();
    pruefe('8.2 Insight-Knopf öffnet den Betrachter direkt', !(await id(seite, 'chat-eingabe').isVisible()));
    await seite.goBack();
    await insight.getByText('Neu', { exact: true }).waitFor();
    pruefe('8.2 Browser-Zurück verbraucht das Foto, das neue Video ist lila', /Video-Insight.*Neu/.test(await insight.getAttribute('aria-label'))
      && await insight.locator('div').evaluateAll(nodes => nodes.some(n => getComputedStyle(n).backgroundColor === 'rgb(113, 66, 184)')));
    await A.bilder('m23-8-video-neu-' + groesse);
    await insight.click();
    const video = id(seite, 'insight-video');
    await video.waitFor();
    pruefe('8.2 Zweites Insight spielt als Video', await warteAuf(() =>
      video.locator('video').evaluate(n => n.readyState >= 2 && n.currentTime > 0).catch(() => false)));
    pruefe('8.2 Farbfilter liegt über dem Video', await video.getByTestId('kamera-filter-ueberlagerung')
      .locator('div').evaluateAll(nodes => nodes.some(n => getComputedStyle(n).backgroundColor !== 'rgba(0, 0, 0, 0)' && Number(getComputedStyle(n).opacity) > 0)));
    await seite.keyboard.press('Escape');
    pruefe('8.1 Nach dem Öffnen wechselt das Kästchen auf Geöffnet', await warteAuf(() =>
      insight.getByText('Geöffnet').isVisible()));
    const erfolgreich = await warteAuf(async () => {
      const [stand] = await sql(`select count(*) as n from public.insight_recipients
        where insight_id in ('${b.sendungen[0]}','${b.sendungen[1]}') and gesehen_at is not null`);
      return Number(stand.n) === 2;
    });
    pruefe('8.2 Beide Insights dauerhaft als geöffnet gespeichert, auch nach einem Schreibfehler', fehlenderVermerk && erfolgreich);
    await insight.click();
    await text(seite, 'Mehrfach ansehbar', false).waitFor();
    pruefe('8.2 Älteres mehrfach ansehbares Foto bleibt erreichbar', !(await video.isVisible()));
    await id(seite, 'insight-weiter').click();
    await video.waitFor();
    pruefe('8.2 Beim Weiterblättern erscheint auch das erneut abspielbare Video', await text(seite, 'Mehrfach ansehbar', false).isVisible());
    await id(seite, 'insight-schliessen').click();
    await id(seite, 'suche-feld').fill('Ein Suchtext ohne Absender');
    await filter.click();
    await id(seite, 'instant-zeile-' + b.ohneChat).waitFor();
    pruefe('8.4 Filter zeigt genau zwei Absender', await A.idBeginn(seite, 'instant-zeile-').count() === 2 && !(await id(seite, 'chat-' + b.chat).count()));
    await A.bilder('m23-8-filter-' + groesse);
    await filter.click();
    pruefe('8.4 Zurück erhält die bisherige Chat-Suche', await id(seite, 'suche-feld').inputValue() === 'Ein Suchtext ohne Absender');
    await id(seite, 'suche-feld').fill('');
    pruefe('8.4 Erneutes Antippen zeigt wieder die Chatliste', await id(seite, 'chat-' + b.chat).isVisible());
    await filter.click();
    await id(seite, 'instant-zeile-' + KONTO.partner.id).click();
    await text(seite, 'Instant im Chat').waitFor();
    await id(seite, 'instant-bild-schliessen').click();
    await id(seite, 'instant-zeile-' + b.ohneChat).waitFor();
    await text(seite, '2 ungeöffnete Instants').waitFor();
    pruefe('8.4 Absender bleibt bis zu seinem letzten ungeöffneten Instant im Filter',
      await id(seite, 'instant-zeile-' + KONTO.partner.id).isVisible());
    await id(seite, 'instant-zeile-' + KONTO.partner.id).click();
    await text(seite, 'Zweites Instant im Chat').waitFor();
    await id(seite, 'instant-bild-schliessen').click();
    await text(seite, '1 ungeöffnetes Instant').waitFor();
    pruefe('8.3 Singular beim letzten ungeöffneten Instant', /1 ungeöffnetes Instant/.test(await filter.innerText()));
    await id(seite, 'instant-zeile-' + b.ohneChat).click();
    await id(seite, 'instant-bild-schliessen').waitFor();
    await text(seite, 'Instant ohne Chat').last().waitFor();
    await id(seite, 'instant-bild-schliessen').click();
    await text(seite, '0 ungeöffnete Instants').waitFor();
    pruefe('8.5 Null schaltet den Filter aus und lässt den Tab unverändert', await id(seite, 'chat-' + b.chat).isVisible());
    pruefe('8.5 Bei null ist der Filter deaktiviert', await filter.isDisabled());
    await id(seite, 'instants-postfach').click();
    await text(seite, 'Instant aufnehmen').waitFor();
    await warteAuf(() => text(seite, 'Enge Freunde bearbeiten · 1').isVisible());
    pruefe('8.6 Aufnehmen und Enge Freunde bleiben erreichbar', await text(seite, 'Enge Freunde bearbeiten · 1').isVisible()
      && await text(seite, 'Instant aufnehmen').locator('..').isEnabled());
    await id(seite, 'blatt-zurueck').click();
    const gegenkonto = await A.fenster(groesse);
    const andereSeite = await gegenkonto.newPage();
    await A.anmelden(andereSeite, KONTO.partner);
    await A.bereich(andereSeite, 'messenger', 'chats');
    const gesendet = id(andereSeite, 'insight-' + b.chat);
    await gesendet.getByText('Gesendet').waitFor();
    pruefe('8.2 Selbst verschicktes Insight ist gekennzeichnet', await gesendet.getAttribute('role') !== 'button');
    await gegenkonto.close();

    await sql(`update public.insights set created_at=now() where id='${b.sendungen[2]}'; select 1`);
    await seite.reload();
    await insight.getByText('Gesendet').waitFor();
    await insight.click();
    await text(seite, 'Mehrfach ansehbar', false).waitFor();
    pruefe('8.2 Ältere Mehrfachansichten bleiben nach dem Versand erreichbar', !(await video.isVisible()));
    await id(seite, 'insight-weiter').click();
    await video.waitFor();
    await id(seite, 'insight-schliessen').click();
    await sql(`update public.insights set ablauf_at=now()-interval '1 second' where id in ('${b.sendungen[1]}','${b.sendungen[4]}');
      update public.insights set created_at=now() where id='${b.sendungen[3]}'; select 1`);
    await seite.reload();
    await insight.getByText('Abgelaufen').waitFor();
    pruefe('8.2 Abgelaufen ist gekennzeichnet und öffnet keinen Betrachter', await insight.getAttribute('role') !== 'button');
    return ctx;
  } finally { await b.aufraeumen(); }
}

if (require.main === module) void A.laufen({ chatliste });
module.exports = { bestand };
