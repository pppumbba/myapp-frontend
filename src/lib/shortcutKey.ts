/**
 * The letter a keyboard shortcut means, in lower case, whatever keyboard layout is on. On a
 * Mongolian (Cyrillic) layout Ctrl+K types "к", so a key that gives no Latin letter is read by
 * its place on the keyboard (e.code "KeyK"); Latin layouts (AZERTY too) keep the letter they type,
 * and other keys (=, -, F1…) stay as typed.
 */
export const shortcutKey = (e: Pick<KeyboardEvent, 'key' | 'code'>): string => {
  const key = (e.key ?? '').toLowerCase();
  return /^[a-z]$/.test(key) || !/^Key[A-Z]$/.test(e.code ?? '') ? key : e.code.slice(3).toLowerCase();
};
