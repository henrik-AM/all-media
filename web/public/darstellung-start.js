// Schrift aus dem Gerätespeicher setzen, bevor das Kontogerüst gezeichnet wird.
(function () {
  const { faktor, SCHRIFT_KEY } = window.Darstellung;
  function anwenden(wert) {
    document.documentElement.style.fontSize = `${faktor(wert) * 100}%`;
  }
  window.SchriftDarstellung = { anwenden };
  try {
    const werte = JSON.parse(localStorage.getItem('am-einstellungen') || '{}');
    anwenden(werte?.[SCHRIFT_KEY]);
  } catch {
    // Ohne lokalen Speicher gilt die Standardgröße.
  }
})();
