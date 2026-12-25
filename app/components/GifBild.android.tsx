/**
 * Android zeigt mit dem eingebauten Bild nur das erste Bild eines GIFs,
 * expo-image spielt es ab. Nur im Arbeitsspeicher gehalten: Entschlüsselte GIFs
 * und Bilder von KLIPY sollen nicht zusätzlich auf dem Gerät liegen bleiben.
 */
import { Image } from 'expo-image';
import type { GifBildProps } from './GifBild';

export const GifBild = ({ uri, style, fuellen = 'cover', onError }: GifBildProps) => (
  <Image source={{ uri }} style={style as any} contentFit={fuellen} cachePolicy="memory" autoplay onError={onError} />
);
