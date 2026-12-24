const { pruefAnmelden } = require('./_anmelden'); // captcha-feste Anmeldung (C8)
const KONTENPOOL = require('./_kontenpool').konten(); // Schema 138: Konten des Prüfplatzes
/**
 * Likes-Sichtbarkeit mit zwei Konten: wirkt die Einstellung wirklich?
 *
 * WARUM ES DAS GIBT
 *
 * Feedback 21.09.2026, Kasten 9: „Likes-Sichtbarkeit prüfen: Die Einstellung
 * existiert — funktioniert sie wirklich?“ Sie funktionierte nicht. Die
 * Oberflächen blendeten den Namen zwar aus, aber die Tabelle post_likes war
 * für jedes angemeldete Konto lesbar (`using (true)` seit SUPABASE_SCHEMA.sql).
 * Schema 65 schließt sie über like_sichtbar(). Dieser Lauf prüft das aus der
 * zweiten Perspektive, sonst bleibt es wieder bei „gespeichert, aber nicht
 * wirksam“.
 *
 * WAS GEPRÜFT WIRD — in BEIDE Richtungen (Testkonto liked, Prüfkonto schaut,
 * und umgekehrt), jeweils an einem Beitrag, der KEINEM der beiden gehört.
 * Der Besitzer sieht seit Schema 65 jedes Like auf seinem Beitrag (wie bei
 * Instagram); ein eigener Beitrag würde hier also nichts beweisen.
 *
 *   9.4  Ohne Folgen: kein Name unter dem Beitrag, auch bei „Alle“.
 *   9.1/9.2  Mit Folgen, alle vier Stufen samt Ausnahmeliste:
 *        - die Zeile in post_likes ist für den Betrachter lesbar oder nicht
 *          (das ist die eigentliche Sperre, nicht die Anzeige),
 *        - liker_namen() nennt den Namen oder nicht (9.3),
 *        - like_zahlen() bleibt bei jeder Stufe gleich.
 *
 * Meldet sich nur per Passwort an, ruft KEIN /api/reset. Alles, was der Lauf
 * setzt (Likes, Folgen, Einstellungen, Ausnahmen), stellt er am Ende auf den
 * Stand von vorher zurück und sieht nach, ob das Löschen wirklich gegriffen
 * hat — ein abgelehntes DELETE meldet unter RLS keinen Fehler.
 *
 * Voraussetzung: SUPABASE_SCHEMA_65_likes_sichtbarkeit.sql ist eingespielt.
 *
 * Start:  node test/_likes_sichtbarkeit.js   (npm run test:likes)
 */

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { nurTestkonto } = require('./_nur_testkonten');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');
const Testpaar = require('./_testpaar');
const storyMedien = [];

const UMGEBUNG = fs.existsSync(path.join(__dirname, '..', '.env.local'))
  ? fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8')
  : '';
const wert = (name) => (UMGEBUNG.match(new RegExp('^' + name + '=(.*)$', 'm')) || [])[1] || '';

const URL = process.env.SUPABASE_URL || wert('EXPO_PUBLIC_SUPABASE_URL');
const KEY = process.env.SUPABASE_ANON_KEY || wert('EXPO_PUBLIC_SUPABASE_ANON_KEY');

const TESTKONTO = { email: KONTENPOOL.partner, passwort: TESTKONTO_PASS, rufname: 'Testkonto' };
const PRUEFKONTO = {
  email: nurTestkonto(process.env.AM_TEST_MAIL || 'all.media.prueflauf@web.de'),
  passwort: process.env.AM_TEST_PASS || PRUEFKONTO_PASS,
  rufname: 'Prüfkonto',
};

let fehler = 0;
let pruefungen = 0;
const pruefe = (name, wahr, zusatz = '') => {
  pruefungen++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : ''));
};

async function anmelden(zugang) {
  const client = createClient(URL, KEY, { auth: { persistSession: false } });
  const { data, error } = await pruefAnmelden(client, {
    email: zugang.email,
    password: zugang.passwort,
  });
  if (error) throw new Error(`${zugang.email}: ${error.message}`);
  return { client, id: data.user.id, rufname: zugang.rufname };
}

// Jeder Aufruf mit Zeitgrenze — ein haengender Lauf sieht sonst aus wie ein
// langsamer (feedback_pruefläufe_haengen).
const mitFrist = (versprechen, was, ms = 20000) =>
  Promise.race([
    versprechen,
    new Promise((_, nein) => setTimeout(() => nein(new Error(`Zeitgrenze: ${was}`)), ms)),
  ]);

(async () => {
  if (!URL || !KEY) {
    console.error('FEHLER  SUPABASE_URL/SUPABASE_ANON_KEY fehlen.');
    process.exit(1);
  }

  const a = await mitFrist(anmelden(TESTKONTO), 'Anmeldung Testkonto');
  const b = await mitFrist(anmelden(PRUEFKONTO), 'Anmeldung Pruefkonto');

  // --- Beitrag eines Dritten, den beide lesen koennen ----------------------
  const { data: kandidaten, error: kErr } = await mitFrist(
    a.client
      .from('posts')
      .select('id, user_id')
      .neq('user_id', a.id)
      .neq('user_id', b.id)
      .order('created_at', { ascending: false })
      .limit(30),
    'Beitraege lesen'
  );
  if (kErr) throw kErr;

  let beitrag = null;
  for (const k of kandidaten || []) {
    const { data } = await b.client.from('posts').select('id').eq('id', k.id).maybeSingle();
    if (data) { beitrag = k; break; }
  }
  if (!beitrag) {
    console.error('FEHLER  Kein Beitrag eines Dritten, den beide Konten lesen koennen. Ohne ihn prueft der Lauf nichts.');
    process.exit(1);
  }
  console.log(`Beitrag ${beitrag.id} (gehoert ${beitrag.user_id}, keinem der beiden Konten)`);

  // --- Stand vorher merken --------------------------------------------------
  const vorher = {};
  for (const k of [a, b]) {
    const { data: like } = await k.client
      .from('post_likes').select('post_id').eq('post_id', beitrag.id).eq('user_id', k.id);
    const { data: einst } = await k.client
      .from('visibility_settings').select('stufe').eq('user_id', k.id).eq('bereich', 'likes').maybeSingle();
    const { data: ausn } = await k.client
      .from('visibility_exceptions').select('liste, target_id').eq('user_id', k.id).eq('bereich', 'likes');
    vorher[k.id] = {
      zeilen: ausn || [],
      like: (like || []).length > 0,
      stufe: einst?.stufe ?? null,
      ausnahmen: (ausn || []).map((x) => x.target_id),
    };
  }
  const folgtVorher = async (von, zu) => {
    const { data } = await von.client
      .from('follows').select('followee_id, angenommen').eq('follower_id', von.id).eq('followee_id', zu.id);
    // Kasten 6.7 (E16-6): nur ein angenommenes Folgen zählt (Schema 150).
    return (data || []).some((f) => f.angenommen !== false);
  };
  const folgen = { ab: await folgtVorher(a, b), ba: await folgtVorher(b, a) };

  // --- Werkzeuge -------------------------------------------------------------
  const stufe = async (k, wert) => {
    const { error } = await k.client
      .from('visibility_settings')
      .upsert({ user_id: k.id, bereich: 'likes', stufe: wert }, { onConflict: 'user_id,bereich' });
    if (error) throw error;
  };
  const ausnahmenLeeren = async (k) => {
    await k.client.from('visibility_exceptions').delete().eq('user_id', k.id).eq('bereich', 'likes');
  };
  const ausnahme = async (k, zielId) => {
    const { error } = await k.client
      .from('visibility_exceptions')
      // E16-6 (Schema 148): je Stufe eine Liste — der Lauf setzt beide.
      .upsert([
        { user_id: k.id, bereich: 'likes', liste: 'erlaubt', target_id: zielId },
        { user_id: k.id, bereich: 'likes', liste: 'gesperrt', target_id: zielId },
      ]);
    if (error) throw error;
  };
  const setzeFolgen = async (von, zu, an) => {
    if (an) {
      const { error } = await von.client
        .from('follows').upsert({ follower_id: von.id, followee_id: zu.id });
      if (error) throw error;
      /*
       * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): ist `zu` privat
       * (z. B. @prueflauf3), wird daraus eine Anfrage. „Nur Follower" zählt
       * nur angenommene — also nimmt `zu` sie hier an.
       */
      const { data: zeile } = await von.client
        .from('follows').select('angenommen').eq('follower_id', von.id).eq('followee_id', zu.id).maybeSingle();
      if (zeile && zeile.angenommen === false) {
        const { error: fehlerAnnehmen } = await zu.client.rpc('folgeanfrage_annehmen', { p_von: von.id });
        if (fehlerAnnehmen) throw fehlerAnnehmen;
      }
    } else {
      await von.client.from('follows').delete().eq('follower_id', von.id).eq('followee_id', zu.id);
    }
  };
  // Das Like frisch setzen, damit es das juengste ist — liker_namen nennt
  // die juengste passende Person.
  const likeFrisch = async (k) => {
    await k.client.from('post_likes').delete().eq('post_id', beitrag.id).eq('user_id', k.id);
    const { error } = await k.client
      .from('post_likes').insert({ post_id: beitrag.id, user_id: k.id });
    if (error) throw error;
  };

  /** Sieht `wer` die Zeile von `liker` direkt in der Tabelle? */
  const zeileSichtbar = async (wer, liker) => {
    const { data, error } = await wer.client
      .from('post_likes').select('user_id').eq('post_id', beitrag.id).eq('user_id', liker.id);
    if (error) throw error;
    return (data || []).length > 0;
  };
  /** Name unter dem Beitrag, wie ihn `wer` bekommt. */
  const name = async (wer) => {
    const { data, error } = await wer.client
      .rpc('liker_namen', { beitraege: [beitrag.id], wer: wer.id });
    if (error) throw error;
    return (data || [])[0]?.name ?? null;
  };
  /** Zahl der Likes, wie `wer` sie bekommt. */
  const zahl = async (wer) => {
    const { data, error } = await wer.client.rpc('like_zahlen', { beitraege: [beitrag.id] });
    if (error) throw error;
    return Number((data || [])[0]?.anzahl ?? -1);
  };
  const profilName = async (wer, k) => {
    const { data } = await wer.client.from('profiles').select('name').eq('id', k.id).maybeSingle();
    return data?.name ?? null;
  };

  try {
    for (const [liker, betrachter] of [[a, b], [b, a]]) {
      console.log(`\n${liker.rufname} liked, ${betrachter.rufname} schaut`);

      const likerName = await profilName(betrachter, liker);
      pruefe('Der Name des Likenden ist lesbar', Boolean(likerName), likerName || 'kein Name');

      await ausnahmenLeeren(liker);
      await likeFrisch(liker);

      // 9.4 — ohne Folgen kein Name, auch bei „Alle“.
      await setzeFolgen(betrachter, liker, false);
      await stufe(liker, 'alle');
      const nOhne = await name(betrachter);
      pruefe('Ohne Folgen steht der Name nicht unter dem Beitrag (9.4)',
        nOhne !== likerName, nOhne || 'kein Name');
      pruefe('Bei „Alle“ ist das Like in der Tabelle trotzdem lesbar',
        await zeileSichtbar(betrachter, liker));

      await setzeFolgen(betrachter, liker, true);
      const basis = await zahl(betrachter);
      pruefe('like_zahlen liefert eine Zahl', basis > 0, String(basis));

      /*
       * Jede Stufe: [Stufe, betrachter in der Ausnahmeliste?, erwartet sichtbar]
       */
      const faelle = [
        ['alle', false, true],
        ['niemand', false, false],
        ['niemand_bis_auf', false, false],
        ['niemand_bis_auf', true, true],
        ['alle_bis_auf', true, false],
        ['alle_bis_auf', false, true],
        // Kasten 19 (Schema 76): der Betrachter folgt hier — also sichtbar.
        ['nur_follower', false, true],
      ];
      for (const [st, gelistet, erwartet] of faelle) {
        await ausnahmenLeeren(liker);
        if (gelistet) await ausnahme(liker, betrachter.id);
        await stufe(liker, st);
        const etikett = `„${st}“${gelistet ? ' mit Betrachter auf der Liste' : ''}`;

        const zeile = await zeileSichtbar(betrachter, liker);
        pruefe(`${etikett}: Zeile in post_likes ${erwartet ? 'lesbar' : 'gesperrt'} (9.2)`,
          zeile === erwartet, zeile ? 'lesbar' : 'gesperrt');

        const n = await name(betrachter);
        pruefe(`${etikett}: Name ${erwartet ? 'steht da' : 'fehlt'} (9.3)`,
          erwartet ? n === likerName : n !== likerName, n || 'kein Name');

        const z = await zahl(betrachter);
        pruefe(`${etikett}: Zahl bleibt ${basis}`, z === basis, String(z));
      }

      /*
       * Kasten 19: „Nur Follower“ ohne Folgen — die Zeile muss gesperrt
       * sein. Erst damit ist bewiesen, dass die Stufe wirklich auf das
       * Folgen schaut und nicht bloß wie „Alle“ wirkt.
       */
      await ausnahmenLeeren(liker);
      await stufe(liker, 'nur_follower');
      await setzeFolgen(betrachter, liker, false);
      pruefe('„nur_follower“ ohne Folgen: Zeile in post_likes gesperrt (Kasten 19)',
        !(await zeileSichtbar(betrachter, liker)));
      await setzeFolgen(betrachter, liker, true);

      // Das eigene Like sieht der Likende immer, auch bei „Niemand“.
      await ausnahmenLeeren(liker);
      await stufe(liker, 'niemand');
      pruefe('Der Likende sieht sein eigenes Like bei „Niemand“',
        await zeileSichtbar(liker, liker));
    }

    /*
     * Kasten 26.4 — der ERSTELLER sieht jedes Like, egal wie der Likende
     * eingestellt ist. Das braucht einen Beitrag, der einem der beiden Konten
     * gehört (oben ging es bewusst um einen Dritten). Dazu Kasten 26.2: die
     * Likes auf Kommentare und Storys unterliegen derselben Einstellung
     * (Schema 84) — Besitzer sieht, Dritte nicht, eigene immer, Zahl bleibt.
     */
    console.log('\nErsteller-Ausnahme und Kommentar-/Story-Likes (Kasten 26)');
    // Ein eigener Beitrag, den der Likende SEHEN kann. Der Testbestand hat für
    // beide Konten nur demo-Beiträge, die das andere Konto nicht sieht; seit
    // Schema 119 lässt sich ein unsichtbarer Beitrag nicht mehr liken. Darum
    // legt der Lauf einen sichtbaren an und löscht ihn danach wieder.
    const eigenerBeitrag = async (k) => {
      const { data, error } = await k.client.from('posts')
        .insert({ user_id: k.id, description: 'Prüflauf Likes Ersteller (Kasten 26.4)' }).select('id').single();
      if (error) throw error;
      return data.id;
    };
    for (const [liker, ersteller] of [[a, b], [b, a]]) {
      await ausnahmenLeeren(liker);
      await stufe(liker, 'niemand');
      await setzeFolgen(ersteller, liker, true);
      const pid = await eigenerBeitrag(ersteller);
      if (!pid) {
        pruefe(`${ersteller.rufname} hat einen eigenen Beitrag für die Ersteller-Prüfung`, false);
      } else {
        const hatte = (await liker.client.from('post_likes').select('post_id')
          .eq('post_id', pid).eq('user_id', liker.id)).data?.length > 0;
        if (!hatte) {
          const { error } = await liker.client.from('post_likes').insert({ post_id: pid, user_id: liker.id });
          if (error) throw error;
        }
        const { data: sieht } = await ersteller.client.from('post_likes').select('user_id')
          .eq('post_id', pid).eq('user_id', liker.id);
        pruefe(`Ersteller ${ersteller.rufname} sieht das Like von ${liker.rufname} trotz „Niemand“ (26.4)`,
          (sieht || []).length === 1);
        if (!hatte) await liker.client.from('post_likes').delete().eq('post_id', pid).eq('user_id', liker.id);
        await ersteller.client.from('posts').delete().eq('id', pid);
        const { data: rest } = await ersteller.client.from('posts').select('id').eq('id', pid);
        pruefe('Aufräumen: Prüfbeitrag des Erstellers gelöscht (gegengeprüft)', (rest || []).length === 0);
      }

      // Kommentar des Erstellers, Like des Likenden.
      const { data: kom, error: kErr2 } = await ersteller.client.from('comments')
        .insert({ post_id: beitrag.id, user_id: ersteller.id, text: 'Likes-Prüfung (Kasten 26)' })
        .select('id').single();
      if (kErr2) throw kErr2;
      try {
        await liker.client.from('comment_likes').insert({ comment_id: kom.id, user_id: liker.id });
        const gesehen = async (wer) => (await wer.client.from('comment_likes').select('user_id')
          .eq('comment_id', kom.id).eq('user_id', liker.id)).data?.length > 0;
        pruefe(`Kommentar-Like: Ersteller ${ersteller.rufname} sieht es trotz „Niemand“ (26.4)`, await gesehen(ersteller));
        pruefe('Kommentar-Like: der Likende sieht sein eigenes', await gesehen(liker));
        const { data: zz } = await ersteller.client.rpc('kommentar_like_zahlen', { kommentare: [kom.id] });
        pruefe('Kommentar-Like-Zahl: 1', Number(zz?.[0]?.anzahl) === 1, String(zz?.[0]?.anzahl));
      } finally {
        await ersteller.client.from('comments').delete().eq('id', kom.id);
      }

      // Kommentar des Likenden selbst, den er selbst liked; Betrachter ist ein Dritter.
      const { data: kom2, error: kErr3 } = await liker.client.from('comments')
        .insert({ post_id: beitrag.id, user_id: liker.id, text: 'Likes-Prüfung 2 (Kasten 26)' })
        .select('id').single();
      if (kErr3) throw kErr3;
      try {
        await liker.client.from('comment_likes').insert({ comment_id: kom2.id, user_id: liker.id });
        const dritterSieht = async () => (await ersteller.client.from('comment_likes').select('user_id')
          .eq('comment_id', kom2.id)).data?.length > 0;
        // Besitzer des Kommentars ist hier der Likende selbst — er sieht es. Der
        // Betrachter ist weder Besitzer noch Liker, also ein Dritter.
        for (const [st, erwartet] of [['niemand', false], ['alle', true], ['nur_follower', true]]) {
          await stufe(liker, st);
          const sieht = await dritterSieht();
          pruefe(`Kommentar-Like Dritter bei „${st}“: ${erwartet ? 'lesbar' : 'gesperrt'}`,
            sieht === erwartet, sieht ? 'lesbar' : 'gesperrt');
          const { data: zz } = await ersteller.client.rpc('kommentar_like_zahlen', { kommentare: [kom2.id] });
          pruefe(`Kommentar-Like-Zahl bei „${st}“ bleibt 1`, Number(zz?.[0]?.anzahl) === 1, String(zz?.[0]?.anzahl));
        }
        await setzeFolgen(ersteller, liker, false);
        await stufe(liker, 'nur_follower');
        pruefe('Kommentar-Like „nur_follower“ ohne Folgen: gesperrt', !(await dritterSieht()));
        await setzeFolgen(ersteller, liker, true);
      } finally {
        await liker.client.from('comments').delete().eq('id', kom2.id);
      }

      // Storys: eine Story des Erstellers, Like des Likenden, und umgekehrt.
      const verfall = new Date(Date.now() + 3600e3).toISOString();
      // Seit Schema 117/118 nur eigene, registrierte Medienadressen.
      const m1 = await Testpaar.eigenesMedium(URL, ersteller.id, 'stories', 'likespruefung-' + Date.now() + '.jpg');
      const m2 = await Testpaar.eigenesMedium(URL, liker.id, 'stories', 'likespruefung2-' + Date.now() + '.jpg');
      storyMedien.push(m1.pfad, m2.pfad);
      const { data: st1, error: sErr } = await ersteller.client.from('stories')
        // in_videos: für alle sichtbar — seit Schema 124 lässt sich nur liken, was man sieht.
        .insert({ user_id: ersteller.id, media_url: m1.url, media_type: 'image', expires_at: verfall, in_videos: true })
        .select('id').single();
      if (sErr) throw sErr;
      try {
        await stufe(liker, 'niemand');
        const { error: lErr } = await liker.client.from('story_likes').insert({ story_id: st1.id, user_id: liker.id });
        if (lErr) console.log('  Story-Like setzen: ' + lErr.message);
        const sl = async (wer) => (await wer.client.from('story_likes').select('user_id')
          .eq('story_id', st1.id).eq('user_id', liker.id)).data?.length > 0;
        pruefe(`Story-Like: Ersteller ${ersteller.rufname} sieht es trotz „Niemand“ (26.4)`, await sl(ersteller));
        pruefe('Story-Like: der Likende sieht sein eigenes', await sl(liker));
      } finally {
        await ersteller.client.from('stories').delete().eq('id', st1.id);
      }
      const { data: st2, error: sErr2 } = await liker.client.from('stories')
        .insert({ user_id: liker.id, media_url: m2.url, media_type: 'image', expires_at: verfall })
        .select('id').single();
      if (sErr2) throw sErr2;
      try {
        await liker.client.from('story_likes').insert({ story_id: st2.id, user_id: liker.id });
        // Kasten 2.12 (Schema 188): Dritte sehen Story-Likes nie, auch nicht bei „alle“.
        for (const [st, erwartet] of [['niemand', false], ['alle', false]]) {
          await stufe(liker, st);
          const sieht = (await ersteller.client.from('story_likes').select('user_id').eq('story_id', st2.id)).data?.length > 0;
          pruefe(`Story-Like Dritter bei „${st}“: ${erwartet ? 'lesbar' : 'gesperrt'}`, sieht === erwartet);
        }
      } finally {
        await liker.client.from('stories').delete().eq('id', st2.id);
      }
    }
  } finally {
    console.log('\nAufraeumen');
    for (const p of storyMedien) await Testpaar.eigenesMediumWeg(p).catch(() => {});
    for (const k of [a, b]) {
      const v = vorher[k.id];
      await ausnahmenLeeren(k);
      // E16-6: genau die gemerkten Zeilen (mit Liste) zurück.
      if (v.zeilen.length) {
        await k.client.from('visibility_exceptions')
          .insert(v.zeilen.map((z) => ({ user_id: k.id, bereich: 'likes', liste: z.liste, target_id: z.target_id })))
          .then(() => {}, () => {});
      }
      if (v.stufe) await stufe(k, v.stufe).catch(() => {});
      else await k.client.from('visibility_settings').delete().eq('user_id', k.id).eq('bereich', 'likes');

      await k.client.from('post_likes').delete().eq('post_id', beitrag.id).eq('user_id', k.id);
      if (v.like) await k.client.from('post_likes').insert({ post_id: beitrag.id, user_id: k.id });
    }
    await setzeFolgen(a, b, folgen.ab).catch(() => {});
    await setzeFolgen(b, a, folgen.ba).catch(() => {});

    // Gegenpruefen statt der Erfolgsmeldung glauben.
    for (const k of [a, b]) {
      const v = vorher[k.id];
      const { data: s } = await k.client
        .from('visibility_settings').select('stufe').eq('user_id', k.id).eq('bereich', 'likes').maybeSingle();
      const { data: l } = await k.client
        .from('post_likes').select('post_id').eq('post_id', beitrag.id).eq('user_id', k.id);
      const { data: e } = await k.client
        .from('visibility_exceptions').select('target_id').eq('user_id', k.id).eq('bereich', 'likes');
      pruefe(`${k.rufname}: Einstellung wie vorher`, (s?.stufe ?? null) === v.stufe, String(s?.stufe ?? 'keine'));
      pruefe(`${k.rufname}: Like wie vorher`, (l || []).length > 0 === v.like);
      pruefe(`${k.rufname}: Ausnahmeliste wie vorher`, (e || []).length === v.ausnahmen.length);
    }
    pruefe('Folgen Testkonto → Pruefkonto wie vorher', (await folgtVorher(a, b)) === folgen.ab);
    pruefe('Folgen Pruefkonto → Testkonto wie vorher', (await folgtVorher(b, a)) === folgen.ba);
  }

  console.log(`\n${pruefungen - fehler}/${pruefungen} Pruefungen bestanden`);
  process.exit(fehler ? 1 : 0);
})().catch((e) => {
  console.error('FEHLER ', e.message || e);
  process.exit(1);
});
