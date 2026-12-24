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
  var MASS = { einzeln: 116, stapel: 136, hoehe: 84 };

  /* Straßenebene (Henrik, 07.09.2026). Ein auf 5 km gerundeter Ort bekäme dort eine falsche Hausnummer. */
  var NAH = 16, NAH_UNGEFAEHR = 12;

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
   * Zwei Ergebnisse überdecken sich nie. `mitte` (Längengrad der Bildmitte)
   * holt alle in dieselbe Weltkopie: 179,99° und −179,99° sind Nachbarn.
   */
  function stapeln(nadeln, zoom, mitte) {
    var welt = KACHEL * Math.pow(2, zoom);
    var offen = [];
    (nadeln || []).forEach(function (n, rang) {
      var lat = Number(n.lat), lng = Number(n.lng);
      if (!isFinite(lat) || !isFinite(lng)) return;
      if (mitte !== undefined) lng = kopie(lng, mitte);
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

  /** Derselbe Längengrad in der Weltkopie, die der Mitte am nächsten liegt. */
  function kopie(lng, mitte) {
    return Number(lng) + 360 * Math.round((mitte - Number(lng)) / 360);
  }

  /** Erste Stufe ab `von`, bei der diese Nadeln nicht mehr alle zusammenliegen; null: bis `bis` nicht. */
  function trennZoom(nadeln, von, bis, mitte) {
    for (var z = von; z < bis; z += 0.25) if (stapeln(nadeln, z, mitte).length > 1) return z;
    return stapeln(nadeln, bis, mitte).length > 1 ? bis : null;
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
    '.karte-name span{display:block;overflow:hidden;text-overflow:ellipsis;}',
    '.karte-zusatz{font-weight:500;font-size:10px;line-height:12px;padding-bottom:2px;opacity:.8;}',
    '.karte-zusatz:empty{display:none!important;}',
    '.karte-ungefaehr .karte-bild:first-child{border-style:dashed;}',
    '.karte-nadel:focus{outline:none;}',
    '.karte-nadel:focus-visible .karte-bild:first-child{outline:3px solid #0a66ff;outline-offset:2px;}',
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

  function ohneAnfrage(url) { return url.split('?')[0]; }

  /**
   * Einen runden Kreis füllen: Initialen darunter, das Foto darüber. Lädt es
   * nicht, bleiben die Initialen. Unterschriebene Adressen wechseln ständig:
   * dasselbe Foto bleibt stehen, bis das neu unterschriebene geladen ist.
   */
  function kreisSetzen(dok, kreis, person, mitText) {
    kreis.style.background = person.farbe || '#007AFF';
    kreis.firstChild.textContent = mitText ? person.initialen : '';
    var url = bildPruefen(person.bild);
    var alt = kreis.getAttribute('data-bild') || '';
    if (url === alt) return;
    kreis.setAttribute('data-bild', url);
    function leeren() { while (kreis.childNodes.length > 1) kreis.removeChild(kreis.lastChild); }
    if (ohneAnfrage(url) !== ohneAnfrage(alt)) leeren();
    if (!url) return;
    var img = dok.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.onload = function () {
      if (kreis.getAttribute('data-bild') !== url) return;
      leeren();
      kreis.appendChild(img);
    };
    img.src = url;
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
    var tot = false;
    stilEinsetzen(dok);

    /* Nach links und rechts läuft die Welt weiter, nach oben und unten nicht. */
    var welt = L.latLngBounds([-BREITE_MAX, -1e6], [BREITE_MAX, 1e6]);
    var map = L.map(element, {
      zoomControl: false,
      touchZoom: beweglich,
      dragging: beweglich,
      doubleClickZoom: false, // eigene Erkennung, siehe doppelt()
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
        if (tot) return map; // ein Bild von Leaflet, das nach dem Abbau noch kam
        var werte = Array.prototype.slice.call(arguments);
        // Ein vor dem Größenwechsel bestellter Zoom kann unter der neuen kleinsten Stufe liegen.
        // Ebenso über der höchsten der neuen Ansicht: dort gäbe es keine Kacheln.
        if (zoom !== undefined) werte[1] = Math.max(Math.min(zoom, map.getMaxZoom()), map.options.minZoom || 0);
        werte[0] = map._limitCenter(L.latLng(mitte), zoom === undefined ? map._zoom : werte[1], welt);
        return original.apply(map, werte);
      };
    });

    /* Leaflet merkt Zeichenschritte vor (Nachgleiten nach dem Wischen); nach dem Abbau träfen sie ins Leere. */
    ['panBy', '_moveStart'].forEach(function (name) {
      var original = map[name];
      map[name] = function () { return tot ? map : original.apply(map, arguments); };
    });

    /** Laufende Bewegung sofort ans Ziel bringen; Leaflet verwirft sonst jeden neuen Ausschnitt. */
    function anhalten() {
      if (map._animatingZoom) map._onZoomTransitionEnd();
      // Startzeit 0 heißt „längst fertig“: der Schwenk springt ans Ziel, statt auf halbem Weg stehen zu bleiben.
      if (map._panAnim && map._panAnim._inProgress) map._panAnim._startTime = 0;
      map._stop();
    }

    /**
     * Leaflet schwenkt nach jeder Bewegung von sich aus in die Grenzen zurück —
     * mit Übergang, der den eigenen Ausgleich wieder überschreibt. Hier ruht das.
     */
    function ohneRueckschwenk(tun) {
      var vorher = map._enforcingBounds;
      map._enforcingBounds = true;
      try { tun(); } finally { map._enforcingBounds = vorher; }
    }

    function rahmen() {
      var g = map.getSize();
      if (tot || !g.x || !g.y) return;
      ohneRueckschwenk(function () { einpassen(g); });
    }

    function einpassen(g) {
      // Ohne Übergang: setMinZoom() zoomt mit Bewegung, und so lange wäre der Rand offen.
      map.options.minZoom = mindestZoom(g.x, g.y);
      anhalten();
      // Leaflet rechnet die Ziehgrenzen nur beim Aufsetzen des Fingers aus: für den neuen Rahmen gälten die alten.
      if (map.dragging && map.dragging.moving()) map.dragging._draggable.finishDrag(true);
      var zoom = Math.max(map.getZoom(), map.options.minZoom);
      var mitte = map._limitCenter(map.getCenter(), zoom, welt);
      if (zoom !== map.getZoom() || !mitte.equals(map.getCenter())) map.setView(mitte, zoom, { animate: false });
    }

    var start = opt.start;
    var groesse = map.getSize();
    map.options.minZoom = mindestZoom(groesse.x, groesse.y);
    map.setView([start.lat, start.lng], Math.max(start.zoom, map.options.minZoom));
    map.on('resize', rahmen);

    var kacheln = null;
    var kachelUrl = '';
    function stilSetzen(stil) {
      if (stil.url === kachelUrl) return;
      kachelUrl = stil.url;
      if (map._loaded) anhalten();
      if (kacheln) map.removeLayer(kacheln);
      // Auf dem Handy lädt Leaflet sonst erst nach dem Loslassen nach: beim
      // Schieben käme so lange nur der graue Grund hervor.
      kacheln = L.tileLayer(stil.url, {
        attribution: stil.quelle, maxZoom: stil.maxZoom, updateWhenIdle: false, updateInterval: 100, keepBuffer: 3,
      }).addTo(map);
      // Was noch lädt, sieht nach Karte aus und nicht nach „hinter der Welt“.
      element.style.backgroundColor = stil.grund || '#aad3df';
      if (map.getZoom() > stil.maxZoom) map.setView(map.getCenter(), stil.maxZoom, { animate: false });
    }
    stilSetzen(opt.stil);

    /* ------------------------------------------------------------ Nadeln */
    var nadeln = [];
    var aktiv = '';
    var ich = null;
    var gezeichnet = {};

    /** Dieselbe Stelle in der Weltkopie, die gerade im Bild ist. */
    function naechsteKopie(lng) {
      return kopie(lng, map.getCenter().lng);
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
      var ziel = trennZoom(leute, Math.min(map.getZoom(), max), max, map.getCenter().lng);
      if (ziel === null) { melden({ type: 'stapel', ids: ids }); return; }
      var ecken = L.latLngBounds(leute.map(function (p) { return [p.lat, naechsteKopie(p.lng)]; }));
      var g = map.getSize();
      // Ganze Nadeln samt Namen müssen hineinpassen. Ein flacher Rahmen hat dafür keinen Platz: dann die Liste.
      var rand = L.point(MASS.stapel + 8, MASS.hoehe + 4);
      if (ziel > map.getBoundsZoom(ecken, false, rand)) { melden({ type: 'stapel', ids: ids }); return; }
      var luft = L.point(Math.max(rand.x, Math.min(MASS.stapel + 24, g.x / 2)), Math.max(rand.y, Math.min(MASS.hoehe * 2, g.y / 2)));
      var stufe = Math.min(max, Math.max(ziel, map.getBoundsZoom(ecken, false, luft)));
      // Unter dem Punkt steht der Name, darüber nur der halbe Kreis: Bildmitte etwas tiefer.
      var mitte = map.project(ecken.getCenter(), stufe).add([0, MASS.hoehe / 2 - 24]);
      map.setView(map.unproject(mitte, stufe), stufe, { animate: true });
    }

    /** Eine leere Nadel für diese Gruppe; Inhalt und Aussehen setzt nadelFuellen(). */
    function personenNadel(gruppe) {
      var stapel = gruppe.ids.length > 1;
      var kasten = dok.createElement('div');
      var bilder = dok.createElement('div');
      bilder.className = 'karte-bilder';
      // Höchstens drei Bilder: das vordere ganz, zwei dahinter versetzt.
      var anzahl = Math.min(3, gruppe.ids.length);
      bilder.style.width = 48 + (anzahl - 1) * 15 + 'px';
      for (var i = 0; i < anzahl; i++) {
        var kreis = dok.createElement('div');
        kreis.className = 'karte-bild';
        kreis.appendChild(dok.createElement('span'));
        kreis.style.left = i * 15 + 'px';
        kreis.style.zIndex = String(3 - i);
        if (i) kreis.style.transform = 'scale(' + (1 - i * 0.1) + ')';
        bilder.appendChild(kreis);
      }
      var name = dok.createElement('div');
      name.className = 'karte-name';
      name.appendChild(dok.createElement('span'));
      name.appendChild(dok.createElement('span')).className = 'karte-zusatz';
      kasten.appendChild(bilder);
      kasten.appendChild(name);
      var breite = stapel ? MASS.stapel : MASS.einzeln;
      var marker = L.marker([gruppe.lat, naechsteKopie(gruppe.lng)], {
        icon: L.divIcon({ html: kasten, className: 'karte-nadel' + (stapel ? ' karte-stapel' : ''), iconSize: [breite, MASS.hoehe], iconAnchor: [breite / 2, 24] }),
        interactive: beweglich,
        keyboard: beweglich,
      }).addTo(map);
      var da = { marker: marker, bilder: bilder, name: name, ids: gruppe.ids };
      function tippen() {
        if (stapel) stapelTippen(da.ids);
        else if (ich && da.ids[0] === ich.id) map.setView(marker.getLatLng(), ich.ungefaehr ? NAH_UNGEFAEHR : Math.max(NAH, map.getZoom()), { animate: true });
        else melden({ type: 'pin', id: da.ids[0] });
      }
      marker.on('click', tippen);
      // Leaflet macht aus Enter keinen Klick; ohne das wäre die Nadel per Tastatur tot.
      if (beweglich) marker.getElement().addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        tippen();
      });
      return da;
    }

    /** Bestehende Nadel nachziehen statt ersetzen: kein Flackern, der Tastaturfokus bleibt. */
    function nadelFuellen(da, gruppe, leute) {
      var el = da.marker.getElement();
      var vorn = leute[0];
      var titel = stapelName(vorn.name, leute.length);
      da.ids = gruppe.ids;
      for (var i = 0; i < da.bilder.children.length; i++) {
        // Hinten schaut nur ein Rand hervor; angeschnittene Buchstaben wären unlesbar.
        kreisSetzen(dok, da.bilder.children[i], leute[i], i === 0);
      }
      // Bei einem Stapel gälte „vor 5 Min.“ nur für den Vordersten: dort steht es in der Liste.
      var zusatz = leute.length > 1 ? '' : vorn.zusatz;
      if (da.name.firstChild.textContent !== titel) da.name.firstChild.textContent = titel;
      if (da.name.lastChild.textContent !== zusatz) da.name.lastChild.textContent = zusatz;
      el.setAttribute('aria-label', titel);
      el.setAttribute('aria-description', (vorn.ungefaehr && zusatz ? 'Ungefährer Ort, ' : '') + zusatz);
      el.classList.toggle('karte-ungefaehr', leute.length === 1 && vorn.ungefaehr);
      el.classList.toggle('karte-aktiv', vorn.id === aktiv);
      el.classList.toggle('karte-ich', !!ich && vorn.id === ich.id);
      da.marker.setZIndexOffset(vorn.id === aktiv ? 1000 : 0);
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

    /** Der Stapel mit dem Tastaturfokus ist zerfallen: weiter bei der Nadel, in der sein Vorderster jetzt steckt. */
    function fokusWeiter(id) {
      Object.keys(gezeichnet).forEach(function (s) {
        var da = gezeichnet[s];
        if (da.ids.indexOf(id) < 0) return;
        da.marker.options.autoPanOnFocus = false; // sonst schwenkt Leaflet mitten im Zoom
        da.marker.getElement().focus({ preventScroll: true });
        da.marker.options.autoPanOnFocus = true;
      });
    }

    function zeichnen() {
      if (tot) return;
      var gruppen = opt.personen
        ? stapeln(reihenfolge(), map.getZoom(), map.getCenter().lng)
        : nadeln.map(function (n) { return { ids: [n.id], lat: n.lat, lng: n.lng }; });
      var bleibt = {};
      gruppen.forEach(function (g) {
        var leute = g.ids.map(finden);
        // Personen: gleiche Gruppe, gleiche Nadel. Punkte: gleiches Aussehen, gleicher Punkt.
        var schluessel = JSON.stringify(opt.personen ? g.ids.slice().sort() : [leute, leute[0].id === aktiv]);
        var ort = [g.lat, naechsteKopie(g.lng)];
        var da = gezeichnet[schluessel];
        if (!da) da = opt.personen ? personenNadel(g) : { marker: punktNadel(leute[0]) };
        else if (!da.marker.getLatLng().equals(ort)) da.marker.setLatLng(ort);
        if (opt.personen) nadelFuellen(da, g, leute);
        bleibt[schluessel] = da;
      });
      var fokus = null;
      Object.keys(gezeichnet).forEach(function (s) {
        if (bleibt[s]) return;
        if (opt.personen && gezeichnet[s].marker.getElement() === dok.activeElement) fokus = gezeichnet[s].ids[0];
        map.removeLayer(gezeichnet[s].marker);
      });
      gezeichnet = bleibt;
      if (fokus !== null) fokusWeiter(fokus);
    }

    /* Beim Kneifen fallen Stapel sofort auseinander, höchstens einmal je Bild. */
    var geplant = 0;
    var fenster = dok.defaultView;
    function planen() {
      if (geplant || tot) return;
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
    map.on('zoomend', function () { if (rest) fenster.setTimeout(function () { if (!tot && rest) stufeWeiter(0); }, 0); });

    /*
     * Doppeltipp. iOS meldet den Klick in einer WebView als „mouse“, und
     * Leaflet macht daraus dann keinen Doppelklick: in der App ging er nie
     * (gemessen 24.12.2026). Darum aus den Berührungen selbst; Maus und
     * Browser liefern weiterhin dblclick, einer von beiden zählt.
     */
    var gezoomt = 0, auf = null, vorher = null;
    function doppelt(punkt, richtung) {
      if (Date.now() - gezoomt < 600) return;
      gezoomt = Date.now();
      map.setZoomAround(punkt, map.getZoom() + richtung);
    }
    function fingerAuf(e) {
      var f = e.touches[0];
      auf = e.touches.length === 1 && !(e.target.closest && e.target.closest('.leaflet-interactive,.leaflet-control'))
        ? { t: Date.now(), x: f.clientX, y: f.clientY } : null;
      if (!auf) vorher = null;
    }
    function fingerAb(e) {
      var f = e.changedTouches[0], start = auf, jetzt = Date.now();
      auf = null;
      if (!start || jetzt - start.t > 250 || Math.abs(f.clientX - start.x) + Math.abs(f.clientY - start.y) > 12) { vorher = null; return; }
      if (vorher && start.t - vorher.t < 350 && Math.abs(start.x - vorher.x) + Math.abs(start.y - vorher.y) < 40) {
        vorher = null;
        doppelt(map.mouseEventToContainerPoint(f), 1);
      } else vorher = { t: jetzt, x: start.x, y: start.y };
    }
    if (beweglich) {
      element.addEventListener('touchstart', fingerAuf, { passive: true });
      element.addEventListener('touchend', fingerAb, { passive: true });
      map.on('dblclick', function (e) { doppelt(e.containerPoint, e.originalEvent && e.originalEvent.shiftKey ? -1 : 1); });
    }

    function saeubern(p) {
      return {
        id: String(p.id),
        name: String(p.name == null ? '' : p.name),
        lat: Number(p.lat),
        lng: Number(p.lng),
        farbe: p.farbe || '#007AFF',
        bild: bildPruefen(p.bild),
        initialen: String(p.initialen == null ? '' : p.initialen).slice(0, 3),
        zusatz: String(p.zusatz == null ? '' : p.zusatz),
        ungefaehr: !!p.ungefaehr,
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
      zoomAuf: function (lat, lng, ungefaehr) { map.setView([lat, naechsteKopie(lng)], Math.min(ungefaehr ? NAH_UNGEFAEHR : NAH, map.getMaxZoom()), { animate: true }); },
      startAnsicht: function () { map.setView([start.lat, naechsteKopie(start.lng)], start.zoom, { animate: true }); },
      groesse: function () { if (!tot) ohneRueckschwenk(function () { map.invalidateSize({ animate: false }); }); },
      entfernen: function () {
        if (tot) return;
        rest = 0;
        element.removeEventListener('touchstart', fingerAuf);
        element.removeEventListener('touchend', fingerAb);
        if (map.scrollWheelZoom) clearTimeout(map.scrollWheelZoom._timer);
        // Erst Finger und Bewegung beenden: Leaflet meldet sonst mitten im Abbau noch ein Ende.
        var zwei = map.touchZoom;
        if (zwei && zwei._zooming) zwei._onTouchEnd();
        // Ohne Fingerbewegung lässt Leaflet diese Lauscher stehen; sie hielten die alte Karte im Speicher.
        if (zwei) L.DomEvent.off(dok, 'touchmove', zwei._onTouchMove, zwei).off(dok, 'touchend touchcancel', zwei._onTouchEnd, zwei);
        anhalten();
        tot = true;
        if (geplant) fenster.cancelAnimationFrame(geplant);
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
