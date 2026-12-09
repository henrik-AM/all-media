/** Vordergrund-Freigabe. Positionen nie in einer Warteschlange aufbewahren. */
(function (wurzel, bauen) {
  if (typeof module === 'object' && module.exports) module.exports = bauen();
  else wurzel.LiveStandort = bauen();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const laufzeiten = [
    { minuten: 15, label: '15 Minuten' },
    { minuten: 60, label: '1 Stunde' },
    { minuten: 480, label: '8 Stunden' },
  ];

  const aktiveFreigaben = new Set();

  async function vorKontowechsel() {
    if (!aktiveFreigaben.size) return;
    let uhr;
    try {
      await Promise.race([
        Promise.all(Array.from(aktiveFreigaben, (stoppen) => stoppen())),
        new Promise((fertig) => { uhr = setTimeout(fertig, 2500); }),
      ]);
    } finally {
      clearTimeout(uhr);
    }
  }

  function freigeben({ minuten, start, schreiben, beenden, beobachten, melden }) {
    let aktiv = true;
    let id = null;
    let abonnieren;
    let uhr;
    let letztePosition;
    let laeuft;
    let letzterSchreibversuch = -Infinity;
    let letzteGesendetePosition;
    let ohneSignalSeit = Date.now();
    let stoppLaeuft;

    function lokalStoppen() {
      aktiv = false;
      abonnieren?.();
      abonnieren = undefined;
      clearInterval(uhr);
      letztePosition = null;
    }

    function stoppen(grund) {
      if (stoppLaeuft) return stoppLaeuft;
      lokalStoppen();
      stoppLaeuft = (async () => {
        try {
          await fertig;
          if (id) await beenden(id);
          aktiveFreigaben.delete(stoppen);
          melden(grund ? 'fehler' : 'aus', grund);
        } catch {
          melden('stoppFehler');
          stoppLaeuft = null;
        }
      })();
      return stoppLaeuft;
    }

    function senden() {
      if (!aktiv || !id) return;
      if (!letztePosition) {
        if (Date.now() - ohneSignalSeit >= 30000) void stoppen('Live-Standort: Kein Ortungssignal.');
        return;
      }
      if (laeuft || Date.now() - letzterSchreibversuch < 5000) return;
      if (letztePosition === letzteGesendetePosition && Date.now() - letzterSchreibversuch < 15000) return;
      letzterSchreibversuch = Date.now();
      const position = letztePosition;
      letzteGesendetePosition = position;
      laeuft = (async () => {
        try {
          if (!await schreiben(id, position) && aktiv) void stoppen();
        } catch {
          if (aktiv) void stoppen('Live-Standort wurde unterbrochen.');
        } finally {
          laeuft = null;
        }
      })();
    }

    const fertig = (async () => {
      try {
        abonnieren = await beobachten(
          (position) => {
            if (!aktiv) return;
            letztePosition = position;
            senden();
          },
          () => { if (aktiv) void stoppen('Standortzugriff wurde unterbrochen.'); },
          () => {
            if (letztePosition) ohneSignalSeit = Date.now();
            letztePosition = null;
          }
        );
        if (!aktiv) return abonnieren();
        id = await start(minuten);
        if (!aktiv) return;
        if (!letztePosition) ohneSignalSeit = Date.now();
        melden('aktiv');
        senden();
        uhr = setInterval(senden, 5000);
      } catch (e) {
        lokalStoppen();
        aktiveFreigaben.delete(stoppen);
        melden('fehler', e.message || 'Live-Standort konnte nicht gestartet werden.');
      }
    })();
    aktiveFreigaben.add(stoppen);
    return stoppen;
  }

  return { laufzeiten, freigeben, vorKontowechsel };
});
