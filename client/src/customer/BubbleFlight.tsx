import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { BubbleFace } from './Bubble';
import type { BubbleItem } from './model';

export interface Flight {
  id: number;
  item: BubbleItem;
  /** Centre of the bubble where the flight starts (viewport px). */
  fromX: number;
  fromY: number;
  /** Visual scale at the start (matches what the user saw at release). */
  fromScale: number;
  /** `add`: from Step 1 into the box, with a little arc. `move`: dropped in the box, straight to its place. */
  kind: 'add' | 'move';
}

/** The still marker of a topic's dot in the Step 2 box (see PriorityBox). */
export const rankAnchorSelector = (key: string) => `[data-rank-anchor="${CSS.escape(key)}"]`;

const DURATION = { add: 0.68, move: 0.3 };

/**
 * Carries a bubble from where it was dropped (or tapped) into the dot of its pill in Step 2. It shrinks evenly (it
 * stays a perfect circle the whole way) and fades out as it lands, while the dot pops in.
 */
export function BubbleFlight({ flight, onLanded }: { flight: Flight; onLanded: () => void }) {
  const [target, setTarget] = useState<{ x: number; y: number; scale: number } | null>(null);
  const [face, setFace] = useState<HTMLElement | null>(null);
  const { fromX, fromY, fromScale, kind } = flight;

  // The box lays itself out again for the new topic before the next frame: read its place then.
  useEffect(() => {
    if (!face) return;
    const raf = requestAnimationFrame(() => {
      const r = document.querySelector<HTMLElement>(rankAnchorSelector(flight.item.key))?.getBoundingClientRect();
      if (!r) return onLanded();
      setTarget({ x: r.left + r.width / 2, y: r.top + r.height / 2, scale: r.width / face.offsetWidth });
    });
    return () => cancelAnimationFrame(raf);
  }, [flight.id, face]); // once per flight

  const duration = DURATION[kind];
  // Added: lift a little before travelling, so the path is a soft arc rather than a straight slide.
  const lift = target && kind === 'add' ? Math.min(70, Math.max(28, Math.abs(target.x - fromX) * 0.18)) : 0;

  return createPortal(
    // A point at the bubble's centre, so its size never matters to the path.
    <motion.div
      aria-hidden
      data-bubble-flight={kind}
      className="pointer-events-none fixed top-0 left-0 z-[70] size-0"
      initial={{ x: fromX, y: fromY, scale: fromScale }}
      animate={
        !target
          ? undefined
          : kind === 'add'
            ? { x: [fromX, fromX, target.x], y: [fromY, fromY - lift, target.y], scale: [fromScale, fromScale * 1.16, target.scale] }
            : { x: target.x, y: target.y, scale: target.scale }
      }
      transition={
        kind === 'add'
          ? {
              duration,
              x: { duration, times: [0, 0.18, 1], ease: [0.45, 0, 0.2, 1] },
              y: { duration, times: [0, 0.3, 1], ease: ['easeOut', [0.55, 0, 0.3, 1]] },
              scale: { duration, times: [0, 0.2, 1], ease: ['easeOut', [0.4, 0, 0.2, 1]] },
            }
          : { duration, ease: [0.4, 0, 0.2, 1] }
      }
      onAnimationComplete={() => target && onLanded()}
    >
      <motion.div
        ref={setFace}
        className="absolute w-max -translate-x-1/2 -translate-y-1/2"
        initial={{ opacity: 1 }}
        animate={target ? { opacity: [1, 1, 0] } : undefined}
        transition={{ duration, times: [0, 0.86, 1] }}
      >
        <motion.span
          className="absolute inset-0 rounded-full bg-ink"
          initial={{ x: 8, y: 8 }}
          animate={target ? { x: 3, y: 3 } : undefined}
          transition={{ duration }}
        />
        <BubbleFace item={flight.item} flat />
      </motion.div>
    </motion.div>,
    document.body,
  );
}
