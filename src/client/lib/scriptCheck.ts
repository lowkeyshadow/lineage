/**
 * Script detection utilities for soft, non-blocking input guidance.
 */

export function hasDevanagari(text?: string | null): boolean {
  if (!text) return false;
  return /[\u0900-\u097F]/.test(text);
}

export function hasLatin(text?: string | null): boolean {
  if (!text) return false;
  return /[A-Za-z]/.test(text);
}

export function getScriptNotice(
  field: 'primary' | 'secondary',
  text?: string | null,
  isHindi?: boolean,
): { hasWarning: boolean; message?: string } {
  if (!text || text.trim().length === 0) {
    return { hasWarning: false };
  }

  if (field === 'primary' && hasDevanagari(text)) {
    return {
      hasWarning: true,
      message: isHindi
        ? 'देवनागरी लिपि पहचानी गई। कृपया हिन्दी नाम नीचे द्वितीयक नाम में दर्ज करें।'
        : 'Devanagari script detected. Use Secondary name below for Hindi.',
    };
  }

  if (field === 'secondary' && hasLatin(text) && !hasDevanagari(text)) {
    return {
      hasWarning: true,
      message: isHindi
        ? 'अंग्रेज़ी / लैटिन लिपि पहचानी गई। कृपया हिन्दी नाम देवनागरी में लिखें।'
        : 'Latin / English script detected. Use Full name above for English.',
    };
  }

  return { hasWarning: false };
}
