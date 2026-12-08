export const TEXTE: { kopiert: string; profilFehlt: string; storyFehlt: string };
export function reserviert(handle: string): boolean;
export function handleGueltig(handle: unknown): boolean;
export function storyIdGueltig(id: unknown): boolean;
export function profilLink(handle: string): string;
export function storyLink(id: string): string;
export function beitragLink(id: string): string;
export function einladungText(): string;
export function zielAus(pfad: string, suche?: string): { art: 'profil' | 'story'; id: string } | null;
