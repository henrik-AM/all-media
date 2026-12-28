/**
 * Pläne, deren Antwort ausblieb. Je Kennung alle Fassungen, die der Server haben kann; der
 * Eintrag bleibt, bis feststeht, was daraus wurde, auch wenn inzwischen anderes geplant wird
 * oder der Chat zuging. Gebunden wird nur an den wirklich zum Planen gesendeten Text.
 */
export interface PlanFassung { text: string; wann: number }
export interface PlanVersuch { id: string; fassungen: PlanFassung[] }

const alle = new Map<string, PlanVersuch[]>();

export const planversuche = (konto: string, ort: string) => {
  const platz = `${konto}:${ort}`;
  const liste = () => alle.get(platz) ?? [];
  const setzen = (neu: PlanVersuch[]) => { if (neu.length) alle.set(platz, neu); else alle.delete(platz); };
  const fuerId = (id: string) => liste().find((v) => v.id === id) ?? null;
  return {
    fuerId,
    fuerText: (text: string) => [...liste()].reverse().find((v) => v.fassungen.some((f) => f.text === text)) ?? null,
    /** Vor dem Senden aufrufen. */
    merken: (id: string, f: PlanFassung) => {
      const alt = fuerId(id)?.fassungen ?? [];
      setzen([...liste().filter((v) => v.id !== id), { id, fassungen: alt.some((x) => gleich(x, f)) ? alt : [...alt, f] }]);
    },
    /** Diese Fassung kam sicher nicht an, frühere vielleicht. */
    ohne: (id: string, vorher: PlanVersuch | null) => setzen([...liste().filter((v) => v.id !== id), ...(vorher ? [vorher] : [])]),
    klar: (id: string) => setzen(liste().filter((v) => v.id !== id)),
  };
};

export const gleich = (a: PlanFassung, b: PlanFassung) => a.text === b.text && a.wann === b.wann;
