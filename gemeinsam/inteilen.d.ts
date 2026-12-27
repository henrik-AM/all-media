export const GROESSE: number;
/** Bei `error` ist `data` unvollständig, nicht leer. */
export function inTeilen(
  ids: string[],
  abfrage: (teil: string[]) => PromiseLike<{ data: any; error: any }>
): Promise<{ data: any[]; error: any }>;
