import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Parameter } from '@pw/shared';
import { customerErrorText, publicApi, retryDelay } from '../api/client';
import { moveKey } from './boxLayout';
import { PRIORITIES_STORAGE_KEY as STORAGE_KEY, fromParameter, type BubbleItem } from './model';

/**
 * What is kept between visits on this device: the topics in the Step 2 box, most important first. (Lists saved
 * when Step 2 had High / Medium / Low sections were kept in that order, so they carry over as they are.)
 */
interface Saved {
  order: string[];
}

/** The priority the customer last added, moved or removed; `n` counts up with every touch. */
export interface Touched {
  key: string;
  n: number;
}

function loadSaved(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Saved>;
      if (Array.isArray(parsed.order)) return [...new Set(parsed.order.filter((k) => typeof k === 'string'))];
    }
  } catch {
    // Storage blocked or corrupt — start fresh.
  }
  return [];
}

/**
 * All customer-side state: which bubbles exist (named in the admin panel)
 * and which ones are in the Step 2 box. Their order there is the customer's priority.
 */
export function usePriorities() {
  const [parameters, setParameters] = useState<Parameter[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [order, setOrder] = useState<string[]>(loadSaved);
  const [touched, setTouched] = useState<Touched | null>(null);
  const orderRef = useRef(order);
  orderRef.current = order;
  const touch = useCallback((key: string) => setTouched((t) => ({ key, n: (t?.n ?? 0) + 1 })), []);

  /** The latest topics request (older answers are ignored) and the automatic retries after a failure. */
  const load = useRef({ id: 0, failures: 0, timer: 0, done: false });

  /**
   * Ask for the topics. A failure retries by itself (2, 4, 8, then every 15 s); those retries are `quiet`:
   * the error stays on screen until one works. "Try again" starts over, showing "Loading…".
   */
  const loadParameters = useCallback((quiet: boolean) => {
    const l = load.current;
    window.clearTimeout(l.timer);
    const id = ++l.id;
    if (!quiet) {
      l.failures = 0;
      setLoadError(null);
    }
    publicApi.parameters().then(
      (p) => {
        if (id !== l.id) return;
        l.done = true;
        setParameters(p);
        setLoadError(null);
      },
      (e: unknown) => {
        if (id !== l.id) return;
        setLoadError(customerErrorText(e, 'Could not load the topics.'));
        l.timer = window.setTimeout(() => loadParameters(true), retryDelay(l.failures++));
      },
    );
  }, []);
  const retry = useCallback(() => loadParameters(false), [loadParameters]);

  useEffect(() => {
    const l = load.current;
    loadParameters(false);
    // Back online: try again now rather than at the next scheduled retry.
    const online = () => {
      if (l.done) return;
      l.failures = 0;
      loadParameters(true);
    };
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('online', online);
      window.clearTimeout(l.timer);
      l.id++; // an answer arriving after this is ignored
    };
  }, [loadParameters]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ order } satisfies Saved));
    } catch {
      // Non-critical convenience only.
    }
  }, [order]);

  /**
   * Every bubble, as the admin set it up. Step 1 is a yellow block, so yellow topics show as orange on the customer
   * page (the admin's setting is unchanged).
   */
  const bubbles = useMemo<BubbleItem[]>(
    () => (parameters ?? []).map(fromParameter).map((b) => (b.color === 'yellow' ? { ...b, color: 'orange' as const } : b)),
    [parameters],
  );

  const byKey = useMemo(() => new Map(bubbles.map((b) => [b.key, b])), [bubbles]);

  // Drop saved keys whose parameter was removed by an admin.
  useEffect(() => {
    if (!parameters) return;
    setOrder((prev) => {
      const next = prev.filter((k) => byKey.has(k));
      return next.length === prev.length ? prev : next;
    });
  }, [parameters, byKey]);

  /** The topics in the box, most important first. */
  const selected = useMemo(() => order.map((k) => byKey.get(k)).filter((b): b is BubbleItem => !!b), [order, byKey]);

  /** Add a topic to the box, in the next free place. */
  const add = useCallback(
    (key: string) => {
      if (orderRef.current.includes(key)) return; // no duplicates
      touch(key);
      setOrder((prev) => (prev.includes(key) ? prev : [...prev, key]));
    },
    [touch],
  );

  /** Move a topic in the box to another place (0 = most important); the others make room. */
  const move = useCallback(
    (key: string, to: number) => {
      const at = orderRef.current.indexOf(key);
      if (at === -1 || at === Math.max(0, Math.min(orderRef.current.length - 1, to))) return;
      touch(key);
      setOrder((prev) => moveKey(prev, key, to));
    },
    [touch],
  );

  const remove = useCallback(
    (key: string) => {
      touch(key);
      setOrder((prev) => prev.filter((k) => k !== key));
    },
    [touch],
  );
  const clear = useCallback(() => setOrder([]), []);

  return {
    loading: parameters === null && !loadError,
    loadError,
    retry,
    bubbles,
    byKey,
    order,
    selected,
    add,
    remove,
    clear,
    move,
    touched,
  };
}

export type PrioritiesState = ReturnType<typeof usePriorities>;
