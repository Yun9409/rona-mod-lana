/**
 * Restrained micro-haptic feedback helpers (8–15ms) and reduced-motion detection
 * for Lana Studio UI interactions. Safely no-ops on unsupported platforms.
 */

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (document.documentElement?.dataset?.smoothMotion === 'off') {
      return true;
    }
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

function isAndroidHapticCapable(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false;
  }
  try {
    if (typeof document !== 'undefined' && document.documentElement?.dataset?.haptics === 'off') {
      return false;
    }
    return /Android/i.test(navigator.userAgent || '');
  } catch {
    return false;
  }
}

function clampHapticMs(ms: number): number {
  if (!Number.isFinite(ms)) return 10;
  return Math.max(8, Math.min(15, Math.round(ms)));
}

export function triggerLightHaptic(durationMs = 10): boolean {
  if (!isAndroidHapticCapable()) return false;
  try {
    return Boolean(navigator.vibrate(clampHapticMs(durationMs)));
  } catch {
    return false;
  }
}

export function triggerSuccessHaptic(durationMs = 14): boolean {
  if (!isAndroidHapticCapable()) return false;
  try {
    return Boolean(navigator.vibrate(clampHapticMs(durationMs)));
  } catch {
    return false;
  }
}
