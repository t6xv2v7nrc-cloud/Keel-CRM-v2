// How see-through the glass is (December 2026): one figure from 0 (solid) to 100 (clearest), kept on this device like the
// light and dark choice, and put on the page as --glass (0 to 1), which every glass token in tokens.css is worked out
// from. index.html sets it before the first paint. Someone whose device asks for less transparency always gets solid.

export const GLASS_KEY = 'keel-glass';
export const GLASS_STANDARD = 60;

export const glassFrom = (saved: string | null | undefined): number => {
  const n = saved == null || saved.trim() === '' ? NaN : Number(saved);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : GLASS_STANDARD;
};

/** "Solid", "A little see-through", "Standard"...: what the slider says as it moves. */
export const glassWords = (n: number): string =>
  (n === 0 ? 'Solid' : n < 35 ? 'More tinted' : n <= 45 ? 'A little more tinted' : n < 75 ? 'Standard' : n < 95 ? 'Clearer' : 'Clearest');

export function readGlass(): number {
  try { return glassFrom(localStorage.getItem(GLASS_KEY)); } catch { return GLASS_STANDARD; }
}

export function setGlass(n: number) {
  document.documentElement.style.setProperty('--glass', String(glassFrom(String(n)) / 100));
  try {
    if (n === GLASS_STANDARD) localStorage.removeItem(GLASS_KEY); else localStorage.setItem(GLASS_KEY, String(glassFrom(String(n))));
  } catch { /* a browser that keeps nothing: it lasts until Keel is closed */ }
}

/** The device itself asks for less transparency or more contrast: Keel shows solid panels whatever the slider says. */
export const deviceWantsSolid = () => typeof matchMedia === 'function'
  && (matchMedia('(prefers-reduced-transparency: reduce)').matches || matchMedia('(prefers-contrast: more)').matches);
