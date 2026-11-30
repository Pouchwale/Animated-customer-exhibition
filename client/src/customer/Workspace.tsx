import { useState, type Ref } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { ArrowRight, RotateCcw, X } from 'lucide-react';
import { BubbleMenu } from './BubbleMenu';
import { PriorityBox, type BoxHandle } from './PriorityBox';
import type { PrioritiesState } from './usePriorities';
import { StepHead } from './StepHead';

export const WORKSPACE_ID = 'workspace';

/** "See my match": ready to press, working on it, or the match could not be shown (and why). */
export type MatchButton = { status: 'ready' | 'loading' } | { status: 'failed'; message: string; canRetry: boolean };

interface Props {
  state: PrioritiesState;
  boxRef: Ref<BoxHandle>;
  /** A bubble from Step 1 is over Step 2 (or the demo hand is): the next free place lights up. */
  incoming: boolean;
  /** The bubble on its way to its place: it stays hidden in the box until it lands. */
  arrivingKey: string | null;
  /** The bubble in the box that is being dragged, and the place it would take (null: not over the box). */
  draggingKey: string | null;
  dragTo: number | null;
  match: MatchButton;
  onSeeMatch: () => void;
}

/** Step 2: one box. The customer adds any number of topics; their order is their priority. */
export function Workspace({ state, boxRef, incoming, arrivingKey, draggingKey, dragTo, match, onSeeMatch }: Props) {
  const { selected, bubbles, touched } = state;
  const { setNodeRef } = useDroppable({ id: WORKSPACE_ID });
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const count = selected.length;
  const menuIndex = selected.findIndex((b) => b.key === menuKey);

  /** On phones in the heading, elsewhere under the count (the heading has no room for it in a narrow column). */
  const clearAll = count > 0 && (
    <button type="button" onClick={state.clear} className="pw-btn-quiet shrink-0 !text-ink hover:!bg-ink/10 phone:!px-2 phone:[&_svg]:hidden">
      <X className="size-3.5" strokeWidth={2.5} /> Clear all
    </button>
  );

  // Said by screen readers after every change, however it was made.
  const at = touched ? selected.findIndex((b) => b.key === touched.key) : -1;
  const name = touched ? state.byKey.get(touched.key)?.name : undefined;
  const change = !touched || !name ? '' : count === 0 ? 'The box is empty.' : at === -1 ? `${name} taken out.` : `${name} is number ${at + 1}.`;

  return (
    <section ref={setNodeRef} aria-labelledby="workspace-title" className="@container flex min-h-0 flex-1 flex-col">
      <StepHead
        n={2}
        id="workspace-title"
        title="Your priorities"
        sub={bubbles.length > 1 ? `Most important first. Add 1, a few or all ${bubbles.length}.` : 'Most important first.'}
        phone={{
          title: 'Your priorities',
          sub: count > 0 || bubbles.length < 2 ? 'Most important first.' : `Add 1, a few or all ${bubbles.length}.`,
          aside: (
            <span className="flex items-center gap-1 self-start">
              {clearAll}
              {bubbles.length > 0 && (
                <span className="text-[15px] font-extrabold whitespace-nowrap max-[349px]:sr-only">
                  {count} of {bubbles.length}
                </span>
              )}
            </span>
          ),
        }}
      />
      <PriorityBox
        state={state}
        handle={boxRef}
        incoming={incoming}
        arrivingKey={arrivingKey}
        draggingKey={draggingKey}
        dragTo={dragTo}
        menuKey={menuIndex === -1 ? null : menuKey}
        onOpen={setMenuKey}
      />
      <Foot count={count} total={bubbles.length} clearAll={clearAll} match={match} onSeeMatch={onSeeMatch} />
      <p className="sr-only" role="status">
        {change}
      </p>

      {menuIndex !== -1 && (
        <BubbleMenu
          item={selected[menuIndex]!}
          index={menuIndex}
          count={count}
          onMove={(to) => state.move(menuKey!, to)}
          onRemove={() => {
            state.remove(menuKey!);
            setMenuKey(null);
          }}
          onClose={() => setMenuKey(null)}
        />
      )}
    </section>
  );
}

/** How many topics are in, and the way to the result (from the first topic on). */
function Foot({
  count,
  total,
  clearAll,
  match,
  onSeeMatch,
}: {
  count: number;
  total: number;
  clearAll: React.ReactNode;
  match: MatchButton;
  onSeeMatch: () => void;
}) {
  const failed = match.status === 'failed';
  return (
    // Where the page scrolls (very short screens) it stays at the bottom of the screen, so the button is always there.
    <div className="sticky bottom-0 z-10 mt-2 flex items-center gap-3.5 bg-pw-pink pt-3 pb-1 short:mt-1 tab-narrow:flex-col tab-narrow:items-stretch tab-narrow:gap-1.5 fit:static fit:bg-transparent phone:m-0 phone:h-[66px] phone:shrink-0 phone:py-[9px] phone:pr-4 phone:pl-3">
      {/* Step 3 says what went wrong on larger screens; a phone has no Step 3, so it says so here. */}
      {failed && (
        <p role="alert" className="absolute inset-x-2.5 bottom-full z-10 rounded-2xl bg-ink px-4 py-3 text-[15px] leading-snug font-bold text-paper min-[744px]:hidden">
          {match.message}
        </p>
      )}
      {total > 0 && (
        <div className="flex min-h-[56px] shrink-0 flex-col items-start justify-center text-[15px] leading-tight font-extrabold whitespace-nowrap tab-narrow:min-h-10 tab-narrow:flex-row tab-narrow:items-center tab-narrow:justify-between phone:hidden">
          {count === 0 ? 'Add 1 to start' : `${count} of ${total} added`}
          {clearAll && <span className="-ml-2.5 pointer-coarse:-my-1.5 pointer-coarse:-ml-3 tab-narrow:ml-0 tab-narrow:-mr-2">{clearAll}</span>}
        </div>
      )}
      {total > 0 && (
        // Always in the same spot: quiet until the first bubble is in, then yellow with its stamp shadow.
        <button
          type="button"
          onClick={count === 0 ? undefined : onSeeMatch}
          aria-disabled={count === 0 || match.status === 'loading'}
          className={[
            'pw-display flex h-[56px] min-w-0 flex-1 items-center justify-center gap-2.5 rounded-full border-[3px] border-ink px-4 text-[22px] transition-[transform,box-shadow,background-color] duration-150',
            'tab-narrow:h-[52px] tab-narrow:flex-none tab-narrow:text-xl phone:h-12',
            count === 0
              ? 'cursor-not-allowed bg-pw-pink-tint text-ink/70'
              : 'bg-pw-yellow shadow-stamp hover:bg-pw-yellow-shade active:translate-x-1 active:translate-y-1 active:shadow-none',
          ].join(' ')}
        >
          {count === 0 ? (
            <>
              <span className="phone:hidden">See my match</span>
              <span className="hidden phone:inline">Add 1 bubble to start</span>
            </>
          ) : failed && match.canRetry ? (
            <>
              Try again <RotateCcw className="size-5 shrink-0" strokeWidth={3} aria-hidden />
            </>
          ) : match.status === 'loading' ? (
            'Finding your match…'
          ) : (
            <>
              See my match <ArrowRight className="size-5 shrink-0" strokeWidth={3} aria-hidden />
            </>
          )}
        </button>
      )}
    </div>
  );
}
