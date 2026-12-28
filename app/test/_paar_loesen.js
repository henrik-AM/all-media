/**
 * Löst Prüf- und Partnerkonto des eigenen Platzes ganz voneinander (OF Allein 19).
 *
 * zuruecksetzen() räumt nur Zeilen des Prüfkontos auf. Es bleiben: Kontakte des
 * Partners, Nummerntreffer (`nummer_treffer`, für Clients nicht schreibbar) in beide
 * Richtungen und Zweierchats. Mit solchen Resten ist der Partner kein Fremder mehr,
 * und `teilen` und `messengeranfrage` prüfen etwas anderes oder brechen ab.
 *
 * Nur die zwei festen Kennungen des Platzes, nie andere Konten. `angemeldet` sind die Kennungen,
 * mit denen der Lauf wirklich arbeitet: Von Hand gesetzte Testadressen passen sonst nicht zum Platz.
 * Braucht SUPABASE_TOKEN; ohne ihn passiert nichts, und der Lauf meldet die Reste selbst.
 */
const { frage, anfrageVergessen } = require('./_aufraeumen');
const { konten } = require('./_kontenpool');

async function paarLoesen(angemeldet) {
  const { pruefId: a, partnerId: b } = konten();
  if ([...angemeldet].sort().join() !== [a, b].sort().join()) throw new Error('Angemeldet sind andere Konten als die des belegten Platzes: nichts gelöscht');
  const paar = (x, y) => `(${x}, ${y}) in (('${a}'::uuid, '${b}'::uuid), ('${b}'::uuid, '${a}'::uuid))`;
  const chats = `select c.id from public.chats c where not c.is_group
    and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = '${a}')
    and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = '${b}')`;
  await frage(`delete from public.contacts where ${paar('user_id', 'contact_id')};
    delete from public.nummer_treffer where ${paar('nutzer', 'ziel')};
    delete from public.chats where id in (${chats});`);
  // Schema 199: Der Vermerk der einen Anfrage bleibt auch ohne Chat stehen und sperrte die nächste.
  await anfrageVergessen(a, b);
  // Nicht der Meldung glauben, sondern nachzählen.
  const rest = await frage(`select (select count(*) from public.contacts where ${paar('user_id', 'contact_id')})
    + (select count(*) from public.nummer_treffer where ${paar('nutzer', 'ziel')})
    + (select count(*) from (${chats}) x) as n`);
  const [{ da } = {}] = (await frage(`select to_regclass('intern.anfrage_verbraucht') is not null as da`)) ?? [];
  const vermerk = da ? await frage(`select count(*) as n from intern.anfrage_verbraucht where ${paar('von', 'an')}`) : [{ n: 0 }];
  if (rest === null) return console.log('  HINWEIS  ohne SUPABASE_TOKEN bleiben Reste zwischen den Prüfkonten stehen');
  const n = Number(rest[0]?.n) + Number(vermerk[0]?.n);
  if (n !== 0) throw new Error(`Prüf- und Partnerkonto lassen sich nicht lösen (${n} Reste)`);
}

module.exports = { paarLoesen };
