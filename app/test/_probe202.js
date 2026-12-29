/**
 * Schema 202 (OF Gemeinsam 6): Ein gesperrtes Konto stellt keine Beitrittsanfrage
 * und befreundet niemanden. Eigene Testkonten, alles in einer verworfenen Transaktion.
 * OHNE202=1 entfernt die Regeln in der Transaktion (auch wenn 202 schon eingespielt ist): Dann muss die Probe an der Sperre rot werden.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b } = konten();
const schema = process.env.OHNE202 === '1'
  ? 'drop policy if exists nicht_gesperrt on public.community_beitrittsanfragen; drop policy if exists nicht_gesperrt on public.freundschaften;'
  : fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_202_sperre_anfragen.sql'), 'utf8');
const u = (n) => `20200000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [PRIVAT, EIGENE] = [u(1), u(2)];
let anzahl = 0;
const pruefe = (name, ausdruck) => { anzahl++; return `do $p$ begin if not coalesce((${ausdruck}), false) then raise exception 'FEHLT: %', $n$${name}$n$; end if; end $p$;\n`; };
const OHNE = process.env.OHNE202 === '1';
const verboten = (name, befehl) => { anzahl++; return `do $p$ declare c text := 'kein Fehler'; begin
  begin ${befehl}; raise exception 'ging durch' using errcode = 'PX202'; exception when others then c := sqlstate; end;
  if c <> '42501' then ${OHNE ? "if c <> 'PX202' then raise exception 'UNERWARTET: % (%)', $n$" + name + "$n$, c; end if; " + "perform set_config('p202.rot', concat(current_setting('p202.rot', true), E'\\n- ', $n$" + name + "$n$), true)" : `raise exception 'FEHLT: % (%)', $n$${name}$n$, c`}; end if; end $p$;\n`; };
const trifft = (name, befehl) => { anzahl++; return `do $p$ declare n int; begin ${befehl}; get diagnostics n = row_count; if n <> 1 then raise exception 'FEHLT: % (% Zeilen)', $n$${name}$n$, n; end if; end $p$;\n`; };
const als = (konto) => `reset role; select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true); set local role authenticated;\n`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);\n`;

const anfrage = `insert into public.community_beitrittsanfragen (community_id, user_id) values ('${PRIVAT}','${a}')`;
const anfrageWeg = `delete from public.community_beitrittsanfragen where community_id = '${PRIVAT}' and user_id = '${a}'`;
const freund = `insert into public.freundschaften (von, an) values ('${a}','${b}')`;
const freundWeg = `delete from public.freundschaften where von = '${a}' and an = '${b}'`;
const leer = `delete from public.freundschaften where '${a}' in (von, an) and '${b}' in (von, an);\n${anfrageWeg};\ndelete from public.profile_bans where user_id in ('${a}','${b}');\n`;
const sperre = (bereich, von = 'now()', bis = 'null', aufgehoben = false) => `delete from public.profile_bans where user_id = '${a}';
insert into public.profile_bans (user_id, bereich, grund, von_at, bis_at, aufgehoben) values ('${a}','${bereich}','Probe 202', ${von}, ${bis}, ${aufgehoben});\n`;
const beidesGeht = (wann) => als(a) + trifft(`${wann}: Beitrittsanfrage geht`, anfrage) + trifft(`${wann}: Befreunden geht`, freund) + trifft(`${wann}: Anfrage zurückziehen`, anfrageWeg) + trifft(`${wann}: Freundschaft zurückziehen`, freundWeg) + chef;

async function main() {
  const marker = 'Probe 202 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then raise exception 'Keine Testkonten'; end if; end $$;
delete from public.blocks where user_id in ('${a}','${b}');
insert into public.communities (id, name, visibility, created_by) values ('${PRIVAT}','Probe 202','private','${b}'), ('${EIGENE}','Probe 202 eigene','private','${a}');
${leer}`
  + beidesGeht('Ohne Sperre')
  // Gesperrt: beide Formen des Befreundens
  + sperre('alles') + als(a)
  + pruefe('Die App erkennt die eigene Sperre', 'public.nicht_gesperrt() is false')
  + verboten('Gesperrt: keine Beitrittsanfrage', anfrage)
  + chef + `update public.profiles set privat = true where id = '${b}';\n` + als(a) + verboten('Gesperrt: keine Freundschaftsanfrage an privates Profil', freund)
  + chef + `update public.profiles set privat = false where id = '${b}';\n` + als(a) + verboten('Gesperrt: kein sofortiges Befreunden bei öffentlichem Profil', freund)
  + verboten('Gesperrt: auch nicht unter fremdem Namen', `insert into public.freundschaften (von, an) values ('${b}','${a}')`)
  // Was bleiben soll
  + chef + `update public.profiles set privat = true where id in ('${a}','${b}');\n${anfrage};\n${freund};\n`
  + als(a) + pruefe('Gesperrt: eigene offene Anfragen bleiben lesbar', `exists (select 1 from public.community_beitrittsanfragen where community_id = '${PRIVAT}' and user_id = '${a}') and exists (select 1 from public.freundschaften where von = '${a}' and an = '${b}')`)
  + trifft('Gesperrt: Beitrittsanfrage zurückziehen geht', anfrageWeg) + trifft('Gesperrt: Freundschaftsanfrage zurückziehen geht', freundWeg)
  + als(b) + trifft('Das andere Konto fragt den Gesperrten', `insert into public.freundschaften (von, an) values ('${b}','${a}')`)
  + trifft('Das andere Konto fragt bei dessen Community an', `insert into public.community_beitrittsanfragen (community_id, user_id) values ('${EIGENE}','${b}')`)
  + als(a) + pruefe('Gesperrt: eingegangene Freundschaftsanfrage annehmen geht', `public.freundschaft_annehmen('${b}')`)
  + pruefe('Gesperrt: eingegangene Beitrittsanfrage annehmen geht', `public.beitrittsanfrage_annehmen('${EIGENE}','${b}')`)
  // Ablehnen: dieselben Anfragen noch einmal, diesmal weist der Gesperrte sie ab.
  + chef + `delete from public.freundschaften where '${a}' in (von, an) and '${b}' in (von, an);\ndelete from public.community_members where community_id = '${EIGENE}' and user_id = '${b}';\n`
  + als(b) + trifft('Zweite Freundschaftsanfrage an den Gesperrten', `insert into public.freundschaften (von, an) values ('${b}','${a}')`)
  + trifft('Zweite Beitrittsanfrage an dessen Community', `insert into public.community_beitrittsanfragen (community_id, user_id) values ('${EIGENE}','${b}')`)
  + als(a) + trifft('Gesperrt: Freundschaftsanfrage ablehnen geht', `delete from public.freundschaften where von = '${b}' and an = '${a}'`)
  + trifft('Gesperrt: Beitrittsanfrage ablehnen geht', `delete from public.community_beitrittsanfragen where community_id = '${EIGENE}' and user_id = '${b}'`)
  // Welche Sperre zählt
  + chef + leer + sperre('videos') + beidesGeht('Nur Videos gesperrt')
  + sperre('alles', "now() - interval '2 days'", "now() - interval '1 day'") + beidesGeht('Sperre abgelaufen')
  + sperre('alles', 'now()', 'null', true) + beidesGeht('Sperre aufgehoben')
  + `do $$ begin raise exception '${marker}%', current_setting('p202.rot', true); end $$;`;
  const e = await frage(sql, { erwarteterFehler: /./ });
  const text = String(e?.message ?? JSON.stringify(e));
  assert.ok(text.includes(marker), text);
  const rot = text.split(marker)[1].split('\n').filter((z) => z.startsWith('- '));
  if (OHNE) { console.log(`${rot.length} von 3 erwarteten Prüfungen rot:\n${rot.join('\n')}`); process.exitCode = 1; 
    const soll = ['Gesperrt: keine Beitrittsanfrage', 'Gesperrt: keine Freundschaftsanfrage an privates Profil', 'Gesperrt: kein sofortiges Befreunden bei öffentlichem Profil'];
    if (soll.join('|') !== rot.map((z) => z.slice(2)).join('|')) { console.error('FALSCH: Es sind nicht genau die drei erwarteten Fälle'); process.exitCode = 3; }
    return;
  }
  const rest = await frage(`select count(*)::int as n from public.communities where id in ('${PRIVAT}','${EIGENE}')`);
  assert.equal(rest[0].n, 0, 'Reste der Probe gefunden');
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 202, verworfen, Rest 0)`);
}
main().catch((e) => { console.error(e.message.slice(0, 1500)); process.exitCode = 1; });
