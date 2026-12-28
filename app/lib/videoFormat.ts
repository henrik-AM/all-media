/** Der Medienspeicher nimmt kein WebM an, und das iPhone spielt es nicht ab. Gesagt wird das bei der Auswahl, nicht erst nach dem Bearbeiten. */
export const WEBM_GRUND = 'Dieses Video ist im Format WebM. Das lässt sich nicht hochladen. Nimm bitte eines im Format MP4.';
export const istWebm = (mime?: string | null, uri?: string) =>
  /^video\/webm\b/i.test(mime ?? '') || (!mime && /\.webm(\?|#|$)/i.test(uri ?? ''));
