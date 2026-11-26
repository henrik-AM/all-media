import React, { useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FarbthemaContext, setzeDunkel } from '../constants/design';
import { SchriftfaktorContext } from '../components/AppText';
import { useEinstellungen } from './EinstellungenContext';
import { faktor, SCHRIFT_KEY } from '../../gemeinsam/darstellung';

type Theme = 'light' | 'dark' | 'system';
const SPEICHER = 'all-media.thema.v1';

function istTheme(wert?: string | null): wert is Theme {
  return wert === 'light' || wert === 'dark' || wert === 'system';
}

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const { einstellungen } = useEinstellungen();
  const [geraet, setGeraet] = useState<Theme | null>(null);
  const system = useColorScheme();
  const konto = einstellungen?.theme;
  const theme = istTheme(konto) ? konto : geraet ?? 'system';
  const isDark = theme === 'dark' || (theme === 'system' && system === 'dark');

  // Die Farbsätze sind beim Rendern verfügbar. Abonnenten zeichnen neu und
  // behalten ihre Instanz, ihren Navigationszustand und ihre Scrollposition.
  setzeDunkel(isDark);

  useEffect(() => {
    let aktiv = true;
    AsyncStorage.getItem(SPEICHER)
      .then((wert) => { if (aktiv) setGeraet(istTheme(wert) ? wert : 'system'); })
      .catch(() => { if (aktiv) setGeraet('system'); });
    return () => { aktiv = false; };
  }, []);

  useEffect(() => {
    if (geraet !== null) AsyncStorage.setItem(SPEICHER, theme).catch(() => {});
  }, [geraet, theme]);

  return (
    <FarbthemaContext.Provider value={isDark}>
      <SchriftfaktorContext.Provider value={faktor(einstellungen?.[SCHRIFT_KEY])}>
        {children}
      </SchriftfaktorContext.Provider>
    </FarbthemaContext.Provider>
  );
};
