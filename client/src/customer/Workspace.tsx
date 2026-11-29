import { useDroppable } from '@dnd-kit/core';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import type { PriorityLevel } from '@pw/shared';
import { SectionBoard } from './SectionBoard';
import type { PrioritiesState } from './usePriorities';
import { StepHead } from './StepHead';

export const WORKSPACE_ID = 'workspace';

interface Props {
  state: PrioritiesState;
  /** A bubble is hovering over Step 2 (or the demo hand is): the sections light up. */
  incoming: boolean;
  /** Bubble currently flying into its section: its chip waits for it to land. */
  arrivingKey: string | null;
  /** Chip being dragged (it travels as its bubble, so the chip fades). */
  draggingKey: string | null;
  /** The section a drag is over. */
  overLevel: PriorityLevel | null;
}

/** Step 2: the customer sorts topics into High, Medium and Low. */
export function Workspace({ state, incoming, arrivingKey, draggingKey, overLevel }: Props) {
  const { selected } = state;
  const { setNodeRef, isOver } = useDroppable({ id: WORKSPACE_ID });
  const highlight = incoming || isOver;

  const clearAll = (
    <AnimatePresence>
      {selected.length > 0 && (
        <motion.button
          type="button"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.8 }}
          onClick={state.clear}
          className="pw-btn-quiet shrink-0 self-start"
        >
          <X className="size-3.5" strokeWidth={2.5} /> Clear all
        </motion.button>
      )}
    </AnimatePresence>
  );

  return (
    <section aria-labelledby="workspace-title" className="@container flex min-h-0 flex-col fit:min-h-0 fit:flex-1">
      <StepHead n={2} id="workspace-title" title="Sort them" sub="Put each topic in High, Medium or Low." action={clearAll} />
      {/* No outer box: the three sections are the cards. Only scrolls (scrollbar hidden) on very short screens. */}
      <div ref={setNodeRef} className="relative flex flex-1 flex-col fit:min-h-0 fit:overflow-y-auto fit:p-1 fit:pr-2.5 fit:pb-2.5">
        <SectionBoard state={state} incoming={highlight} overLevel={overLevel} arrivingKey={arrivingKey} draggingKey={draggingKey} />
      </div>
      <SortProgress state={state} />
    </section>
  );
}

/** "3 of 7 sorted": customers place every topic. */
function SortProgress({ state }: { state: PrioritiesState }) {
  const topics = state.bubbles;
  if (topics.length === 0) return null;
  const done = topics.filter((b) => state.order.includes(b.key)).length;
  const complete = done === topics.length;
  return (
    <div className="mt-5 flex items-center gap-3 short:mt-4" role="status" aria-live="polite">
      <span className="shrink-0 text-[15px] font-bold whitespace-nowrap">
        {complete ? (
          <b className="font-black">All sorted!</b>
        ) : (
          <>
            <b className="font-black">
              {done} of {topics.length}
            </b>{' '}
            sorted
          </>
        )}
      </span>
      <div className="flex flex-1 gap-1" aria-hidden>
        {topics.map((t, i) => (
          <span
            key={t.key}
            className={['h-3.5 flex-1 rounded-full border-2 border-ink transition-colors duration-250', i < done ? 'bg-pw-pink' : 'bg-paper'].join(' ')}
          />
        ))}
      </div>
    </div>
  );
}
