# Paket 3 – Prüfstand vom 23.12.2026

Basis `origin/main` und beide Live-Website-Adressen: `5ad787f6`.

- Schema 118 liegt auf der Basis. Beide Live-CHECKs sind validiert und verlangen den eigenen Medienhost, den passenden Ordner und einen gültigen Dateinamen. Rein lesend gezählt: 0/1 gesetzte Avatare und 0/0 gesetzte Titelbilder fallen durch.
- Live-Rechte in `donations`: weder `anon` noch `authenticated` haben direkte INSERT-, UPDATE- oder DELETE-Rechte. `postgres` und `service_role` haben diese Rechte. Die vorhandene Datenbankfunktion legt Vormerkungen an, die keine bestätigten Zahlungen sind.
- Profilstand: Offline 9/9. Browser mit Attrappe 5/5, Karte und Detailblatt zeigen 2,50 € aus dem Datenbankabruf. Ein historischer Wert aus dem Profil zählt nicht mit.
- Live-Summe: Browser mit Attrappe 7/7 für Sende- und Zuschaueransicht. Die Anzeige nennt nur die vorgemerkte Summe. Der SQL-Entwurf besteht 6/6 Bedingungen in isoliertem PostgreSQL mit zwei Prüfidentitäten und nachgebauter Beitragssichtbarkeit. Die neu vergebene Schemanummer und die Prüfung am echten Supabase-Schema stehen aus. Die native Zuschaueransicht zeigt die Summe im Simulator mit Attrappe.
- Eltern-Blatt: 31/31 im Browser mit Attrappe und gestellter Uhr. Das offene Blatt wechselt auf 30 Minuten, nach dem Schließen stoppt der Abruf. Im iOS-Prüfgerät wechselt das vorgeöffnete Blatt mit Attrappe nach dem nächsten Abruf von 1 Std. auf 30 Min. Die offene Nutzungsanalyse zeigt trotz älterem Verlauf in Browser und Simulator 10 → 20 Minuten.
- Explorer-Rückweg gezielt mit Browser-Attrappe gemessen. In drei abwechselnden Basis/Paket-Paaren bleibt die Basis bei simuliertem Ausfall des zweiten Standortabrufs 3/3 auf der Fotoseite. Der Paketzweig stellt die Ortsseite 3/3 mit einem einzigen Abruf wieder her. Der vollständige Explorer-Lauf steht aus.
- Kommentare: 35/35 offline. Der Löschtest meldet DB-Fehler und versucht im Fehlerfall separat, ausschließlich die neu angelegten Prüfzeilen aufzuräumen. Die isolierte PostgreSQL-Probe mit den aus dem Repository übernommenen Kommentarauslösern erhält beide Antworten nach dem Löschen der Wurzel und endet nach dem Löschen des Beitrags mit 0 Beiträgen, 0 Kommentaren und 0 Mitteilungen. Die Ursache des früheren Fehlers 49/51 bleibt bis zum Lauf am vollständigen Schema unbestätigt.
- Kamera und Feinschliff: Browserprüfungen warten auf erfolgreiche Antworten und das Schließen des Formulars. Live-nahe Gegenläufe stehen aus.

Offen: Schemanummer, Prüfplatz, Zwei-Konten-Leseprobe, Altprüfungen samt abwechselnden Basisläufen, vollständige Simulatorabnahme, Gegenprüfung, Gesamtlauf und Deploy.
