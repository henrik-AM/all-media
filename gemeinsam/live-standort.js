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

  function freigeben({ minuten, start, schreiben, beenden, beobachten, melden }) {
    let aktiv = true;
    let id = null;
    let abonnieren;
    let uhr;
    let letztePosition;
    let laeuft;
    let letzterSchreibversuch = -Infinity;

    function lokalStoppen() {
      aktiv = false;
      abonnieren?.();
      clearInterval(uhr);
      letztePosition = null;
    }

    async function stoppen() {
      lokalStoppen();
      try {
        await fertig;
        await laeuft;
        if (id) await beenden(id);
        melden('aus');
      } catch {
        melden('stoppFehler');
      }
    }

    function senden() {
      if (!aktiv || !id || !letztePosition || laeuft || Date.now() - letzterSchreibversuch < 5000) return;
      letzterSchreibversuch = Date.now();
      const position = letztePosition;
      laeuft = (async () => {
        try {
          if (!await schreiben(id, position)) {
            lokalStoppen();
            await beenden(id);
            melden('aus');
          }
        } catch {
          lokalStoppen();
          try {
            await beenden(id);
            melden('fehler', 'Live-Standort wurde unterbrochen.');
          } catch {
            melden('stoppFehler');
          }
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
          () => { if (aktiv) void stoppen(); }
        );
        if (!aktiv) return abonnieren();
        id = await start(minuten);
        if (!aktiv) return;
        melden('aktiv');
        senden();
        uhr = setInterval(senden, 5000);
      } catch (e) {
        lokalStoppen();
        melden('fehler', e.message || 'Live-Standort konnte nicht gestartet werden.');
      }
    })();
    return stoppen;
  }

  return { laufzeiten, freigeben };
});
