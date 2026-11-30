import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
  type Variants,
} from 'motion/react';
import { ArrowDown, ArrowUp, RotateCcw, SearchX, Sparkles } from 'lucide-react';
import { type ParameterRecommendation, type PriorityRating, type ScoredOption, type SuggestionResult } from '@pw/shared';
import { DUR, EASE, SPRING, T } from '../motion';
import { StepHead } from './StepHead';
import type { Touched } from './usePriorities';

/**
 * Step 3, "Your match" (the blue block): for every recommendation parameter the admin set up (Print Type, …), the
 * option whose star ratings best fit the customer's order in the Step 2 box, and why: its stars and reason on each of
 * their topics. Tablets and desktops only: phones show the match full screen (ReadyScreen). It never scrolls: when the column is short, the card tightens itself (see useFitLevel).
 */

const reveal: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: { ...T.reveal, delay: i * 0.06 },
  }),
};

/**
 * A new recommendation's entrance (the first one, and each time the winner changes), transform + opacity only:
 * the yellow wipe uncovers the header while its lines rise in one after another and the score counts up;
 * then the priority rows cascade in, each row's stars popping in left to right. When the customer only
 * reorders, the rows glide to their new places instead. Reduced motion keeps just the fades.
 */
const headerIn: Variants = { out: {}, in: { transition: { delayChildren: 0.15, staggerChildren: 0.06 } } };
const lineIn: Variants = {
  out: { opacity: 0, y: 8 },
  in: { opacity: 1, y: 0, transition: { ...T.enter, delayChildren: 0.1, staggerChildren: 0.04 } },
};
const rowsIn: Variants = { out: {}, in: { transition: { delayChildren: 0.3, staggerChildren: 0.04 } } };
const rowIn: Variants = {
  out: { opacity: 0, y: 6 },
  in: { opacity: 1, y: 0, transition: { ...T.enter, delayChildren: 0.08, staggerChildren: 0.03 } },
};
/** The pick's name rolls up into place (and the old one rolls out the top), like a departures board. */
const maskIn: Variants = { out: {}, in: {} };
const nameRoll: Variants = { out: { y: '110%' }, in: { y: 0, transition: SPRING.settle } };
const starIn: Variants = { out: { opacity: 0, scale: 0.5 }, in: { opacity: 1, scale: 1, transition: SPRING.settle } };
/** Rows moving to a new place when the ranking changes. */
const GLIDE = { layout: SPRING.settle };
/** The score starts counting up as its stars pop in. */
const SCORE_DELAY = 0.35;

/** How long the row flash and the stickers stay (ms). */
const FLASH_MS = 1600;
const BADGE_MS = 2200;

/**
 * The Step 3 box keeps one identity from placeholder → loading → result, so it morphs between them
 * (a transform-based layout animation) instead of swapping. Its content fades in once the shape has settled.
 * It is measured only when `box` changes (what it shows), not on every render of the page around it.
 */
const morph = (box: MorphBox) => ({
  layoutId: 'step3-box',
  layoutDependency: box,
  transition: { layout: SPRING.morph },
  // Every state of the box is a white card with the large stamp (--shadow-stamp-lg). Radius and shadow are inline so
  // motion scale-corrects them while the box resizes; from a class they'd stretch with it and leave a lopsided corner.
  style: { borderRadius: 24, boxShadow: '8px 8px 0px 0px #111111' },
});
/** What the morphing box shows: its view and the data behind it. A new object only when one of them changes. */
type MorphBox = { view: 'placeholder' | 'skeleton' | 'error' | 'empty' | 'result' | 'result-failed'; data: SuggestionResult | null };

function FadeIn({ children }: { children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...T.enter, delay: DUR.fast }}>
      {children}
    </motion.div>
  );
}

interface Props {
  data: SuggestionResult | null;
  /** `data` answers an earlier ranking (the request for the current one is on its way, or failed). */
  stale?: boolean;
  loading: boolean;
  error: string | null;
  hasPriorities: boolean;
  onRetry: () => void;
  /** The priority the customer last added, moved or removed: its row flashes once Step 3 has caught up. */
  touched?: Touched | null;
}

export const Suggestions = memo(function Suggestions({ data, stale = false, loading, error, hasPriorities, onRetry, touched = null }: Props) {
  const flash = useFlash(data, touched);
  // The current ranking's request failed while an earlier result is on screen: that result stays, dimmed, and says so.
  const failed = !!error && !!data;
  const view: MorphBox['view'] = !hasPriorities
    ? 'placeholder'
    : error && !data
      ? 'error'
      : !data
        ? 'skeleton'
        : data.recommendations.length === 0
          ? 'empty'
          : failed
            ? 'result-failed'
            : 'result';
  const box = useMemo<MorphBox>(() => ({ view, data }), [view, data]);
  const sectionRef = useRef<HTMLElement>(null);
  // Step 3 never scrolls: if the card is taller than the column, it tightens step by step.
  const fit = useFitLevel(sectionRef, box);
  const updating = (
    <AnimatePresence>
      {loading && hasPriorities && (
        <motion.span
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: T.enter }}
          exit={{ opacity: 0, transition: T.exit }}
          className="flex shrink-0 items-center gap-1.5 self-start text-[11px] font-extrabold uppercase tracking-wider text-ink"
        >
          <span className="size-2 animate-ping rounded-full bg-pw-pink" /> Updating
        </motion.span>
      )}
    </AnimatePresence>
  );
  return (
    <section ref={sectionRef} aria-labelledby="suggest-title" aria-busy={loading} className="@container">
      <StepHead
        n={3}
        id="suggest-title"
        title="Your match"
        sub={data ? 'Updates live with every move.' : 'The best match for your priorities.'}
        onBlue
        action={updating}
      />

      {failed && (
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: T.enter }}
          className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs font-bold text-ink"
        >
          <span role="status">Couldn’t update — showing your previous result.</span>
          <button type="button" className="pw-btn-quiet" onClick={onRetry}>
            <RotateCcw className="size-3.5" strokeWidth={2.5} /> Retry
          </button>
        </motion.p>
      )}

      {view === 'placeholder' ? (
        <Placeholder box={box} />
      ) : view === 'error' ? (
        <motion.div {...morph(box)} className="rounded-3xl border-[3px] border-ink bg-paper p-5 text-sm font-bold">
          <FadeIn>
            <p role="alert">{error}</p>
            <button type="button" className="pw-btn pw-btn-ghost mt-3" onClick={onRetry}>
              <RotateCcw className="size-4" /> Try again
            </button>
          </FadeIn>
        </motion.div>
      ) : !data ? (
        <SkeletonCard box={box} />
      ) : view === 'empty' ? (
        <NoMatch box={box} />
      ) : (
        <ol className={['space-y-5 transition-opacity', 'duration-250', loading || stale ? 'opacity-70' : 'opacity-100'].join(' ')}>
          {data.recommendations.map((r, i) => (
            <MatchCard key={r.parameterId} rec={r} index={i} flash={flash} box={box} fit={fit} />
          ))}
        </ol>
      )}
    </section>
  );
});

/** Before anything is picked: the thinking character from the brochure, and what to do. */
function Placeholder({ box }: { box: MorphBox }) {
  return (
    <motion.div
      {...morph(box)}
      className="flex flex-col items-center justify-center rounded-3xl border-[3px] border-ink bg-paper p-5 text-center sm:p-6 lg:min-h-[460px] short:min-h-0"
    >
      <FadeIn>
        <img
          src="/brand/thinker.png"
          alt=""
          width={520}
          height={540}
          draggable={false}
          className="mx-auto w-full max-w-[230px] rounded-2xl border-[3px] border-ink short:max-w-[170px]"
        />
        <p className="pw-display mt-5 text-[30px] sm:text-[34px] short:mt-4 short:text-[26px] @max-[260px]:text-[24px]">
          Your match
          <br />
          shows up here
        </p>
        <p className="mt-2 text-[15px] font-bold">Add one bubble and your match appears right away.</p>
      </FadeIn>
    </motion.div>
  );
}

function NoMatch({ box }: { box: MorphBox }) {
  return (
    <motion.div
      {...morph(box)}
      initial={false}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-3xl border-[3px] border-ink bg-paper p-6 text-center"
    >
      <FadeIn>
        <SearchX className="mx-auto size-6 text-pw-orange" />
        <p className="pw-display mt-2 text-lg">No recommendation yet</p>
        <p className="mt-1 text-sm font-semibold text-ink-2">Add another bubble in Step 2 and we’ll match the right options.</p>
      </FadeIn>
    </motion.div>
  );
}

/** Shaped like the card it turns into (a header block, then priority rows with their stars), so the morph reads as one card arriving. */
function SkeletonCard({ box }: { box: MorphBox }) {
  return (
    <motion.div {...morph(box)} className="overflow-hidden rounded-3xl border-[3px] border-ink bg-paper" aria-label="Loading recommendations">
      <FadeIn>
        <div className="space-y-2.5 bg-pw-yellow/60 p-5 short:p-4">
          {[28, 55, 40].map((w, i) => (
            <div key={i} className="h-3.5 animate-pulse rounded-full bg-ink/10" style={{ width: `${w}%` }} />
          ))}
        </div>
        <div className="divide-y divide-ink/10 px-5 py-1 short:px-4">
          {[62, 48, 70].map((w, i) => (
            <div key={i} className="flex items-center justify-between gap-3 py-2.5 short:py-2">
              <div className="h-3 animate-pulse rounded-full bg-ink/8" style={{ width: `${w}%` }} />
              <div className="h-3 w-20 shrink-0 animate-pulse rounded-full bg-ink/8" />
            </div>
          ))}
        </div>
      </FadeIn>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// The match card: a yellow header with the pick, its stars and a "Best match" sticker, then the customer's own
// topics with this option's stars and reasons.
// ---------------------------------------------------------------------------

function MatchCard({ rec, index, flash, box, fit }: { rec: ParameterRecommendation; index: number; flash: Touched | null; box: MorphBox; fit: number }) {
  const best = rec.recommended;
  const changed = useWinnerChange(best);
  const rows = best.ratings.filter((r) => r.rank !== null);
  return (
    <motion.li
      {...(index === 0 ? morph(box) : { variants: reveal, initial: 'hidden', animate: 'show', custom: index })}
      className={['relative overflow-hidden rounded-3xl border-[3px] border-ink bg-paper', index === 0 ? '' : 'shadow-stamp-lg'].join(' ')}
      aria-label={`${rec.name}: we recommend ${best.label}, ${best.stars.toFixed(1)} out of 5 for your priorities`}
    >
      <FadeIn>
        <AnimatePresence mode="wait">
          <motion.div
            key={best.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: T.enter }}
            exit={{ opacity: 0, transition: T.exit }}
          >
            <MatchHeader name={rec.name} best={best} compact={fit >= 2} />
            <motion.ul
              variants={rowsIn}
              initial="out"
              animate="in"
              className="divide-y-2 divide-ink/10 px-5 py-1.5 short:px-4 short:py-1"
              aria-label={`Why ${best.label}: how it rates on your priorities`}
            >
              {rows.map((it, i) => (
                <MatchRow key={it.key} it={it} index={i} flash={flash} reason={fit < 1} tight={fit >= 3} />
              ))}
            </motion.ul>
          </motion.div>
        </AnimatePresence>
      </FadeIn>

      {/* "Best match" on the pick; when it changes, "New best match" pops on in its place for a moment. */}
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={changed ? `new-${changed.n}` : 'best'}
          aria-hidden
          className="pointer-events-none absolute right-3 top-3 z-10 flex items-center gap-1 rounded-full border-2 border-ink bg-pw-pink px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-ink shadow-stamp-sm short:right-2.5 short:top-2.5 @max-[340px]:hidden"
          initial={{ opacity: 0, scale: 0.5, rotate: -10 }}
          animate={{ opacity: 1, scale: 1, rotate: 3, transition: { ...SPRING.pop, delay: 0.25 } }}
          exit={{ opacity: 0, scale: 0.9, transition: T.exit }}
        >
          <Sparkles className="size-3 shrink-0" strokeWidth={2.5} />
          <span className="whitespace-nowrap">{changed ? 'New best match' : 'Best match'}</span>
        </motion.span>
      </AnimatePresence>
      <span className="sr-only" role="status">
        {changed ? `New best match for ${rec.name}: ${best.label}, replacing ${changed.from}` : ''}
      </span>
    </motion.li>
  );
}

function MatchHeader({ name, best, compact }: { name: string; best: ScoredOption; compact: boolean }) {
  const score = useGlide(best.stars, SCORE_DELAY);
  const delta = useScoreChange(best.stars);
  const scoreText = useTransform(score, (v) => v.toFixed(1));
  return (
    <div className={['relative overflow-hidden border-b-[3px] border-ink bg-pw-yellow px-5 short:px-4', compact ? 'py-3' : 'py-4 short:py-3'].join(' ')}>
      <motion.div aria-hidden className="absolute inset-0 origin-left bg-pw-pink" initial={{ scaleX: 1 }} animate={{ scaleX: 0 }} transition={T.reveal} />
      <motion.div className="relative" variants={headerIn} initial="out" animate="in">
        {/* Room on the right for the "Best match" sticker. */}
        <motion.p variants={lineIn} className="pw-eyebrow pr-32 text-[13px] @max-[340px]:pr-0">
          {name}
        </motion.p>
        <motion.div variants={maskIn} className="-mb-1 mt-1 overflow-hidden py-1">
          <motion.h3
            variants={nameRoll}
            exit={{ y: '-110%', transition: T.exit }}
            className={['pw-display', compact ? 'text-[28px]' : 'text-[34px] sm:text-[40px] short:text-[30px] @max-[300px]:text-[28px]'].join(' ')}
          >
            {best.label}
          </motion.h3>
        </motion.div>
        <motion.p variants={lineIn} className={['flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[15px] font-black', compact ? 'mt-1' : 'mt-2'].join(' ')}>
          <Stars value={score} size="size-5" />
          <span className="tabular-nums">
            <motion.span>{scoreText}</motion.span> / 5
          </span>
          <AnimatePresence>
            {delta && (
              <motion.span
                key={delta.n}
                aria-hidden
                className="inline-flex items-center gap-0.5 rounded-full border-2 border-ink bg-paper px-2 py-0.5 text-[11px] font-black tabular-nums"
                initial={{ opacity: 0, y: 6, scale: 0.8 }}
                animate={{ opacity: 1, y: 0, scale: 1, transition: SPRING.pop }}
                exit={{ opacity: 0, y: -4, transition: T.exit }}
              >
                {delta.d > 0 ? <ArrowUp className="size-3" strokeWidth={3} /> : <ArrowDown className="size-3" strokeWidth={3} />}
                {delta.d > 0 ? '+' : '−'}
                {Math.abs(delta.d).toFixed(1)}
              </motion.span>
            )}
          </AnimatePresence>
        </motion.p>
      </motion.div>
      <span className="sr-only" role="status">
        {delta ? `Score ${delta.d > 0 ? 'up' : 'down'} ${Math.abs(delta.d).toFixed(1)} to ${best.stars.toFixed(1)} out of 5` : ''}
      </span>
    </div>
  );
}

/** How many steps Step 3 may tighten: 1 hides the reasons, 2 shrinks the header, 3 tightens the rows. */
const FIT_STEPS = 3;

/**
 * How far Step 3 has to tighten so it fits its column without scrolling (0 = not at all). Layout
 * sizes only (offsetHeight), so the card's morph animation never counts. Phones have no column height: always 0.
 * It starts from 0 again whenever what is shown (`key`) or the column's height changes.
 */
function useFitLevel(ref: React.RefObject<HTMLElement | null>, key: unknown): number {
  const [level, setLevel] = useState(0);
  const [room, setRoom] = useState(0);
  const measured = useRef({ key, room });
  useLayoutEffect(() => {
    // Something changed: start from 0, and measure that before tightening again.
    if (measured.current.key !== key || measured.current.room !== room) {
      measured.current = { key, room };
      if (level !== 0) return setLevel(0);
    }
    const el = ref.current;
    const column = el?.parentElement;
    if (!el || !column || key === null || level >= FIT_STEPS) return;
    const cs = getComputedStyle(column);
    const space = column.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (el.offsetHeight > space + 1) setLevel((l) => Math.min(FIT_STEPS, l + 1));
  });
  useEffect(() => {
    const column = ref.current?.parentElement;
    if (!column || key === null || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setRoom(Math.round(column.clientHeight)));
    ro.observe(column);
    return () => ro.disconnect();
  }, [ref, key === null]); // eslint-disable-line react-hooks/exhaustive-deps
  return level;
}

/** One of the customer's topics: its number, name and this option's reason, with the stars on the right. */
function MatchRow({ it, index, flash, reason, tight }: { it: PriorityRating; index: number; flash: Touched | null; reason: boolean; tight: boolean }) {
  return (
    <motion.li
      layout="position"
      layoutDependency={index}
      transition={GLIDE}
      variants={rowIn}
      className={[
        'relative isolate flex items-center justify-between gap-3 @max-[280px]:flex-col @max-[280px]:items-start @max-[280px]:gap-1',
        tight ? 'py-[3px]' : 'py-2.5 short:py-1.5',
      ].join(' ')}
    >
      {flash?.key === it.key && (
        <motion.span
          key={flash.n}
          aria-hidden
          className="pointer-events-none absolute -inset-x-3 inset-y-0.5 -z-10 rounded-xl bg-pw-yellow-tint"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 1, 0] }}
          transition={{ duration: FLASH_MS / 1000, times: [0, 0.15, 0.6, 1], ease: 'easeInOut' }}
        />
      )}
      <span className="flex min-w-0 items-center gap-2.5">
        <RankNumber n={it.rank} size={tight ? 'xs' : reason ? 'md' : 'sm'} />
        <span className="min-w-0">
          <span className="block font-display text-base leading-none font-black uppercase short:text-[15px]">{it.label}</span>
          {it.reason && reason && <span className="mt-1 block text-[13px] leading-snug font-semibold text-ink-2 tiny:hidden">{it.reason}</span>}
        </span>
      </span>
      <span className="flex shrink-0 items-center">
        <Stars value={it.stars} size="size-4" gap />
        <span className="sr-only">{it.stars ? `${it.stars} of 5 stars` : 'not rated'}</span>
      </span>
    </motion.li>
  );
}

/** The topic's number, as on its bubble in the Step 2 box. */
export function RankNumber({ n, size = 'md' }: { n: number | null; size?: 'xs' | 'sm' | 'md' }) {
  return (
    <span
      className={[
        'flex shrink-0 items-center justify-center rounded-full bg-ink font-display leading-none font-black text-paper',
        size === 'xs' ? 'size-5 text-xs' : size === 'sm' ? 'size-6 text-sm' : 'size-8 text-lg short:size-7 short:text-base tab-narrow:size-7 tab-narrow:text-base',
      ].join(' ')}
    >
      {n}
    </span>
  );
}

/** While the pick stays the same: how much its score just moved (rounded like the score), for a couple of seconds. */
function useScoreChange(stars: number): { d: number; n: number } | null {
  const prev = useRef(stars);
  const [delta, setDelta] = useState<{ d: number; n: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    const d = Math.round((stars - prev.current) * 10) / 10;
    prev.current = stars;
    if (d === 0) return;
    setDelta((c) => ({ d, n: (c?.n ?? 0) + 1 }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDelta(null), BADGE_MS);
  }, [stars]);
  return delta;
}

/**
 * The priority the customer just touched, from the moment Step 3 shows the result of that touch until the
 * flash is over. A refresh without a touch (e.g. returning to the tab) flashes nothing.
 */
function useFlash(data: SuggestionResult | null, touched: Touched | null): Touched | null {
  const [flash, setFlash] = useState<Touched | null>(null);
  const seenData = useRef(data);
  const handled = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (data === seenData.current) return; // the touch itself: wait for its result
    seenData.current = data;
    if (!data || !touched || touched.n === handled.current) return;
    handled.current = touched.n;
    setFlash(touched);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFlash(null), FLASH_MS);
  }, [data, touched]);
  return flash;
}

/** When a card's pick changes (not when it first appears): what it was, for a couple of seconds. */
function useWinnerChange(best: ScoredOption): { from: string; n: number } | null {
  const prev = useRef({ id: best.id, label: best.label });
  const [changed, setChanged] = useState<{ from: string; n: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    const before = prev.current;
    prev.current = { id: best.id, label: best.label };
    if (before.id === best.id) return;
    setChanged((c) => ({ from: before.label, n: (c?.n ?? 0) + 1 }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setChanged(null), BADGE_MS);
  }, [best.id, best.label]);
  return changed;
}

/** A number that glides to each new value (from 0 when it first appears), so the score and its stars count up together. */
function useGlide(value: number, delay: number): MotionValue<number> {
  const reduceMotion = useReducedMotion();
  const mv = useMotionValue(reduceMotion ? value : 0);
  useEffect(() => {
    if (reduceMotion) {
      mv.set(value);
      return;
    }
    const run = animate(mv, value, { duration: 0.6, ease: EASE.pw, delay: mv.get() === 0 ? delay : 0 });
    return () => run.stop();
  }, [value, delay, reduceMotion, mv]);
  return mv;
}

/** The lucide "star" icon's outline, in its 24 × 24 box. */
const STAR = 'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z';

/** How wide the filled part of star n (1–5) is for a score, in the star's 24-unit box (filled from the left). */
const fillWidth = (value: number, n: number) => Math.max(0, Math.min(1, value - (n - 1))) * 24;

/**
 * Stars like the admin's rating picker: yellow with an ink outline, empty ones faint. Partial stars fill from
 * the left. Each star pops in with its row; given a motion value, the fill follows it as it counts.
 * One SVG per star: the faint outline, then the filled star clipped to the score.
 */
export function Stars({ value, size, gap }: { value: number | MotionValue<number>; size: 'size-4' | 'size-5'; gap?: boolean }) {
  const sz = size === 'size-5' ? 'size-5 short:size-4' : size;
  const id = useId();
  return (
    <span className={['flex', gap ? 'gap-1 short:gap-0.5' : 'gap-0.5'].join(' ')} aria-hidden>
      {[1, 2, 3, 4, 5].map((n) => (
        <motion.span key={n} variants={starIn} className={`relative ${sz}`}>
          <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={`absolute inset-0 ${sz}`}>
            <clipPath id={`${id}-${n}`}>
              {typeof value === 'number' ? <rect width={fillWidth(value, n)} height={24} /> : <LiveFill value={value} n={n} />}
            </clipPath>
            <path d={STAR} stroke="currentColor" className="fill-paper/40 text-ink/25" />
            <path d={STAR} stroke="currentColor" clipPath={`url(#${id}-${n})`} className="fill-pw-yellow text-ink" />
          </svg>
        </motion.span>
      ))}
    </span>
  );
}

/** The fill of a counting score: its clip follows the motion value. */
function LiveFill({ value, n }: { value: MotionValue<number>; n: number }) {
  const width = useTransform(value, (v) => fillWidth(v, n));
  return <motion.rect width={width} height={24} />;
}
