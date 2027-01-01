import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { lageGrad } from './kameraRegeln';

/**
 * Wie das Gerät gehalten wird, in Grad für die Bedienung der Kamera (OF Allein 29).
 *
 * Aus dem Beschleunigungssensor, weil die App aufs Hochformat festgelegt ist und
 * expo-camera die Lage nur auf iOS meldet, und auch dort nicht mehr, sobald die
 * Aufnahme angesehen wird. So wirkt es auch bei gesperrter Ausrichtung.
 * Im Browser dreht die Seite selbst. `fest`: Während einer Aufnahme bleibt alles stehen.
 * `kamera`: Eine neu aufgebaute Kamera kennt die Lage davor nicht. Liegt das Gerät dann
 * flach, nimmt sie hochkant auf, also steht auch die Bedienung wieder hochkant.
 */
export function useGeraeteLage(fest: boolean, kamera: boolean) {
  const messung = useRef({ x: 0, y: 0, z: 0 });
  const [lage, setLage] = useState(0);
  const [gezeigt, setGezeigt] = useState(0);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const { Accelerometer } = require('expo-sensors') as typeof import('expo-sensors');
    Accelerometer.setUpdateInterval(200);
    const abo = Accelerometer.addListener(({ x, y, z }) => {
      messung.current = { x, y, z };
      setLage((g) => lageGrad(x, y, z, Platform.OS, g));
    });
    return () => abo.remove();
  }, []);
  useEffect(() => {
    const { x, y, z } = messung.current;
    if (kamera) setLage(lageGrad(x, y, z, Platform.OS, 0));
  }, [kamera]);
  useEffect(() => { if (!fest) setGezeigt(lage); }, [lage, fest]);
  return gezeigt;
}
