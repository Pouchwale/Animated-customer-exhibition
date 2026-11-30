import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { SPRING } from '../motion';
import type { BubbleItem } from './model';
import { boxItemSelector, phonePanelTop } from './PriorityBox';

interface Props {
  item: BubbleItem;
  /** Its place in the box, 0-based, and how many bubbles there are. */
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** Space kept to the edges of the screen, and between the menu and the pill (or the box on phones). */
const EDGE = 12;
const APART = 12;

/**
 * The menu of a compact pill in the box: move it earlier or later, or take it out (everything dragging does).
 * It stays open, and where it is, while moving, so the same button can be pressed again and again.
 * On phones it sits above the box, over Step 1; elsewhere next to the pill.
 */
export function BubbleMenu({ item, index, count, onMove, onRemove, onClose }: Props) {
  const menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; veil: number } | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // Placed once, when it opens (and again if the screen changes size).
  useLayoutEffect(() => {
    const place = () => {
      const el = menu.current;
      const bubble = document.querySelector(boxItemSelector(item.key))?.getBoundingClientRect();
      if (!el || !bubble) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const clampTop = (top: number) => Math.max(EDGE, Math.min(window.innerHeight - h - EDGE, top));
      const clampLeft = (left: number) => Math.max(EDGE, Math.min(window.innerWidth - w - EDGE, left));
      const panel = phonePanelTop();
      if (panel !== null) return setAt({ left: (window.innerWidth - w) / 2, top: clampTop(panel - h - APART), veil: Math.max(0, panel) });
      const below = bubble.bottom + APART;
      setAt({
        left: clampLeft(bubble.left + bubble.width / 2 - w / 2),
        top: clampTop(below + h + EDGE <= window.innerHeight ? below : bubble.top - APART - h),
        veil: 0,
      });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [item.key]);

  // A modal dialog: focus moves in, Tab stays in, Esc closes it, and focus goes back to the pill
  // (or to its bubble in Step 1, if it was taken out).
  useEffect(() => {
    const key = item.key;
    menu.current?.querySelector<HTMLButtonElement>('[data-action]:not([aria-disabled="true"])')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      }
      if (e.key !== 'Tab' || !menu.current) return;
      const buttons = [...menu.current.querySelectorAll<HTMLButtonElement>('button')];
      const first = buttons[0]!;
      const last = buttons[buttons.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey ? active === first : active === last || !menu.current.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        const back = document.querySelector<HTMLElement>(`${boxItemSelector(key)} button`) ?? document.querySelector<HTMLElement>(`[data-body="${CSS.escape(key)}"] button`);
        back?.focus({ preventScroll: true });
      });
    };
  }, [item.key]);

  const row = 'flex min-h-[52px] w-full items-center gap-3 border-t-2 border-ink/10 px-1 text-left text-[17px] font-extrabold transition-colors hover:bg-pw-yellow-tint aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent';
  const step = (to: number, label: string, none: string, Icon: typeof ArrowUp) => {
    const possible = to >= 0 && to < count;
    return (
      <button type="button" data-action className={row} aria-disabled={!possible} onClick={() => possible && onMove(to)}>
        <Icon className="size-5 shrink-0" strokeWidth={2.75} aria-hidden />
        {possible ? `${label}, to number ${to + 1}` : none}
      </button>
    );
  };

  return createPortal(
    <div className="fixed inset-0 z-[80]" data-bubble-menu>
      {/* Anywhere outside the menu closes it. The box itself stays clear, so the moves can be seen. */}
      <div className="absolute inset-0" onClick={onClose} aria-hidden />
      <div className="pointer-events-none absolute inset-x-0 top-0 bg-ink/55" style={{ height: at?.veil ?? 0 }} aria-hidden />
      <motion.div
        ref={menu}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bubble-menu-title"
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: at ? 1 : 0, scale: 1 }}
        transition={SPRING.settle}
        className="absolute w-[min(354px,calc(100vw-32px))] rounded-[22px] border-[3px] border-ink bg-paper px-3.5 pt-3.5 pb-1.5 shadow-[6px_6px_0_0_#111]"
        style={{ left: at?.left ?? 0, top: at?.top ?? 0 }}
      >
        <div className="mb-2.5 flex items-center gap-2.5">
          <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-ink font-display text-xl leading-none font-black text-paper" aria-hidden>
            {index + 1}
          </span>
          <h3 id="bubble-menu-title" className="pw-display min-w-0 flex-1 text-2xl [overflow-wrap:anywhere]">
            {item.name}
            <span className="sr-only">, number {index + 1}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-paper shadow-stamp-sm active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
          >
            <X className="size-5" strokeWidth={2.75} />
          </button>
        </div>
        {step(index - 1, 'Move earlier', 'Already the first', ArrowUp)}
        {step(index + 1, 'Move later', 'Already the last', ArrowDown)}
        <button type="button" data-action className={row} onClick={onRemove}>
          <X className="size-5 shrink-0" strokeWidth={2.75} aria-hidden />
          Take out of the box
        </button>
      </motion.div>
    </div>,
    document.body,
  );
}
