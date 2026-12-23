/**
 * Die Karte (Leaflet) — ein Aufbau für App und Website (Messenger-Feedback
 * 23.12.2026, Kasten M23-11).
 *
 * WARUM EINE DATEI
 *
 * In der App läuft Leaflet in einer WebView (KarteWeb.tsx), im Browser direkt
 * in der Seite (KarteWeb.web.tsx). Bis zum 23.12.2026 stand der Aufbau
 * zweimal da und lief auseinander. Jetzt rufen beide `erstellen()`.
 *
 * Die WebView kann dieses Modul nicht importieren, und Hermes gibt über
 * `toString()` keinen Quelltext her. Darum liegt derselbe Text als
 * Zeichenkette in app/components/karteQuelle.ts. Nach jeder Änderung hier:
 *
 *     node app/tools/karte-quelle.js
 *
 * `test:karte` schlägt fehl, wenn beide nicht übereinstimmen.
 *
 * WAS HIER STEHT
 *
 *   stapeln()     Welche Nadeln bei dieser Zoomstufe zusammengehören — reine
 *                 Rechnung ohne Leaflet, darum einzeln prüfbar.
 *   trennZoom()   Ab welcher Stufe ein Stapel auseinanderfällt (null: nie).
 *   stapelName()  „Anna und 3 weitere“ (Henrik, 11.10.2026, nach Snapchat).
 *   mindestZoom() Die Stufe, bei der die Welt den Rahmen gerade noch füllt.
 *   erstellen()   Karte samt Grenzen, Nadeln, Stapeln und Steuerung.
 *
 * Sicherheit: Namen kommen nur über textContent, Bilder nur über img.src nach
 * bildPruefen(). Kein Text aus der Datenbank wird zu HTML.
 */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.Karte = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Ende der Weltkarte in Web-Mercator: darüber und darunter gibt es keine Kacheln. */
  var BREITE_MAX = 85.0511287798;
  var KACHEL = 256;

  /* Platzbedarf einer Nadel samt Name in Punkten. Was sich damit überdeckt,
     wird gestapelt — so liegt nie ein Name auf dem anderen. */
  var MASS = { einzeln: 116, stapel: 136, hoehe: 70 };

  /** Position auf der Weltkarte, 0 bis 1 — unabhängig von der Zoomstufe. */
  function weltpunkt(lat, lng) {
    var b = Math.max(-BREITE_MAX, Math.min(BREITE_MAX, Number(lat)));
    var s = Math.sin((b * Math.PI) / 180);
    return { x: Number(lng) / 360 + 0.5, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) };
  }

  function ausWeltpunkt(x, y) {
    return {
      lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
      lng: (x - 0.5) * 360,
    };
  }

  /**
   * Nadeln zu Stapeln zusammenfassen. Die Reihenfolge der Eingabe bestimmt,
   * wer vorn steht. Ergebnis: [{ ids, lat, lng }], jede Nadel genau einmal.
   * Zwei Ergebnisse überdecken sich nie.
   */
  function stapeln(nadeln, zoom) {
    var welt = KACHEL * Math.pow(2, zoom);
    var offen = [];
    (nadeln || []).forEach(function (n, rang) {
      var lat = Number(n.lat), lng = Number(n.lng);
      if (!isFinite(lat) || !isFinite(lng)) return;
      var p = weltpunkt(lat, lng);
      offen.push({ glieder: [{ id: String(n.id), rang: rang }], x: p.x, y: p.y });
    });
    var fertig = [];
    while (offen.length) {
      var g = offen.shift();
      var treffer = -1;
      for (var i = 0; i < fertig.length; i++) {
        var f = fertig[i];
        var breite = ((g.glieder.length > 1 ? MASS.stapel : MASS.einzeln) + (f.glieder.length > 1 ? MASS.stapel : MASS.einzeln)) / 2;
        if (Math.abs(g.x - f.x) * welt < breite && Math.abs(g.y - f.y) * welt < MASS.hoehe) { treffer = i; break; }
      }
      if (treffer < 0) { fertig.push(g); continue; }
      // Zusammengelegt steht die Gruppe woanders und ist breiter: noch einmal prüfen.
      var alt = fertig.splice(treffer, 1)[0];
      var a = alt.glieder.length, b = g.glieder.length;
      offen.unshift({
        glieder: alt.glieder.concat(g.glieder),
        x: (alt.x * a + g.x * b) / (a + b),
        y: (alt.y * a + g.y * b) / (a + b),
      });
    }
    return fertig.map(function (gr) {
      var ort = ausWeltpunkt(gr.x, gr.y);
      gr.glieder.sort(function (p, q) { return p.rang - q.rang; });
      return { rang: gr.glieder[0].rang, ids: gr.glieder.map(function (p) { return p.id; }), lat: ort.lat, lng: ort.lng };
    }).sort(function (p, q) { return p.rang - q.rang; })
      .map(function (gr) { return { ids: gr.ids, lat: gr.lat, lng: gr.lng }; });
  }

  /** Erste Stufe ab `von`, bei der diese Nadeln nicht mehr alle zusammenliegen; null: bis `bis` nicht. */
  function trennZoom(nadeln, von, bis) {
    for (var z = von; z < bis; z += 0.25) if (stapeln(nadeln, z).length > 1) return z;
    return stapeln(nadeln, bis).length > 1 ? bis : null;
  }

  /** „Anna“ aus „Anna Schmidt“, aber „Dr. Müller“ bleibt „Dr. Müller“. */
  function kurzname(name) {
    var text = String(name == null ? '' : name).trim();
    var erstes = text.split(/\s+/)[0] || '';
    return erstes.length < 2 || /\.$/.test(erstes) ? text : erstes;
  }

  function stapelName(name, anzahl) {
    return anzahl > 1 ? kurzname(name) + ' und ' + (anzahl - 1) + ' weitere' : String(name == null ? '' : name).trim();
  }

  /** Die Welt füllt den Rahmen in beide Richtungen — weiter heraus gäbe es Grau. */
  function mindestZoom(breite, hoehe) {
    var seite = Math.max(Number(breite) || 0, Number(hoehe) || 0);
    return seite > 0 ? Math.max(0, Math.log(seite / KACHEL) / Math.LN2 + 0.01) : 0;
  }

  /** Nur echte Netzadressen; alles andere heißt: Initialen. */
  function bildPruefen(url) {
    return typeof url === 'string' && /^https?:\/\/[^\s"'<>\\]+$/i.test(url) ? url : '';
  }

  var STIL = [
    '.karte-nadel{background:none;border:0;cursor:pointer;-webkit-tap-highlight-color:transparent;}',
    '.karte-nadel *{box-sizing:border-box;}',
    '.karte-bilder{position:absolute;top:0;left:50%;height:48px;transform:translateX(-50%);}',
    '.karte-bild{position:absolute;top:0;width:48px;height:48px;border-radius:50%;border:2.5px solid #fff;overflow:hidden;',
    'display:flex;align-items:center;justify-content:center;color:#fff;font:600 15px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;',
    'box-shadow:0 1px 5px rgba(0,0,0,.35);}',
    '.karte-bild img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;max-width:none!important;}',
    '.karte-ich .karte-bild:first-child{border-color:#0a84ff;box-shadow:0 0 0 5px rgba(10,132,255,.25);}',
    '.karte-aktiv .karte-bild:first-child{border-color:#ff3b30;}',
    '.karte-name{position:absolute;top:51px;left:50%;transform:translateX(-50%);max-width:100%;padding:1px 7px;border-radius:9px;',
    'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:rgba(255,255,255,.95);color:#1a1d21;text-align:center;',
    'font:600 11.5px/17px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.25);}',
    '.karte-aktiv .karte-name{background:#1a1d21;color:#fff;}',
  ].join('');

  function stilEinsetzen(dok) {
    if (dok.getElementById('karte-stil')) return;
    var el = dok.createElement('style');
    el.id = 'karte-stil';
    el.textContent = STIL;
    dok.head.appendChild(el);
  }

  function textKnoten(dok, text) {
    var el = dok.createElement('span');
    el.textContent = String(text == null ? '' : text);
    return el;
  }

  /** Ein rundes Bild: Initialen darunter, das Foto darüber. Lädt es nicht, bleiben die Initialen. */
  function bildKnoten(dok, person) {
    var kreis = dok.createElement('div');
    kreis.className = 'karte-bild';
    kreis.style.background = person.farbe || '#007AFF';
    kreis.appendChild(textKnoten(dok, person.initialen));
    var url = bildPruefen(person.bild);
    if (url) {
      var img = dok.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
      img.src = url;
      kreis.appendChild(img);
    }
    return kreis;
  }

  /**
   * Die Karte aufbauen.
   *
   *   L        Leaflet 1.9.4
   *   element  der leere Kasten
   *   opt      { start:{lat,lng,zoom}, stil:{url,quelle,maxZoom}, vorschau, personen }
   *            personen: Profilbilder mit Namen und Stapeln (Friend-Map);
   *            sonst Farbpunkte (Orte im Explorer, gesendeter Standort).
   *   melden   ({type:'pin', id} | {type:'stapel', ids}) => void
   *
   * Die Karte wird nur EINMAL gebaut. Nadeln, Auswahl und Ansicht kommen
   * nachträglich über die Steuerung — sonst springt der Ausschnitt zurück,
   * sobald jemand angetippt wird oder die Daten neu geladen sind.
   */
  function erstellen(L, element, opt, melden) {
    var dok = element.ownerDocument;
    var beweglich = !opt.vorschau;
    stilEinsetzen(dok);

    /* Nach links und rechts läuft die Welt weiter, nach oben und unten nicht. */
    var welt = L.latLngBounds([-BREITE_MAX, -1e6], [BREITE_MAX, 1e6]);
    var map = L.map(element, {
      zoomControl: false,
      touchZoom: beweglich,
      dragging: beweglich,
      doubleClickZoom: beweglich,
      scrollWheelZoom: beweglich,
      boxZoom: beweglich,
      keyboard: beweglich,
      bounceAtZoomLimits: false,
      // Ohne zoomSnap 0 rastet Leaflet beim Kneifen auf ganze Stufen ein und ruckelt.
      zoomSnap: 0,
      zoomDelta: 1,
      maxBounds: welt,
      maxBoundsViscosity: 1,
    });

    /*
     * maxBounds hält beim Schieben, aber nicht während des Kneifens: dort setzt
     * Leaflet die Mitte ungeprüft und holt sie erst nach dem Loslassen zurück.
     * Dazwischen war der graue Rand zu sehen. Leaflet liegt fest als 1.9.4 auf
     * unserem Server, darum darf hier an die inneren Funktionen.
     */
    ['_move', '_animateZoom'].forEach(function (name) {
      var original = map[name];
      map[name] = function (mitte, zoom) {
        var werte = Array.prototype.slice.call(arguments);
        werte[0] = map._limitCenter(L.latLng(mitte), zoom === undefined ? map._zoom : zoom, welt);
        return original.apply(map, werte);
      };
    });

    function rahmen() {
      var g = map.getSize();
      if (!g.x || !g.y) return;
      // Ohne Übergang: setMinZoom() zoomt mit Bewegung, und so lange wäre der Rand offen.
      map.options.minZoom = mindestZoom(g.x, g.y);
      var zoom = Math.max(map.getZoom(), map.options.minZoom);
      var mitte = map._limitCenter(map.getCenter(), zoom, welt);
      if (zoom !== map.getZoom() || !mitte.equals(map.getCenter())) map.setView(mitte, zoom, { animate: false });
    }

    var start = opt.start;
    var groesse = map.getSize();
    map.options.minZoom = mindestZoom(groesse.x, groesse.y);
    map.setView([start.lat, start.lng], Math.max(start.zoom, map.options.minZoom));
    map.on('resize', rahmen);
    // Lief beim Größenwechsel noch ein Zoom, endet er auf der alten Stufe.
    map.on('zoomend', function () { if (map.getZoom() < map.options.minZoom - 0.001) rahmen(); });

    var kacheln = null;
    var kachelUrl = '';
    function stilSetzen(stil) {
      if (stil.url === kachelUrl) return;
      kachelUrl = stil.url;
      if (kacheln) map.removeLayer(kacheln);
      // Auf dem Handy lädt Leaflet sonst erst nach dem Loslassen nach: beim
      // Schieben käme so lange nur der graue Grund hervor.
      kacheln = L.tileLayer(stil.url, {
        attribution: stil.quelle, maxZoom: stil.maxZoom, updateWhenIdle: false, updateInterval: 100, keepBuffer: 3,
      }).addTo(map);
      // Was noch lädt, sieht nach Karte aus und nicht nach „hinter der Welt“.
      element.style.backgroundColor = stil.grund || '#aad3df';
    }
    stilSetzen(opt.stil);

    /* ------------------------------------------------------------ Nadeln */
    var nadeln = [];
    var aktiv = '';
    var ich = null;
    var gezeichnet = {};

    /** Dieselbe Stelle in der Weltkopie, die gerade im Bild ist. */
    function naechsteKopie(lng) {
      return Number(lng) + 360 * Math.round((map.getCenter().lng - Number(lng)) / 360);
    }

    /** Wer angetippt wurde, steht vorn; ich selbst nie vor einem Kontakt. */
    function reihenfolge() {
      var liste = nadeln.slice().sort(function (a, b) { return (b.id === aktiv ? 1 : 0) - (a.id === aktiv ? 1 : 0); });
      return ich ? liste.concat([ich]) : liste;
    }

    function finden(id) {
      if (ich && id === ich.id) return ich;
      for (var i = 0; i < nadeln.length; i++) if (nadeln[i].id === id) return nadeln[i];
      return null;
    }

    function stapelTippen(ids) {
      var leute = ids.map(finden).filter(Boolean);
      var max = map.getMaxZoom();
      var ziel = trennZoom(leute, Math.min(map.getZoom(), max), max);
      if (ziel === null) { melden({ type: 'stapel', ids: ids }); return; }
      var ecken = L.latLngBounds(leute.map(function (p) { return [p.lat, naechsteKopie(p.lng)]; }));
      var passend = map.getBoundsZoom(ecken, false, L.point(MASS.stapel + 24, MASS.hoehe * 2));
      map.setView(ecken.getCenter(), Math.min(max, Math.max(ziel, passend)), { animate: true });
    }

    function personenNadel(gruppe, leute) {
      var stapel = leute.length > 1;
      var kasten = dok.createElement('div');
      var bilder = dok.createElement('div');
      bilder.className = 'karte-bilder';
      // Höchstens drei Bilder: das vordere ganz, zwei dahinter versetzt.
      var gezeigt = leute.slice(0, 3);
      bilder.style.width = 48 + (gezeigt.length - 1) * 15 + 'px';
      gezeigt.forEach(function (p, i) {
        var bild = bildKnoten(dok, p);
        bild.style.left = i * 15 + 'px';
        bild.style.zIndex = String(3 - i);
        if (i) {
          bild.style.transform = 'scale(' + (1 - i * 0.1) + ')';
          // Dahinter schaut nur ein Rand hervor; angeschnittene Buchstaben wären unlesbar.
          bild.firstChild.textContent = '';
        }
        bilder.appendChild(bild);
      });
      var name = dok.createElement('div');
      name.className = 'karte-name';
      name.textContent = stapelName(leute[0].name, leute.length);
      kasten.appendChild(bilder);
      kasten.appendChild(name);
      var breite = stapel ? MASS.stapel : MASS.einzeln;
      var klassen = 'karte-nadel' + (stapel ? ' karte-stapel' : '') +
        (leute[0].id === aktiv ? ' karte-aktiv' : '') + (ich && leute[0].id === ich.id ? ' karte-ich' : '');
      var marker = L.marker([gruppe.lat, naechsteKopie(gruppe.lng)], {
        icon: L.divIcon({ html: kasten, className: klassen, iconSize: [breite, MASS.hoehe], iconAnchor: [breite / 2, 24] }),
        zIndexOffset: leute[0].id === aktiv ? 1000 : 0,
        interactive: beweglich,
        keyboard: beweglich,
      }).addTo(map);
      var el = marker.getElement();
      if (el) el.setAttribute('aria-label', stapel ? stapelName(leute[0].name, leute.length) : leute[0].name);
      marker.on('click', function () {
        if (stapel) stapelTippen(gruppe.ids);
        else if (ich && leute[0].id === ich.id) map.setView(marker.getLatLng(), Math.max(16, map.getZoom()), { animate: true });
        else melden({ type: 'pin', id: leute[0].id });
      });
      return marker;
    }

    function punktNadel(p) {
      var an = p.id === aktiv;
      var marker = L.circleMarker([p.lat, naechsteKopie(p.lng)], {
        radius: an ? 12 : 8,
        fillColor: an ? '#ff3b30' : p.farbe,
        color: '#fff',
        weight: 2.5,
        opacity: 1,
        fillOpacity: 1,
      }).bindPopup(textKnoten(dok, p.name)).addTo(map);
      if (an) {
        var schild = L.tooltip({ permanent: true, direction: 'top', offset: [0, -20], className: 'pin-label' });
        schild.setContent(textKnoten(dok, p.name));
        marker.bindTooltip(schild);
      }
      marker.on('click', function () { melden({ type: 'pin', id: p.id }); });
      return marker;
    }

    function zeichnen() {
      var gruppen = opt.personen
        ? stapeln(reihenfolge(), map.getZoom())
        : nadeln.map(function (n) { return { ids: [n.id], lat: n.lat, lng: n.lng }; });
      var bleibt = {};
      gruppen.forEach(function (g) {
        var leute = g.ids.map(finden);
        // Gleicher Schlüssel, gleiches Aussehen: die Nadel bleibt stehen und flackert nicht.
        var schluessel = JSON.stringify([leute, leute[0].id === aktiv, !!ich && leute[0].id === ich.id]);
        var ort = [g.lat, naechsteKopie(g.lng)];
        var da = gezeichnet[schluessel];
        if (da) {
          if (!da.getLatLng().equals(ort)) da.setLatLng(ort);
        } else {
          da = opt.personen ? personenNadel(g, leute) : punktNadel(leute[0]);
        }
        bleibt[schluessel] = da;
      });
      Object.keys(gezeichnet).forEach(function (s) { if (!bleibt[s]) map.removeLayer(gezeichnet[s]); });
      gezeichnet = bleibt;
    }

    /* Beim Kneifen fallen Stapel sofort auseinander, höchstens einmal je Bild. */
    var geplant = 0;
    var fenster = dok.defaultView;
    function planen() {
      if (geplant) return;
      geplant = fenster.requestAnimationFrame(function () { geplant = 0; zeichnen(); });
    }
    map.on('zoom moveend', planen);

    /*
     * Leaflet verwirft einen Zoom, solange der vorige noch läuft: wer schnell
     * dreimal auf Minus tippte, kam nur eine Stufe weit. Die Tipps werden
     * gesammelt und nach der Bewegung in einem Zug nachgeholt.
     */
    var rest = 0;
    function stufeWeiter(n) {
      rest += n;
      if (map._animatingZoom) return;
      var ziel = map.getZoom() + rest;
      rest = 0;
      map.setZoom(ziel);
    }
    map.on('zoomend', function () { if (rest) fenster.setTimeout(function () { if (map._loaded && rest) stufeWeiter(0); }, 0); });

    function saeubern(p) {
      return {
        id: String(p.id),
        name: String(p.name == null ? '' : p.name),
        lat: Number(p.lat),
        lng: Number(p.lng),
        farbe: p.farbe || '#007AFF',
        bild: bildPruefen(p.bild),
        initialen: String(p.initialen == null ? '' : p.initialen).slice(0, 3),
      };
    }
    function gueltig(p) { return isFinite(p.lat) && isFinite(p.lng); }

    return {
      map: map,
      /** Nadeln, Auswahl und eigener Ort in einem — der Ausschnitt bleibt, wo er ist. */
      nadelnSetzen: function (liste, aktivId, eigener) {
        nadeln = (liste || []).map(saeubern).filter(gueltig);
        aktiv = String(aktivId || '');
        ich = eigener ? saeubern(eigener) : null;
        if (ich && !gueltig(ich)) ich = null;
        zeichnen();
      },
      stilSetzen: stilSetzen,
      zoomEin: function () { stufeWeiter(1); },
      zoomAus: function () { stufeWeiter(-1); },
      /** Straßenebene (Henrik, 07.09.2026). */
      zoomAuf: function (lat, lng) { map.setView([lat, naechsteKopie(lng)], Math.min(16, map.getMaxZoom()), { animate: true }); },
      startAnsicht: function () { map.setView([start.lat, naechsteKopie(start.lng)], start.zoom, { animate: true }); },
      groesse: function () { map.invalidateSize({ animate: false }); },
      entfernen: function () {
        if (geplant) fenster.cancelAnimationFrame(geplant);
        rest = 0;
        map.remove();
      },
    };
  }

  return {
    MASS: MASS,
    BREITE_MAX: BREITE_MAX,
    stapeln: stapeln,
    trennZoom: trennZoom,
    kurzname: kurzname,
    stapelName: stapelName,
    mindestZoom: mindestZoom,
    bildPruefen: bildPruefen,
    erstellen: erstellen,
  };
});
