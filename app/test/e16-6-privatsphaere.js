const { pruefAnmelden } = require('./_anmelden'); // captcha-feste Anmeldung (C8)
const KONTENPOOL = require('./_kontenpool').konten(); // Schema 138: Konten des Prüfplatzes
/**
 * Einstellungsfeedback 11.26, Kasten 6 (E16-6) — Privatsphäre wirkt, mit zwei Konten.
 *
 *   A = Partnerkonto des Prüfplatzes (stellt ein), B = Prüfkonto (schaut zu).
 *
 *   6.10 Getrennte Listen: „Niemand bis auf“ und „Alle bis auf“ behalten ihre
 *        Personen beim Umschalten; nichts öffnet sich unbemerkt (Schema 148).
 *   6.2  Profilbild/Info je Bereich: profil_texte() gibt Info und Bild-Freigabe
 *        nur nach der Einstellung heraus (Schema 148/150); about/bio direkt
 *        lesen ist nach Schema 151 gesperrt.
 *   6.3  „Hinzufügen in Gruppen“ je Bereich: Messenger- und Community-Gruppe
 *        folgen getrennten Werten (Schema 148).
 *   6.4  Blockieren je Bereich: eine Videos-Sperre lässt den Messenger offen,
 *        eine Messenger-Sperre schließt ihn (Schema 149).
 *   6.7  Privates Profil: Folgen wird zur Anfrage, Beiträge bleiben verborgen,
 *        bis A annimmt (Schema 150).
 *
 * Alles, was der Lauf setzt, wird im finally zurückgedreht und gegengeprüft.
 * Braucht SUPABASE_TOKEN (Testpaar-Chat und Mitteilungen aufräumen).
 * E16_VOR_151=1: Prüfung „about/bio direkt gesperrt“ überspringen (vor Auslieferung).
 */

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { nurTestkonto } = require('./_nur_testkonten');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');
const Testpaar = require('./_testpaar');
const { aufraeumen } = require('./_aufraeumen');

const UMGEBUNG = fs.existsSync(path.join(__dirname, '..', '.env.local'))
  ? fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8')
  : '';
const wert = (name) => (UMGEBUNG.match(new RegExp('^' + name + '=(.*)$', 'm')) || [])[1] || '';
const URL = process.env.SUPABASE_URL || wert('EXPO_PUBLIC_SUPABASE_URL');
const KEY = process.env.SUPABASE_ANON_KEY || wert('EXPO_PUBLIC_SUPABASE_ANON_KEY');

const A_ZUGANG = { email: nurTestkonto(KONTENPOOL.partner), passwort: TESTKONTO_PASS, rufname: 'A (Partner)' };
const B_ZUGANG = {
  email: nurTestkonto(process.env.AM_TEST_MAIL || KONTENPOOL.pruef),
  passwort: process.env.AM_TEST_PASS || PRUEFKONTO_PASS,
  rufname: 'B (Prüfkonto)',
};

let fehler = 0;
let pruefungen = 0;
let uebersprungen = 0;
const pruefe = (name, wahr, zusatz = '') => {
  pruefungen++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : ''));
};
const mitFrist = (versprechen, was, ms = 20000) =>
  Promise.race([
    versprechen,
    new Promise((_, nein) => setTimeout(() => nein(new Error(`Zeitgrenze: ${was}`)), ms)),
  ]);

async function anmelden(zugang) {
  const client = createClient(URL, KEY, { auth: { persistSession: false } });
  const { data, error } = await pruefAnmelden(client, { email: zugang.email, password: zugang.passwort });
  if (error) throw new Error(`${zugang.email}: ${error.message}`);
  return { client, id: data.user.id, rufname: zugang.rufname };
}

const BEREICHE = ['info_profil', 'info_messenger', 'profilbild_messenger', 'profilbild_profil'];
const SCHLUESSEL = ['gruppenHinzufuegen', 'gruppenHinzufuegenCommunity'];

(async () => {
  if (!URL || !KEY) {
    console.error('FEHLER  SUPABASE_URL/SUPABASE_ANON_KEY fehlen.');
    process.exit(1);
  }
  if (!process.env.SUPABASE_TOKEN) {
    console.error('FEHLER  SUPABASE_TOKEN fehlt (Testpaar-Chat, Mitteilungen aufräumen).');
    process.exit(1);
  }

  const a = await mitFrist(anmelden(A_ZUGANG), 'Anmeldung A');
  const b = await mitFrist(anmelden(B_ZUGANG), 'Anmeldung B');

  // --- Stand vorher -------------------------------------------------------
  const vorher = {};
  vorher.stufen = (await a.client.from('visibility_settings').select('bereich, stufe').eq('user_id', a.id).in('bereich', BEREICHE)).data || [];
  vorher.ausnahmen = (await a.client.from('visibility_exceptions').select('bereich, liste, target_id').eq('user_id', a.id).in('bereich', BEREICHE)).data || [];
  vorher.einst = (await a.client.from('user_settings').select('schluessel, wert').eq('user_id', a.id).in('schluessel', SCHLUESSEL)).data || [];
  vorher.blocks = (await a.client.from('blocks').select('blocked_user_id, bereich').eq('user_id', a.id).eq('blocked_user_id', b.id)).data || [];
  vorher.privat = Boolean((await a.client.from('profiles').select('privat').eq('id', a.id).single()).data?.privat);
  vorher.folgt = ((await b.client.from('follows').select('followee_id').eq('follower_id', b.id).eq('followee_id', a.id)).data || []).length > 0;
  const eigeneTexte = (await a.client.rpc('profil_texte', { p_ids: [a.id] })).data?.[0] || {};
  vorher.bio = eigeneTexte.bio ?? '';
  vorher.about = eigeneTexte.about ?? '';
  const chatsWeg = [];

  // --- Werkzeuge ----------------------------------------------------------
  const stufe = async (bereich, s) => {
    const { error } = await a.client.from('visibility_settings')
      .upsert({ user_id: a.id, bereich, stufe: s }, { onConflict: 'user_id,bereich' });
    if (error) throw error;
  };
  const inListe = async (bereich, liste, rein) => {
    if (rein) {
      const { error } = await a.client.from('visibility_exceptions')
        .upsert({ user_id: a.id, bereich, liste, target_id: b.id }, { onConflict: 'user_id,bereich,liste,target_id' });
      if (error) throw error;
    } else {
      await a.client.from('visibility_exceptions').delete()
        .eq('user_id', a.id).eq('bereich', bereich).eq('liste', liste).eq('target_id', b.id);
    }
  };
  const texteFuerB = async () => {
    const { data, error } = await b.client.rpc('profil_texte', { p_ids: [a.id] });
    if (error) throw error;
    return data?.[0] || {};
  };
  const einstellung = async (schluessel, w) => {
    const { error } = await a.client.from('user_settings')
      .upsert({ user_id: a.id, schluessel, wert: w }, { onConflict: 'user_id,schluessel' });
    if (error) throw error;
  };
  const gruppeMitA = async (bereich) => {
    const { data: chat, error } = await b.client.from('chats')
      .insert({ name: 'Prüflauf E16-6', is_group: true, bereich, created_by: b.id })
      .select('id').single();
    if (error) throw error;
    chatsWeg.push(chat.id);
    await b.client.from('chat_members').insert({ chat_id: chat.id, user_id: b.id });
    const { error: dazu } = await b.client.from('chat_members').insert({ chat_id: chat.id, user_id: a.id });
    return !dazu;
  };
  const blockSetzen = async (bereiche) => {
    await a.client.from('blocks').delete().eq('user_id', a.id).eq('blocked_user_id', b.id);
    if (bereiche.length) {
      const { error } = await a.client.from('blocks')
        .insert(bereiche.map((bereich) => ({ user_id: a.id, blocked_user_id: b.id, bereich })));
      if (error) throw error;
    }
  };
  // Demo-Beiträge sind für Fremde ohnehin unsichtbar — darum ein eigener.
  let pruefBeitrag = null;
  const beitraegeVonA = async () =>
    ((await b.client.from('posts').select('id').eq('user_id', a.id).eq('id', pruefBeitrag).limit(1)).data || []).length;

  try {
    // Ohne Bio lässt sich „sieht die Info“ nicht unterscheiden.
    if (!vorher.bio) {
      const { error } = await a.client.from('profiles').update({ bio: 'Prüflauf E16-6 Profiltext' }).eq('id', a.id);
      if (error) throw error;
    }
    const { error: aboutFehler } = await a.client.from('profiles').update({ about: 'Prüflauf E16-6 Info' }).eq('id', a.id);
    if (aboutFehler) throw aboutFehler;
    for (const bereich of BEREICHE) await stufe(bereich, 'alle');
    await a.client.from('visibility_exceptions').delete().eq('user_id', a.id).in('bereich', BEREICHE).eq('target_id', b.id);

    // --- 6.10 Getrennte Listen -------------------------------------------
    console.log('\n6.10 Getrennte Listen („Niemand bis auf“ / „Alle bis auf“)');
    await stufe('info_profil', 'niemand_bis_auf');
    pruefe('„Niemand bis auf“ ohne Eintrag: B sieht die Info nicht', !(await texteFuerB()).bio);
    await inListe('info_profil', 'erlaubt', true);
    pruefe('B in „erlaubt“: B sieht die Info', !!(await texteFuerB()).bio);
    await stufe('info_profil', 'alle_bis_auf');
    pruefe('Wechsel auf „Alle bis auf“ mit leerer Sperrliste: B sieht die Info', !!(await texteFuerB()).bio);
    await inListe('info_profil', 'gesperrt', true);
    pruefe('B in „gesperrt“: B sieht die Info nicht', !(await texteFuerB()).bio);
    await stufe('info_profil', 'niemand_bis_auf');
    pruefe('Zurück auf „Niemand bis auf“: Liste „erlaubt“ blieb erhalten, B sieht die Info', !!(await texteFuerB()).bio);
    const { data: listen } = await a.client.from('visibility_exceptions').select('liste')
      .eq('user_id', a.id).eq('bereich', 'info_profil').eq('target_id', b.id);
    pruefe('Beide Listen stehen getrennt in der Datenbank', (listen || []).map((z) => z.liste).sort().join(',') === 'erlaubt,gesperrt',
      (listen || []).map((z) => z.liste).join(','));
    await stufe('info_profil', 'niemand');
    pruefe('„Niemand“: B sieht die Info nicht, trotz „erlaubt“-Eintrag', !(await texteFuerB()).bio);
    await stufe('info_profil', 'alle');
    pruefe('„Alle“: B sieht die Info', !!(await texteFuerB()).bio);

    // --- 6.2 Profilbild / Info je Bereich ----------------------------------
    console.log('\n6.2 Profilbild und Info je Bereich');
    await stufe('info_messenger', 'niemand');
    let t = await texteFuerB();
    pruefe('Messenger-Info „Niemand“: about leer', !t.about);
    pruefe('… Profil-Info davon unberührt: bio da', !!t.bio);
    await stufe('info_messenger', 'alle');
    pruefe('Messenger-Info „Alle“: about da', !!(await texteFuerB()).about);
    await stufe('profilbild_messenger', 'niemand');
    t = await texteFuerB();
    pruefe('Profilbild Messenger „Niemand“: bild_messenger false', t.bild_messenger === false);
    pruefe('… im Profil (Videos/Communitys) weiter sichtbar: bild_profil true', t.bild_profil === true);
    await stufe('profilbild_profil', 'niemand');
    await stufe('profilbild_messenger', 'alle');
    t = await texteFuerB();
    pruefe('Profilbild Profil „Niemand“: bild_profil false, bild_messenger true', t.bild_profil === false && t.bild_messenger === true);
    await stufe('profilbild_profil', 'alle');
    if (process.env.E16_VOR_151 === '1') {
      uebersprungen++;
      console.log('  SKIP about/bio direkt lesen (E16_VOR_151=1, Schema 151 noch nicht eingespielt)');
    } else {
      const { error: direkt } = await b.client.from('profiles').select('bio').eq('id', a.id);
      pruefe('Schema 151: B liest bio nicht mehr direkt aus profiles', !!direkt, direkt?.code || 'kein Fehler');
      const { error: direktAbout } = await b.client.from('profiles').select('about').eq('id', a.id);
      pruefe('Schema 151: B liest about nicht mehr direkt aus profiles', !!direktAbout, direktAbout?.code || 'kein Fehler');
    }

    // --- 6.3 Hinzufügen in Gruppen je Bereich ------------------------------
    console.log('\n6.3 Hinzufügen in Gruppen (Messenger / Communitys getrennt)');
    await einstellung('gruppenHinzufuegenCommunity', 'Niemand');
    await einstellung('gruppenHinzufuegen', 'Alle');
    pruefe('Community „Niemand“: B kann A nicht in eine Community-Gruppe holen', !(await gruppeMitA('community')));
    pruefe('Messenger „Alle“: B kann A in eine Messenger-Gruppe holen', await gruppeMitA('messenger'));
    await einstellung('gruppenHinzufuegenCommunity', 'Alle');
    await einstellung('gruppenHinzufuegen', 'Niemand');
    pruefe('Community „Alle“: B kann A in eine Community-Gruppe holen', await gruppeMitA('community'));
    pruefe('Messenger „Niemand“: B kann A nicht in eine Messenger-Gruppe holen', !(await gruppeMitA('messenger')));

    // --- 6.4 Blockieren je Bereich ----------------------------------------
    console.log('\n6.4 Blockieren je Bereich');
    const chat = await Testpaar.testpaarSichern();
    pruefe('Testpaar-Chat (Messenger) vorhanden', !!chat);
    const schreiben = async () => {
      const { data, error } = await b.client.from('messages')
        .insert({ chat_id: chat, sender_id: b.id, text: 'Prüflauf E16-6' }).select('id');
      if (data?.[0]) await b.client.from('messages').delete().eq('id', data[0].id);
      return !error && (data || []).length === 1;
    };
    await blockSetzen(['videos']);
    pruefe('Nur in Videos blockiert: B schreibt A im Messenger', await schreiben());
    await blockSetzen(['messenger']);
    pruefe('Im Messenger blockiert: B kann A nicht schreiben', !(await schreiben()));
    const { data: zeilen } = await a.client.from('blocks').select('bereich').eq('user_id', a.id).eq('blocked_user_id', b.id);
    pruefe('Sperre steht mit Bereich in der Datenbank', (zeilen || []).map((z) => z.bereich).join(',') === 'messenger');
    await blockSetzen(['messenger', 'videos', 'communitys']);
    const { data: drei } = await a.client.from('blocks').select('bereich').eq('user_id', a.id).eq('blocked_user_id', b.id);
    pruefe('In allen drei Bereichen: drei Zeilen', (drei || []).length === 3);
    await blockSetzen([]);
    pruefe('Entsperrt: B schreibt wieder', await schreiben());

    // --- 6.7 Privates Profil ----------------------------------------------
    console.log('\n6.7 Privates Profil');
    const { data: neu, error: neuFehler } = await a.client.from('posts')
      .insert({ user_id: a.id, title: 'Prüflauf E16-6', description: 'Prüflauf E16-6' }).select('id').single();
    if (neuFehler) throw neuFehler;
    pruefBeitrag = neu.id;
    if (vorher.folgt) await b.client.from('follows').delete().eq('follower_id', b.id).eq('followee_id', a.id);
    const oeffentlich = await beitraegeVonA();
    pruefe('Öffentlich: B sieht Beiträge von A', oeffentlich > 0, `${oeffentlich}`);
    const { error: privFehler } = await a.client.from('profiles').update({ privat: true }).eq('id', a.id);
    if (privFehler) throw privFehler;
    pruefe('Privat ohne Folgen: B sieht keine Beiträge von A', (await beitraegeVonA()) === 0);
    const { error: folgFehler } = await b.client.from('follows').insert({ follower_id: b.id, followee_id: a.id });
    pruefe('B folgt: wird angelegt', !folgFehler, folgFehler?.message);
    const { data: anfrage } = await b.client.from('follows').select('angenommen').eq('follower_id', b.id).eq('followee_id', a.id).maybeSingle();
    pruefe('… als offene Anfrage (angenommen = false)', anfrage?.angenommen === false);
    pruefe('Offene Anfrage: B sieht weiter keine Beiträge', (await beitraegeVonA()) === 0);
    const { error: selbst } = await b.client.from('follows').update({ angenommen: true }).eq('follower_id', b.id).eq('followee_id', a.id);
    const { data: nachSelbst } = await b.client.from('follows').select('angenommen').eq('follower_id', b.id).eq('followee_id', a.id).maybeSingle();
    pruefe('B kann die eigene Anfrage nicht selbst annehmen', !!selbst || nachSelbst?.angenommen === false, selbst?.code || '');
    const { data: angenommen, error: annFehler } = await a.client.rpc('folgeanfrage_annehmen', { p_von: b.id });
    pruefe('A nimmt an', !annFehler && angenommen !== false, annFehler?.message);
    pruefe('Angenommen: B sieht die Beiträge wieder', (await beitraegeVonA()) === oeffentlich, `${await beitraegeVonA()}/${oeffentlich}`);
    const { error: rausFehler, data: raus } = await a.client.from('follows').delete().eq('follower_id', b.id).eq('followee_id', a.id).select('follower_id');
    pruefe('A entfernt B als Follower', !rausFehler && (raus || []).length === 1);
    pruefe('Entfernt: B sieht wieder nichts', (await beitraegeVonA()) === 0);
    await b.client.from('follows').insert({ follower_id: b.id, followee_id: a.id });
    await a.client.from('profiles').update({ privat: false }).eq('id', a.id);
    const { data: auto } = await b.client.from('follows').select('angenommen').eq('follower_id', b.id).eq('followee_id', a.id).maybeSingle();
    pruefe('Öffentlich geschaltet: offene Anfrage gilt als angenommen', auto?.angenommen === true);
  } catch (e) {
    fehler++;
    console.log('  FEHL Abbruch: ' + e.message);
  } finally {
    console.log('\nAufräumen');
    if (pruefBeitrag) await a.client.from('posts').delete().eq('id', pruefBeitrag);
    for (const id of chatsWeg) {
      await a.client.from('chat_members').delete().eq('chat_id', id).eq('user_id', a.id);
      await b.client.from('chat_members').delete().eq('chat_id', id).eq('user_id', b.id);
      await b.client.from('chats').delete().eq('id', id);
    }
    await a.client.from('blocks').delete().eq('user_id', a.id).eq('blocked_user_id', b.id);
    if (vorher.blocks.length) {
      await a.client.from('blocks').insert(vorher.blocks.map((z) => ({ user_id: a.id, blocked_user_id: b.id, bereich: z.bereich })));
    }
    await a.client.from('profiles').update({ privat: vorher.privat }).eq('id', a.id);
    await b.client.from('follows').delete().eq('follower_id', b.id).eq('followee_id', a.id);
    if (vorher.folgt) await b.client.from('follows').insert({ follower_id: b.id, followee_id: a.id });
    await a.client.from('profiles').update({ bio: vorher.bio, about: vorher.about }).eq('id', a.id);
    await a.client.from('visibility_settings').delete().eq('user_id', a.id).in('bereich', BEREICHE);
    if (vorher.stufen.length) await a.client.from('visibility_settings').insert(vorher.stufen.map((z) => ({ ...z, user_id: a.id })));
    await a.client.from('visibility_exceptions').delete().eq('user_id', a.id).in('bereich', BEREICHE);
    if (vorher.ausnahmen.length) await a.client.from('visibility_exceptions').insert(vorher.ausnahmen.map((z) => ({ ...z, user_id: a.id })));
    await a.client.from('user_settings').delete().eq('user_id', a.id).in('schluessel', SCHLUESSEL);
    if (vorher.einst.length) await a.client.from('user_settings').insert(vorher.einst.map((z) => ({ ...z, user_id: a.id })));
    await Testpaar.testpaarLoesen().catch((e) => console.log('  HINWEIS Testpaar lösen: ' + e.message));
    await aufraeumen();

    // Gegenprüfen statt der Erfolgsmeldung glauben.
    const privatJetzt = Boolean((await a.client.from('profiles').select('privat').eq('id', a.id).single()).data?.privat);
    pruefe('Nachher: privat wie vorher', privatJetzt === vorher.privat);
    const folgtJetzt = ((await b.client.from('follows').select('followee_id').eq('follower_id', b.id).eq('followee_id', a.id)).data || []).length > 0;
    pruefe('Nachher: Folgen wie vorher', folgtJetzt === vorher.folgt);
    const blocksJetzt = (await a.client.from('blocks').select('bereich').eq('user_id', a.id).eq('blocked_user_id', b.id)).data || [];
    pruefe('Nachher: Sperren wie vorher', blocksJetzt.length === vorher.blocks.length);
    const textJetzt = (await a.client.rpc('profil_texte', { p_ids: [a.id] })).data?.[0] || {};
    pruefe('Nachher: Profiltext und Info wie vorher', (textJetzt.bio ?? '') === vorher.bio && (textJetzt.about ?? '') === vorher.about);
    const stufenJetzt = (await a.client.from('visibility_settings').select('bereich').eq('user_id', a.id).in('bereich', BEREICHE)).data || [];
    pruefe('Nachher: Sichtbarkeitsstufen wie vorher', stufenJetzt.length === vorher.stufen.length);
    const gruppenWeg = chatsWeg.length
      ? ((await b.client.from('chats').select('id').in('id', chatsWeg)).data || []).length === 0
      : true;
    pruefe('Nachher: Prüfgruppen gelöscht', gruppenWeg);
    const beitragWeg = !pruefBeitrag || ((await a.client.from('posts').select('id').eq('id', pruefBeitrag)).data || []).length === 0;
    pruefe('Nachher: Prüfbeitrag gelöscht', beitragWeg);

    console.log(`\n${pruefungen - fehler}/${pruefungen} Prüfungen bestanden${uebersprungen ? `, ${uebersprungen} übersprungen` : ''}.`);
    process.exit(fehler ? 1 : 0);
  }
})();
