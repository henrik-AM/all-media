/*
 * Bildschirmsperre im Browser (Paket B Teil 2, 15.12.2026): gibt es nicht —
 * ein Browser hat keine Gerätesperre (Face ID / Gerätecode). Wie auf der alten
 * Website: die Seite sperrt nie, auch wenn das Konto „an" meldet (das gilt für
 * die Handys). Sonst wäre man im Browser ausgesperrt, denn hier lässt sich
 * nichts prüfen. Ein- und Ausschalten geht nur in der App
 * (SettingsScreen, INFO.bildschirmsperre). Gegenstück: Bildschirmsperre.tsx.
 */
import React from 'react';

export const SPERRE_NUR_APP = 'Die Bildschirmsperre stellst du in der App ein — dort fragt sie Face ID oder deinen Gerätecode.';

export async function sperreMoeglich(): Promise<boolean> {
  return false;
}

export async function entsperrenFragen(_grund?: string): Promise<{ ok: boolean; fehler?: string }> {
  return { ok: false, fehler: SPERRE_NUR_APP };
}

export const Bildschirmsperre = ({ children }: { children: React.ReactNode }) => <>{children}</>;
