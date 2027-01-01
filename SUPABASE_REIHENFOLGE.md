# Welche Schema-Datei gewinnt

**Diese Datei ist die Antwort auf die Frage: „Ich muss etwas aus einer alten
Schema-Datei nachziehen — was mache ich dabei kaputt?"**

## Warum es sie gibt

Am 18.09.2026 haben fünf Regressionen hintereinander dieselbe Ursache gehabt:
eine Schema-Datei wurde nachträglich noch einmal eingespielt, und
`create or replace` beziehungsweise `drop policy` + `create policy` hat still
die **neuere** Fassung aus einer **anderen** Datei überschrieben.

Betroffen waren unter anderem:

- `"Medien lesen"` — die Ablage war danach wieder **ohne Anmeldung lesbar**
- `"Mitglieder hinzufuegen"` — die DM-Sperre aus Schema 22 war weg
- `"Nachricht senden"` — die Ein-Nachricht-Regel der Chat-Anfrage war weg
- `starter_inhalte()` — die Korrektur an der Merkliste war weg
- `finde_per_nummer()` — die Telefonsuche verglich wieder rohe Ziffern

Keine dieser Doppelungen meldet etwas. Die Datei läuft durch, die Datenbank
ist danach älter als vorher, und auffällig wird es erst, wenn irgendein
Prüflauf an ganz anderer Stelle umfällt.

## Die Regel

**Nie eine ganze alte Schema-Datei nachträglich einspielen.** Nur den Block,
den man wirklich braucht. Geht das nicht, hinterher alle Dateien nachziehen,
die in der Tabelle unten **rechts von** der eingespielten stehen.

Gegenprobe nach jedem Eingriff: `npm run test:schema`, danach
`npm run test:alles`.

## Die Doppelungen

`SUPABASE_SCHEMA.sql` ist die Basisdatei — dort entsteht jedes Objekt zuerst.
Die Spalte „gilt" nennt die Datei, die zuletzt läuft und damit gewinnt.

| Objekt | definiert in (Reihenfolge) | gilt |
|---|---|---|
| Funktion public.einwilligungen_offen() | SUPABASE_SCHEMA_52_geburtsdatum.sql → SUPABASE_SCHEMA_58_eltern_per_nummer.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (kein Blatt für „Eltern“ unter 18; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.einwilligung_entscheiden() | SUPABASE_SCHEMA_52_geburtsdatum.sql → SUPABASE_SCHEMA_106_einwilligung_fassung.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.meine_kinder() | SUPABASE_SCHEMA_106_einwilligung_fassung.sql → SUPABASE_SCHEMA_186_karten_standorte.sql | **SUPABASE_SCHEMA_186_karten_standorte.sql** (Einstellung der Friend-Map für Eltern; 106 neu eingespielt → 186 nachziehen) |
| Funktion public.eltern_anfragen() | SUPABASE_SCHEMA_52_geburtsdatum.sql → SUPABASE_SCHEMA_58_eltern_per_nummer.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.spendenstand() | SUPABASE_SCHEMA_71_spendenziel.sql → SUPABASE_SCHEMA_184_stream_spendenstand.sql → SUPABASE_SCHEMA_199_anfrage_und_spendenzeitraum.sql | **SUPABASE_SCHEMA_199_anfrage_und_spendenzeitraum.sql** (Beginn aus dem Profil; 71 oder 184 neu eingespielt → 199 nachziehen, sonst bestimmt ihn wieder der Aufrufer) |
| Funktion public.eltern_geeignet() | SUPABASE_SCHEMA_52_geburtsdatum.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.geburtsdatum_nachtragen() | SUPABASE_SCHEMA_52_geburtsdatum.sql → SUPABASE_SCHEMA_58_eltern_per_nummer.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.konto_stand() | SUPABASE_SCHEMA_52_geburtsdatum.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql → SUPABASE_SCHEMA_181_altkonten_geburtsdatum.sql | **SUPABASE_SCHEMA_181_altkonten_geburtsdatum.sql** (fehlende Zeile sperrt; ältere Datei neu eingespielt → 181 nachziehen) |
| Funktion public.mein_kontostand() | SUPABASE_SCHEMA_52_geburtsdatum.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql → SUPABASE_SCHEMA_181_altkonten_geburtsdatum.sql | **SUPABASE_SCHEMA_181_altkonten_geburtsdatum.sql** (fehlende Zeile sperrt; ältere Datei neu eingespielt → 181 nachziehen) |
| Funktion public.bildschirmzeit_eltern_von() | SUPABASE_SCHEMA_83_bildschirmzeit.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.ist_minderjaehrig() | SUPABASE_SCHEMA_85_personen_vorschlaege.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.inhalt_melden() | SUPABASE_SCHEMA_102_melden_moderation.sql → SUPABASE_SCHEMA_172_gesicht_melden.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.ist_moderator() | SUPABASE_SCHEMA_102_melden_moderation.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.massnahme_text() | SUPABASE_SCHEMA_102_melden_moderation.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.massnahme_text_meldend() | SUPABASE_SCHEMA_102_melden_moderation.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.meldung_entscheiden() | SUPABASE_SCHEMA_102_melden_moderation.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (Schema 200 ändert am Anker: Zeilensperre, 178 neu eingespielt → 200 nachziehen; G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.meldung_vorbelegen() | SUPABASE_SCHEMA_102_melden_moderation.sql → SUPABASE_SCHEMA_172_gesicht_melden.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion intern.datenauskunft() | SUPABASE_SCHEMA_167_datenexport.sql → SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql (Anker) → SUPABASE_SCHEMA_174_reservierungen_plus.sql (Anker) → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Constraint reports_kategorie_check | SUPABASE_SCHEMA_102_melden_moderation.sql → SUPABASE_SCHEMA_172_gesicht_melden.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Constraint reports_massnahme_check | SUPABASE_SCHEMA_102_melden_moderation.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (G15-2 Altersprüfung; ältere Datei neu eingespielt → 178 nachziehen) |
| Funktion public.mich_betreffende_entscheidungen() | SUPABASE_SCHEMA_102_melden_moderation.sql → SUPABASE_SCHEMA_178_alter_pruefen.sql | **SUPABASE_SCHEMA_178_alter_pruefen.sql** (abgeschlossene Altersprüfung steht als erledigt) |
| Funktion public.medium_sichtbar() | SUPABASE_SCHEMA_95_sicherheit.sql → SUPABASE_SCHEMA_128_private_kontaktbilder.sql → SUPABASE_SCHEMA_133_karussell.sql | **SUPABASE_SCHEMA_133_karussell.sql** (Fassung 128 + Medienliste `posts.medien`; 128 neu eingespielt → 133 nachziehen) |
| Funktion public.bunny_objekt_vorgaben() | SUPABASE_SCHEMA_115_bunny_medienvertrag.sql → SUPABASE_SCHEMA_116_bunny_altmedien.sql | **SUPABASE_SCHEMA_116_bunny_altmedien.sql** |
| Funktion public.bunny_ursprung_frei() | SUPABASE_SCHEMA_115_bunny_medienvertrag.sql → SUPABASE_SCHEMA_116_bunny_altmedien.sql | **SUPABASE_SCHEMA_116_bunny_altmedien.sql** |
| Funktion public.bunny_umzug_loeschmarke() | SUPABASE_SCHEMA_116_bunny_altmedien.sql → SUPABASE_SCHEMA_177_konto_loeschen_medien.sql | **SUPABASE_SCHEMA_177_konto_loeschen_medien.sql** (Marke gelöschter Konten darf weg; 116 neu eingespielt → 177 nachziehen) |
| Funktion public.konto_loeschen() | SUPABASE_SCHEMA_103_konto_loeschen_auskunft.sql → SUPABASE_SCHEMA_177_konto_loeschen_medien.sql | **SUPABASE_SCHEMA_177_konto_loeschen_medien.sql** (Dateien vormerken statt abbrechen; 103 neu eingespielt → 177 nachziehen) |
| Funktion public.konto_loeschen_ausfuehren() | SUPABASE_SCHEMA_103_konto_loeschen_auskunft.sql → SUPABASE_SCHEMA_177_konto_loeschen_medien.sql | **SUPABASE_SCHEMA_177_konto_loeschen_medien.sql** (Dateien vormerken statt abbrechen; 103 neu eingespielt → 177 nachziehen. 200 sperrt zuvor die Meldungen. 203 nimmt zuerst die Reaktionssperre. Nach 177 daher 200 und 203 nachziehen) |
| Funktion public.darf_markieren() | SUPABASE_SCHEMA_20_sichtbarkeit_rest.sql → SUPABASE_SCHEMA_86_markierungen.sql | **SUPABASE_SCHEMA_86_markierungen.sql** |
| Funktion public.darf_story_markieren() | SUPABASE_SCHEMA_68_storys.sql → SUPABASE_SCHEMA_86_markierungen.sql | **SUPABASE_SCHEMA_86_markierungen.sql** |
| Funktion public.story_markierbar() | SUPABASE_SCHEMA_68_storys.sql → SUPABASE_SCHEMA_86_markierungen.sql → SUPABASE_SCHEMA_87_entsperrcode_kontakte_minderjaehrige.sql | **SUPABASE_SCHEMA_87_entsperrcode_kontakte_minderjaehrige.sql** |
| Funktion public.darf_markieren_person() | SUPABASE_SCHEMA_86_markierungen.sql → SUPABASE_SCHEMA_87_entsperrcode_kontakte_minderjaehrige.sql | **SUPABASE_SCHEMA_87_entsperrcode_kontakte_minderjaehrige.sql** |
| Funktion public.markierung_vorschlaege() | SUPABASE_SCHEMA_86_markierungen.sql → SUPABASE_SCHEMA_87_entsperrcode_kontakte_minderjaehrige.sql → SUPABASE_SCHEMA_197_sperren_und_rechte.sql | **SUPABASE_SCHEMA_197_sperren_und_rechte.sql** (Blockierung je Bereich, samt Profilbild aus 155; 86/87/155 neu eingespielt → 197 nachziehen) |
| Funktion public.markierungen_abgleichen() | SUPABASE_SCHEMA_86_markierungen.sql → SUPABASE_SCHEMA_197_sperren_und_rechte.sql | **SUPABASE_SCHEMA_197_sperren_und_rechte.sql** (Blockierung je Bereich; 86 neu eingespielt → 197 nachziehen) |
| Funktion public.kanal_ereignis_aendern() | SUPABASE_SCHEMA_189_chatkarten.sql → SUPABASE_SCHEMA_197_sperren_und_rechte.sql | **SUPABASE_SCHEMA_197_sperren_und_rechte.sql** (vierter Wert `p_stand`; 189 neu eingespielt → 197 nachziehen, sonst gibt es zwei Fassungen und die alte vergleicht nicht) |
| Funktion public.personen_vorschlaege() | SUPABASE_SCHEMA_85_personen_vorschlaege.sql → SUPABASE_SCHEMA_87_entsperrcode_kontakte_minderjaehrige.sql | **SUPABASE_SCHEMA_87_entsperrcode_kontakte_minderjaehrige.sql** |
| Funktion intern.nachrichtenfrist_setzen() | SUPABASE_SCHEMA_163_nachrichtenfrist.sql → SUPABASE_SCHEMA_164_nachrichtenfrist_bereiche.sql → SUPABASE_SCHEMA_187_chat_einstellungen.sql | **SUPABASE_SCHEMA_187_chat_einstellungen.sql** (Datenschutz-Hinweise laufen nicht ab; 163/164 neu eingespielt → 187 nachziehen) |
| Constraints für Mitteilungsart und Zieltyp | Schema 2 → 5 → 49 → 57 → 90/97/98 → 131/150 → 165 | **SUPABASE_SCHEMA_165_videoeinstellungen.sql** (ergänzt Profilglocke und Querformatziel) |
| Funktion public.bildschirmzeit_pruefen() | SUPABASE_SCHEMA_83_bildschirmzeit.sql → SUPABASE_SCHEMA_161_bildschirmzeit_e16_8.sql | **SUPABASE_SCHEMA_161_bildschirmzeit_e16_8.sql** (E16-8: ueberziehen, pauseDauer, pauseBereiche) |
| Funktion public.bildschirmzeit_lockerer() | SUPABASE_SCHEMA_83_bildschirmzeit.sql → SUPABASE_SCHEMA_161_bildschirmzeit_e16_8.sql | **SUPABASE_SCHEMA_161_bildschirmzeit_e16_8.sql** |
| Funktion public.bildschirmzeit_mehr() | SUPABASE_SCHEMA_83_bildschirmzeit.sql → SUPABASE_SCHEMA_161_bildschirmzeit_e16_8.sql → SUPABASE_SCHEMA_162_bildschirmzeit_e16_8_gegenpruefung.sql | **SUPABASE_SCHEMA_162_bildschirmzeit_e16_8_gegenpruefung.sql** (Anzahl/Minuten aus den Regeln, Auszeit je Fenster, zeitzonenfest, Doppelklick einmal) |
| Funktion public.bildschirmzeit_setzen() | SUPABASE_SCHEMA_83_bildschirmzeit.sql → SUPABASE_SCHEMA_162_bildschirmzeit_e16_8_gegenpruefung.sql | **SUPABASE_SCHEMA_162_bildschirmzeit_e16_8_gegenpruefung.sql** (Sperre je Zielkonto) |
| Funktion public.bildschirmzeit_stand() | SUPABASE_SCHEMA_83_bildschirmzeit.sql → SUPABASE_SCHEMA_87_entsperrcode_kontakte_minderjaehrige.sql | **SUPABASE_SCHEMA_87_entsperrcode_kontakte_minderjaehrige.sql** |
| Funktion public.bildschirmzeit_entsperren() | SUPABASE_SCHEMA_83_bildschirmzeit.sql → SUPABASE_SCHEMA_87_entsperrcode_kontakte_minderjaehrige.sql → SUPABASE_SCHEMA_96_entsperrcode_frei.sql | **SUPABASE_SCHEMA_96_entsperrcode_frei.sql** (live seit 17.10.; Code frei ab 4 Zeichen, Tagesbremse 20 Fehlversuche) |
| Funktion public.konto_freigegeben() | SUPABASE_SCHEMA_52_geburtsdatum.sql → SUPABASE_SCHEMA_141_sicherheit_e16_4.sql | **SUPABASE_SCHEMA_141_sicherheit_e16_4.sql** (E16-4: zusätzlich intern.sitzung_gueltig() — abgemeldete Sitzung und fehlender Zwei-Faktor-Code. **Schema 52 neu einspielen schaltet beides still ab**) |
| Funktion intern.sitzung_gueltig() | SUPABASE_SCHEMA_141_sicherheit_e16_4.sql → SUPABASE_SCHEMA_147_sitzung_schnell.sql | **SUPABASE_SCHEMA_147_sitzung_schnell.sql** (gleiche Logik als plpgsql, 0,38 → 0,04 ms je Aufruf; 141 neu einspielen macht sie wieder langsam) |
| Funktion public.spendencode_aus_entsperrcode() | SUPABASE_SCHEMA_141_sicherheit_e16_4.sql → SUPABASE_SCHEMA_145_kopplung_atomar.sql | **SUPABASE_SCHEMA_145_kopplung_atomar.sql**, live zusätzlich mit der Kontosperre, die SUPABASE_SCHEMA_146_koppeln_atomar.sql per Ersetzung einfügt — 145 neu einspielen nimmt sie weg, danach 146 erneut |
| Funktion public.entsperrcode_setzen() | SUPABASE_SCHEMA_83_bildschirmzeit.sql → SUPABASE_SCHEMA_96_entsperrcode_frei.sql | **SUPABASE_SCHEMA_96_entsperrcode_frei.sql** (live seit 17.10.; 87 hat sie nicht neu angelegt) |
| Funktion public.alter_bei_anmeldung() | SUPABASE_SCHEMA_52_geburtsdatum.sql → SUPABASE_SCHEMA_58_eltern_per_nummer.sql | **SUPABASE_SCHEMA_58_eltern_per_nummer.sql** |
| Funktion public.einwilligungen_offen() | SUPABASE_SCHEMA_52_geburtsdatum.sql → SUPABASE_SCHEMA_58_eltern_per_nummer.sql | **SUPABASE_SCHEMA_58_eltern_per_nummer.sql** |
| Funktion public.benachrichtige() | SUPABASE_SCHEMA_2.sql → SUPABASE_SCHEMA_23_audit.sql → SUPABASE_SCHEMA_78_stumm_mitteilungen.sql | **SUPABASE_SCHEMA_78_stumm_mitteilungen.sql** |
| Funktion public.mitteilung_anlegen() | SUPABASE_SCHEMA_44_mitteilungen.sql → SUPABASE_SCHEMA_78_stumm_mitteilungen.sql | **SUPABASE_SCHEMA_78_stumm_mitteilungen.sql** |
| Funktion public.sichtbar_fuer() | SUPABASE_SCHEMA_11_handbuch.sql → SUPABASE_SCHEMA_76_likes_nur_follower.sql → SUPABASE_SCHEMA_148_sichtbarkeit_listen_bereiche.sql | **SUPABASE_SCHEMA_148_sichtbarkeit_listen_bereiche.sql** (getrennte Ausnahmelisten, nur_kontakte; 150 ergänzt „angenommen“ per DO-Block — 148 neu eingespielt → 150 nachziehen) |
| Funktion public.mitteilung_bei_story_markierung() | SUPABASE_SCHEMA_68_storys.sql → SUPABASE_SCHEMA_75_story_markierung_im_chat.sql → SUPABASE_SCHEMA_194_videos_story_umfrage_freunde.sql | **SUPABASE_SCHEMA_194_videos_story_umfrage_freunde.sql** |
| Funktion public.spendencode_setzen() | SUPABASE_SCHEMA_72_zahlung_spendencode.sql → SUPABASE_SCHEMA_77_spendenpin_doppelt.sql | **SUPABASE_SCHEMA_77_spendenpin_doppelt.sql** |
| Funktion public.sammlung_inhalt_pruefen() | SUPABASE_SCHEMA_46_sammlungen.sql → SUPABASE_SCHEMA_80_sammlung_nur_eigenes.sql | **SUPABASE_SCHEMA_80_sammlung_nur_eigenes.sql** |
| Funktion public.feed_rang() | SUPABASE_SCHEMA_51_feed_rang.sql → SUPABASE_SCHEMA_82_feed_lenkung.sql → SUPABASE_SCHEMA_122_rpc_nur_sichtbare_beitraege.sql → SUPABASE_SCHEMA_129_video_negativ.sql → SUPABASE_SCHEMA_134_paket9_gegenpruefung.sql | **SUPABASE_SCHEMA_134_paket9_gegenpruefung.sql** (Fassung 129 + nur lesbare Negativquellen, Schema 149 setzt die Videos-Sperre, Schema 204 bündelt die Abfragen) |
| Funktion public.bunny_medium_referenziert() | SUPABASE_SCHEMA_115_bunny_medienvertrag.sql → SUPABASE_SCHEMA_133_karussell.sql → SUPABASE_SCHEMA_175_chatfotos.sql → SUPABASE_SCHEMA_180_karussellbeleg_upload_vormerkung.sql | **SUPABASE_SCHEMA_180_karussellbeleg_upload_vormerkung.sql** (Fassung 175 + alle Bilder des Belegs) |
| Funktion public.gemeldetes_medium() | SUPABASE_SCHEMA_102_melden_moderation.sql → SUPABASE_SCHEMA_180_karussellbeleg_upload_vormerkung.sql | **SUPABASE_SCHEMA_180_karussellbeleg_upload_vormerkung.sql** (alle Bilder des Belegs; 102 neu eingespielt → 180 nachziehen) |
| Funktion public.medien_loeschauftraege_holen() | SUPABASE_SCHEMA_177_konto_loeschen_medien.sql → SUPABASE_SCHEMA_180_karussellbeleg_upload_vormerkung.sql → SUPABASE_SCHEMA_187_chat_einstellungen.sql | **SUPABASE_SCHEMA_187_chat_einstellungen.sql** (Dateien abgelaufener Nachrichten; 177/180 neu eingespielt → 187 nachziehen) |
| Funktion public.medien_loeschauftraege_erledigt() | SUPABASE_SCHEMA_177_konto_loeschen_medien.sql → SUPABASE_SCHEMA_187_chat_einstellungen.sql | **SUPABASE_SCHEMA_187_chat_einstellungen.sql** (Fristaufträge räumen auch medien_objekte) |
| Funktion public.mitteilung_stumm() | SUPABASE_SCHEMA_78_stumm_mitteilungen.sql → SUPABASE_SCHEMA_187_chat_einstellungen.sql | **SUPABASE_SCHEMA_187_chat_einstellungen.sql** (abgelaufenes Stumm zählt nicht) |
| Funktion public.chat_spalten_schuetzen() | SUPABASE_SCHEMA_95_sicherheit.sql → SUPABASE_SCHEMA_187_chat_einstellungen.sql | **SUPABASE_SCHEMA_187_chat_einstellungen.sql** (chats.datenschutz geschützt) |
| Funktion public.medienreferenz_pruefen() | SUPABASE_SCHEMA_117_medienreferenz_eigen.sql → SUPABASE_SCHEMA_187_chat_einstellungen.sql → SUPABASE_SCHEMA_198_kanal_stern_zuschauer_wortfilter.sql | **SUPABASE_SCHEMA_198_kanal_stern_zuschauer_wortfilter.sql** (Vorlage auch aus einem lesbaren Unterthema; 117 oder 187 neu eingespielt → 198 nachziehen) |
| Funktion public.profil_links_abgleichen() | SUPABASE_SCHEMA_88_profilseite.sql → SUPABASE_SCHEMA_198_kanal_stern_zuschauer_wortfilter.sql | **SUPABASE_SCHEMA_198_kanal_stern_zuschauer_wortfilter.sql** (Einzelfeld leeren entfernt nur den ersten Link; 88 neu eingespielt → 198 nachziehen) |
| Funktion public.mitteilung_bei_storylike() | SUPABASE_SCHEMA_44_mitteilungen.sql → SUPABASE_SCHEMA_188_storys.sql | **SUPABASE_SCHEMA_188_storys.sql** (Hinweis im Chat, sonst Mitteilung) |
| Funktion intern.datenschutz_hinweis_fest() | SUPABASE_SCHEMA_187_chat_einstellungen.sql → SUPABASE_SCHEMA_189_chatkarten.sql | **SUPABASE_SCHEMA_189_chatkarten.sql** (schützt auch die Karte einer Standortanfrage) |
| Funktion public.chat_antwort_nimmt_an() | SUPABASE_SCHEMA_21_chatanfrage.sql → SUPABASE_SCHEMA_188_storys.sql | **SUPABASE_SCHEMA_188_storys.sql** (Hinweise nehmen keine Anfrage an) |
| Funktion public.story_like_sichtbar() | SUPABASE_SCHEMA_84_likes_wirkt.sql → SUPABASE_SCHEMA_188_storys.sql | **SUPABASE_SCHEMA_188_storys.sql** (nur Person selbst und Besitzer der Story) |
| Auslöser medienreferenz_pruefen auf posts | SUPABASE_SCHEMA_117_medienreferenz_eigen.sql → SUPABASE_SCHEMA_133_karussell.sql | **SUPABASE_SCHEMA_133_karussell.sql** (zusätzlich `update of medien`) |
| Auslöser video_beleg_pruefen auf posts | SUPABASE_SCHEMA_132_video_uploadbeleg.sql → SUPABASE_SCHEMA_133_karussell.sql | **SUPABASE_SCHEMA_133_karussell.sql** (zusätzlich `update of medien`) |
| Funktion public.video_beleg_pruefen() | SUPABASE_SCHEMA_132_video_uploadbeleg.sql → SUPABASE_SCHEMA_134_paket9_gegenpruefung.sql → SUPABASE_SCHEMA_135_paket9_gegenpruefung2.sql → SUPABASE_SCHEMA_136_paket9_runde3.sql → SUPABASE_SCHEMA_137_livestream_dauer.sql | **SUPABASE_SCHEMA_137_livestream_dauer.sql** (dauerhafte, vollständige Livestream-Dauer) |
| Funktion public.karussell_pruefen() | SUPABASE_SCHEMA_133_karussell.sql → SUPABASE_SCHEMA_135_paket9_gegenpruefung2.sql | **SUPABASE_SCHEMA_135_paket9_gegenpruefung2.sql** (nur posts/ und beispiel/) |
| Funktion public.meine_kontoanalysen() | SUPABASE_SCHEMA_130_kontoanalysen.sql → SUPABASE_SCHEMA_135_paket9_gegenpruefung2.sql → SUPABASE_SCHEMA_136_paket9_runde3.sql | **SUPABASE_SCHEMA_136_paket9_runde3.sql** (Aufrufe = Zuschauer-Tage, ohne Nulltupel) |
| Funktion public.konto_sichtung_messen() | SUPABASE_SCHEMA_130_kontoanalysen.sql → SUPABASE_SCHEMA_134_paket9_gegenpruefung.sql | **SUPABASE_SCHEMA_134_paket9_gegenpruefung.sql** (1 Aufruf/5 Min je Tag) |
| Regel post_upload_loeschsperre (storage.objects) | SUPABASE_SCHEMA_132_video_uploadbeleg.sql → SUPABASE_SCHEMA_134_paket9_gegenpruefung.sql | **SUPABASE_SCHEMA_134_paket9_gegenpruefung.sql** (alle Beitragsdateien) |
| Funktion public.impression_vermerken() | SUPABASE_SCHEMA_28_impressionen.sql → SUPABASE_SCHEMA_122_rpc_nur_sichtbare_beitraege.sql | **SUPABASE_SCHEMA_122_rpc_nur_sichtbare_beitraege.sql** (Fassung 28 + still nichts bei unlesbarem Beitrag) |
| Funktion public.spende_senden() | SUPABASE_SCHEMA_72_zahlung_spendencode.sql → SUPABASE_SCHEMA_101_freigabe_nummer_spende.sql → SUPABASE_SCHEMA_122_rpc_nur_sichtbare_beitraege.sql | **SUPABASE_SCHEMA_122_rpc_nur_sichtbare_beitraege.sql** (Fassung 101 + p_post muss lesbar sein) |
| Funktion public.interessenbild() | SUPABASE_SCHEMA_51_feed_rang.sql → SUPABASE_SCHEMA_82_feed_lenkung.sql | **SUPABASE_SCHEMA_82_feed_lenkung.sql** (Kasten 24: nur eigenes Bild, Signale erst ab Neustart) |
| Funktion public.community_sichtbar() | SUPABASE_SCHEMA_5.sql → SUPABASE_SCHEMA_7_testkonto.sql | **SUPABASE_SCHEMA_7_testkonto.sql** |
| Funktion public.darf_angeschrieben_werden() | SUPABASE_SCHEMA_22_dm_sperre.sql → SUPABASE_SCHEMA_27_sichtbarkeitspruefer.sql → SUPABASE_SCHEMA_125_helfer_orakel_intern.sql | **SUPABASE_SCHEMA_125_helfer_orakel_intern.sql** (nur fürs eigene Konto) |
| Funktion public.anfrage_erlaubt() | SUPABASE_SCHEMA_21_chatanfrage.sql → SUPABASE_SCHEMA_125_helfer_orakel_intern.sql → SUPABASE_SCHEMA_199_anfrage_und_spendenzeitraum.sql | **SUPABASE_SCHEMA_199_anfrage_und_spendenzeitraum.sql** (nur eigener Chat/Absender, eine Nachricht je Paar statt je Chat) |
| Funktion public.chat_anfrage_setzen() | SUPABASE_SCHEMA_21_chatanfrage.sql → SUPABASE_SCHEMA_199_anfrage_und_spendenzeitraum.sql | **SUPABASE_SCHEMA_199_anfrage_und_spendenzeitraum.sql** (Reihenfolge des Eintragens egal; 21 neu eingespielt → 199 nachziehen) |
| Funktion public.darf_mitglied_werden() | SUPABASE_SCHEMA_22_dm_sperre.sql → SUPABASE_SCHEMA_57_messenger_nur_mit_zustimmung.sql → SUPABASE_SCHEMA_95_sicherheit.sql → SUPABASE_SCHEMA_120_gruppen_einstellung_lesbar.sql | **SUPABASE_SCHEMA_120_gruppen_einstellung_lesbar.sql** (Fassung 95, Einstellung über Definer-Hilfe `darf_in_gruppe_holen`; 95 neu eingespielt → 120 nachziehen) |
| Funktion public.darf_schreiben() | SUPABASE_SCHEMA_19_sichtbarkeit_wirkt.sql → SUPABASE_SCHEMA_95_sicherheit.sql | **SUPABASE_SCHEMA_95_sicherheit.sql** (live seit 17.10.; seit 125 als intern.darf_schreiben, Fassung 149 mit Sperre je Chat-Bereich) |
| Regel "Folgen lesen" auf public.follows | SUPABASE_SCHEMA_5.sql → SUPABASE_SCHEMA_150_privates_profil_profiltexte.sql | **SUPABASE_SCHEMA_150_privates_profil_profiltexte.sql** (offene Folgeanfragen nur für die Beteiligten) |
| Funktion public.beitrag_lesbar() | SUPABASE_SCHEMA_119_nur_sichtbare_beitraege.sql → SUPABASE_SCHEMA_150_privates_profil_profiltexte.sql → SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql | **SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql** (privates Profil, Videos-Sperre) |
| Funktion public.mitteilung_bei_folgen() | SUPABASE_SCHEMA_44_mitteilungen.sql → SUPABASE_SCHEMA_150_privates_profil_profiltexte.sql | **SUPABASE_SCHEMA_150_privates_profil_profiltexte.sql** (Folgeanfrage) |
| Funktion public.folgen_vorgaben() | SUPABASE_SCHEMA_150_privates_profil_profiltexte.sql → SUPABASE_SCHEMA_152_folgeanfrage_vorgabe_fix.sql | **SUPABASE_SCHEMA_152_folgeanfrage_vorgabe_fix.sql** (auth.uid() statt current_user) |
| Funktion public.folgen_angenommen_fest() | SUPABASE_SCHEMA_150_privates_profil_profiltexte.sql → SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql | **SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql** (auch Bezugsspalten fest) |
| Funktion public.profil_texte() | SUPABASE_SCHEMA_150_privates_profil_profiltexte.sql → SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql | **SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql** (Aufrufer freigegeben) |
| Funktion public.freundschaft_bei_blockierung() | SUPABASE_SCHEMA_98_freundschaften.sql → SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql | **SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql** (nur Communitys-Sperre) |
| Funktion public.beitrittsanfrage_bei_blockierung() | SUPABASE_SCHEMA_97_mitglieder_beitritt.sql → SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql | **SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql** (nur Communitys-Sperre) |
| Funktion public.mitteilung_weg_bei_folgen() | SUPABASE_SCHEMA_61_mitteilung_zuruecknehmen.sql → SUPABASE_SCHEMA_150_privates_profil_profiltexte.sql | **SUPABASE_SCHEMA_150_privates_profil_profiltexte.sql** |
| Funktion intern.darf_in_gruppe_holen() | SUPABASE_SCHEMA_120_gruppen_einstellung_lesbar.sql → SUPABASE_SCHEMA_148_sichtbarkeit_listen_bereiche.sql | **SUPABASE_SCHEMA_148_sichtbarkeit_listen_bereiche.sql** (zweistellig je Bereich; einstellige Fassung ruft sie) |
| Funktion public.fuehrt_als_kontakt() | SUPABASE_SCHEMA_21_chatanfrage.sql → SUPABASE_SCHEMA_95_sicherheit.sql | **SUPABASE_SCHEMA_95_sicherheit.sql** (live seit 17.10.) |
| Funktion public.darf_herunterladen() | SUPABASE_SCHEMA_20_sichtbarkeit_rest.sql → SUPABASE_SCHEMA_27_sichtbarkeitspruefer.sql | **SUPABASE_SCHEMA_27_sichtbarkeitspruefer.sql** |
| Funktion public.finde_per_nummer() | SUPABASE_SCHEMA_23_audit.sql → SUPABASE_SCHEMA_24_telefon.sql → SUPABASE_SCHEMA_38_nummer_bremse.sql → SUPABASE_SCHEMA_57_messenger_nur_mit_zustimmung.sql | **SUPABASE_SCHEMA_57_messenger_nur_mit_zustimmung.sql** |
| Funktion public.handle_reservieren() | SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql → SUPABASE_SCHEMA_174_reservierungen_plus.sql | **SUPABASE_SCHEMA_174_reservierungen_plus.sql** (5 bezahlt / 8 mit Plus) |
| Funktion public.meine_handle_reservierung() | SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql → SUPABASE_SCHEMA_174_reservierungen_plus.sql | **SUPABASE_SCHEMA_174_reservierungen_plus.sql** (älteste von mehreren) |
| Funktion public.handle_frei() | SUPABASE_SCHEMA_4.sql → SUPABASE_SCHEMA_39_anonyme_bremse.sql → SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql | **SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql** (Bremse aus 39 + „reserviert“) |
| Funktion public.handle_aendern() | SUPABASE_SCHEMA_4.sql → SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql | **SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql** |
| Funktion public.freier_handle() | SUPABASE_SCHEMA_3.sql → SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql | **SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql** |
| Funktion public.handle_new_user() | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_3.sql → SUPABASE_SCHEMA_4.sql → SUPABASE_SCHEMA_34_telefon_pflicht.sql → SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql | **SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql** (Telefonlogik aus 34 unverändert) |
| Funktion public.einladung_annehmen() | SUPABASE_SCHEMA_99_erstellen_einladung.sql → SUPABASE_SCHEMA_193_jugendschutz_hilfe.sql | **SUPABASE_SCHEMA_193_jugendschutz_hilfe.sql** (Prüfung in `intern.einladung_pruefen()`) |
| Funktion public.kommentar_bezug_fest() | SUPABASE_SCHEMA_92_kommentar_antworten.sql → SUPABASE_SCHEMA_158_kommentarantworten_erhalten.sql | **SUPABASE_SCHEMA_158_kommentarantworten_erhalten.sql** |
| Funktion public.liker_namen() | SUPABASE_SCHEMA_20_sichtbarkeit_rest.sql → SUPABASE_SCHEMA_23_audit.sql → SUPABASE_SCHEMA_65_likes_sichtbarkeit.sql | **SUPABASE_SCHEMA_65_likes_sichtbarkeit.sql** (nur noch Gefolgte, Besitzer sieht alle) |
| Funktion public.mitteilung_weg_bei_kommentar_antwort() | SUPABASE_SCHEMA_92_kommentar_antworten.sql → SUPABASE_SCHEMA_159_kommentarantwort_mitteilung.sql | **SUPABASE_SCHEMA_159_kommentarantwort_mitteilung.sql** |
| Funktion public.meine_kontaktnummern() | SUPABASE_SCHEMA_23_audit.sql → SUPABASE_SCHEMA_57_messenger_nur_mit_zustimmung.sql | **SUPABASE_SCHEMA_57_messenger_nur_mit_zustimmung.sql** |
| Funktion public.nummer_frei() | SUPABASE_SCHEMA_34_telefon_pflicht.sql → SUPABASE_SCHEMA_39_anonyme_bremse.sql | **SUPABASE_SCHEMA_39_anonyme_bremse.sql** |
| Funktion public.on_contact() | SUPABASE_SCHEMA_2.sql → SUPABASE_SCHEMA_44_mitteilungen.sql → SUPABASE_SCHEMA_57_messenger_nur_mit_zustimmung.sql | **SUPABASE_SCHEMA_57_messenger_nur_mit_zustimmung.sql** |
| Funktion public.ist_testkonto() | SUPABASE_SCHEMA_62_nur_eigene_testkonten.sql → SUPABASE_SCHEMA_138_kontenpool.sql | **SUPABASE_SCHEMA_138_kontenpool.sql** (Kontenpool: 8 Testkonten, Liste gleich in app/test/_nur_testkonten.js) |
| Funktion public.starter_inhalte() | SUPABASE_SCHEMA_5.sql → SUPABASE_SCHEMA_7_testkonto.sql → SUPABASE_SCHEMA_23_sicherheit.sql | **SUPABASE_SCHEMA_23_sicherheit.sql** (Schema 17, 60 und 62 schreiben sie am Anker um; 62 sperrt echte Konten aus; 138 ersetzt die Adressliste beim Testkommentar durch ist_testkonto()); 139 hängt vor `-- --- Kontakte` dieselbe Advisory-Sperre |
| Funktion public.story_in_videos_zuruecknehmen() | SUPABASE_SCHEMA_30_story_in_videos.sql → SUPABASE_SCHEMA_36_story_getrennt.sql → SUPABASE_SCHEMA_68_storys.sql → SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql | **SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql** (öffnet kein neues Ziel) |
| Funktion public.storys_aus_videos_nehmen() | SUPABASE_SCHEMA_36_story_getrennt.sql → SUPABASE_SCHEMA_68_storys.sql → SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql | **SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql** |
| Funktion public.testbestand_profilaufrufe() | SUPABASE_SCHEMA_17_testbestand_statistik.sql → SUPABASE_SCHEMA_23_sicherheit.sql | **SUPABASE_SCHEMA_23_sicherheit.sql** |
| Funktion public.zuruecksetzen() | SUPABASE_SCHEMA_5.sql → SUPABASE_SCHEMA_13_zuruecksetzen_handbuch.sql → SUPABASE_SCHEMA_14_chatstau.sql → SUPABASE_SCHEMA_23_sicherheit.sql → SUPABASE_SCHEMA_47_sammlungen_testbestand.sql | **SUPABASE_SCHEMA_47_sammlungen_testbestand.sql** (Schema 62 schreibt sie am Anker um: nur Testkonten; SUPABASE_SCHEMA_85_personen_vorschlaege.sql hängt am Anker `delete from public.follows` das Leeren von vorschlag_entfernt an; SUPABASE_SCHEMA_87_entsperrcode_kontakte_minderjaehrige.sql hängt dahinter das Leeren von telefonbuch an; SUPABASE_SCHEMA_88_profilseite.sql — **Entwurf, noch nicht eingespielt (Supabase-Sperre)** — hängt am Anker `geburtsdatum = null` das Zurücksetzen von pronomen und links an); SUPABASE_SCHEMA_139_reset_sperre.sql hängt vor den Anker `-- Eigene Inhalte …` eine Advisory-Sperre (Resets nacheinander, Kontenpool); SUPABASE_SCHEMA_156_reset_folgt_privaten_beispielprofilen.sql hängt am Anker `delete from public.follows` das angenommene Folgen privater Beispielprofile an |
| Funktion public.zuruecksetzen_einstellungen() | SUPABASE_SCHEMA_16_einstellungen.sql → SUPABASE_SCHEMA_23_sicherheit.sql → SUPABASE_SCHEMA_83_bildschirmzeit.sql | **SUPABASE_SCHEMA_83_bildschirmzeit.sql** |
| Regel "stories_im_highlight" auf public.stories | SUPABASE_SCHEMA_46_sammlungen.sql → SUPABASE_SCHEMA_48_highlight_sichtbarkeit.sql | **SUPABASE_SCHEMA_48_highlight_sichtbarkeit.sql** |
| Regel "Aktuelle Storys lesen" auf public.stories | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_7_testkonto.sql → SUPABASE_SCHEMA_19_sichtbarkeit_wirkt.sql → SUPABASE_SCHEMA_68_storys.sql → SUPABASE_SCHEMA_188_storys.sql | **SUPABASE_SCHEMA_188_storys.sql** (Schema 68 plus Beispielstorys nur für Testkonten) |
| Regel "Markierung entfernen" auf public.post_tags | SUPABASE_SCHEMA_20_sichtbarkeit_rest.sql → SUPABASE_SCHEMA_123_regelhelfer_intern.sql | **SUPABASE_SCHEMA_123_regelhelfer_intern.sql** (ruft intern.darf_markierung_loesen; 20 neu eingespielt → 123 nachziehen) |
| Regel "Beitraege lesen" auf public.posts | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_7_testkonto.sql | **SUPABASE_SCHEMA_7_testkonto.sql** |
| Regel "Communitys lesen" auf public.communities | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_7_testkonto.sql → SUPABASE_SCHEMA_97_mitglieder_beitritt.sql | **SUPABASE_SCHEMA_97_mitglieder_beitritt.sql** |
| Regel "Eigene Chats aendern" auf public.chats | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_23_sicherheit.sql | **SUPABASE_SCHEMA_23_sicherheit.sql** |
| Regel "Eigene Chats lesen" auf public.chats | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_7_testkonto.sql | **SUPABASE_SCHEMA_7_testkonto.sql** |
| Regel "Eigene Nachricht aendern" auf public.messages | SUPABASE_SCHEMA_11_handbuch.sql → SUPABASE_SCHEMA_23_sicherheit.sql | **SUPABASE_SCHEMA_23_sicherheit.sql** |
| Regel "Eigene Streaks fortschreiben" auf public.insight_streaks | SUPABASE_SCHEMA_11_handbuch.sql → SUPABASE_SCHEMA_23_sicherheit.sql | **SUPABASE_SCHEMA_23_sicherheit.sql** |
| Regel "Eigene und empfangene Insights lesen" auf public.insights | SUPABASE_SCHEMA_11_handbuch.sql → SUPABASE_SCHEMA_12_insight_rekursion.sql | **SUPABASE_SCHEMA_12_insight_rekursion.sql** |
| Regel "Eigenen Insight aendern" auf public.insights | SUPABASE_SCHEMA_11_handbuch.sql → SUPABASE_SCHEMA_23_sicherheit.sql | **SUPABASE_SCHEMA_23_sicherheit.sql** |
| Regel "Eigenes Profil aendern" auf public.profiles | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_23_sicherheit.sql | **SUPABASE_SCHEMA_23_sicherheit.sql** |
| Regel "Empfaenger eintragen" auf public.insight_recipients | SUPABASE_SCHEMA_11_handbuch.sql → SUPABASE_SCHEMA_12_insight_rekursion.sql → SUPABASE_SCHEMA_95_sicherheit.sql | **SUPABASE_SCHEMA_95_sicherheit.sql** (live seit 17.10.: Insights nur an Kontakte) |
| Regel "Eigene Reaktion setzen" auf public.message_reactions | SUPABASE_SCHEMA_11_handbuch.sql → SUPABASE_SCHEMA_95_sicherheit.sql | **SUPABASE_SCHEMA_95_sicherheit.sql** (live seit 17.10.) |
| Regel "Empfaengerzeilen lesen" auf public.insight_recipients | SUPABASE_SCHEMA_11_handbuch.sql → SUPABASE_SCHEMA_12_insight_rekursion.sql | **SUPABASE_SCHEMA_12_insight_rekursion.sql** |
| Regel "Insight als gesehen vermerken" auf public.insight_recipients | SUPABASE_SCHEMA_11_handbuch.sql → SUPABASE_SCHEMA_23_sicherheit.sql | **SUPABASE_SCHEMA_23_sicherheit.sql** |
| Regel "Likes lesen" auf public.post_likes | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_65_likes_sichtbarkeit.sql | **SUPABASE_SCHEMA_65_likes_sichtbarkeit.sql** (vorher für alle offen; jetzt like_sichtbar()) |
| Regel "Kommentar-Likes lesen" auf public.comment_likes | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_84_likes_wirkt.sql | **SUPABASE_SCHEMA_84_likes_wirkt.sql** (vorher für alle offen; jetzt kommentar_like_sichtbar()) |
| Regel "Story-Likes lesen" auf public.story_likes | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_84_likes_wirkt.sql | **SUPABASE_SCHEMA_84_likes_wirkt.sql** (vorher für alle offen; jetzt story_like_sichtbar()) |
| Regel "Kanal anlegen" auf public.community_channels | SUPABASE_SCHEMA_5.sql → SUPABASE_SCHEMA_7_testkonto.sql | **SUPABASE_SCHEMA_7_testkonto.sql** |
| Regel "Medien lesen" auf storage.objects | SUPABASE_SCHEMA_7_testkonto.sql → SUPABASE_SCHEMA_23_audit.sql → SUPABASE_SCHEMA_24_medien_auflisten.sql → SUPABASE_SCHEMA_95_sicherheit.sql | **SUPABASE_SCHEMA_95_sicherheit.sql** (live seit 17.10.; Supabase-Eimer, Bunny-Medien über 115–117) |
| Regel "Eigene Medien hochladen" auf storage.objects | SUPABASE_SCHEMA_7_testkonto.sql → SUPABASE_SCHEMA_95_sicherheit.sql | **SUPABASE_SCHEMA_95_sicherheit.sql** (live seit 17.10.) |
| Regel "Mitglieder hinzufuegen" auf public.chat_members | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_7_testkonto.sql → SUPABASE_SCHEMA_22_dm_sperre.sql | **SUPABASE_SCHEMA_22_dm_sperre.sql** |
| Regel "Mitglieder lesen" auf public.chat_members | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_7_testkonto.sql → SUPABASE_SCHEMA_53_chat_schleife.sql | **SUPABASE_SCHEMA_53_chat_schleife.sql** |
| Regel "Nachricht senden" auf public.messages | SUPABASE_SCHEMA.sql → SUPABASE_SCHEMA_19_sichtbarkeit_wirkt.sql → SUPABASE_SCHEMA_21_chatanfrage.sql | **SUPABASE_SCHEMA_21_chatanfrage.sql** |
| Regel "PTT in eigenen Communitys lesen" auf public.ptt_messages | SUPABASE_SCHEMA_11_handbuch.sql → SUPABASE_SCHEMA_20_sichtbarkeit_rest.sql | **SUPABASE_SCHEMA_20_sichtbarkeit_rest.sql** |
| Regel "Pins lesen" auf public.friend_pins | SUPABASE_SCHEMA_5.sql → SUPABASE_SCHEMA_19_sichtbarkeit_wirkt.sql | **SUPABASE_SCHEMA_19_sichtbarkeit_wirkt.sql** |
| Regel "Reposts lesen" auf public.reposts | SUPABASE_SCHEMA_2.sql → SUPABASE_SCHEMA_20_sichtbarkeit_rest.sql | **SUPABASE_SCHEMA_20_sichtbarkeit_rest.sql** |
| Regel "Standortanfrage beantworten" auf public.location_requests | SUPABASE_SCHEMA_11_handbuch.sql → SUPABASE_SCHEMA_23_sicherheit.sql | **SUPABASE_SCHEMA_23_sicherheit.sql** || Bestand public.vorlage_chats | SUPABASE_SCHEMA_6_inhalte.sql → SUPABASE_SCHEMA_7_testkonto.sql | **SUPABASE_SCHEMA_7_testkonto.sql** |
| Bestand public.vorlage_eigene_beitraege | SUPABASE_SCHEMA_7_testkonto.sql → SUPABASE_SCHEMA_8_medien.sql → SUPABASE_SCHEMA_45_starter_medien.sql → SUPABASE_SCHEMA_56_querformat_kapitel.sql | **SUPABASE_SCHEMA_45_starter_medien.sql** (Medien), **SUPABASE_SCHEMA_56_querformat_kapitel.sql** (Laufzeit und Kapitel) |
| Bestand public.vorlage_eigene_storys | SUPABASE_SCHEMA_7_testkonto.sql → SUPABASE_SCHEMA_8_medien.sql → SUPABASE_SCHEMA_45_starter_medien.sql | **SUPABASE_SCHEMA_45_starter_medien.sql** |
| Bestand public.sounds (Test-Sounds: Liedtext, Songbild/Hörprobe, Einsätze, Wellenform) | SUPABASE_SCHEMA_6_inhalte.sql → SUPABASE_SCHEMA_54_songs.sql → SUPABASE_SCHEMA_63_liedzeiten.sql → SUPABASE_SCHEMA_67_sound_nutzung.sql | **SUPABASE_SCHEMA_6_inhalte.sql** (Liedtext), **SUPABASE_SCHEMA_54_songs.sql** (Songwriter, Songbild, Hörprobe), **SUPABASE_SCHEMA_63_liedzeiten.sql** (`lyrics_zeiten`, eine Zahl je nicht-leerer Liedzeile — wer den Liedtext in Schema 6 ändert, muss die Einsätze in 63 nachziehen, sonst verteilt die Seite wieder gleichmäßig), **SUPABASE_SCHEMA_67_sound_nutzung.sql** (`wellenform`, `hoerprobe_sek` — Ausgabe von `web/tools/wellenform.py`; wer die Hörproben mit `web/tools/testsounds.py` neu erzeugt, muss den Block am Ende von 67 neu rechnen) |

## Nachtrag 20.09.2026: doppelt befüllte Tabellen

Die Liste enthielt zuerst nur Funktionen und Regeln — also das, was
*definiert* wird. Eine Tabelle, die in zwei Dateien unterschiedlich *befüllt*
wird, war unsichtbar.

Genau daran ist es ein weiteres Mal gescheitert: `SUPABASE_SCHEMA_8_medien.sql`
gab den Starterbeiträgen echte Videos, `SUPABASE_SCHEMA_7_testkonto.sql`
befüllt dieselbe Vorlagentabelle mit den Platzhalter-PNGs. Nach dem
vollständigen Neueinspielen von Schema 7 am 18.09.2026 zeigten **32 als Video
deklarierte Beiträge auf eine PNG-Datei** — kein Prüflauf schlug an.

`test:schema` zählt deshalb jetzt auch `insert into` und `update` auf
`vorlage_*` als Definition. Beschränkt auf diese Tabellen: sie sind die
Vorlagen des Testbestands, also die Klasse, bei der „die letzte Datei gewinnt"
über den *Inhalt* entscheidet. Bei `posts` oder `profiles` wäre das Nacheinander
gerade der Zweck.

Zweite, unabhängige Absicherung in `test:datenbank`: **kein Beitrag der Art
`clip` oder `reel` darf auf eine Bilddatei zeigen.** Die Prüfung interessiert
sich nicht dafür, welche Datei gewonnen hat, sondern nur für das Ergebnis.

## Nachtrag 28.09.2026: Schema 66 entschärft alte Testbestand-Dateien

`SUPABASE_SCHEMA_66_verlauf_nur_eigenes.sql` legt den Wächter
`public.nur_eigene_aktion()` auf `saves`, `post_likes`, `reposts`, `comments`
und `shares`. Er definiert nichts, was es schon gibt — deshalb keine Zeile in
der Tabelle oben —, verändert aber, was ältere Dateien beim Neueinspielen
bewirken:

| Datei | schreibt ohne Anmeldung in echte Konten | seit Schema 66 |
|---|---|---|
| SUPABASE_SCHEMA_7_testkonto.sql, SUPABASE_SCHEMA_23_sicherheit.sql, SUPABASE_EINSPIELEN.sql (starter_inhalte ohne ist_testkonto) | Merkliste, Repost, Likes, Kommentar | übersprungen (Warnung), Registrierung läuft weiter |
| SUPABASE_SCHEMA_42_testbestand_sichtbar.sql (Einfügen für `not z.demo`) | 2 Merkliste, 1 Repost, 3 Likes je Konto | übersprungen (Warnung) |
| SUPABASE_SCHEMA_50_kommentar_sichtbar.sql | Testkommentar | übersprungen (Warnung) |

Reihenfolge: **Schema 66 nach Schema 62** — der Wächter ruft
`ist_testkonto()`. Die Datei prüft das vorab und bricht sonst ab.

Die schon vorhandenen Seed-Einträge in echten Konten entfernt Schema 66
NICHT. Die Aufräum-Anweisung steht auskommentiert am Ende der Datei und
läuft nur nach Henriks Freigabe.

**Ausgeführt am 29.09.2026** nach Henriks Freigabe: 33 Zeilen in sechs
echten Konten gelöscht (9 Merkliste, 6 Reposts, 18 Likes, 0 Kommentare),
vorher vollständig gesichert im Vault
(`07 Anhänge/All-Media Seed-Sicherung 2026-09-29.json`). Schritt A fand 26;
7 weitere trugen denselben Zeitstempel auf die Mikrosekunde, aber nur in
einer *anderen* Tabelle bzw. nur bei einem Konto (`starter_inhalte()` bei
der ersten Anmeldung, nicht bei der Registrierung). Gegenprobe: kein
Eintrag eines echten Kontos mehr, dessen Zeitstempel bei mehreren Konten
oder in mehreren Tabellen vorkommt. Follows aus `starter_inhalte()` sind
nicht angefasst.

## Nachtrag 29.09.2026: Schema 67 — Sound je Beitrag

`SUPABASE_SCHEMA_67_sound_nutzung.sql` bringt `posts.sound_id`/`sound_ab`,
den Auslöser `posts_sound_zuordnen` (setzt `sound_id` aus `posts.music`),
`sound_stellen()` für die meist verwendeten Stellen (nur Nicht-Demo-Beiträge,
EXECUTE nur `authenticated`) und `sounds.wellenform`, `hoerprobe_sek`,
`cover_quelle`, `cover_link`. Neue Definitionen, keine Doppelung.
Reihenfolge: nach Schema 54 (Spalten der Sounds).

## Nachtrag 29.09.2026: Schemas 68–71 (Kästen 11 und 12)

- `SUPABASE_SCHEMA_68_storys.sql` — `stories.in_messenger`/`overlays`,
  `stories_ziel_check`, Tabelle `story_tags`, Markier-Funktionen, Mitteilung
  bei Markierung, neue Leseregel „Aktuelle Storys lesen“ und neue Fassung von
  `story_in_videos_zuruecknehmen()`/`storys_aus_videos_nehmen()` (beide halten
  den Check ein). **Wer Schema 19 oder 36 neu einspielt, muss 68 nachziehen**,
  sonst lesen wieder alle Konten Messenger-Storys.
- `SUPABASE_SCHEMA_69_profilbild.sql` — `profiles.avatar_url` mit
  Spaltenrecht. **Schema 23 erneut einspielen nimmt das Leserecht wieder weg.**
- `SUPABASE_SCHEMA_70_titelbild.sql` — Titelbild von Playlist/Highlight.
- `SUPABASE_SCHEMA_71_spendenziel.sql` — `spendenstand()`.

## Nachtrag 29.09.2026: Schemas 72–73 (Kasten 13)

- `SUPABASE_SCHEMA_72_zahlung_spendencode.sql` — Tabelle `zahlungsmethoden` (RLS, Anbieter-Token nicht lesbar), Spendencode als bcrypt-Hash mit HMAC-Fingerabdruck (`spendencodes`, `spendencode_pfeffer`, `spendencode_protokoll`), `spendencode_setzen/entfernen/status` und `spende_senden()` (EXECUTE nur `authenticated`). `donations` bekommt `zahlungsstatus`/`zahlungsmethode_id`. **Die Regel „Spende senden“ aus Schema 11 ist gelöscht und INSERT/UPDATE/DELETE auf `donations` entzogen** — Spenden laufen nur noch über `spende_senden()`. Wer Schema 11 neu einspielt, öffnet das direkte Eintragen wieder; danach 72 nachziehen.
- `SUPABASE_SCHEMA_73_testbestand_nur_testkonten.sql` — `testbestand_insight()` und `testbestand_profilaufrufe()` wirken nur noch für `ist_testkonto()`, EXECUTE entzogen. Neue Fassung derselben Funktionen, Gewinner 73.
- Gegenprobe (liest nur): `berichte/PRUEFUNG_echte_konten_seit_schema62.sql`; am 29.09. alle „test_an_echt“-Zeilen 0.
- `SUPABASE_SCHEMA_74_freigabe_neue_tabellen.sql` — einschränkende Regel `nur_freigegebene` (Schema 52, Teil 4) auf `story_tags`, `zahlungsmethoden`, `spendencodes`, `spendencode_protokoll`, `spendencode_pfeffer`. **Jede neue Tabelle mit RLS braucht diese Regel**, sonst schlägt `_minderjaehrig.js` an.

## Nachtrag 01.10.2026: Schemas 75–77 (Kästen 16, 19, 18)

- `SUPABASE_SCHEMA_75_story_markierung_im_chat.sql` — `messages.hinweis`
  ('story_markierung'), `zweierchat()`, neue Fassung von
  `mitteilung_bei_story_markierung()` (Gewinner 75, ersetzt 68): Hinweis in den
  Messenger-Zweierchat, sonst Community-Zweierchat, sonst neue Community-Anfrage;
  Glocke nur bei `in_videos`. Neu `mitteilung_weg_bei_story_markierung()`.
  **Wer Schema 68 neu einspielt, muss 75 nachziehen.**
- `SUPABASE_SCHEMA_76_likes_nur_follower.sql` — Stufe `nur_follower` (nur Bereich
  `likes`), neue Fassung von `sichtbar_fuer()`. **Gewinner 76, ersetzt Schema 11.**
  Wer Schema 11 neu einspielt, nimmt die Stufe weg; danach 76 nachziehen.
- `SUPABASE_SCHEMA_77_spendenpin_doppelt.sql` — `spendencode_setzen()` ohne
  „vergeben“ (Gewinner 77, ersetzt 72); Fingerabdruck-Spalte, -Funktion und
  `spendencode_pfeffer` gelöscht. **Schema 72 nicht neu einspielen**, es legte
  Pfeffer und Eindeutigkeit wieder an. Schema 74 überspringt die fehlende Tabelle.
- `SUPABASE_SCHEMA_78_stumm_mitteilungen.sql` (Kasten 20.2) — `mitteilung_stumm()`
  neu; neue Fassungen von `mitteilung_anlegen()` (**Gewinner 78**, ersetzt 44)
  und `benachrichtige()` (**Gewinner 78**, ersetzt 23_audit): keine Mitteilung
  von stummgeschalteten Konten, aus stummen Communitys und Chats. Wer 44 oder
  23_audit neu einspielt, muss 78 nachziehen.
- `SUPABASE_SCHEMA_79_hinweis_ist_kein_austausch.sql` (Kasten 16) —
  `messenger_anfragen()` zählt Hinweis-Nachrichten (Story-Markierung) nicht als
  Austausch. Am Anker umgeschrieben; **wer Schema 57 neu einspielt, muss 79
  nachziehen.**
- `SUPABASE_SCHEMA_80_sammlung_nur_eigenes.sql` (Kasten 17) — neue Fassung von
  `sammlung_inhalt_pruefen()` (**Gewinner 80**, ersetzt 46): in eine Sammlung
  kommt nur, was dem Besitzer gehört. `starter_sammlungen()` legt nur Eigenes
  ab und bleibt davon unberührt.

## Schema 115 — isolierter Bunny-Medienvertrag (27.10.2026)

`SUPABASE_SCHEMA_115_bunny_medienvertrag.sql` führt ausschließlich neue Objekte ein:
`medien_objekte`, `medium_upload_erlaubt`, `medien_leseliste`, `medium_loeschrecht`
und die `bunny_*`-Rechte-/Referenzhelfer und Trigger. Keine Überschreibung einer
älteren Funktion, keine Doppelungskette. Benötigt die live vorhandenen Helfer
`medien_adresse`, `medien_adresse_gueltig`, `medium_sichtbar` sowie Kontofreigabe
und Blockierprüfung. Die nicht auf diesem main-Stand enthaltenen Schemas 107–114
werden nicht vorausgesetzt oder eingespielt. Schema 115 ist kein Ersatz für 113
auf dem Sammelzweig; dessen spätere Integration muss die beiden Verträge abstimmen.

## Schema 116 — Altmedien registrieren (28.10.2026)

Auf 115: dienstseitige Registrierung ausschließlich aus storage.objects, historische
Pfade, gemeinsame Beispielmedien ohne Eigentümer, ursprüngliche Zeitstempel.
Bunny-Löschmarken erhalten die Supabase-Originale und verhindern Rückfälle.
Keine Funktionen aus 107–114 vorausgesetzt. Ersetzt nur die beiden oben genannten
115-Helfer; Uploadlimit und Eigentümerpräfix für neue Uploads bleiben wirksam.

## Nachtrag 31.10.2026: Schema 117 (Codex-Fund F4) — LIVE eingespielt

**Eingespielt am 31.10.2026 nach Henriks Ja** (vorgezogen, Sicherheitslücke). Nach 95 und 115/116. Entstanden auf `kasten/rs-recht`.

- `SUPABASE_SCHEMA_117_medienreferenz_eigen.sql` — Auslöser `medienreferenz_pruefen` auf allen Medienspalten (Liste wie `bunny_referenz_pruefen` aus 115, dazu `kontakt_bilder`): eine Medienadresse setzen darf nur, wer die Datei selbst hochgeladen hat (`medium_selbst_hochgeladen`), außer `beispiel/…` und Weiterleiten (`forwarded_from` = Absender einer lesbaren Nachricht mit derselben Adresse). Neue Objekte, keine Doppelung.
- Live fehlen `communities.bild_url` (99) und `kontakt_bilder` (94): Die Schleife überspringt fehlende Spalten. **Nach dem Einspielen von 94 bzw. 99 Schema 117 erneut einspielen** (idempotent).
- Probe `app/test/_probe_f4_medien.js`: live vorher 9/18, danach 18/18. `test:angriffe` lädt für „Story mit eigener Medienadresse" jetzt erst hoch.

## Nachtrag 22.10.2026: Schema 101 (Auftrag Recht/Sicherheit, eingespielt)

**Eingespielt am 22.10.2026** (Sicherheits-Schema ohne neuen Code, Regel 4 der Sperr-Notiz;
Probe `app/test/_probe101.js` 12/12 verworfen, Gegenprobe ohne 101 7/12, danach `test:angriffe` 36/36).

- `SUPABASE_SCHEMA_101_freigabe_nummer_spende.sql` — `finde_per_nummer()` findet kein wartendes/
  abgelehntes Kinderkonto mehr (und ein wartendes Konto sucht niemanden), `spende_senden()` nur
  zwischen freigegebenen Konten (Empfänger → „empfaenger", Absender → „nicht_freigegeben").
  **Ersetzt `finde_per_nummer` (zuletzt 57) und `spende_senden` (zuletzt 72).** Wer 57 oder 72 neu
  einspielt, muss 101 nachziehen.

| Objekt | Dateien (die letzte gewinnt) |
|---|---|
| Funktion public.finde_per_nummer() | SUPABASE_SCHEMA_23_audit.sql → SUPABASE_SCHEMA_24_telefon.sql → SUPABASE_SCHEMA_38_nummer_bremse.sql → SUPABASE_SCHEMA_57_messenger_nur_mit_zustimmung.sql → SUPABASE_SCHEMA_101_freigabe_nummer_spende.sql |
| Funktion public.spende_senden() | SUPABASE_SCHEMA_72_zahlung_spendencode.sql → SUPABASE_SCHEMA_101_freigabe_nummer_spende.sql |

Die offenen Entwürfe 88–100 berühren beide Funktionen nicht (geprüft 22.10.).

## Nachtrag 22.10.2026: Schemas 102 und 103 (Auftrag Recht/Sicherheit, Entwürfe)

**Nicht eingespielt** (Feature-Schemas mit neuem Code, erst beim Abschluss der Supabase-Sperre). Reihenfolge: **102 vor 103** — 103 ruft `rechtsmitteilung()` aus 102.

- `SUPABASE_SCHEMA_102_melden_moderation.sql` — Melden und Moderation nach DSA Art. 16/17/20 (Kategorien, Begründung, Beschwerde, Moderatoren ohne Lesezugriff auf `messages`). `reports.reported_by` wird `on delete set null` (Meldungen überleben das Löschen des Meldenden). Probe `app/test/_probe102.js` 45/45 verworfen. **Nach Gate 2 (25.–31.10.2026):** direkter Insert gehärtet, Sperre wirkt (`nicht_gesperrt`), `nur_eigene_aktion` (66) neu mit Wiederherstellungs-Schalter, dazu `art18_vermerken`, `gemeldetes_medium`, `begruendung_nachsenden`, `sperre_nachtragen`, `medium_abruf_vermerken`; `meldung_entscheiden` hat jetzt 7 Parameter (`p_zurueckstellen`), `meldungen_liste` liefert `art18` und `zurueckgestellt` (drop + create). Probe **83/83** verworfen, Probe 103 danach 27/27.
- `SUPABASE_SCHEMA_103_konto_loeschen_auskunft.sql` — echtes Konto löschen (`konto_loeschen`, `meine_medien`), Sperr-Hash der Telefonnummer bis Sperrende (Auslöser auf `auth.users` und `profiles`), vollständige Auskunft. **Ersetzt `meine_daten` (zuletzt 18).** Wer 18 neu einspielt, muss 103 nachziehen. Probe `app/test/_probe103.js` 27/27 verworfen.

| Objekt | Dateien (die letzte gewinnt) |
|---|---|
| Funktion public.meine_daten() | SUPABASE_SCHEMA_18_sichtbarkeit_daten.sql → SUPABASE_SCHEMA_103_konto_loeschen_auskunft.sql → SUPABASE_SCHEMA_167_datenexport.sql |
| Funktion public.nur_eigene_aktion() | SUPABASE_SCHEMA_66_verlauf_nur_eigenes.sql → SUPABASE_SCHEMA_102_melden_moderation.sql |

**Gesamtreihenfolge der offenen Entwürfe:** 88 → 89 → 90 → 91 → 92 → 93 → 94 → 97 → 98 → 99 → 100 → 102 → 103.

## Nachtrag 31.10.2026: Schema 106 (Auftrag Recht/Sicherheit, Kasten RS 7, Entwurf)

**Nicht eingespielt**, erst nach Henriks Ja. Nach 52, 58 und 103. Nummern 104 und 105 bleiben für RS reserviert.

- `SUPABASE_SCHEMA_106_einwilligung_fassung.sql` — `rechtstext_fassungen` (geltende Fassung je Rechtstext, Prüfsumme wie `test:recht`) und `einwilligungen` (nur anhängen). Auslöser `einwilligung_aus_registrierung` **after insert on auth.users** (neben `on_auth_user_created` aus 3/34 und `gesperrte_nummer_pruefen` aus 103; fängt eigene Fehler ab, blockiert kein Konto). ~~Auslöser `eltern_einwilligung_vermerken`~~ (seit Codex-Fund F12, 02.11.2026 gelöscht, siehe unten). `zustimmung_offen()`, `zustimmen(text,int,text)` (seit Codex-Fund F6 mit Prüfsumme des gezeigten Texts; alte Signatur wird gelöscht; Registrierung nur mit `pruefsumme_<dok>` in den Metadaten). Neue Objekte, keine Doppelung.
- Beide Tabellen sind bewusst ohne `nur_freigegebene` (das wartende Kind muss zustimmen und lesen können); `_minderjaehrig.js` nimmt sie aus.
- Beim Einspielen `meine_daten()` (103) um `einwilligungen` ergänzen (Nachtrag am Dateiende).
- Neue Fassung eines Rechtstextes = neue Zeile in `rechtstext_fassungen` per eigenem Schema, Prüfsumme aus `test:recht`.
- Dazu Familienbereich: `meine_kinder()`, `elterneinwilligung_widerrufen(uuid)` (Art. 7 Abs. 3, Richtlinie 1.6 — Konto ruht bis neue Zustimmung oder Landesgrenze).
- Probe `app/test/_probe106.js` **55/55** verworfen, keine Spuren (02.11.2026, nach F12; vorher 44/44 nach F6, 39/39).
- **Codex-Fund F12 (02.11.2026):** `einwilligung_entscheiden(uuid, boolean, jsonb)` ersetzt die Fassung aus 52 (alte Signatur `(uuid, boolean)` wird gelöscht). Zustimmen nur mit Version und Prüfsumme jedes geltenden Texts, den das Elternblatt zeigt; Beleg in derselben Transaktion. Der Auslöser `eltern_einwilligung_vermerken` ist gelöscht — Freigabe von Hand erzeugt keinen Beleg mehr. Clients (`gemeinsam/einwilligung.js` → `elternEntscheiden`) fallen ohne 106 auf die Fassung aus 52 zurück.


**Gesamtreihenfolge der offenen Entwürfe:** 88 → 89 → 90 → 91 → 92 → 93 → 94 → 97 → 98 → 99 → 100 → 102 → 103 → 106.

## Nachtrag 01.11.2026: Codex-Funde F5, F7–F9 in Schema 102 (Entwurf)

- F5: `communities.moderiert_am`; moderatives Entfernen einer Community blendet aus statt zu löschen. Restriktive Regel `nicht_ausgeblendet` auf `communities`, `community_members`, `community_channels`, `community_beitrittsanfragen`, `community_channel_messages`, `ptt_messages`; Helfer `community_ausgeblendet(uuid)`, `kanal_ausgeblendet(uuid)`; `community_entfernte_loeschen()` (nur Moderatoren, nach 6 Monaten, kein Cron).
- F7: Entfernen einer Nachricht setzt `krypto = 0` (sonst `messages_krypto_stimmig`), Widerspruch stellt `krypto`, `absender_schluessel`, Anhang wieder her.
- F8: `meldung_vorbelegen` weist Selbstmeldungen ab; `meine_meldungen()` verbirgt zurückgestellte Begründungen bei Selbstbetroffenheit.
- F10 (02.11.): `community_entfernte_loeschen()` löscht erst 6 Monate nach der Mitteilung und nie bei zurückgestellter Begründung; `entscheidung_widersprechen` sperrt die Meldung (for update).
- F11 (02.11.): `posts.moderiert_am`, `comments.moderiert_am`; moderatives Entfernen von Beitrag/Kommentar blendet aus statt zu löschen (Kommentare, Antworten, Likes bleiben). Restriktive Regel `nicht_ausgeblendet` auf `posts`, `comments` (auch Kommentare am ausgeblendeten Beitrag und Antworten am ausgeblendeten Kommentar) und für INSERT auf `post_likes`, `comment_likes`, `saves`, `reposts`, `shares`, `sammlung_inhalte`, `sammlung_beitraege`, `post_tags`; Helfer `beitrag_ausgeblendet(uuid)`, `kommentar_ausgeblendet(uuid)`; `beitraege_entfernte_loeschen()` (Fristregeln wie F10). **Schema 92 ist live nicht eingespielt:** `kommentar_ausgeblendet` und die Regel auf `comments` entstehen ohne `reply_to`-Teil. **Nach dem Einspielen von 92 den F11-Block aus 102 erneut ausführen.**
- Probe `app/test/_probe_rs_funde.js` **76/76** (02.11., mit F11 und F12), `_probe102.js` 83/83, `_probe103.js` 27/27.

## Nachtrag 02.11.2026: 102 und 103 live eingespielt

`SUPABASE_SCHEMA_102_melden_moderation.sql` und `SUPABASE_SCHEMA_103_konto_loeschen_auskunft.sql` sind seit 02.11.2026 live (Henriks Ja). Danach zwei Korrekturen, in beiden Dateien nachgetragen und live eingespielt: F11-Helfer `beitrag_ausgeblendet`/`kommentar_ausgeblendet` und die Regeln `nicht_ausgeblendet` nur noch für `authenticated` (anon liest posts/comments nicht; test:rechte/test:angriffe schlugen an), `nummer_pfeffer` trägt `nur_freigegebene` (test:minderjaehrig). Danach test:rechte 281/281, test:angriffe 37/37, test:minderjaehrig grün, test:schema grün, Proben 102 83/83, 103 27/27, Funde 76/76.

**106 bewusst noch nicht live:** es löscht `einwilligung_entscheiden(uuid, boolean)`, das `main` (App `app/lib/registrierung.ts`, Website `web/public/anmeldung.js`) live aufruft — Elternfreigabe wäre bis zum Merge kaputt. 106 erst zusammen mit dem Merge von `kasten/rs-recht` nach `main` einspielen.

## Nachtrag 02.11.2026 (abends): Schema 106 live, Recht-Teile auf main

`SUPABASE_SCHEMA_106_einwilligung_fassung.sql` ist seit 02.11.2026 live — nach dem Push der Recht-Teile (`main` cce53c3, Render live), weil 106 die alte `einwilligung_entscheiden(uuid, boolean)` löscht. Prüfsumme `datenschutz` ist `73aa228acb1edf9d` (Bunny.net in der Datenschutzerklärung). `meine_daten()` (103) nimmt `einwilligungen` schon dynamisch auf — kein Nachtrag nötig. Probe 106 55/55, danach test:rechte 243/243, test:angriffe 37/37, test:minderjaehrig grün, test:schema grün, Funde 76/76, `_eltern_nummer` gegen die Live-Website 13/13.

**Folge:** Jedes Konto ohne Zustimmung (am 02.11. 15 Konten, alle von vor dem 24.10.) sieht beim nächsten Öffnen „Unsere Bedingungen“ und muss zustimmen. Prüf- und Testkonto (`all.media.prueflauf@web.de`, `test@all-media.app`) haben zugestimmt; neue Prüfkonten aus SQL ohne `pruefsumme_<dok>` in den Metadaten landen ebenfalls dort.

**Nicht auf main** (bleibt auf `kasten/rs-recht` bzw. im Sammelzweig): alle Kasten-28-Teile mit den Schemas 88–100. Wer 92 einspielt, muss danach den F11-Block aus 102 erneut ausführen.

## Nachtrag 05.11.2026: Schema 118 — Medienadresse mit eigenem Host (Entwurf)

**Nicht eingespielt**, erst nach Henriks Ja. Kasten `live-medienadresse`, Codex-Review 05.11.2026.

- `SUPABASE_SCHEMA_118_medienadresse_host.sql` — verschärft nur die CHECKs `profiles_avatar_url_eimer` (Schema 69) und `sammlungen_titelbild_eimer` (Schema 70) um `public.medien_adresse_gueltig(...)` (eigener Projekt-Host, kein `?`/`#`). Vorher ging `https://boese.example/storage/v1/object/public/media/avatars/x.png` durch, und `medienreferenz_pruefen` (117) / `bunny_referenz_pruefen` (115) übersprangen sie.
- **Ersetzt keine Funktion.** Gewinner der beiden CHECKs ist ab jetzt 118: **wer 69 oder 70 neu einspielt, muss 118 danach erneut einspielen** (sonst ist die Hostprüfung wieder weg).
- CHECK erst `not valid`, dann validiert; verletzt Altbestand, bleibt er `not valid` mit Hinweis (Bereinigung nur auskommentiert, mit Henriks Ja). Live am 05.11.: 0 Profilbilder und 0 Titelbilder gesetzt, 0 Verletzungen.
- Clients gleichauf: `gemeinsam/medienadresse.js` (UMD, `MedienAdresse`) prüft in `POST /api/eigene/profilbild`, `POST /api/eigene/sammlung/:id/titelbild`, `profilbildSetzen`/`titelbildSetzen` (App); `signiereMedien` (Server und App) liefert Medienadressen auf fremdem Host nie aus (null).
- Probe `app/test/_probe118.js` (verworfen), Gegenprobe mit `SCHEMAS=` (ohne 118: fremder Host offen). Danach `test:rechte`, `test:angriffe`, `test:schema`.

| CHECK profiles_avatar_url_eimer | SUPABASE_SCHEMA_69_profilbild.sql → SUPABASE_SCHEMA_118_medienadresse_host.sql |
| CHECK sammlungen_titelbild_eimer | SUPABASE_SCHEMA_70_titelbild.sql → SUPABASE_SCHEMA_118_medienadresse_host.sql |
## Nachtrag 10.10.2026: Schema 88 (Kasten 1.3, Seite „Profil bearbeiten“)

- `SUPABASE_SCHEMA_88_profilseite.sql` — **Entwurf, noch nicht eingespielt (Supabase-Sperre).**
  Neu `profiles.pronomen` (≤ 30 Zeichen, eine Zeile) und `profiles.links` (jsonb, ≤ 5 Einträge
  `{url, titel}`, url nur http/https), `profil_links_gueltig()` (Check), Trigger
  `profil_links_abgleichen` (hält `link` = erster Link; alte Schreiber von `link` ersetzen nur
  den ersten Eintrag), Spaltenrechte `select/update (pronomen, links)` an `authenticated`.
  `zuruecksetzen()` am Anker umgeschrieben (Testkonto: Pronomen und Links leer). Keine Funktion
  als Ganzes ersetzt. **Schema 23_audit erneut einspielen nimmt die Leserechte wieder weg —
  danach 88 nachziehen** (wie 30 und 69). App und Website laden die beiden Spalten getrennt und
  nachsichtig; ohne Schema 88 fehlen nur Pronomen und Zusatzlinks.

## Nachtrag 11.10.2026: Schemas 89–91 (Feedback 28.09., Kästen 4, 5, 8)

Alle drei sind **Entwürfe, noch nicht eingespielt (Supabase-Sperre).** Reihenfolge 89 → 90 → 91
(90 bricht ab, wenn 89 fehlt).

- `SUPABASE_SCHEMA_89_anrufe_ueberall.sql` — Anrufzustand `gestartet` (Dauer 0 erzwungen) auf
  `messages`; Anrufspalten auch auf `community_channel_messages`. Ersetzt die Bedingungen
  `messages_anruf_status_check` (aus 35) und `kanalnachricht_nicht_leer` (zuletzt 59).
- `SUPABASE_SCHEMA_90_push_to_talk.sql` — `community_members.ptt_benachrichtigung`,
  `community_channel_messages.ptt_sitzung`, `ptt_messages.sitzung_id`; Auslöser
  `ptt_sitzung_zuordnen` und `ptt_mitteilen` (EXECUTE entzogen); restriktive Regel
  „Sitzungszeile nur vom Ausloeser“. Ersetzt `notifications_art_check` (zuletzt 57),
  `notifications_target_type_check` (zuletzt 49) und `kanalnachricht_nicht_leer` (aus 89) —
  **gilt danach: 90.** Wer später eine Mitteilungsart ergänzt, übernimmt die Liste aus 90.
- `SUPABASE_SCHEMA_91_antworten_im_unterthema.sql` — `community_channel_messages.reply_to`
  (on delete set null) und restriktive Regel „Antwort nur im selben Unterthema“. Ersetzt nichts.

Code vor dem Schema: App (`daten.ts`) und Server (`supabase-api.js`) laden die Unterthema-
Zusatzspalten (`reply_to` | Anrufspalten | `ptt_sitzung`) gruppenweise nachsichtig — fehlt eine
Gruppe (42703), wird nur sie weggelassen.

## Nachtrag 12.10.2026: Schema 92 (Feedback 28.09., Nachtrag 4.3)

**Entwurf, noch nicht eingespielt (Supabase-Sperre).** Nach 89 → 90 → 91; setzt 62, 78, 86 voraus.

- `SUPABASE_SCHEMA_92_kommentar_antworten.sql` — `comments.reply_to` (Wurzel, on delete cascade),
  `comments.antwort_an` (angesprochener Kommentar, on delete set null), `stream_comments.reply_to`
  (on delete set null); restriktive Regeln „Antwort nur im selben Beitrag“ und „Live-Antwort nur im
  selben Stream“ (inkl. Blockieren); Auslöser `kommentar_bezug_fest`, `mitteilung_kommentar_antwort`,
  `mitteilung_weg_kommentar_antwort`. **Ersetzt `mitteilung_bei_kommentar()` (zuletzt 44) — gilt danach: 92.**
  Fasst `notifications_art_check`/`notifications_target_type_check` NICHT an (art 'comment' +
  target_type 'comment' stehen schon in der Liste aus 90) — Gewinner bleibt 90.

Code vor dem Schema: App (`daten.ts`, `aktionen.ts`) und Server (`supabase-api.js`, `sync-handlers.js`)
lesen/schreiben `reply_to`/`antwort_an` nachsichtig (`Kommentar.fehltSpalte`).

## Nachtrag 12.10.2026: Schemas 93–94 (Feedback 28.09., Kasten 7.5–7.8)

Beide **Entwürfe, noch nicht eingespielt.** Reihenfolge beliebig; 94 nach 87 (Anker).

- `SUPABASE_SCHEMA_93_geteilt_weg.sql` — `shared_post_weg`/`shared_post_konto` auf `messages` und
  `community_channel_messages`; Auslöser `geteilt_weg_merken` (BEFORE DELETE auf `posts`, security
  definer, EXECUTE entzogen) und `geteilt_weg_schuetzen` (Client kann den Merker nicht setzen).
  Ersetzt nichts. Block 5 (Nachtrag alter Nachrichten) auskommentiert, nur mit Henriks Freigabe.
- `SUPABASE_SCHEMA_94_kontaktbild.sql` — Tabelle `kontakt_bilder` (RLS nur Eigentümer, eine Regel je
  Befehl, `nur_freigegebene`, Check auf eigenen Eimer), `ist_messenger_kontakt(uuid)` (EXECUTE nur
  authenticated). `zuruecksetzen()` am Anker aus Schema 87 umgeschrieben (Testkonto: `kontakt_bilder`
  leeren). **Wer Schema 87 oder ältere zuruecksetzen-Fassungen neu einspielt, muss 94 nachziehen.**

Code vor dem Schema: App und Server laden Merker und Kontaktbilder getrennt und nachsichtig — ohne 93
keine Weg-Spur bei gelöschten Beiträgen, ohne 94 nur Profilbilder.

## Nachtrag 05.11.2026: Paket 1 (Kästen 28.09. 1–8) auf main-Stand ad7f221 übertragen

Abgleich der Schemas 88–94 gegen main (101–117) und den Live-Stand (nur lesend), Ergebnis je
Datei im Kopf. Wichtig beim Einspielen:

- **91:** `SUPABASE_SCHEMA_91_antworten_im_unterthema.sql` (Nummer seit 10.10. vergeben; im Paket
  zuerst als `XX` übertragen, am 05.11. zurückbenannt).
- **90:** `notifications_art_check`/`notifications_target_type_check` = Live-Liste + `ptt`/`channel`,
  keine Rückdrehung. Spätere Entwürfe (97/98, Paket 2) müssen `ptt`/`channel` mitnehmen.
  Neu (Codex-Fund 05.11.): Auslöser `zeitstempel_vom_server` setzt `created_at` auf `ptt_messages`
  und `community_channel_messages` beim Client-Einfügen auf `now()`, die Sitzungssuche übergeht
  Zukunftszeilen; Funktion nur in 90 definiert.
  Nachtrag (Codex Runde 2): Zeitstempel und beide Grenzen der Sitzungssuche nutzen
  `clock_timestamp()` nach der Kanalsperre (Zukunftsgrenze + 5 s), weil `now()` bei überkreuzten
  Transaktionen eine schon committete Wortmeldung als Zukunft verwarf und eine zweite Sitzung anlegte.
- **92:** führt am Ende den F11-Block aus 102 (`kommentar_ausgeblendet`, Regel `nicht_ausgeblendet`
  auf `comments`) wortgleich erneut aus, jetzt mit `reply_to`; der Nachweis bricht ab, wenn der
  Antwort-Teil fehlt. Der Nachtrag „nach 92 den F11-Block aus 102 erneut ausführen“ ist damit erledigt.
  Achtung, Ausnahme von „die letzte Nummer gewinnt“: 102 ist seit 02.11. live, 92 wird **danach**
  eingespielt und gewinnt deshalb. Wer 102 später neu einspielt, muss 92 (bzw. dessen F11-Block)
  nachziehen.

| Objekt | Dateien (die letzte gewinnt) |
|---|---|
| Funktion public.kommentar_ausgeblendet() | SUPABASE_SCHEMA_92_kommentar_antworten.sql → SUPABASE_SCHEMA_102_melden_moderation.sql |
| Funktion public.mitteilung_bei_kommentar() | SUPABASE_SCHEMA_44_mitteilungen.sql → SUPABASE_SCHEMA_92_kommentar_antworten.sql |
| Funktion public.ist_messenger_kontakt() | SUPABASE_SCHEMA_68_storys.sql → SUPABASE_SCHEMA_94_kontaktbild.sql → SUPABASE_SCHEMA_95_sicherheit.sql |

`ist_messenger_kontakt`: 94 legt eine **zweite Fassung mit anderer Signatur** `(uuid)` an; die live gültige `(uuid, uuid)` (68, gehärtet in 95) bleibt unberührt.

- **94:** danach **Schema 117 erneut einspielen** (Medienreferenz-Prüfung auf `kontakt_bilder`).
  `ist_messenger_kontakt(uuid)` ist eine neue Überladung neben `ist_messenger_kontakt(uuid, uuid)` (68/102).

**Gesamtreihenfolge Paket 1:** 88 → 89 → 90 → 91 → 92 → 93 → 94 → 117 (erneut).
## Nachtrag 20.10.2026: Schema 97 (Feedback 28.09., Kästen 9 und 15.1–15.3)

**Entwurf, noch nicht eingespielt.** Nach 95 (live) und 102 (live). Seit Paket 2 (05.11.2026) braucht 97
Schema 90 nicht mehr: die Mitteilungsarten-Liste ist die live gültige (zuletzt 57) plus `ptt`,
`beitritt_anfrage`, `beitritt_ok`. 97 legt die F5-Regel `nicht_ausgeblendet` (102) auf
`community_beitrittsanfragen` selbst an — 102 übersprang die damals fehlende Tabelle.

- `SUPABASE_SCHEMA_97_mitglieder_beitritt.sql` — `communities.mitglieder_anzahl` + Auslöser
  `mitglieder_zaehlen`, `community_vorgaben` (Zahl/Grundwert/Demo beim Anlegen nur durch die Datenbank);
  Regel „Communitys lesen“ → `using (true)` (private Communitys auffindbar, Inhalt weiter über
  `community_sichtbar`); `mitglieder_sichtbar(uuid)` + Regel „Mitglieder lesen“ auf `community_members`
  (**ersetzt „Mitglieder sichtbarer Communitys lesen“ aus 95**); Tabelle `community_beitrittsanfragen`
  (RLS, `nur_freigegebene`), `beitrittsanfrage_annehmen(uuid, uuid)`, Auslöser
  `beitrittsanfrage_aufraeumen`, `mitteilung_beitrittsanfrage`, `mitteilung_weg_beitrittsanfrage`.
  **Ersetzt `notifications_art_check` (live zuletzt 57, Entwurf 90) — gilt danach: 97.** Wer 90 oder 95
  (danach) einspielt, muss 97 nachziehen. Wer den F5-Block aus 102 neu ausführt, ändert nichts an 97.

Code vor dem Schema: App (`daten.ts`) und Server (`supabase-api.js`) lesen `mitglieder_anzahl` und die
Anfragen nachsichtig (`Beitritt.fehltSchema`); Anfragen/Annehmen melden ohne 97 „… erst, wenn das
Datenbank-Update eingespielt ist“.


## Nachtrag 21.10.2026: Schema 98 (Feedback 28.09., Kasten 15.4)

**Entwurf, noch nicht eingespielt.** Nach 97 (Mitteilungsarten) und nach 95 (`blockiert_zwischen`, live).
Abgleich 05.11.2026 (Paket 2): keine Datei 101–117 berührt die Objekte; 103 (live) nimmt `freundschaften`
in `meine_daten()` auf, sobald es die Tabelle gibt.

- `SUPABASE_SCHEMA_98_freundschaften.sql` — Tabelle `freundschaften (von, an, angenommen)` (RLS,
  `nur_freigegebene`, je Paar eine Zeile über `freundschaften_paar`, kein UPDATE für `authenticated`);
  Auslöser `freundschaft_vorgaben` (öffentliches Profil → sofort befreundet, privat → Anfrage),
  `freundschaft_annehmen(uuid)`, Auslöser `freundschaft_bei_blockierung` auf `blocks`,
  `mitteilung_freundschaft`, `mitteilung_freundschaft_angenommen`, `mitteilung_weg_freundschaft`.
  **Ersetzt `notifications_art_check` (zuletzt 97) — gilt danach: 98.** Wer 90 oder 97 neu einspielt,
  muss 98 nachziehen.

Code vor dem Schema: App (`aktionen.ts`) und Server (`sync-handlers.js`) lesen `freundschaften`
nachsichtig (`Freundschaft.fehltSchema` → niemand befreundet); Befreunden meldet ohne 98 „… erst, wenn
das Datenbank-Update eingespielt ist“. Probe: `app/test/_probe98.js` (verworfene Transaktion).
## Nachtrag 21.10.2026: Schema 99 (Feedback 28.09., Kästen 10.2 und 16)

**Entwurf, noch nicht eingespielt (Supabase-Sperre).** Nach 90 (`ptt_messages.channel_id`,
`ptt_mitteilen`) und nach 98.

- `SUPABASE_SCHEMA_99_erstellen_einladung.sql` — `communities.bild_url` (nur Ordner avatars);
  `community_channels.bio/link/privat/erstellt_von` + Auslöser `unterthema_vorgaben`; Tabelle
  `unterthema_mitglieder` (RLS, `nur_freigegebene`, kein INSERT für Nutzer);
  `unterthema_zugang(uuid, uuid)` (nur intern), `unterthema_offen(uuid)`; Tabelle `einladungen`
  (RLS, `nur_freigegebene`), `einladung_annehmen(text)`; restriktive Regel
  „PTT nur mit Unterthema-Zugang" auf `ptt_messages`.
  **Ersetzt `kanal_sichtbar`, `kanal_mitglied` (zuletzt EINSPIELEN/59), Regel „Kanaele lesen",
  `ptt_mitteilen` (zuletzt 90) und `markierung_sichtbar` (zuletzt 86).** Wer 86 oder 90 neu
  einspielt, muss 99 nachziehen.

Code vor dem Schema: App (`daten.ts`, `aktionen.ts`) und Server (`supabase-api.js`,
`sync-handlers.js`) lesen Bild und Unterthema-Felder nachsichtig (`Erstellen.zusatzLaden`) und
legen ohne 99 wie bisher an; ein privates Unterthema wird ohne 99 gar nicht angelegt
(„… erst, wenn das Datenbank-Update eingespielt ist"). Probe: `app/test/_probe99.js`.

| Objekt | Dateien (die letzte gewinnt) |
|---|---|
| Funktion public.kanal_sichtbar() | SUPABASE_SCHEMA_5.sql → SUPABASE_SCHEMA_99_erstellen_einladung.sql |
| Regel "Kanaele lesen" auf public.community_channels | SUPABASE_SCHEMA_5.sql → SUPABASE_SCHEMA_99_erstellen_einladung.sql |
| Funktion public.kanal_mitglied() | SUPABASE_SCHEMA_59_teilen_in_community.sql → SUPABASE_SCHEMA_99_erstellen_einladung.sql |
| Funktion public.markierung_sichtbar() | SUPABASE_SCHEMA_86_markierungen.sql → SUPABASE_SCHEMA_99_erstellen_einladung.sql |
| Funktion public.ptt_mitteilen() | SUPABASE_SCHEMA_90_push_to_talk.sql → SUPABASE_SCHEMA_99_erstellen_einladung.sql |

**Gesamtreihenfolge der offenen Entwürfe:** 88 → 89 → 90 → 91 → 92 → 93 → 94 → 97 → 98 → 99.


## Gemeinsame Abnahme 05.11.2026: Datenauskunft für Schema 99

99 ergänzt den Tabellen-Eintrag `unterthema_mitgliedschaften` für
`unterthema_mitglieder` (nur `user_id = auth.uid()`) in der vorhandenen
`meine_daten()`-Fassung. Andere spätere Auskunftserweiterungen bleiben erhalten.
Nach erneutem Einspielen von 103 muss 99 danach nachgezogen werden. Die Probe 99
prüft den eigenen Eintrag und den Ausschluss fremder Mitgliedschaften.

## Nachtrag 07.11.2026: Schema 120 — „Gruppen: wer darf hinzufügen" wirkt

`darf_mitglied_werden` (Stand Schema 95 — Datei nur auf dem Sammelzweig, live seit 17.10.) las die fremde
Einstellung `gruppenHinzufuegen` als Aufrufer — RLS „Eigene Einstellungen"
versteckte sie, es galt immer „Meine Kontakte" (auch bei „Niemand"). Neu:
Definer-Hilfe `darf_in_gruppe_holen(uuid)` (nur Ja/Nein für den Aufrufer,
anon/PUBLIC entzogen). Fund aus test:dmsperre, Probe `app/test/_probe120.js` 9/9.


## Nachtrag 07.11.2026: Schema 121 — Beitragsbezug fest (Codex-Fund zu 119)

119 prüft die Sichtbarkeit des Beitrags nur beim INSERT. Bei post_likes, reposts,
saves, post_notify und sammlung_beitraege (Regel FOR ALL `auth.uid() = user_id`)
ließ sich `post_id` danach per UPDATE auf einen unsichtbaren Beitrag umbiegen
(Probe live 07.11.: 18/36). 121 legt den Auslöser `beitrag_bezug_fest`
(`spalten_fest('post_id')` bzw. `('shared_post_id')`) auf alle 11 Tabellen aus 119 —
neu, keine Doppelung; ändert weder spalten_fest noch eine Regel. messages/comments
waren über ihre vorhandenen spalten_fest-Listen schon geschützt (doppelt hält
besser). Probe `app/test/_probe121.js` 36/36.

## Nachtrag 07.11.2026: Schema 122 — Definer-RPCs nur auf sichtbare Beiträge (Codex-Fund zu 121)

Security-definer-Funktionen umgehen RLS und damit 119. 122 definiert drei Funktionen
neu — jeweils die live gegengelesene Fassung (prosrc gleich der Datei) plus
`beitrag_lesbar()` aus 119:
- **ersetzt `impression_vermerken` (zuletzt 28)** — unlesbarer/unbekannter Beitrag → still nichts.
- **ersetzt `spende_senden` (zuletzt 101)** — `p_post` unlesbar → `{ok:false, grund:'beitrag'}`.
- **ersetzt `feed_rang` (zuletzt 82)** — unlesbare Kandidaten bekommen keine Zeile.

Wer 28, 82 oder 101 neu einspielt, muss 122 nachziehen. Rechte unverändert
(EXECUTE nur authenticated, Nachweis in der Datei). Probe `app/test/_probe122.js`.

## Nachtrag 07.11.2026: Schema 123 — Regel-Helfer nach `intern` (Codex-Funde zu 122)

`beitrag_ausgeblendet`, `kommentar_ausgeblendet` (92/102) und `darf_markierung_loesen` (20)
waren per RPC aufrufbar und verrieten Existenz, Moderation und Verfasser unsichtbarer Inhalte.
123 legt sie im Schema `intern` neu an (PostgREST liefert nur public, graphql_public aus),
`darf_markierung_loesen` ohne `wer`-Parameter (liest auth.uid()), stellt die zehn Regeln
`nicht_ausgeblendet` (comments, comment_likes, post_likes, saves, reposts, shares,
sammlung_inhalte, sammlung_beitraege, post_tags) und „Markierung entfernen“ (post_tags) auf
`intern.*` um und **löscht die drei public-Funktionen**.

**Wer 20, 92 oder den F11-Block aus 102 neu einspielt, legt die public-Helfer und die alten
Regeln wieder an — danach 123 erneut einspielen.** Probe `app/test/_probe123.js`
(live vorher 18/29, mit 123 29/29). **Live eingespielt 07.11.2026 ~23:5x**: Probe live 29/29, RPC 404, rechte 278/278, angriffe 55/55, minderjaehrig grün, schema grün, markieren 49/49, likes 94/94.

## Nachtrag 08.11.2026: Schemas 95 und 96 als Dateien nachgezogen (Paket 4)

Beide sind **seit 17.10.2026 live** (Sicherheitsprüfung 16./17.10., Zweig `sicherheit-16-10`),
ihre Dateien lagen aber nur im Sammelzweig `feedback-ohne-supabase`. Paket 4 holt sie
**bytegleich** nach main (95 = Stand `53a1bab`, 96 = `622f00b`; Codex' Rekonstruktion auf
`codex/nachholen-2026-10-29` ist mit beiden bytegleich). **Nicht erneut einspielen** — sie
dokumentieren den Live-Stand.

- **95** (`SUPABASE_SCHEMA_95_sicherheit.sql`): 14 Funktionen (u. a. `spalten_fest`,
  `anlegen_vorgaben`, `medien_adresse_gueltig`, `darf_schreiben`, `fuehrt_als_kontakt`,
  `ist_messenger_kontakt(uuid, uuid)`), 11 Regeln, `anon` ohne Tabellenrechte (außer
  `altersgrenzen`), sechs Tabellen aus `supabase_realtime`. Später live und **gewinnen**:
  120 (`darf_mitglied_werden`, baut auf 95 auf), 115–117 (Bunny-Medien, Medienreferenz).
  121 nutzt `spalten_fest()` aus 95 für eigene Auslöser `beitrag_bezug_fest`. **Wer 95 neu einspielt, muss 117, 120, 121, 122,
  123 nachziehen** und die anon-/Realtime-Rechte neuer Tabellen (ab 97) gegenprüfen.
- **96** (`SUPABASE_SCHEMA_96_entsperrcode_frei.sql`): ersetzt `entsperrcode_setzen` und
  `bildschirmzeit_entsperren` (Code nach `btrim` 4–64 Zeichen, ≤ 72 Byte, keine Steuerzeichen;
  Bremse 10/h beim Setzen, 5/15 min und 20/24 h beim Entsperren). Rechte aus 83/87 bleiben,
  weil `create or replace` sie nicht anfasst. Code dazu: `gemeinsam/bildschirmzeit.js`
  (`entsperrcodePruefen`), App `BildschirmzeitSperre`/`SettingsScreen`, Website `app.js`.
  **Wer 83 oder 87 neu einspielt, muss 96 nachziehen.**
- Umgekehrt drehen Neueinspielungen von 7, 11, 12, 19, 21, 23, 24, 68 oder 94 die 95-Fassung
  der jeweiligen Regel/Funktion zurück (Tabelle oben).

## Nachtrag 08.11.2026: Schema 124 — Likes/Aufrufe nur auf Sichtbares (Rest aus 123)

Rest aus 123: Wer eine fremde UUID kannte, las an der Fehlerart (23503 Fremdschlüssel gegen
Erfolg/42501) ab, ob es einen Inhalt gibt. Beitragsbezüge waren schon dicht (`beitrag_lesbar`
aus 119, Sammlungs-Auslöser „nur Eigenes“). Offen waren `comment_likes`, `story_likes`,
`story_views` und `messages.reply_to_story` — dort ging sogar das Schreiben auf unsichtbare
Kommentare/Storys durch. 124 legt je eine RESTRICTIVE-INSERT-Regel `nur_sichtbare_kommentare` /
`nur_sichtbare_storys` an (`exists` auf die Zieltabelle unter den RLS-Regeln des Kontos, **keine
neue Hilfsfunktion**, also kein RPC-Orakel) und sperrt die Bezugsspalten per Auslöser
`bezug_fest` (`spalten_fest`, 121). Keine Doppelung mit älteren Dateien.

Probe `app/test/_probe124.js` (live vorher: unbekannt 23503, unsichtbar ok; mit 124 28/28).
**Live eingespielt 08.11.2026**; `test:angriffe` prüft Regeln und Sperren.

## Nachtrag 09.11.2026: Schema 125 — restliche Regel-Helfer aus der RPC-API

Fortsetzung von 123. Zwölf nur von Regeln genutzte Helfer ziehen per `alter function … set
schema intern` um (Regeln folgen der OID): `story_eigner`, `darf_story_markieren`,
`darf_markieren`, `darf_kommentieren`, `darf_schreiben`, `darf_mitglied_werden` (ruft danach
`intern.blockiert_zwischen`/`intern.darf_in_gruppe_holen`), `darf_in_gruppe_holen`,
`community_ausgeblendet`, `kanal_ausgeblendet`, `kanal_antwort_erlaubt`,
`kommentar_antwort_erlaubt`, `live_antwort_erlaubt`. Sechs, die auch Definer-Funktionen rufen
(`sichtbar_fuer`, `blockiert_zwischen`, `ist_story_markiert`, `ist_messenger_kontakt(uuid,uuid)`,
`gesperrt`, `profil_freigegeben`), bekommen Hüllen `intern.<f>`; alle Regeln zeigen darauf, die
public-Fassung hat kein EXECUTE mehr für authenticated. `anfrage_erlaubt` und
`darf_angeschrieben_werden` (App-RPC) antworten nur noch fürs eigene Konto.

**Wer eine ältere Datei mit `create or replace function public.<einer der zwölf>` neu einspielt
(u. a. 19, 20, 21, 30, 60, 80, 90, 92, 102, 120), legt wieder eine public-Fassung an — die Regeln
zeigen aber weiter auf intern; die public-Fassung ist dann ein offenes Orakel. Danach die
public-Fassung löschen bzw. 125 nachziehen.** Gleiches gilt für Dateien, die die sechs
public-Helfer neu anlegen (Rechte kehren zurück). `test:angriffe` fällt in beiden Fällen auf.
Probe `app/test/_probe125.js` (72/72). **Live eingespielt 09.11.2026.**


## Nachtrag 10.11.2026: Schema 126 — Zweierchat atomar anlegen

`SUPABASE_SCHEMA_126_zweierchat_atomar.sql` ergänzt
`public.zweierchat_anlegen(p_ziel, p_bereich, p_name)`. App und Server nutzen
sie für die Suche beziehungsweise Anlage eines Zweierchats. Eine
Transaktionssperre je sortiertem Kontenpaar und Bereich verhindert parallele
Doppelanlagen; Chat und Mitgliedschaften entstehen in einer Transaktion.
Die Funktion läuft als SECURITY INVOKER mit den vorhandenen RLS-Regeln und
Auslösern; EXECUTE erhalten ausschließlich angemeldete Konten.

**Seit 10.11.2026 live, dokumentiert in main-Commit `c325f7d`.** Dort festgehalten:
vier gleichzeitige Gerätewege mit zwei Konten über Server und RPC ergeben eine
Chat-ID und einen Chat; anschließend abgebaut, **6/6**. Angriffsprüfung **60/60**.
Dies ist der dokumentierte damalige Live-Nachweis, keine neue Einspielung oder
Liveprüfung durch diesen Nachtrag. Die Livefassung nicht allein zum Nachtragen
der Dokumentation erneut einspielen.

Aktuelle Paket-6-Fortsetzung und verbleibende Abnahme:
[Aufräumfortsetzung 11.11.2026](berichte/Paket-6-Aufraeumen-11-11-2026.md).
## Nachtrag 21.10.2026: Schema 100 (Allgemeines Feedback 21.10., Kasten AF 1)

**Seit 15.11.2026 live (Paket 7).** Nach 99; hängt an `is_chat_member`,
`kanal_sichtbar` (Signatur in 99 unverändert), `konto_freigegeben` und `realtime.send`.
Die historischen offenen Reihenfolgen weiter oben sind keine aktuelle Einspielanweisung.

- `SUPABASE_SCHEMA_100_chat_klingel.sql` — Chat-Klingel über Realtime-Broadcast auf privaten
  Kanälen `chat:<id>`, `kanal:<id>`, `nutzer:<id>`, ohne Inhalt. Funktion `chat_klingeln` (nie
  werfend, nicht aufrufbar), Auslöser je Befehl `chat_klingel_neu/_geaendert/_weg` auf `messages`,
  `message_reactions`, `chat_members`, `community_channel_messages`;
  `klingel_hoeren_erlaubt(text)` + Regel „Chat-Klingel hoeren" auf `realtime.messages` (nur SELECT).
  **Die Realtime-Veröffentlichung bleibt leer (Schema 95, Abschnitt 10).** Ersetzt nichts.

Code vor dem Schema: App und Website hören die Klingel (`gemeinsam/chatabgleich.js`,
`klingelHoeren`); ohne Schema 100 kommt nie eine an, die Abfrage im 4-s-/10-s-Takt läuft wie bisher.
Probe: `app/test/_probe100.js` **25/25 verworfen** (15.11.), einschließlich
nachgelieferter Kuverts. `chat_klingel_kuvert` auf `message_keys` INSERT klingelt
je Chat/Befehl und je Kuvertempfänger ohne Schlüsselinhalt; Auslöserfunktion
für PUBLIC/anon/authenticated gesperrt. Insgesamt 13 Auslöser auf fünf Tabellen.
Live-Broadcasts vor Kuvertnachtrag **39/39**. Fünf Realtime-Tagespartitionen vorhanden;
Veröffentlichung weiter leer. Paket-7-Abnahme: `berichte/Paket-7-Chatklingel-15-11-2026.md`.

**Gesamtreihenfolge der offenen Entwürfe:** 88 → 89 → 90 → 91 → 92 → 93 → 94 → 97 → 98 → 99 → 100.

## Paket 6 – Format 2 (Schema 127, live 16.11.2026)

`messages_krypto_stimmig`: Schema 31 → **Schema 127**. Zusätzlich
`messages.krypto_gesendet_am` für die vom Absender mitverschlossene Sendezeit.
Erst Schema 127 prüfen und anwenden, danach neue Clients veröffentlichen.
Format 1 bleibt lesbar; frühere Clients verstehen Format 2 nicht.
Schema 127 ist seit16.11.2026 nach verworfener Liveprobe23/23 eingespielt; Rechte,Schema95,Constraintvalidierung und Bestandszahlen anschließend gegengelesen. Native/gemeinsame Client-Abnahme und Veröffentlichung folgen separat.

Schema 127 begrenzt die mitverschlossene Absenderzeit auf ±5 Minuten zur Serverzeit und schützt sie anschließend mit dem internen Trigger `krypto_zeit_fest`; Anzeige und Sortierung verwenden weiter `created_at`. Direktaufrufrechte der Triggerfunktion sind entzogen.

## Schema 128 – private Kontaktbilder (Paket 8, 20.11.2026)

`medium_sichtbar` gibt `avatars/` nur noch frei, wenn ein Profil (`avatar_url`) oder eine
Community (`bild_url`) darauf zeigt — wie `bunny_medium_lesbar` (115) für Bunny-Dateien.
Kontaktfotos (Schema 94) sind damit auch als Supabase-Datei privat (OWASP A01-002).
Ersetzt den nie eingespielten Entwurf 107 (Sammelzweig); dessen Referenz-Auslöser ist seit 117 live.
Nach 95/115/117. Probe: `app/test/_probe128.js` (verworfen). **Kein Index auf
`profiles.avatar_url`** — macht Profil-Updates nicht-HOT und scheitert am Ausdrucksindex
mit `telefonbuch_schluessel()` (42501). Alte 95 nicht erneut einspielen: öffnet `avatars/` wieder.

## Schema 129 — AF3 Negativreaktionen (Paket 9)
Nach 128: `SUPABASE_SCHEMA_129_video_negativ.sql` (Entwurf 108 aus dem Sammelzweig, auf main-Stand gebracht). Ersetzt `feed_rang`. Private Negativreaktionen, atomarer Ausschluss von Likes, Faktoren 0,02 / 0,3 / 0,5.

## Schema 130 — AF7 Kontoanalysen (Paket 9)
Nach 129: `SUPABASE_SCHEMA_130_kontoanalysen.sql` (Entwurf 110). Neue private Messung ab Einspielung; Follower/Vorwahl-Snapshot je Tageszeile, nur eigene Aggregate. Neue Tabellen nur Trigger/RPC, keine direkten Clientrechte.

## Schema 131 — AF6 Instants (Paket 9)
Nach 130 und 128: `SUPABASE_SCHEMA_131_instants.sql` (Entwurf 111). Private Enge-Freunde-Liste,
Kamera-Instants, fester Empfängerkreis, Einmal-Öffnen und 24-Stunden-Sichtbarkeit.
Erweitert die CHECK-Listen von notifications dynamisch um `instant`, ohne Arten
aus 98 oder späteren Schemas zu entfernen. Zusätzliche restriktive Speicherregel
verhindert Wiederfreigabe über fremde Inhaltstabellen. Kurze URLs nur über die
zentralen Medienmodule (60 s, ohne Vierstunden-Cache). Der Server-Aufräumer braucht
`INSTANTS_BEREINIGUNG=an` und einen serverseitigen `SUPABASE_SERVICE_ROLE_KEY`;
noch nicht eingerichtet, keine sofortige physische Löschung behaupten.

## Paket 9 – Neue Funktionen AF 3/4/5/6/7 (Schemas 129–133, 20.11.2026)

Entwürfe 108–113 aus dem Sammelzweig `feedback-ohne-supabase`, auf den Live-Stand
(115–128) gebracht und neu nummeriert. Reihenfolge 129 → 130 → 131 → 132 → 133.
Proben in verworfener Transaktion: `node app/test/af-schema-proben.js <n>`.

- **129** `video_negativ`: „Gefällt mir nicht" (`post_dislikes`, nur eigene Zeilen lesbar,
  Schreiben nur über `beitrag_reaktion`), `feed_rang` = Fassung 122 + Negativfaktor
  0,02/0,3/0,5 + Freigabe + Blockieren.
- **130** `kontoanalysen`: private Messung ab Einspielung (`konto_sichtungen`,
  `konto_interaktionen`), nur Aggregate über `meine_kontoanalysen()`. `impression_vermerken`
  bleibt Fassung 122; 1000-ms-Grenze und Freigabe im Auslöser.
- **131** `instants`: Enge Freunde, Instants, Postfach; Regelhelfer in `intern`
  (`instant_beziehung_*`, `instant_zugang`). Direkte Storage-Downloads gesperrt, Server signiert 60 s.
- **132** `video_uploadbeleg`: Videodauer aus den Bytes (ffprobe am Server); Bunny:
  `medien_objekte.sekunden`, Supabase-Rückweg: `video_upload_belege`. Grenze 1200 s.
- **133** `karussell`: `posts.medien` (geordnet, Bild/Video gemischt), Prüfung je Medium
  wie 117/132; `medium_sichtbar` (128) und `bunny_medium_referenziert` (115) kennen die Liste.

Entfallen: Entwurf 112 (Startermedien – live bereits korrekt, geprüft 20.11.) und
114 (Medienumzug – seit Schema 116/28.10. erledigt). Entwurf 107 → Schema 128 (Paket 8).

**134** `paket9_gegenpruefung` (21.11.2026): Befunde Codex R1 — Negativsignale nur aus lesbaren
Beiträgen, Analysen je Zuschauer/Beitrag/Tag höchstens 1 Aufruf und 5 Minuten, Video ohne Datei
ohne Dauer, Beitragsdateien für Clients nicht löschbar, `bunny_medium_referenziert` nicht mehr
direkt aufrufbar. Probe `node app/test/af-schema-proben.js 134`.

**135** `paket9_gegenpruefung2` (21.11.2026): Befunde Codex R2 — Video ohne Datei auch bei Updates ohne Dauer,
Karussell nur aus `posts/`/`beispiel/`, Analysen zählen Zuschauer-Tage. Probe `node app/test/af-schema-proben.js 135`.

**136** `paket9_runde3` (21.11.2026): Befunde Codex R3, selbst behoben, nicht gegengeprüft — Beitrag ohne Messwert 0 Aufrufe,
Livestream-Ende rechnet die Aufzeichnungsdauer aus `created_at`. Probe `node app/test/af-schema-proben.js 136`.

**137** `livestream_dauer` (22.11.2026): Livestream-Ende auch bei reiner Formatänderung, Dauer ab 100 Minuten vollständig, keine negativen Werte und stabil bei wiederholtem Speichern.

## Nachtrag 26.11.2026: Schema 140 (Datenschutz Fassung 2, Captcha C7)

- `SUPABASE_SCHEMA_140_datenschutz_fassung_2.sql` — nur eine neue Zeile in `rechtstext_fassungen` (`datenschutz`, Fassung 2, Prüfsumme `a7db2a57546301dc`): Datenschutzerklärung nennt Cloudflare Turnstile. Keine neuen Objekte, keine Doppelung. Nach 106.
- Einspielen gemeinsam mit dem Ausliefern von `gemeinsam/rechtstexte.js` (Fassung 2), sonst passen Registrierungs-Metadaten und geltende Fassung nicht zusammen.

## Nachtrag 26.11.2026: Schema 141 (Einstellungen 16.11., Kasten 4)

- `SUPABASE_SCHEMA_141_sicherheit_e16_4.sql` — Zwei-Faktor und abgemeldete
  Geräte wirken in der Datenbank: `intern.sitzung_gueltig()` in
  `konto_freigegeben()` (alle Regeln `nur_freigegebene`) und
  `vorab.anfrage_pruefen()` als PostgREST-`db_pre_request` (jede REST-/RPC-
  Anfrage, Fehler `PT403` `zwei_faktor_noetig` / `sitzung_beendet`). Dazu
  `meine_geraete()`, `geraet_abmelden(uuid)`, `spendencode_aus_entsperrcode(text)`.
- **Der Rollen-Eintrag `pgrst.db_pre_request` steht nicht in einer Tabelle,
  sondern an der Rolle `authenticator`.** Rücknahme im Notfall:
  `tools/ruecknahme-141.sql`. `test:e16-4` (Teil C, mit SUPABASE_TOKEN) prüft, dass beides live steht.
- Nachtrag 01.12.2026: `SUPABASE_SCHEMA_147_sitzung_schnell.sql` ersetzt `intern.sitzung_gueltig()` durch eine plpgsql-Fassung (SQL-Funktion mit `set search_path` wurde je Aufruf neu geplant und lief in Helfern je Zeile mit).

## Nachtrag 03.12.2026: Schema 148–155 (Einstellungen 16.11., Kasten 6 — Privatsphäre)

- **148** `sichtbarkeit_listen_bereiche`: `visibility_exceptions.liste` ('erlaubt' für „Niemand bis auf“,
  'gesperrt' für „Alle bis auf“), Schlüssel jetzt mit Liste; neue Bereiche `profilbild_messenger`,
  `info_messenger`, `profilbild_profil`, `info_profil`; Stufe `nur_kontakte` (Messenger-Bereiche),
  `nur_follower` auch für das Profil; `intern.darf_in_gruppe_holen(wer, bereich)` mit
  `gruppenHinzufuegenCommunity` für Community-Gruppenchats.
- **149** `blockieren_je_bereich`: `blocks.bereich` (messenger/videos/communitys), Schlüssel mit Bereich;
  `blockiert_zwischen(a,b)` = irgendein Bereich; `intern.blockiert_<bereich>(a,b)` und Sichten
  `intern.blocks_<bereich>` (nur Definer). Funktionen/Regeln per DO-Block aus der Live-Fassung
  umgestellt — **eine dieser Funktionen aus einer älteren Datei neu eingespielt → 149 nachziehen.**
- **150** `privates_profil_profiltexte`: `follows.angenommen` (Folgeanfrage bei privatem Profil,
  `folgeanfrage_annehmen`), RESTRICTIVE `privat_nur_follower` auf posts/reposts/stories,
  `beitrag_lesbar` prüft das private Profil, `profil_texte(uuid[])`, Profilbild-Datei nur bei
  `profilbild_sichtbar` (medium_sichtbar, bunny_medium_lesbar per DO-Block).
- **151** `profiltexte_entziehen`: `about`/`bio` nicht mehr direkt lesbar; erst mit Auslieferung der Clients.
- **152** `folgeanfrage_vorgabe_fix`: `folgen_vorgaben()` prüft `auth.uid()` statt `current_user`
  (im security definer ist current_user nie 'authenticated' — Folgen auf private Profile galt sofort
  als angenommen). **150 neu eingespielt → 152 nachziehen.**
- **153** `privatsphaere_gegenpruefung` (Codex Runde 1): follows-Bezugsspalten fest, Story-Stufe öffnet kein
  neues Ziel, profil_texte prüft den Aufrufer, like_zahlen/liker_namen/personen_vorschlaege per DO-Block
  (privates Profil, nur angenommene Follows), Sammlungen privater Profile, gruppenHinzufuegenCommunity
  aus gruppenHinzufuegen übernommen, Videos-Sperre in beitrag_lesbar/posts/darf_kommentieren,
  Freundschaft/Beitrittsanfrage enden nur bei Communitys-Sperre. **65/87 neu eingespielt → 153 nachziehen.**
- **154** `privatsphaere_runde2` (Codex Runde 2): like_zahlen/liker_namen/kommentar_like_zahlen per DO-Block auf
  beitrag_lesbar + konto_freigegeben; Regel `nur_sichtbare_beitraege_lesen` auf comments lässt eigene Kommentare
  lesbar (löschbar nach Sperre). **84/119/153 neu eingespielt → 154 nachziehen.**
- **155** `privatsphaere_runde3` (Codex Runde 3, per DO-Block): markierung_vorschlaege zeigt Profilbild nur mit
  Bereichsfreigabe, kommentar_like_zahlen ohne ausgeblendete Kommentare, liker_namen nur angenommene Follows.
  **65/84/87/154 neu eingespielt → 155 nachziehen.**
- **156** `reset_folgt_privaten_beispielprofilen` (per DO-Block am Anker `delete from public.follows`):
  zuruecksetzen() lässt das Testkonto danach jedem privaten Beispielprofil (@bob, @elif, @greta) angenommen
  folgen — sonst fehlten dem Testbestand seit Schema 150 deren Beiträge (Merkliste, Querformat).
  **47/62/85/87/88/139 neu eingespielt → 156 nachziehen.**

- **157** `live_standort`: befristete Messenger-Freigaben nach 148/149 und der aktuellen
  Kontofreigabe. Interne Tabelle ohne Clientrechte, keine Realtime-Publikation.
- **158** `kommentarantworten_erhalten`: Nur der Fremdschlüssel löst den Bezug zu einer gelöschten
  Wurzel. Die Antwort bleibt als eigenständiger Kommentar. **Nach 92 einspielen**.
- **159** `kommentarantwort_mitteilung`: Beim Löschen eines Kommentars verschwindet dessen
  Antwort-Mitteilung auch nach dem Lösen von der Wurzel. **Nach 158 einspielen**.
- **160** `mitteilungen_je_bereich`: Vorhandene Mitteilungsauslöser beachten zusätzlich
  die Stummliste für Profil, Gruppenchat und Community im jeweiligen Bereich.
- **161** `bildschirmzeit_e16_8`: Regeln mit begrenzter Überschreitung (`ueberziehen`), Pausendauer und
  Pausenbereichen; `bildschirmzeit_mehr` zählt nach den gespeicherten Regeln; neue Lesefunktion
  `bildschirmzeit_verlauf`. **83 neu eingespielt → 161 nachziehen.**
- **162** `bildschirmzeit_e16_8_gegenpruefung`: `bildschirmzeit_setzen` mit Sperre je Zielkonto (Kind überschreibt
  gleichzeitige Elternregeln nicht), `bildschirmzeit_mehr` zeitzonenfest und ohne Doppelverbrauch. **Nach 161 einspielen; 83 neu eingespielt → 162 nachziehen.**

### Schema 163 · Nachrichtenfrist (E16-9)

Nach Schema 162 anwenden. Fügt die Ablaufzeit nur für neu versendete Nachrichten mit wirksamer Frist hinzu. Ein Minutenjob räumt abgelaufene Zeilen in Chats und Unterthemen auf.

- **165:** E16-11. Profilglocken in privaten Einstellungen und eigene aggregierte Inhalts-Insights.
- **166:** E16-12. Zielgruppe für den manuellen Nutzerstatus und Anwesenheit im Einzelchat. Aktualisiert die beiden Bereichs-Constraints aus Schema 148 und ergänzt die Anwesenheitsregeln aus Schema 20.
- **167:** E16-13. Kontogebundener Datenexport ohne stille Zeilengrenze und separate Größenprognose. Nach 166 anwenden. **103 neu eingespielt → 167 nachziehen.**

## Nachtrag 16.12.2026: Schema 169 (Datenschutz Fassung 3, Brevo)

- `SUPABASE_SCHEMA_169_datenschutz_fassung_3.sql` — nur eine neue Zeile in `rechtstext_fassungen` (`datenschutz`, Fassung 3, Prüfsumme `910bec7e0ab55a11`): Datenschutzerklärung nennt Brevo (E-Mail-Versand, Klickverfolgung). Prüfkonten bekommen die Kenntnisnahme nachgetragen. Keine neuen Objekte, keine Doppelung. Nach 140. Einspielen erst zusammen mit dem Ausliefern des Texts.

## Nachtrag 16.12.2026: Schema 170 (Datenschutz Fassung 4, Brevo-Angaben)

- `SUPABASE_SCHEMA_170_datenschutz_fassung_4.sql` — nur eine neue Zeile in `rechtstext_fassungen` (`datenschutz`, Fassung 4, Prüfsumme `dc1031ded3df8ec8`): Brevo-Platzhalter aufgelöst (Brevo GmbH Berlin, Server FR/DE/BE, Dienstleister in USA und Indien mit DPF/SCC). Prüfkonten bekommen die Kenntnisnahme nachgetragen. Keine neuen Objekte, keine Doppelung. Nach 169. Einspielen erst zusammen mit dem Ausliefern des Texts.

## Nachtrag 17.12.2026: Schema 171 (G15-5 KI-Kennzeichnung)

- `SUPABASE_SCHEMA_171_ki_kennzeichnung.sql` — `posts.ki_generiert` (boolean, Standard false) und `posts.ki_von` (`autor`|`moderation`, CHECK), Teilindex `posts_ki_konto_idx`, Auslöser `ki_kennzeichnung_schuetzen` (Client setzt nur `ki_generiert`, `ki_von` leitet die DB ab; Moderationslabel lässt sich nicht selbst entfernen), RPCs `ki_kennzeichnung_setzen` (eigene Beiträge), `ki_kennzeichnung_moderieren` (nur `ist_moderator()`), `ki_konten(uuid[])` (Kontolabel ab 3 veröffentlichten, nicht ausgeblendeten KI-Beiträgen in 30 Tagen, Henrik 17.12.). Alle neuen Funktionen nur `authenticated`. Keine neue Tabelle, keine Doppelung. Nach 170. Einspielen **vor** dem Ausliefern von App-Code, der `ki_generiert` in `BEITRAG_SPALTEN` liest (sonst 42703). Probe `app/test/_probe171.js`.

## Nachtrag 19.12.2026: Schema 172 (G15-6 Gesicht melden)

- `SUPABASE_SCHEMA_172_gesicht_melden.sql` — neue Meldekategorie `eigenes_gesicht` (eigenes Gesicht ohne Erlaubnis, auch Deepfake) in `reports_kategorie_check`, `meldung_vorbelegen()` und `inhalt_melden()`; Ausgangspunkt die Live-Fassungen (gleich 102), nur die Liste erweitert. Keine neue Tabelle, keine neuen Rechte. Nach 171. **102 neu eingespielt → 172 nachziehen.** Einspielen **vor** dem Ausliefern von `gemeinsam/meldung.js` mit der Kategorie (sonst antwortet die Datenbank `kategorie`). Probe `app/test/_probe172.js`.

## Nachtrag 19.12.2026: Schema 173 (G15-7 Nutzernamen reservieren)

- `SUPABASE_SCHEMA_173_nutzernamen_reservieren.sql` — Tabelle `handle_reservierungen` (name PK, user_id eindeutig → 1 je Konto, `gilt_bis`, RLS: nur eigene lesen, kein Schreibrecht für Clients, `nur_freigegebene`), Auslöser `handle_reservierung_pruefen` auf `profiles` (INSERT/UPDATE OF handle, jede Rolle), RPCs `handle_reservieren(text)`, `meine_handle_reservierung()`, `handle_reservierung_freigeben(erwartet text)`, `handle_reservierung_uebernehmen(erwartet text)` (nur `authenticated`; Freigabe/Übernahme an den angezeigten Namen gebunden), CHECK `profiles_handle_kanonisch`, Hilfen in `intern`. Ersetzt `handle_frei`, `handle_aendern`, `freier_handle`, `handle_new_user` (Tabelle oben). `intern.datenauskunft` am Anker um `benutzername_reservierung` ergänzt (keine Vollfassung). Dauer 30 Tage in `intern.handle_reservierung_dauer()`. Wer 4, 3, 34 oder 39 neu einspielt, muss 173 nachziehen. Probe `app/test/_probe173.js`.

## Nachtrag 21.12.2026: Schema 174 (G15-7 7.1 – 5 bezahlt / 8 mit Plus)

- `SUPABASE_SCHEMA_174_reservierungen_plus.sql` — entfernt den Index „1 Reservierung je Konto“ aus 173; neue Tabelle `public.plus_mitgliedschaften` (nur eigene lesen, Schreiben nur `service_role`, `nur_freigegebene`), `intern.preise` (Beträge NULL = „Preis folgt“) mit `intern.preis()`, `intern.ist_plus()`, `intern.handle_reservierung_kontingent()`; ersetzt `handle_reservieren` (Grenze 5 normal / 8 Plus, Plus 8 kostenlos, sonst `preis_folgt` bzw. `zahlung_noetig`) und `meine_handle_reservierung` (älteste), neu `meine_handle_reservierungen()` (Liste + Kontingent). `intern.datenauskunft` am Anker um `plus_mitgliedschaft` ergänzt. **Wer 173 neu einspielt, muss 174 nachziehen** (sonst gilt wieder 1 je Konto). Probe `app/test/_probe174.js`.

## Nachtrag 22.12.2026: Schema 175 (Chat-Fotos)

- `SUPABASE_SCHEMA_175_chatfotos.sql` — `medien_objekte_typ_check` nimmt `application/octet-stream` nur für `messages/….amk.jpg` bis 10 MB an (verschlossene Fotos aus Zweierchats, `gemeinsam/krypto.js`); `bunny_medium_referenziert` zählt offene Meldungen mit (gemeldete Datei nicht löschbar). Keine neue Tabelle. Eimer `media` unverändert. **Vor der App ausliefern.** Wer 115 oder 133 neu einspielt, muss 175 nachziehen. Probe `app/test/_probe175.js`.
- `SUPABASE_SCHEMA_176_datenschutz_fassung_5.sql` — nur eine neue Zeile in `rechtstext_fassungen` (`datenschutz`, Fassung 5) und Kenntnisnahme für Prüfkonten. Zusammen mit dem neuen Text ausliefern, nach 175.

## Nachtrag 23.12.2026: Schema 177 (Konto löschen mit Bunny-Medien)

- `SUPABASE_SCHEMA_177_konto_loeschen_medien.sql` — neue Tabelle `medien_loeschauftraege` (kein Client- und kein direktes Dienstrecht, `nur_freigegebene`), Spalte `medien_objekte.konto_geloescht_am`, CHECK `medien_objekte_owner_altbestand_check` um die Löschmarke erweitert, `intern.medien_zum_loeschen_vormerken()`, RPCs `medien_loeschauftraege_holen(int)`, `medien_loeschauftraege_erledigt(text[],int[])`, `medien_verwaiste_vormerken()`, `medien_loeschauftrag_nachtragen(text)` (nur `service_role`), Speicherregel `beleg_loeschsperre` mit `intern.medium_ist_beleg()`. Ersetzt `konto_loeschen`, `konto_loeschen_ausfuehren` (103) und `bunny_umzug_loeschmarke` (116). Nach 175. **Vor App und Server ausliefern**, alte Clients laufen weiter. Probe `app/test/_probe177.js`.

## Nachtrag 23.12.2026: Schema 178, 179 und 181 (G15-2 Kinderdatenschutz)

- `SUPABASE_SCHEMA_178_alter_pruefen.sql` — maßgeblich ist nur noch `konto_alter`; Altspalten in `profiles` fest (Auslöser `altersspalten_fest`), `guardian_status` nicht mehr lesbar; Meldegrund `zu_jung`, Maßnahme `alter_pruefen`, neue Tabelle `alter_pruefungen` (`nur_freigegebene`), RPCs `alter_pruefung_aeussern`, `alter_pruefung_datum`, `alter_pruefungen_liste`, `alter_pruefung_entscheiden`; Eltern brauchen für neue Zustimmungen ein Geburtsdatum ab 18. Ersetzt Funktionen aus 52, 58, 83, 85, 102, 106, 167, 172 (siehe Doppelungen). Nach 177, **vor App und Server ausliefern**. Probe `app/test/_probe178.js`.
- `SUPABASE_SCHEMA_179_datenschutz_fassung_6.sql` — nur eine neue Zeile in `rechtstext_fassungen` (`datenschutz`, Fassung 6) und Kenntnisnahme für Prüfkonten. Zusammen mit dem neuen Text ausliefern, nach 178.
- `SUPABASE_SCHEMA_181_altkonten_geburtsdatum.sql` — A4, Henriks Ja vom 23.12.2026: Altkonten ohne Geburtsdatum bekommen eine Zeile `ohne_datum` und ruhen, bis sie es eintragen; eine fehlende Zeile sperrt. Ersetzt `konto_stand` und `mein_kontostand` (178). **Erst nach 178 und nach App/Website ausliefern**, sonst fehlt den Betroffenen das Eingabefeld. Probe `app/test/_probe181.js`.

## Nachtrag 23.12.2026: Schema 180 (Karussellbelege, vorgemerkte Uploads)

- `SUPABASE_SCHEMA_180_karussellbeleg_upload_vormerkung.sql` — Auslöser `meldung_vorbelegen_medien` (reports, läuft nach `meldung_vorbelegen`) hält alle Dateien des Beitrags in `beleg.medien_alle` fest; Spalte `medien_loeschauftraege.hochladen_bis`; `medien_upload_vormerken(text)` und `medien_upload_abschliessen(…)` (nur `service_role`). Ersetzt `bunny_medium_referenziert`, `gemeldetes_medium`, `medien_loeschauftraege_holen` und `intern.medium_ist_beleg` (177). **Vor dem Server ausliefern.** Unabhängig von 178/179 (Zweig `claude/g15-rest`), Reihenfolge egal. Wer 102, 115, 133, 175 oder 177 neu einspielt, muss 180 nachziehen. Probe `app/test/_probe180.js` 30/30.

## Nachtrag 24.12.2026: Schema 182 (OF Allein 1 – Telefonnummer ändern, Kommentar löschen)

- `SUPABASE_SCHEMA_182_telefonnummer_kommentar_loeschen.sql` legt `profiles_telefonbuch_idx` auf `intern.telefonbuch_schluessel()` um (vorher `public.…` aus 87, dort ohne EXECUTE für `authenticated` → 42501 beim Ändern der Nummer). Passt in `personen_vorschlaege()` (87) nur den Vergleichsausdruck an, per Ersetzung in der geltenden Fassung. Neue Regel `"Kommentar unter eigenem Beitrag loeschen"` auf `comments` neben der aus 19; Auslöser `gemeldeten_kommentar_festhalten` hält den Text alter Meldungen vor dem Löschen fest.
- Nach 181. **87 neu eingespielt → 182 nachziehen** (sonst vergleicht `personen_vorschlaege()` ohne Index). Probe: `app/test/_probe182.js`.

## Nachtrag 24.12.2026: Schema 184 (Spendensumme im Livestream)

- `SUPABASE_SCHEMA_184_stream_spendenstand.sql` — neue Funktion `stream_spendenstand(uuid)` (nur `authenticated`): vorgemerkte Summe eines lesbaren Livestreams in Cent, keine Spender. Teilindex `donations_stream_vorgemerkt_idx`. Ersetzt `spendenstand` (71): keine Zeile bei privatem oder blockiertem Profil. CHECK `kanalnachricht_nicht_leer` erlaubt `shared_post_weg` (93), sonst scheitert das Löschen geteilter Beiträge; wer 25, 59, 89 oder 90 neu einspielt, muss 184 nachziehen. **Seit 200 gilt für diesen CHECK der Absatz zu Schema 200 am Ende.** Keine neue Tabelle. Braucht 93, 153 (`beitrag_lesbar`) und 72 (`zahlungsstatus`). **Vor App und Server ausliefern.** Probe `app/test/_probe184.js`.

## Nachtrag 24.12.2026: Schema 183 (Dokumente im Chat)

- `SUPABASE_SCHEMA_183_chatdokumente.sql` — `medien_objekte_typ_check` nimmt neben `.amk.jpg` auch `messages/….dok.jpg` als `application/octet-stream` bis 10 MB an (offene Dokumente aus Gruppen und Unterthemen im Behälter AMD1). Ersetzt den Constraint aus 175. Keine neue Tabelle, Funktion oder Rechte. **Vor Server und App ausliefern.** Wer 115 oder 175 neu einspielt, muss 183 nachziehen.

## Nachtrag 24.12.2026: Schema 186 (Messenger-Feedback Dezember 2026, Kasten 12)

- `SUPABASE_SCHEMA_186_karten_standorte.sql` — echte Standorte auf der Friend-Map: `intern.karten_standorte` (eine Zeile je laufender Freigabe, kein Clientrecht, kein Realtime), `karte_standort_stand/_start/_schreiben/_beenden()`, `karte_standorte_lesen()`, Minutenjob zum Löschen. Nur gegenseitige Kontakte; unter 18 (oder ohne Geburtsdatum) höchstens 24 Stunden. `meine_kinder()` um die Einstellung des Kindes ergänzt (**106 neu eingespielt → 186 nachziehen**), `intern.datenauskunft()`, `zuruecksetzen()` und `starter_inhalte()` am Anker geändert (**47/62/85/87/88/139/167/173/174/178 neu eingespielt → 186 nachziehen**). `friend_pins` geleert und nur noch lesbar; die Tabelle darf weg, sobald kein App-Stand vor dem 24.12.2026 mehr läuft. Datenschutz Fassung 7. Nach 184, zusammen mit dem Code ausliefern.

## Nachtrag 24.12.2026: Schema 187 (Messenger-Feedback Dezember 2026, Kasten 4)

- `SUPABASE_SCHEMA_187_chat_einstellungen.sql` — Chat-Einstellungen: `stumm_bis` an `chat_members`/`community_members` mit `stumm_setzen()` und Minutenjob; `nachrichten_verborgen` + Regel `nicht_verborgen` auf `messages` („nur bei mir löschen“), `nachrichten_verbergen()`, `chat_leeren()` (nur eigener Strich), `chat_speicher()`; `chats.datenschutz` mit `chat_datenschutz_setzen()` und festem Hinweis im Chat; `chat_code_pruefen()` für die Chatsperre; Favoriten von `contacts` nach `chat_members` umgezogen; Dateien abgelaufener Nachrichten werden zum Löschen vorgemerkt. Nach 186, **vor** dem Code einspielen (die App liest die neuen Spalten). 78/95/117/163/164/177/180 neu eingespielt → 187 nachziehen.

188 (24.12.2026, Messenger-Feedback Kasten 2): `SUPABASE_SCHEMA_188_storys.sql` — Story-Like als Hinweis `story_like` im Chat, Auslöser beim Zurücknehmen, `in_leiste(stories)`, `intern.story_kein_beispiel()`. Nach 187; `messages_hinweis_check` gilt ab hier in dieser Fassung.

189 (25.12.2026, Messenger-Feedback Kasten 6): `SUPABASE_SCHEMA_189_chatkarten.sql` — `chat_antworten` (Stimmen und Zusagen, nur Nummern) mit `chat_antwort_setzen()`, `community_channel_messages.edited_at` mit `kanal_ereignis_aendern()`, Standortanfrage als Karte (`standortanfrage_stellen/_annehmen/_schliessen()`, kein direktes Schreibrecht mehr auf `location_requests`), Auskunft und `zuruecksetzen()` am Anker ergänzt. Nach 188, **vor** dem Code. `messages_hinweis_check` und `location_requests_zustand_check` gelten ab hier in dieser Fassung; 11, 23 oder 95 neu eingespielt → 189 nachziehen.

190 (25.12.2026, Messenger-Feedback Kasten 7): `SUPABASE_SCHEMA_190_sticker_gif.sql` — `sticker_sammlung` (nur eigene Zeilen, höchstens 100, Fremdschlüssel mit Cascade), `gif_suche_erlaubt()` (ab 16 laut `konto_alter`), Datenschutz Fassung 8; `medium_sichtbar`, `bunny_medium_referenziert`, `intern.datenauskunft` und `zuruecksetzen()` am Anker ergänzt. Nach 189, **vor** Server und App. Wird eine Datei mit einer dieser vier Funktionen neu eingespielt → 190 nachziehen, sonst gilt die Datei eines Stickers als unbenutzt und unsichtbar.

191 (25.12.2026, Messenger-Feedback Kasten 5): `SUPABASE_SCHEMA_191_kontaktangaben.sql` — `contacts.geburtstag/email/adresse/firma` (nur in der eigenen Zeile), `kontakt_speichern()` und `kontakt_entfernen()` (Rechte des Aufrufers), `kontaktkarten_nummern()` (Nummer nur mit Einstellung `nummerWeitergeben` der geteilten Person und nur, wenn der Absender sie hat), Kontaktbild geht mit dem Kontakt und wird zum Löschen vorgemerkt, `kontaktbild_vormerken()` (hochgeladen, aber nie gespeichert: nach einer Stunde weg), `intern.medien_zum_loeschen_vormerken` sperrt erst Kontakte und Kontaktbilder (sonst 40P01), Auskunft um `kontakt_bilder` ergänzt, Datenschutz Fassung 9. Nach 190, **vor** der App. `intern.datenauskunft`, `bunny_medium_referenziert` oder `intern.medien_zum_loeschen_vormerken` neu eingespielt → 191 nachziehen, sonst gilt ein benutztes Kontaktbild als unbenutzt.

192 (25.12.2026, Messenger-Feedback Kasten 14): `SUPABASE_SCHEMA_192_geplante_nachrichten.sql` —
`intern.geplante_nachrichten` und `intern.geplante_nachtraege` (kein Direktzugriff), Zustellung
jede Minute über pg_cron (`all-media-geplante-nachrichten` → `intern.geplante_lauf()`),
`nachricht_planen()`, `geplante_nachrichten()`, `geplante_abbrechen()`, `geplante_nachtraege()`,
Auslöser `geplante_beim_verlassen` an `chat_members`. Nach 191, **vor** dem Code. Trägt auch die Datenschutzhinweise Fassung 10 ein (`gilt_ab` vor dem
  Einspielen auf den Live-Tag setzen und prüfen, ob 10 noch frei ist). Wird
`intern.datenauskunft` oder `zuruecksetzen()` neu eingespielt → 192 erneut. Nachtrag 28.12.2026: `intern.geplante_abschluesse` merkt je Plan sieben Tage lang Kennung, Art (abgebrochen oder zugestellt) und Zeitpunkt, damit eine Wiederholung nichts zweimal anlegt; steht in Auskunft und Zurücksetzen.

193 (25.12.2026, OF Allein 17): `SUPABASE_SCHEMA_193_jugendschutz_hilfe.sql` — Wortfilter in der Datenbank (`intern.wortfilter()`, greift erst, wenn Nutzungsbedingungen ab Fassung 2 gelten, Auslöser `wortfilter` auf `comments`, `stream_comments`, `posts`, `profiles`; nie auf Chats), Vorabfrage `wortfilter_pruefen()`, Spalte `filter_words.teilwort`, 13 Zeilen Québec (14 Jahre) in `altersgrenzen`, `einladung_ansehen()` und `intern.einladung_pruefen()`. Ersetzt `einladung_annehmen` (99); `handle_frei`, `handle_aendern`, `handle_new_user`, `intern.handle_ersatz` (173) am Anker ergänzt. Trägt auch Datenschutz Fassung 11 und Nutzungsbedingungen Fassung 2 ein (`gilt_ab` vor dem Einspielen auf den Live-Tag setzen; Prüfsumme gilt nur mit Fassung 10 aus 192). Nach 192, **vor** Server und App. **52 neu eingespielt löscht die Québec-Zeilen; 11, 99 oder 173 neu eingespielt → 193 nachziehen.** Probe `app/test/_probe193.js`.

194 (25.12.2026, OF Allein 15): `SUPABASE_SCHEMA_194_videos_story_umfrage_freunde.sql` — `story_bearbeiten()` (nur eigene Story, eine Stunde, Stand-Vergleich über `stories.bearbeitet_am`), `intern.story_markierung_verlauf` (einmal melden; selbst entfernt bleibt entfernt), Live-Abstimmungen `stream_umfragen`/`stream_umfrage_stimmen` ohne Clientzugriff mit vier RPCs, `gemeinsame_freunde()` samt Einstellung `gemeinsameFreunde`. Ersetzt `mitteilung_bei_story_markierung` (75) und `intern.darf_story_markieren` (72/86). Ergänzt per Textersatz `inhalt_melden` (Beleg enthält die Story-Bearbeitung), `intern.datenauskunft` und `zuruecksetzen`: Wer eine davon neu einspielt, spielt danach 194 noch einmal ein. Läuft mit und ohne 192/193. Trägt auch Datenschutz Fassung 12 ein (`gilt_ab` vor dem Einspielen auf den Live-Tag setzen; Prüfsumme gilt nur mit den Fassungen 10 aus 192 und 11 aus 193). Nachtrag 27.12.2026: Auslöser `story_markierung_frist` (Löschen von Markierungen nur in der ersten Stunde) und `story_markierung_selbst_weg` auf `story_tags`; `intern.gemeinsam_zeigbar()` verlangt ein Geburtsdatum. Nachtrag 28.12.2026: Markierungen aus `overlays` legt der Auslöser `story_markierungen_anlegen` mit der Story an; austragen nur noch über `story_austragen()`, `delete` auf `story_tags` ist entzogen. Ein Stand für Anzeige, Stimmen und Kommentare: `intern.stream_stufe()`, `stream_zustand()`, Auslöser `stream_kommentar_offen` auf `stream_comments`.

196 (25.12.2026, Paket OF Allein 14): `SUPABASE_SCHEMA_196_geplante_kanalnachrichten.sql` —
`intern.geplante_kanalnachrichten` (kein Direktzugriff), Zustellung jede Minute über pg_cron
(`all-media-geplante-kanalnachrichten` → `intern.geplante_kanal_lauf()`),
`kanalnachricht_planen()`, `geplante_kanalnachrichten()`, `geplante_kanalnachricht_abbrechen()`,
Auslöser `geplante_kanal_beim_verlassen` an `community_members` und `unterthema_mitglieder`.
Nach 192, **vor** dem Code. `intern.kanal_schreiben_erlaubt()` wiederholt die INSERT-Regeln von
`community_channel_messages` ohne Sitzung: Ändert sich dort etwas, hier nachziehen
(`test:probe196` vergleicht beide). Trägt auch Datenschutz Fassung 13 ein
(`gilt_ab` vor dem Einspielen auf den Live-Tag setzen; Prüfsumme gilt nur mit 10 aus 192, 11 aus 193, 12 aus 194). Wird `intern.datenauskunft` oder `zuruecksetzen()` neu
eingespielt → 196 erneut. Nachtrag 28.12.2026: `intern.ausblendsperre()` und Auslöser `ausblenden_abwarten` auf `communities`: Ausblenden und Zustellen nacheinander.

197 (26.12.2026, Paket OF Allein 20): `SUPABASE_SCHEMA_197_sperren_und_rechte.sql` — Markierungen beachten die Blockierung im Bereich des Chats (`intern.markierung_blockiert()`), Auslöser `erste_nachricht` und `erste_nachricht_bleibt_text` auf `messages` (vor der Annahme eine Textnachricht, auch bei zwei Geräten), `kanal_ereignis_aendern()` mit Fassungsvergleich. Nach 196, **vor** dem Code. Der Name `erste_nachricht` muss im Alphabet hinter `anlegen_vorgaben` liegen (der leert mitgeschickte Hinweise). Ältere App-Fassungen können ein schon bearbeitetes Ereignis im Unterthema danach nicht mehr ändern oder absagen.

198 (26.12.2026, Paket OF Allein 21): `SUPABASE_SCHEMA_198_kanal_stern_zuschauer_wortfilter.sql` — `kanalnachricht_sterne` (nur eigene Zeilen, nur an lesbaren Nachrichten), `medienreferenz_pruefen()` nimmt beim Weiterleiten auch Vorlagen aus lesbaren Unterthemen, `stream_zuschauer` ohne Clientzugriff mit `stream_zuschauen()` (Lebenszeichen und Zahl) und Minutenjob `all-media-stream-zuschauer`, Auslöser `stream_umfrage_wortfilter` auf `stream_umfragen`. `intern.datenauskunft` und `zuruecksetzen()` am Anker ergänzt: Wer eine davon neu einspielt, spielt danach 198 noch einmal ein. Nach 187, 193, 194 und 196, **vor** App und Server. Trägt auch Datenschutz Fassung 14 und Nutzungsbedingungen Fassung 3 ein (`gilt_ab` vor dem Einspielen auf den Live-Tag setzen; Prüfsummen gelten nur mit 13 aus 196 und 2 aus 193). Nutzungsbedingungen 3 verlangt eine neue Zustimmung: am selben Tag wie 193 einspielen, sonst werden Konten zweimal gefragt. Probe `app/test/_probe198.js`. Nachtrag 27.12.2026: `intern.stream_stand` und `stream_beenden()` (Sendeende sofort, ohne Lebenszeichen nach 60 Sekunden), Zeile je Player in `stream_zuschauer`. Sperrreihenfolge überall: `stream_stand`, `stream_zuschauer`, `stream_umfragen`. Nachtrag 28.12.2026: ersetzt `profil_links_abgleichen()` (88): Das geleerte Einzelfeld entfernt nur den ersten Link; 88 neu eingespielt → 198 nachziehen.

199 (26.12.2026, Paket OF Allein 22): `SUPABASE_SCHEMA_199_anfrage_und_spendenzeitraum.sql` — die eine Nachricht vor der Annahme zählt je Absender, Empfänger und Bereich (`intern.anfrage_verbraucht`, Auslöser `erste_nachricht_merken`, `erste_nachricht_unlesbar`, `erste_nachricht_geaendert` auf `messages`, `anfrage_entschieden`, `anfrage_nicht_doppelt` auf `chats`, `einzelchat_frisch` und `anfrage_merker_aufraeumen` auf `chat_members`, letzterer auch auf `chats`), `zweierchat_fuer_anruf()`, Beginn des Spendenziels aus der Datenbank (Auslöser `spende_beginn_setzen` auf `profiles`). Nach 198, **vor** Server und App. Vermerke ruhen, bis Datenschutz Fassung 15 gilt (`intern.anfragevermerk_gilt()`); dann trägt `intern.anfrage_bestand_uebernehmen()` laufende und abgelehnte Anfragen einmal nach, ausgelöst beim Umschalten oder durch den ersten Auslöser danach. Ersetzt `anfrage_erlaubt` (125), `chat_anfrage_setzen` (21) und `spendenstand` (184); `zuruecksetzen()` und `intern.datenauskunft` am Anker ergänzt (Chat-Anfragen und `story_markierung_verlauf` aus 194; neu eingespielt → 199 erneut), Datenschutz Fassung 15. Prüfläufe, die eine Anfrage per SQL auf Anfang stellen, müssen den Chat löschen oder den Merker mit. Probe `app/test/_probe199.js`. Nachtrag 27.12.2026: Auslöser `anfrage_verlassen` auf `chat_members` (Freigabe endet beim Austritt), Tabelle `intern.anfrage_bestand` gegen doppelte Übernahme des Altbestands (28.12.2026), Datenauskunft ohne Kennung nicht sichtbarer Storys.

200 (27.12.2026, Paket OF Allein 23): `SUPABASE_SCHEMA_200_unterthemen_nachrichten.sql` — Reagieren, Bearbeiten und Zurücknehmen in Unterthemen: `kanalnachricht_reaktionen` (lesen, wer die Nachricht liest; nur die eigene schreiben), `community_channel_messages.deleted_at` und `reaktion_am` (Stempel des Auslösers `intern.kanalreaktion_vermerken`; daran merken offene Chats Änderungen an alten Nachrichten), `kanal_nachricht_aendern()` und `kanal_nachricht_zuruecknehmen()` (nur die eigene Nachricht; wer die Community angelegt hat, löscht in ihren Unterthemen auch fremde, dann steht `vom_ersteller` an der Zeile; keine Änderungsregel auf der Tabelle; nimmt Reaktionen und Stimmen mit und merkt die Chatdatei in `medien_loeschauftraege` mit `frist` vor). Am Anker ergänzt: `inhalt_melden()` (liest den Beleg unter Sperre), `meldung_entscheiden()` (sichert den Stand unter Zeilensperre), `intern.datenauskunft`, `zuruecksetzen()` und `intern.medien_zum_loeschen_vormerken()`. Sperrreihenfolge Chats → Reaktionen → Nachrichten → Löschauftrag: `intern.kanalnachrichten_sperren()`, Auslöser `nachrichten_sperren` auf `communities` und `community_channels`, `intern.nachrichtenfrist_lauf()` ersetzt den Text des Zeitplans `all-media-nachrichtenfrist` (163). Wird etwas davon neu eingespielt (102, 163, 172, 177, 178, 191, 47 und alle, die es am Anker ändern) → 200 erneut. Nach 178, 184, 187, 189, 194, 196, 198 und 199, **vor** App und Server; die App liest `deleted_at`, `reaktion_am` und `vom_ersteller` im Takt des offenen Unterthemas. Proben: `app/test/_probe200.js`, `app/test/_gleichzeitig200.js`, `app/test/_loeschwege200.js` (nur lokal). Codex Runde 3 (28.12.2026): `konto_loeschen_ausfuehren()` sperrt am Anker zuerst die Meldungen des Kontos, vor dem Lesen der laufenden Sperre (eine gleichzeitig verhängte Sperre galt sonst nicht für die Rufnummer), `intern.medien_zum_loeschen_vormerken()` auch die eigenen Communitys. 177 oder 191 neu eingespielt → 200 erneut.

201 (27.12.2026, Codex-Befunde zum Messenger-Feedback Dezember 2026, Kasten 5): `SUPABASE_SCHEMA_201_export_kontakt_kuverts.sql` — `chat_leeren_geprueft()` (Leeren nach dem Export nur, wenn seitdem nichts bearbeitet wurde), `nachricht_mit_kuverts()` (verschlüsselte Nachricht samt Schlüsseln in einem Schritt, mit den Rechten des Aufrufers, wiederholbar), `kontaktbild_upload_abschliessen()` (nur `service_role`), `intern.medien_zum_loeschen_vormerken` sperrt Kontakte beider Richtungen in fester Reihenfolge (am Anker aus 191 geändert). Nach 199 (und 200), **vor** Server und App: Ohne 201 scheitert jedes verschlüsselte Senden der neuen App. 177 oder 191 neu eingespielt → 201 erneut.

**CHECK `kanalnachricht_nicht_leer` nach 200:** Gewinner ist 200. Sobald eine Nachricht zurückgenommen ist, steht eine leere Zeile in der Tabelle, und der CHECK-Block aus 59, 90 und 184 scheitert daran mit 23514; die ganze Datei rollt dann zurück. „184, danach 200“ geht deshalb nur ohne solche Zeilen. Sonst aus 184 nur die übrigen Blöcke einspielen (Index, `stream_spendenstand`, Rechte, Kontrolle; `spendenstand` gehört 199) und die beiden `alter table`-Befehle zu `kanalnachricht_nicht_leer` auslassen. Leere Zeilen dafür nicht löschen oder füllen: Antworten hängen an ihnen.

202 (29.12.2026, Paket OF Gemeinsam 6): `SUPABASE_SCHEMA_202_sperre_anfragen.sql` — die einschränkende Regel `nicht_gesperrt` (102) gilt auch für INSERT auf `community_beitrittsanfragen` und `freundschaften`: Ein gesperrtes Konto stellt keine Beitrittsanfrage und befreundet niemanden. Zurückziehen, Annehmen, Ablehnen und Beenden bleiben. Keine neue Tabelle, Funktion oder Rechte. Nach 201; Reihenfolge zum Code egal. Probe `app/test/_probe202.js`.

203 (31.12.2026, Paket OF Allein 26): `SUPABASE_SCHEMA_203_unterthemen_loeschsperre.sql` — `konto_loeschen_ausfuehren()` nimmt vor allen Zeilensperren eine exklusive Sperre. Der neue INSERT-Auslöser `reaktion_einfuegen_sperren` auf `kanalnachricht_reaktionen` nimmt dieselbe Sperre gemeinsam. Mehrere Reaktionen können gleichzeitig angelegt werden. Konto löschen und Reaktion anlegen laufen nacheinander. Nach 200 und 201. Wird die Kontolöschfunktion aus 177 neu eingespielt, danach 200 und 203 nachziehen. Probe `app/test/_loeschwege200.js` lokal.

204 (31.12.2026, Paket OF Allein 26): `SUPABASE_SCHEMA_204_feed_rang_aufwand.sql` — `feed_rang()` bewertet lesbare Negativquellen und die Rechenbausteine einmal je Aufruf. Ausgabefelder, Punkteformel und Sichtbarkeit bleiben gleich. Nach 134 und 149. Wird 134 neu eingespielt, danach die Videos-Sperre aus 149 und anschließend 204 einspielen.
