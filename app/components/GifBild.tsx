/** Ein laufendes GIF. iPhone und Website: Das eingebaute Bild spielt es ab. Android: GifBild.android.tsx. */
import { Image, type ImageStyle, type StyleProp } from 'react-native';

export interface GifBildProps { uri: string; style?: StyleProp<ImageStyle>; fuellen?: 'cover' | 'contain'; onError?: () => void }

export const GifBild = ({ uri, style, fuellen = 'cover', onError }: GifBildProps) => (
  <Image source={{ uri }} style={style} resizeMode={fuellen} onError={onError} />
);
