export type ChatHintergrund = {
  motiv: 'System' | 'Hell' | 'Dunkel' | 'Farbverlauf' | 'Foto';
  foto: string;
  zuschnitt: 'cover' | 'contain';
  abdunkeln: 0 | 0.25 | 0.5;
};
export const SCHLUESSEL: string;
export const MOTIVE: ChatHintergrund['motiv'][];
export const MAX_FOTO: number;
export function normalisieren(wert?: unknown): ChatHintergrund;
