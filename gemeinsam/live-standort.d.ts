export type Position = { lat: number; lng: number };
export type Standort = Position & { geaendert: string };
export type FreigabeStatus = 'aktiv' | 'aus' | 'fehler' | 'stoppFehler';

export const laufzeiten: ReadonlyArray<{ minuten: number; label: string }>;
export function freigeben(optionen: {
  minuten: number;
  start: (minuten: number) => Promise<string>;
  schreiben: (id: string, position: Position) => Promise<boolean>;
  beenden: (id: string) => Promise<unknown>;
  beobachten: (position: (position: Position) => void, fehler: () => void) => Promise<() => void>;
  melden: (status: FreigabeStatus, fehler?: string) => void;
}): () => Promise<void>;
