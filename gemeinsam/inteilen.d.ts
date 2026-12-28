export const GROESSE: number;
export const SEITE: number;
/** Bei `error` ist `data` unvollständig, nicht leer. `ordnung`: Pflicht, sobald eine Kennung mehrere Zeilen haben kann. */
export function inTeilen(
  ids: string[],
  abfrage: (teil: string[]) => PromiseLike<{ data: any; error: any }>,
  ordnung?: string[]
): Promise<{ data: any[]; error: any }>;
