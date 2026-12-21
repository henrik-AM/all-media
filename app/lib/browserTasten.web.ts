import { useEffect, useRef } from 'react';

export function useBrowserTasten(behandeln: (taste: string, ziel: EventTarget | null) => boolean) {
  const handler = useRef(behandeln);
  handler.current = behandeln;
  useEffect(() => {
    const taste = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== 'Escape' && event.target instanceof HTMLElement
        && event.target.closest('input, textarea, select, [contenteditable], [role="textbox"]')) return;
      if (handler.current(event.key, event.target)) event.preventDefault();
    };
    document.addEventListener('keydown', taste);
    return () => document.removeEventListener('keydown', taste);
  }, []);
}
