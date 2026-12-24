/**
 * Sichtbarkeitsstufen: Namen, Erklärtexte und welche Stufe wo erlaubt ist.
 *
 * WARUM ES DAS GIBT
 *
 * Henrik am 01.10.2026 (Kasten 19): „Der Besitzer des Beitrages darf immer
 * sehen, wer seinen Beitrag geliked hat. Die Regelung (mit deaktivierter
 * Likes-Sichtbarkeit) zählt nur für die Öffentlichkeit. Füge zu dieser
 * Einstellung noch die Option ‚nur Follower' hinzu."
 *
 * Die Namen der vier Stufen standen bis dahin an sechs Stellen von Hand:
 * SichtbarkeitSheet, Einstellungen, Messenger-Profil und Friend-Map in der
 * App, SICHT_STUFEN in der Website und die Liste erlaubter Stufen im Server.
 * Eine fünfte Stufe, die nur bei EINEM Bereich gilt, hätte an jeder dieser
 * Stellen dieselbe Ausnahme gebraucht — und irgendwo wäre sie vergessen
 * worden: dann stünde rechts neben „Likes-Sichtbarkeit" ein leerer Text oder
 * der Server wiese die Stufe ab, die das Blatt gerade angeboten hat.
 *
 * DIE REGEL
 *
 *   Alle Bereiche:  Niemand · Niemand bis auf … · Alle bis auf … · Alle
 *   Nur „likes":    zusätzlich „Nur Follower" (Schema 76) — zwischen
 *                   „Niemand bis auf …" und „Alle bis auf …", weil sie mehr
 *                   Leute freigibt als eine Handvoll Namen, aber weniger als
 *                   alle.
 *
 * Ob ein Betrachter das Like wirklich sieht, entscheidet die Datenbank
 * (sichtbar_fuer, like_sichtbar). Hier steht nur, was angeboten und wie es
 * benannt wird.
 *
 * WARUM DIE UMD-HÜLLE
 *
 * Wie bei story.js: der Server lädt die Datei mit `require`, der Browser als
 * <script> (setzt `window.Sichtbarkeit`), die Prüfläufe als blob:-Modul.
 * Eingetragen in UMD_BAUSTEINE (app/test/_modulquelle.js).
 */

(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.Sichtbarkeit = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Alle Stufen in der Reihenfolge, in der das Blatt sie zeigt. */
  const STUFEN = [
    { key: 'niemand', label: 'Niemand', hinweis: 'Niemand sieht es.' },
    {
      key: 'niemand_bis_auf',
      label: 'Niemand bis auf …',
      hinweis: 'Nur die Personen, die du unten einträgst.',
    },
    {
      key: 'nur_kontakte',
      label: 'Meine Kontakte',
      hinweis: 'Nur deine Messenger-Kontakte.',
      nurBereiche: ['profilbild_messenger', 'info_messenger'],
    },
    {
      key: 'nur_follower',
      label: 'Nur Follower',
      hinweis: 'Nur Personen, die dir folgen.',
      nurBereiche: ['likes', 'profilbild_profil', 'info_profil'],
    },
    {
      key: 'alle_bis_auf',
      label: 'Alle bis auf …',
      hinweis: 'Alle außer den Personen, die du unten einträgst.',
    },
    { key: 'alle', label: 'Alle', hinweis: 'Jeder, der dich sehen darf.' },
  ];

  /** Alle Stufenschlüssel — die Liste, gegen die der Server prüft. */
  const STUFEN_SCHLUESSEL = STUFEN.map((s) => s.key);

  /**
   * Kasten 19.1: der Satz, der bei jeder Stufe der Likes-Einstellung dasteht.
   * Ohne ihn liest man „Niemand" als „auch der Ersteller nicht" — genau das
   * stimmt seit Schema 65 nicht (like_sichtbar: der Eigner sieht alles).
   */
  const LIKES_ERSTELLER_HINWEIS = 'Wer den Beitrag erstellt hat, sieht dein Like immer.';

  /** Die Stufen, die in einem Bereich angeboten werden. */
  function stufenFuer(bereich) {
    const stufen = STUFEN.filter((s) => !s.nurBereiche || s.nurBereiche.includes(bereich));
    if (bereich !== 'ptt') return stufen;
    const hinweise = {
      niemand: 'Keine Push-to-Talk-Mitteilungen.',
      niemand_bis_auf: 'Mitteilungen nur von den eingetragenen Personen.',
      alle_bis_auf: 'Mitteilungen von allen außer den eingetragenen Personen.',
      alle: 'Mitteilungen von allen, die im Unterthema sprechen dürfen.',
    };
    return stufen.map((stufe) => ({ ...stufe, hinweis: hinweise[stufe.key] }));
  }

  /** Darf diese Stufe in diesem Bereich gespeichert werden? */
  function stufeErlaubt(bereich, stufe) {
    return stufenFuer(bereich).some((s) => s.key === stufe);
  }

  /** Der Name einer Stufe; Unbekanntes fällt auf „Alle" zurück wie ohne Eintrag. */
  function stufeName(stufe) {
    const treffer = STUFEN.find((s) => s.key === stufe);
    return treffer ? treffer.label : 'Alle';
  }

  /**
   * E16-6 (6.10): Jede „bis auf"-Stufe hat ihre EIGENE Liste (Schema 148,
   * visibility_exceptions.liste). „Niemand bis auf" führt die Erlaubt-Liste,
   * „Alle bis auf" die Gesperrt-Liste. Ein Stufenwechsel verliert keine Liste
   * und dreht keine um.
   */
  function listeFuer(stufe) {
    if (stufe === 'niemand_bis_auf') return 'erlaubt';
    if (stufe === 'alle_bis_auf') return 'gesperrt';
    return null;
  }

  /** Standardstufe ohne gespeicherten Eintrag (wie sichtbar_fuer in Schema 148). */
  function standardStufe(bereich) {
    if (bereich === 'nutzerstatus') return 'niemand';
    return bereich === 'info_messenger' ? 'nur_kontakte' : 'alle';
  }

  /**
   * E16-6: Titel und Info-i je Bereich — dieselben Sätze auf App und Website.
   * `wo` sagt, wo die Einstellung tatsächlich wirkt (6.1: erst klären, wo
   * „Zuletzt online" überhaupt erscheint).
   */
  const BEREICH_INFO = {
    nutzerstatus: {
      titel: 'Nutzerstatus',
      info: 'Deine Auswahl gilt in Einzelchats im Messenger und in Communitys. Aktiv und Beschäftigt erscheinen für die gewählten Personen, sofern sie deinen Online-Status sehen dürfen. Unsichtbar blendet für diese Personen auch „Zuletzt online“ aus.',
    },
    onlinestatus: {
      titel: 'Zuletzt online',
      // Gegenprüfung R1-15: der Status steht auch im Kopf von Community-Einzelchats.
      info: 'Wer sieht, ob du gerade online bist und wann du zuletzt online warst. Das erscheint oben in einem Einzelchat — im Messenger und in Community-Chats. In Videos wird kein Online-Status angezeigt. Dieselbe Einstellung gilt an beiden Stellen.',
    },
    profilbild_messenger: {
      titel: 'Profilbild sichtbar für',
      info: 'Wer dein Profilbild im Messenger sieht (Chatliste, Chat, Kontaktinfo). Wer es nicht sehen darf, sieht deine Initialen. Dein Profil in Videos und Communitys stellst du dort getrennt ein.',
    },
    info_messenger: {
      titel: 'Info sichtbar für',
      info: 'Wer deine Info (den kurzen Text in deiner Kontaktinfo) im Messenger lesen kann.',
    },
    profilbild_profil: {
      titel: 'Profilbild sichtbar für',
      info: 'Wer dein Profilbild in Videos und Communitys sieht. Es gilt für beide, weil es dasselbe Profil ist. Es gibt nur ein Profilbild: Wer es im Messenger sehen darf, kann es grundsätzlich auch laden.',
    },
    info_profil: {
      titel: 'Info sichtbar für',
      info: 'Wer deinen Profiltext (Bio) in Videos und Communitys lesen kann.',
    },
    standort: {
      titel: 'Standort-Sichtbarkeit',
      info: 'Wer deinen Standort auf der Friend-Map und deinen Live-Standort im Chat sieht. Auf der Friend-Map nur Personen, mit denen du gegenseitig als Kontakt verbunden bist. Geteilt wird erst, wenn du es auf der Friend-Map oder im Chat einschaltest.',
    },
    story: {
      titel: 'Story-Sichtbarkeit',
      info: 'Wer deine Storys sehen darf. Ob eine Story zusätzlich in Videos bzw. im Messenger erscheint, entscheidest du bei jeder Story beim Posten.',
    },
    repost: { titel: 'Repost-Sichtbarkeit', info: 'Wer in deinem Profil sieht, welche Beiträge du repostet hast.' },
    likes: { titel: 'Likes-Sichtbarkeit', info: 'Wer sieht, welche Beiträge dir gefallen. Wer den Beitrag erstellt hat, sieht dein Like immer.' },
    kommentare: { titel: 'Wer darf kommentieren', info: 'Wer unter deinen Beiträgen kommentieren darf. Die Datenbank lehnt Kommentare anderer ab.' },
    markierung: { titel: 'Wer darf mich markieren', info: 'Wer dich in Beiträgen und Storys markieren darf.' },
    download: { titel: 'Herunterladen durch andere', info: 'Wer deine Beiträge und Storys über „Herunterladen“ speichern darf. Gilt für andere Personen, nicht für deinen eigenen automatischen Download (Speicher). Ist es aus, zeigt All Media anderen keinen Knopf dazu. Ein vollständiger Kopierschutz ist das nicht: Bildschirmfotos und -aufnahmen kann keine App verhindern.' },
    dm: { titel: 'Nachrichten erlaubt von', info: 'Wer dir in Communitys eine Direktnachricht schreiben darf.' },
    ptt: {
      titel: 'Push-to-Talk-Benachrichtigungen',
      info: 'Wähle, wessen Push-to-Talk-Mitteilungen du erhältst. Schalte sie zusätzlich bei den Communitys ein, aus denen du Mitteilungen möchtest.',
    },
  };

  /** Info-Satz zu „Hinzufügen in Gruppen" je Bereich (6.3). */
  const GRUPPEN_INFO = {
    messenger: 'Wer dich ohne Rückfrage in eine Messenger-Gruppe aufnehmen darf. „Meine Kontakte" heißt: deine Messenger-Kontakte. Alle anderen müssen dir erst schreiben.',
    community: 'Wer dich ohne Rückfrage in einen Community-Gruppenchat aufnehmen darf. „Meine Kontakte" heißt: deine Messenger-Kontakte und angenommene Community-Freundschaften. Communitys selbst trittst du immer selbst bei (über Beitritt oder Einladungslink).',
  };

  /**
   * Kurze Zusammenfassung unter dem Titel des Blatts, z. B.
   * „Alle außer 2 Personen" oder „Nur deine Messenger-Kontakte".
   */
  /**
   * E16-6 (Gegenprüfung R1-12): Stufe beim Wiedereinschalten eines Ein/Aus-
   * Schalters (Standort). Nie weiter als die gespeicherten Listen erlauben:
   * „erlaubt“-Liste → „Niemand bis auf“ mit genau diesen Personen. Ohne
   * Freigabeliste wird nichts geraten (Gegenprüfung R3-1): null heißt „erst
   * die Auswahl öffnen“ — die Person wählt selbst, wer den Standort sieht.
   */
  function stufeBeimEinschalten(erlaubt) {
    if (erlaubt && erlaubt.length) return 'niemand_bis_auf';
    return null;
  }

  /**
   * Gegenprüfung R2-3: Teilt die Stufe überhaupt mit jemandem? „Niemand bis
   * auf“ mit leerer Liste ist dasselbe wie „Niemand“ — ein Ein/Aus-Schalter
   * zeigt dann „aus“, statt „an“ zu zeigen und beim Umlegen zu öffnen.
   */
  function teiltMitJemandem(stufe, erlaubt) {
    if (stufe === 'niemand') return false;
    if (stufe === 'niemand_bis_auf') return !!(erlaubt && erlaubt.length);
    return true;
  }

  function zusammenfassung(stufe, anzahl, bereich) {
    const n = anzahl || 0;
    const personen = n === 1 ? '1 Person' : `${n} Personen`;
    if (bereich === 'nutzerstatus' && (stufe === 'niemand' || (stufe === 'niemand_bis_auf' && !n))) {
      return 'Der gewählte Status gilt für niemanden. Die Einstellung „Zuletzt online“ gilt weiter.';
    }
    if (bereich === 'ptt') {
      if (stufe === 'niemand' || (stufe === 'niemand_bis_auf' && !n)) return 'Du erhältst keine Push-to-Talk-Mitteilungen.';
      if (stufe === 'niemand_bis_auf') return `Du erhältst Mitteilungen von ${personen} aus deiner Liste.`;
      if (stufe === 'alle_bis_auf' && n) return `Du erhältst Mitteilungen von allen außer ${personen}.`;
      return 'Du erhältst Mitteilungen von allen zugelassenen Personen.';
    }
    switch (stufe) {
      case 'niemand': return 'Niemand außer dir.';
      case 'niemand_bis_auf': return n ? `Nur ${personen} aus deiner Liste.` : 'Noch niemand eingetragen — also niemand außer dir.';
      case 'alle_bis_auf': return n ? `Alle außer ${personen}.` : 'Noch niemand ausgenommen — also alle.';
      case 'nur_kontakte': return 'Nur deine Messenger-Kontakte.';
      case 'nur_follower': return 'Nur Personen, die dir folgen.';
      default: return 'Alle, die dich sehen dürfen.';
    }
  }

  /** Braucht die Stufe eine Ausnahmeliste? */
  function brauchtListe(stufe) {
    return stufe === 'niemand_bis_auf' || stufe === 'alle_bis_auf';
  }

  /**
   * Was rechts neben dem Punkt steht. Bei den „bis auf"-Stufen die Zahl dazu —
   * ohne sie sieht eine leere Ausnahmeliste genauso aus wie eine mit zwölf
   * Namen.
   */
  function stufeText(stufe, ausnahmenZahl) {
    const name = stufeName(stufe);
    return ausnahmenZahl && brauchtListe(stufe) ? `${name} (${ausnahmenZahl})` : name;
  }

  function nutzerstatusZeile(status, stufe, ausnahmen) {
    return `${status} · ${teiltMitJemandem(stufe, ausnahmen) ? stufeText(stufe, ausnahmen.length) : 'für niemanden'}`;
  }

  /** Manueller Status und tatsächliche Anwesenheit bleiben unterscheidbar. */
  function praesenzText(iso, status, jetzt = Date.now()) {
    if (!iso) return '';
    const zeit = new Date(iso).getTime();
    if (!Number.isFinite(zeit)) return '';
    const min = Math.max(0, Math.floor((jetzt - zeit) / 60000));
    if (min < 3) return status === 'Aktiv' || status === 'Beschäftigt' ? status : 'Online';
    let zuletzt;
    if (min < 60) zuletzt = `zuletzt online vor ${min} Min.`;
    else if (min < 1440) zuletzt = `zuletzt online vor ${Math.floor(min / 60)} Std.`;
    else if (min < 2880) zuletzt = 'zuletzt online gestern';
    else if (min < 10080) zuletzt = `zuletzt online vor ${Math.floor(min / 1440)} Tagen`;
    else zuletzt = 'zuletzt online vor längerer Zeit';
    return status === 'Beschäftigt' ? `${status} · ${zuletzt}` : zuletzt;
  }

  return {
    STUFEN,
    STUFEN_SCHLUESSEL,
    LIKES_ERSTELLER_HINWEIS,
    stufenFuer,
    stufeErlaubt,
    stufeName,
    brauchtListe,
    stufeText,
    nutzerstatusZeile,
    praesenzText,
    listeFuer,
    standardStufe,
    zusammenfassung,
    stufeBeimEinschalten,
    teiltMitJemandem,
    BEREICH_INFO,
    GRUPPEN_INFO,
  };
});
