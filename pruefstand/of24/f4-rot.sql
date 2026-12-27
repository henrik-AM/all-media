-- Rotprobe zu _probe_f4_medien.js: Prüfung der Medienreferenz aus, nur in der verworfenen Transaktion.
alter table public.posts disable trigger medienreferenz_pruefen;
alter table public.posts disable trigger bunny_referenz_pruefen;
