import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { ArrowRight, PencilLine, RotateCcw, X } from 'lucide-react';
import type { SuggestionResult } from '@pw/shared';
import { useKioskSession } from '../kiosk/kiosk';
import { T } from '../motion';
import { Stars } from './Suggestions';

/** The website's free sample kit form (the owner's choice: no customer details are stored in this app). */
export const SAMPLE_KIT_URL = 'https://pouchwale.com/free-sample-kit-inquiry/';

/**
 * "Your pouch is ready", the full-screen result once every topic is sorted. The pick
 * in big type with its stars, one call to action (the free sample kit), and why it fits. "Make changes" goes back
 * to the page to change something; "Start over" starts over for the next visitor.
 */
export function ReadyScreen({ result, onClose }: { result: SuggestionResult; onClose: () => void }) {
  const { restart } = useKioskSession();
  const cta = useRef<HTMLAnchorElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // A modal dialog: focus goes to its main action, Esc closes it, and focus returns where it was.
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cta.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  const [first, ...more] = result.recommendations;
  if (!first) return null;
  const best = first.recommended;
  const rows = best.ratings.filter((r) => r.rank !== null).slice(0, 4);

  return createPortal(
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ready-title"
      // Scrolls by itself (not the smooth-scrolled page underneath).
      data-lenis-prevent
      className="fixed inset-0 z-[96] overflow-y-auto overscroll-contain bg-pw-pink text-ink"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: T.enter }}
      exit={{ opacity: 0, transition: T.exit }}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="fixed top-[max(16px,env(safe-area-inset-top))] right-[max(16px,env(safe-area-inset-right))] z-10 flex size-12 items-center justify-center rounded-full border-[3px] border-ink bg-paper shadow-stamp transition-[transform,box-shadow] duration-150 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
      >
        <X className="size-5" strokeWidth={3} />
      </button>

      <div className="mx-auto grid min-h-full max-w-[1440px] content-center gap-10 px-5 pt-[max(24px,env(safe-area-inset-top))] pb-[max(32px,env(safe-area-inset-bottom))] sm:px-10 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(380px,540px)] lg:items-center lg:gap-14 lg:px-14">
        <motion.div
          className="flex min-w-0 flex-col"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0, transition: { ...T.reveal, delay: 0.05 } }}
        >
          <img src="/logo-white.png" alt="PouchWale" width={1894} height={800} className="h-14 w-auto self-start sm:h-20" draggable={false} />
          <p className="pw-display mt-10 text-[22px] sm:mt-14 sm:text-[30px]">Your pouch is ready</p>
          <h2 id="ready-title" className="pw-display mt-3 text-[56px] text-paper [overflow-wrap:anywhere] sm:text-[88px] xl:text-[112px]">
            {best.label}
          </h2>
          <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg font-black">
            <Stars value={best.stars} size="size-5" />
            <span className="tabular-nums">{best.stars.toFixed(1)} / 5</span>
            <span>for your priorities</span>
          </p>
          {more.length > 0 && (
            <ul className="mt-4 space-y-1 text-base font-extrabold">
              {more.map((r) => (
                <li key={r.parameterId}>
                  {r.name}: <span className="text-paper">{r.recommended.label}</span>
                </li>
              ))}
            </ul>
          )}

          <a
            ref={cta}
            href={SAMPLE_KIT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="pw-display mt-10 inline-flex items-center gap-3 self-start rounded-full border-[3px] border-ink bg-pw-yellow px-7 py-4 text-[22px] shadow-stamp-lg transition-[transform,box-shadow,background-color] duration-150 hover:bg-pw-yellow-shade active:translate-x-1 active:translate-y-1 active:shadow-none sm:px-9 sm:py-5 sm:text-[30px]"
          >
            Get a free sample kit
            <ArrowRight className="size-6 shrink-0 sm:size-7" strokeWidth={3} aria-hidden />
            <span className="sr-only">(opens pouchwale.com in a new tab)</span>
          </a>
          <p className="mt-6 flex flex-wrap gap-x-2 gap-y-1 text-base font-extrabold">
            <span>Or call us:</span>
            <a href="tel:+917831944444" className="underline-offset-4 hover:underline">
              +91 78319 44444
            </a>
            <span aria-hidden className="text-paper max-sm:hidden">
              |
            </span>
            <a href="mailto:info@pouchwale.com" className="underline-offset-4 hover:underline max-sm:basis-full">
              info@pouchwale.com
            </a>
          </p>
        </motion.div>

        <motion.div
          className="flex min-w-0 flex-col"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0, transition: { ...T.reveal, delay: 0.15 } }}
        >
          <div className="overflow-hidden rounded-[22px] border-[3px] border-ink bg-paper shadow-stamp-lg">
            <h3 className="pw-display px-6 pt-6 pb-1 text-[28px] sm:text-[32px]">Why this pick?</h3>
            <ul className="divide-y-2 divide-ink/10 px-6 pb-2">
              {rows.map((r) => (
                <li key={r.key} className="flex items-center justify-between gap-3 py-3.5">
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 font-display text-lg leading-none font-black uppercase">
                      {r.level && (
                        <span
                          className={[
                            'shrink-0 rounded-full border-2 border-ink px-1.5 py-px font-body text-[10px] font-black tracking-wider',
                            r.level === 'HIGH' ? 'bg-pw-pink' : r.level === 'MEDIUM' ? 'bg-pw-yellow' : 'bg-paper',
                          ].join(' ')}
                        >
                          {r.level === 'MEDIUM' ? 'MED' : r.level}
                        </span>
                      )}
                      {r.label}
                    </span>
                    {r.reason && <span className="mt-1 block text-sm leading-snug font-semibold text-ink-2">{r.reason}</span>}
                  </span>
                  <span className="flex shrink-0">
                    <Stars value={r.stars} size="size-4" gap />
                    <span className="sr-only">{r.stars ? `${r.stars} of 5 stars` : 'not rated'}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={onClose} className="pw-btn pw-btn-ghost min-h-12 !px-5 text-base">
              <PencilLine className="size-4" strokeWidth={2.75} /> Make changes
            </button>
            <button type="button" onClick={restart} className="pw-btn pw-btn-primary min-h-12 !px-5 text-base">
              <RotateCcw className="size-4" strokeWidth={2.75} /> Start over
            </button>
          </div>
        </motion.div>
      </div>
    </motion.div>,
    document.body,
  );
}
