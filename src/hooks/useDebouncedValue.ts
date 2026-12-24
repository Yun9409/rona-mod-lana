import { useEffect, useState } from 'react';

/**
 * Lightweight value debounce hook (default 100ms) for tag autocomplete
 * and modal/picker search inputs on mobile WebView.
 */
export function useDebouncedValue<T>(value: T, delayMs = 100): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
