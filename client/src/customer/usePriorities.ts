import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_PRIORITY_LEVELS, levelForRank, type Parameter, type PriorityLevel } from '@pw/shared';
import { customerErrorText, publicApi, retryDelay } from '../api/client';
import { PRIORITIES_STORAGE_KEY as STORAGE_KEY, SECTIONS, fromParameter, type BubbleItem } from './model';

/** What is kept between visits on this device: the topics in Step 2 and their sections. */
interface Saved {
  order: string[];
  /** Each topic's section (High / Medium / Low). */
  levels?: Record<string, PriorityLevel>;
}

const isLevel = (v: unknown): v is PriorityLevel => typeof v === 'string' && (SECTIONS as readonly string[]).includes(v);

/** The list is kept grouped High → Medium → Low (stable within a section). */
function grouped(order: string[], levels: Record<string, PriorityLevel>): string[] {
  return SECTIONS.flatMap((l) => order.filter((k) => levels[k] === l));
}

/** A section for every key (a list ranked before sections existed: its rank decides, 3 High / 3 Medium). */
function withLevels(order: string[], levels: Record<string, PriorityLevel>): Record<string, PriorityLevel> {
  const next: Record<string, PriorityLevel> = {};
  order.forEach((k, i) => (next[k] = levels[k] ?? levelForRank(i + 1, DEFAULT_PRIORITY_LEVELS)));
  return next;
}

/** The priority the customer last added, moved or removed; `n` counts up with every touch. */
export interface Touched {
  key: string;
  n: number;
}

function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Saved>;
      const order = Array.isArray(parsed.order) ? parsed.order : [];
      const levels = Object.fromEntries(Object.entries(parsed.levels ?? {}).filter(([, v]) => isLevel(v)));
      return { order, levels };
    }
  } catch {
    // Storage blocked or corrupt — start fresh.
  }
  return { order: [] };
}

/**
 * All customer-side state: which bubbles exist (named in the admin panel)
 * and which Step 2 section (High / Medium / Low) each chosen topic is in.
 */
export function usePriorities() {
  const [parameters, setParameters] = useState<Parameter[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saved] = useState(loadSaved);
  const [levels, setLevels] = useState<Record<string, PriorityLevel>>(() => withLevels(saved.order, saved.levels ?? {}));
  const [order, setOrder] = useState<string[]>(() => grouped(saved.order, levels));
  const levelsRef = useRef(levels);
  levelsRef.current = levels;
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ order, levels } satisfies Saved));
    } catch {
      // Non-critical convenience only.
    }
  }, [order, levels]);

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

  const selected = useMemo(
    () =>
      order
        .map((k) => byKey.get(k))
        .filter((b): b is BubbleItem => !!b)
        .map((b) => ({ ...b, level: levels[b.key] ?? 'MEDIUM' })),
    [order, byKey, levels],
  );

  /** Put a topic in a section (at the end of it). */
  const placeIn = useCallback((key: string, level: PriorityLevel) => {
    const nextLevels = { ...levelsRef.current, [key]: level };
    levelsRef.current = nextLevels;
    setLevels(nextLevels);
    setOrder((prev) => grouped([...prev.filter((k) => k !== key), key], nextLevels));
  }, []);

  /** Add a topic to Step 2, in Medium unless a section is given. */
  const add = useCallback(
    (key: string, level: PriorityLevel = 'MEDIUM') => {
      if (orderRef.current.includes(key)) return; // no duplicates
      touch(key);
      placeIn(key, level);
    },
    [touch, placeIn],
  );

  /** Move a topic in Step 2 to another section. */
  const setLevel = useCallback(
    (key: string, level: PriorityLevel) => {
      if (!orderRef.current.includes(key) || levelsRef.current[key] === level) return;
      touch(key);
      placeIn(key, level);
    },
    [touch, placeIn],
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
    setLevel,
    touched,
  };
}

export type PrioritiesState = ReturnType<typeof usePriorities>;
