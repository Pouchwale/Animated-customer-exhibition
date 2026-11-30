import { useSyncExternalStore } from 'react';

/** Phones (below iPad mini width): Step 1 and the Step 2 box share one screen. Same query as `phone` in index.css. */
export const PHONE =
  typeof window === 'undefined' ? ({ matches: false, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : window.matchMedia('(max-width: 743.98px)');

const subscribe = (onChange: () => void) => {
  PHONE.addEventListener('change', onChange);
  return () => PHONE.removeEventListener('change', onChange);
};

export const usePhone = () => useSyncExternalStore(subscribe, () => PHONE.matches);
