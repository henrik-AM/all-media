/*
 * Messenger-Feedback 23.12., Kasten 1: Zurück führt dorthin, wo man herkam.
 *
 * Jede Vollbildansicht trägt ihren Vorgänger (`zurueck`) und einen kleinen
 * Merkzettel. Bis zum 23.12.2026 trugen nur einige Ansichten einen Rückweg;
 * aus Anruf, Profil, Story oder Gruppenchat landete man in der Chatliste.
 * Die Regeln stehen hier und nicht in App.tsx, damit sie sich ohne
 * Bildschirm prüfen lassen (test/rueckweg.cjs).
 */

/**
 * Was eine Ansicht beim Zurückkommen wissen muss. Absichtlich veränderlich:
 * die Scrollstelle ändert sich laufend und darf dafür nichts neu zeichnen.
 */
export interface Merkzettel {
  /** Eindeutig je geöffneter Ansicht — auch zweimal dieselbe Person sind zwei. */
  nr: number;
  /** Scrollstelle in Punkten. */
  y?: number;
  /** Zuletzt gewählter Reiter im Profil. */
  tab?: string;
  /** Chat: diese Sprungbitte (`springeZu.nr`) ist erledigt. */
  sprungFertig?: number;
  /** Chat: offene Suche mit dem Treffer, an dem man stand. */
  suche?: { text: string; id: string | null } | null;
}

/** Dasselbe für die Einstellungen — sie sind ein Bereich, keine Vollbildansicht. */
export interface EinstellungenMerkzettel {
  y?: number;
  /** Die offene Liste („Mein Verlauf“), aus der es weiterging. */
  liste?: { art: string; thema: string | null } | null;
}

/**
 * Ein Feed wird ausgehängt, solange ein Profil darüber offen ist. Damit Zurück
 * nicht oben im Feed landet, merkt er sich seine Stelle.
 */
export interface FeedMerkzettel {
  y?: number;
  /** Platz des obersten sichtbaren Beitrags — so viele Zeilen müssen sofort da sein. */
  platz?: number;
  /** Das Reel, das im Bild war. */
  sichtbar?: string;
  /** Der Beitrag, dessen Kommentarblatt offen war. */
  kommentare?: string | null;
}

export interface MitRueckweg {
  kind: string;
  zurueck?: MitRueckweg | null;
  merk?: Merkzettel;
}

let laufend = 0;
export const neuerZettel = (): Merkzettel => ({ nr: ++laufend });

/** Dieselbe Ansicht mit demselben Inhalt haben denselben Schlüssel. */
export function ansichtSchluessel(a: MitRueckweg | null): string {
  if (!a) return '';
  const o = a as any;
  const inhalt =
    o.kind === 'explorer'
      ? [o.ziel?.art, o.ziel?.wert, o.ziel?.suche].filter(Boolean).join(':')
      : o.kind === 'camera'
        ? o.zielChat?.id ?? o.zielBeitrag ?? ''
        : o.userId ?? o.chat?.id ?? o.communityId ?? o.story?.id ?? o.clipId ?? '';
  // Die Mitgliederliste einer Community ist ein eigener Schritt.
  const teil = o.kind === 'community' && o.mitglieder ? 'mitglieder' : '';
  // Kontaktinfo und öffentliches Profil derselben Person sind zwei Ansichten.
  return [o.kind, inhalt, o.variant, teil].filter(Boolean).join('/');
}

/** Die Ansicht selbst und alle, zu denen Zurück der Reihe nach führt. */
export function kette<A extends MitRueckweg>(a: A | null | undefined): A[] {
  const liste: A[] = [];
  for (let o = a ?? null; o; o = (o.zurueck as A | null | undefined) ?? null) liste.push(o);
  return liste;
}

/**
 * Welche Ansicht nach `next` offen ist.
 *
 * - `null` schließt alles (Bereichswechsel, Gruppe verlassen, Story gepostet).
 * - Eine Ansicht, die schon einen Rückweg trägt, kommt aus der Kette: zurück.
 * - Sonst geht es vorwärts, und die jetzige Ansicht wird der Rückweg.
 * - „Nachricht“ in Info oder Profil einer Person führt in den Chat zurück,
 *   aus dem man kam. Liegt etwas anderes dazwischen (Gruppe → Mitglied →
 *   gemeinsame Gruppe), ist derselbe Chat ein neuer Schritt.
 * - Doppelt angetippt öffnet nicht zweimal.
 */
export function naechsteAnsicht<A extends MitRueckweg>(jetzt: A | null, next: A | null): A | null {
  if (!next) return null;
  if ('zurueck' in next) return next.merk ? next : { ...next, merk: neuerZettel() };
  const schluessel = ansichtSchluessel(next);
  const person = (next as any).chat?.userId;
  const offen = kette(jetzt);
  const chatStelle = offen.findIndex((o) => ansichtSchluessel(o) === schluessel);
  const nurDiePerson = offen.slice(0, Math.max(0, chatStelle)).every((o: any) =>
    (o.kind === 'profile' && o.userId === person) || (o.kind === 'communityChatInfo' && o.chat?.userId === person));
  const schonOffen =
    next.kind === 'chat'
      ? chatStelle >= 0 && nurDiePerson ? offen[chatStelle] : undefined
      : ansichtSchluessel(jetzt) === schluessel
        ? jetzt
        : undefined;
  if (schonOffen) {
    const gesetzt = Object.fromEntries(Object.entries(next).filter(([, wert]) => wert !== undefined));
    return { ...schonOffen, ...gesetzt };
  }
  return { ...next, zurueck: jetzt ?? undefined, merk: neuerZettel() };
}

/** Zurück, dabei Zwischenschritte (Kamera, Story-Bearbeitung) überspringen. */
export function zurueckVor<A extends MitRueckweg>(a: A | null, arten: string[]): A | null {
  return kette(a).find((o) => !arten.includes(o.kind)) ?? null;
}

/**
 * Einen Chat überall nachziehen, wo er in der Kette steht — sonst zeigte die
 * Info nach dem Annehmen einer Anfrage den alten Stand, sobald man zurückgeht.
 */
export function chatInKette<A extends MitRueckweg>(a: A | null, chatId: string, werte: object): A | null {
  if (!a) return a;
  const zurueck = a.zurueck ? chatInKette(a.zurueck, chatId, werte) : a.zurueck;
  const chat = (a as any).chat;
  const neu = chat?.id === chatId ? { ...a, chat: { ...chat, ...werte } } : a;
  return zurueck === a.zurueck ? neu : { ...neu, zurueck };
}

/** Die Kette ohne verlassene Gruppen und gelöschte Chats — auch der Browserverlauf darf sie nicht wieder öffnen. */
export function ohneChats<A extends MitRueckweg>(a: A | null, weg: ReadonlySet<string>): A | null {
  if (!a || !weg.size) return a;
  const zurueck = ohneChats((a.zurueck as A | null | undefined) ?? null, weg);
  const id = (a as any).chat?.id;
  if (id && weg.has(id)) return zurueck;
  return zurueck === (a.zurueck ?? null) ? a : { ...a, zurueck: zurueck ?? undefined };
}
