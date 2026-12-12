import React, { useState } from 'react';
import { EinstellungSheet } from './EinstellungSheet';
import { useEinstellungen } from '../contexts/EinstellungenContext';
import { FRISTEN, VORGABE, TITEL, INFO, eintrag, anzeigen } from '../../gemeinsam/nachrichtenfrist';

export function NachrichtenfristSheet({ id, kanal, onClose }: {
  id?: string;
  kanal?: boolean;
  onClose: () => void;
}) {
  const { einstellungen, setzen } = useEinstellungen();
  const [fehler, setFehler] = useState<string | null>(null);
  const aktuell = anzeigen(einstellungen, id, kanal);
  const global = anzeigen(einstellungen);
  const vorgabe = `${VORGABE} · ${global}`;

  return <EinstellungSheet
    titel={TITEL}
    wahl={id ? [vorgabe, ...FRISTEN] : FRISTEN}
    aktuell={aktuell}
    info={INFO}
    fehler={fehler}
    onClose={onClose}
    onWahl={async (wahl) => {
      setFehler(null);
      if (await setzen(eintrag(id, kanal), wahl === vorgabe ? VORGABE : wahl)) onClose();
      else setFehler('Die Frist konnte nicht gespeichert werden.');
    }}
  />;
}
