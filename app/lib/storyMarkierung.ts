import type { Story } from '../types';

/** Dieselbe Story ohne das Namensschild dieser Person, so wie die Datenbank sie nach dem Austragen hat. */
export const ohneMarkierung = (s: Story, userId?: string): Story =>
  s.overlays ? { ...s, overlays: { ...s.overlays, markiert: s.overlays.markiert.filter((m) => m.userId !== userId) } } : s;
