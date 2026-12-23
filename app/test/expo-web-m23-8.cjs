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
  const sendungen = Array.from({ length: 4 }, () => randomUUID());
  const instantIds = [randomUUID(), randomUUID()];
  const separator = randomUUID();
  const chatNeu = randomUUID();
  const los = 'm238-' + separator.slice(0, 8);
  const { data: neben, error: nebenFehler } = await admin.auth.admin.createUser({
    email: los + '@example.invalid', email_confirm: true, user_metadata: { name: 'Instant ohne Chat' },
  });
  if (nebenFehler) throw nebenFehler;
  const ohneChat = neben.user.id;
  const pfade = [partner, ohneChat].map(i => `instants/${i}/${los}.jpg`);
  const fotoPfad = `insights/${los}.jpg`;
  const videoPfad = `insights/${los}.mp4`;
  let chat = chatNeu;
  let kontaktNeu = false;
  const aufraeumen = async () => {
    await sql(`
      delete from public.instants where id in ('${instantIds.join("','")}');
      delete from public.insights where id in ('${sendungen.join("','")}');
      delete from public.chats where id = '${chatNeu}';
      ${kontaktNeu ? `delete from public.contacts where user_id='${partner}' and contact_id='${pruef}';` : ''}
      select 1;
    `);
    const { error: medienFehler } = await admin.storage.from('media').remove([...pfade, fotoPfad, videoPfad]);
    const { error: kontoFehler } = await admin.auth.admin.deleteUser(ohneChat);
    if (medienFehler || kontoFehler) throw medienFehler || kontoFehler;
  };

  try {
    const [stand] = await sql(`select public.zweierchat('${pruef}','${partner}','messenger') as chat,
      exists(select 1 from public.contacts where user_id='${partner}' and contact_id='${pruef}') as kontakt`);
    chat = stand.chat ?? chatNeu;
    kontaktNeu = !stand.kontakt;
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
      insert into public.insights(id, sender_id, media_url, media_type, einmal, created_at, ablauf_at) values
        ('${sendungen[0]}','${partner}',public.medien_adresse('${fotoPfad}'),'image',true,now()-interval '2 minutes',now()+interval '1 hour'),
        ('${sendungen[1]}','${partner}',public.medien_adresse('${videoPfad}'),'video',true,now()-interval '1 minute',now()+interval '1 hour'),
        ('${sendungen[2]}','${pruef}',public.medien_adresse('${fotoPfad}'),'image',true,now()-interval '3 minutes',now()+interval '1 hour'),
        ('${sendungen[3]}','${partner}',public.medien_adresse('${videoPfad}'),'video',true,now()-interval '4 minutes',now()-interval '1 second');
      insert into public.insight_recipients(insight_id,user_id,gesehen_at) values
        ('${sendungen[0]}','${pruef}',null), ('${sendungen[1]}','${pruef}',null),
        ('${sendungen[2]}','${partner}',now()), ('${sendungen[3]}','${pruef}',null);
      insert into public.instants(id,absender,bild_pfad,text) values
        ('${instantIds[0]}','${partner}','${pfade[0]}','Instant im Chat'),
        ('${instantIds[1]}','${ohneChat}','${pfade[1]}','Instant ohne Chat');
      insert into public.instant_empfaenger(instant_id,empfaenger) values
        ('${instantIds[0]}','${pruef}'), ('${instantIds[1]}','${pruef}');
      select 1;
    `);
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
    await text(seite, '2 ungeöffnete Instants').waitFor();
    await insight.waitFor();
    pruefe('8.1 Zwei neue Insights, der nächste ist ein Foto', /Foto-Insight.*2 neu/.test(await insight.getAttribute('aria-label')));
    pruefe('8.1 Optischer Marker und eigene Druckfläche', await insight.getByText('2 neu').isVisible());
    await A.bilder('m23-8-normal-' + groesse);
    await insight.click();
    await id(seite, 'insight-betrachter').waitFor();
    pruefe('8.2 Insight-Knopf öffnet den Betrachter direkt', !(await id(seite, 'chat-eingabe').isVisible()));
    await id(seite, 'insight-weiter').click();
    pruefe('8.2 Zweites Insight spielt als Video', await warteAuf(() => seite.locator('video').filter({ visible: true }).count()));
    await id(seite, 'insight-schliessen').click();
    pruefe('8.1 Nach dem Öffnen wechselt das Kästchen auf Geöffnet', await warteAuf(() =>
      insight.getByText('Geöffnet').isVisible()));
    const gelesen = await sql(`select count(*) as n from public.insight_recipients where insight_id in ('${b.sendungen[0]}','${b.sendungen[1]}') and gesehen_at is not null`);
    pruefe('8.2 Beide Insights dauerhaft als geöffnet gespeichert', Number(gelesen[0].n) === 2);
    await filter.click();
    await id(seite, 'instant-zeile-' + b.ohneChat).waitFor();
    pruefe('8.4 Filter zeigt genau zwei Absender', await A.idBeginn(seite, 'instant-zeile-').count() === 2 && !(await id(seite, 'chat-' + b.chat).count()));
    await A.bilder('m23-8-filter-' + groesse);
    await filter.click();
    pruefe('8.4 Erneutes Antippen zeigt wieder die Chatliste', await id(seite, 'chat-' + b.chat).isVisible());
    await filter.click();
    await id(seite, 'instant-zeile-' + KONTO.partner.id).click();
    await text(seite, 'Instant im Chat').waitFor();
    await id(seite, 'instant-bild-schliessen').click();
    await id(seite, 'instant-zeile-' + b.ohneChat).waitFor();
    pruefe('8.3 Singular nach dem ersten Öffnen', /1 ungeöffnetes Instant/.test(await filter.innerText()));
    await id(seite, 'instant-zeile-' + b.ohneChat).click();
    await id(seite, 'instant-bild-schliessen').waitFor();
    await text(seite, 'Instant ohne Chat').last().waitFor();
    await id(seite, 'instant-bild-schliessen').click();
    await text(seite, '0 ungeöffnete Instants').waitFor();
    pruefe('8.5 Null schaltet den Filter aus und lässt den Tab unverändert', await id(seite, 'chat-' + b.chat).isVisible());
    pruefe('8.5 Bei null ist der Filter deaktiviert', await filter.isDisabled());
    await id(seite, 'instants-postfach').click();
    await text(seite, 'Instant aufnehmen').waitFor();
    pruefe('8.6 Aufnehmen und Enge Freunde bleiben erreichbar', await text(seite, 'Enge Freunde bearbeiten', false).isVisible());
    await id(seite, 'blatt-zurueck').click();
    const gegenkonto = await A.fenster(groesse);
    const andereSeite = await gegenkonto.newPage();
    await A.anmelden(andereSeite, KONTO.partner);
    await A.bereich(andereSeite, 'messenger', 'chats');
    const gesendet = id(andereSeite, 'insight-' + b.chat);
    await gesendet.getByText('Gesendet').waitFor();
    pruefe('8.2 Selbst verschicktes Insight ist gekennzeichnet', await gesendet.getAttribute('role') !== 'button');
    await gegenkonto.close();
    await sql(`update public.insights set created_at=now() where id='${b.sendungen[3]}'; select 1`);
    await seite.reload();
    await insight.getByText('Abgelaufen').waitFor();
    pruefe('8.2 Abgelaufen ist gekennzeichnet und öffnet keinen Betrachter', await insight.getAttribute('role') !== 'button');
    return ctx;
  } finally { await b.aufraeumen(); }
}

if (require.main === module) void A.laufen({ chatliste });
module.exports = { bestand };
