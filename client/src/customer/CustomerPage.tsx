import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  defaultDropAnimationSideEffects,
  pointerWithin,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
  type Modifier,
} from '@dnd-kit/core';
import { CSS, getEventCoordinates } from '@dnd-kit/utilities';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import { LIFT_SCALE, LIFT_SCALE_OVER_LIST, LiftedBubble } from './Bubble';
import { BubbleFlight, type Flight } from './BubbleFlight';
import { PHONE_LIST, phoneBoxRows, phoneFieldMin } from './boxLayout';
import { KioskControls } from '../kiosk/KioskControls';
import { BubbleField, PALETTE_ID } from './BubbleField';
import { GhostHandDemo } from './GhostHandDemo';
import { PHONE } from './phone';
import { PouchReady } from './PouchReady';
import { type BoxHandle } from './PriorityBox';
import { MotionControl } from './tilt/MotionControl';
import { SoundToggle } from './sound/SoundToggle';
import { cue } from './sound/sound';
import { orderCue } from './sound/gate';
import { HeaderLogo } from './HeaderLogo';
import { Suggestions } from './Suggestions';
import { usePriorities } from './usePriorities';
import { useSuggestions } from './useSuggestions';
import { WORKSPACE_ID, Workspace, type MatchButton } from './Workspace';
import { ReadyScreen } from './ReadyScreen';
import { Stepper } from './StepHead';

/** `bubble`: a bubble from Step 1. `slot`: a pill from the Step 2 box (it travels as its bubble). */
type DragData = { type: 'bubble' | 'slot'; key: string };

/** Keeps the floating bubble centred under the finger/cursor (a pill is much wider than its bubble). */
const snapCenterToCursor: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
  const start = activatorEvent && getEventCoordinates(activatorEvent);
  if (!draggingNodeRect || !start) return transform;
  return {
    ...transform,
    x: transform.x + start.x - draggingNodeRect.left - draggingNodeRect.width / 2,
    y: transform.y + start.y - draggingNodeRect.top - draggingNodeRect.height / 2,
  };
};

/** Where the centre of the floating bubble is (viewport px): a pill's bubble is right under the pointer. */
const centreOf = (e: Pick<DragMoveEvent, 'active' | 'activatorEvent' | 'delta'>) => {
  if ((e.active.data.current as DragData | undefined)?.type === 'slot') {
    const start = getEventCoordinates(e.activatorEvent);
    return start && { x: start.x + e.delta.x, y: start.y + e.delta.y };
  }
  const r = e.active.rect.current.translated;
  return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/**
 * Dropped anywhere but the list: the bubble flies home with a small overshoot.
 * Translate only — the circle keeps its exact shape (no scaleX/scaleY squeeze).
 */
const RETURN_HOME: DropAnimation = {
  duration: 420,
  easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)',
  keyframes: ({ transform }) => [
    { transform: CSS.Transform.toString({ ...transform.initial, scaleX: 1, scaleY: 1 }) },
    { transform: CSS.Transform.toString({ ...transform.final, scaleX: 1, scaleY: 1 }) },
  ],
  sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: '0.22' } } }),
};

/**
 * Pointer anywhere over Step 2 → the box (a bubble from Step 1 takes the next free place; one from the box, the
 * nearest place). Over the bubble field → a loose bubble moves around in it; one from the box is taken out.
 */
const collisionDetection: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  const hit = within.find((c) => c.id === WORKSPACE_ID) ?? within.find((c) => c.id === PALETTE_ID);
  return hit ? [hit] : [];
};

/** The floating bubble is entirely inside the field (with room for the wall gap). */
function fitsInField(
  r: { left: number; right: number; top: number; bottom: number } | null,
  field: { left: number; right: number; top: number; bottom: number },
) {
  if (!r) return false;
  const pad = 12;
  return r.left >= field.left + pad && r.right <= field.right - pad && r.top >= field.top + pad && r.bottom <= field.bottom - pad;
}

export function CustomerPage() {
  const state = usePriorities();
  const suggestions = useSuggestions(state.selected);
  const [active, setActive] = useState<DragData | null>(null);
  const [overWorkspace, setOverWorkspace] = useState(false);
  const box = useRef<BoxHandle>(null);
  /** The place in the box a dragged pill would take (null: not over the box). */
  const [dragTo, setDragTo] = useState<number | null>(null);
  const [droppedIntoList, setDroppedIntoList] = useState(false);
  /** Dragged bubble is inside the bubble field: it moves there as a physics body. */
  const [inField, setInField] = useState(false);
  const [droppedInField, setDroppedInField] = useState(false);
  const inFieldRef = useRef(false);
  inFieldRef.current = inField;
  const [flight, setFlight] = useState<Flight | null>(null);
  /** Where a bubble dragged back from Step 2 was dropped in Step 1 (viewport px). */
  const [placeAt, setPlaceAt] = useState<{ key: string; x: number; y: number; id: number } | null>(null);
  /** The ghost-hand demo is "dragging" over Step 2. */
  const [demoOver, setDemoOver] = useState(false);
  const reduceMotion = useReducedMotion();

  // Sound (when on): every way the list changes — tap, drag, keyboard, remove, clear.
  // A bubble still flying in pops when it lands instead.
  const prevOrder = useRef(state.order);
  useEffect(() => {
    const c = orderCue(prevOrder.current, state.order, flight?.item.key ?? null);
    prevOrder.current = state.order;
    if (c) cue(c, state.order.length);
  }, [state.order]); // only when the order changes (the flight is read as it is then)

  // ---- "See my match" ---------------------------------------------------------
  // Pressed when the customer is done, with any number of topics. It waits for the match of exactly this list
  // (it may still be loading), plays the celebration, then opens the full-screen result.
  const [celebrating, setCelebrating] = useState(false);
  /** The full-screen "Your pouch is ready" result is open (after the celebration). */
  const [ready, setReady] = useState(false);
  /** Pressed, and waiting for the match. */
  const [waiting, setWaiting] = useState(false);
  /** Pressed, but there was nothing to show: the request failed, or no option is rated on these topics. */
  const [problem, setProblem] = useState<'error' | 'empty' | null>(null);
  const answer = state.selected.length > 0 && !suggestions.stale ? suggestions.data : null;
  const open = (result: NonNullable<typeof answer>) => {
    setWaiting(false);
    if (result.recommendations.length === 0) return setProblem('empty');
    setProblem(null);
    setFlight(null);
    setCelebrating(true);
  };
  const seeMatch = () => {
    if (waiting || celebrating) return;
    if (answer) return open(answer);
    if (suggestions.error) suggestions.retry();
    setProblem(null);
    setWaiting(true);
  };
  useEffect(() => {
    if (!waiting) return;
    if (answer) return open(answer);
    if (suggestions.error) {
      setWaiting(false);
      setProblem('error');
    }
  }, [waiting, answer, suggestions.error]);
  // Any change to the list starts over.
  useEffect(() => {
    setWaiting(false);
    setProblem(null);
  }, [state.order]);
  // When the last bubble goes in, "See my match" presses itself once the bubble has landed. Only when the list
  // becomes complete by adding: not on reload of a complete list, and not after "Make changes" on one.
  const seeMatchNow = useRef(seeMatch);
  seeMatchNow.current = seeMatch;
  const picked = state.selected.length;
  const total = state.bubbles.length;
  const pickedBefore = useRef<number | null>(null);
  useEffect(() => {
    // Until the bubbles have loaded, the count is 0 whatever is saved: don't take that as a starting point.
    if (total === 0) return;
    const before = pickedBefore.current;
    pickedBefore.current = picked;
    if (before === null || picked !== total || before >= total || ready || celebrating) return;
    const t = window.setTimeout(() => seeMatchNow.current(), reduceMotion ? 300 : 900);
    return () => window.clearTimeout(t);
  }, [picked, total]);
  const match: MatchButton = waiting
    ? { status: 'loading' }
    : problem === 'error' && suggestions.error
      ? { status: 'failed', message: suggestions.error, canRetry: true }
      : problem === 'empty' && answer?.recommendations.length === 0
        ? { status: 'failed', message: 'No match for these topics yet. Add another bubble.', canRetry: false }
        : { status: 'ready' };

  /** Add to the box and fly the bubble from (x, y) into its pill. */
  const flyIn = (key: string, fromX: number, fromY: number, fromScale: number | null) => {
    const item = state.byKey.get(key);
    state.add(key);
    if (reduceMotion || !item) return;
    setFlight({ id: performance.now(), item, fromX, fromY, fromScale: fromScale ?? 1, kind: 'add' });
  };

  /** Dropped in the box at (x, y): the topic takes the nearest place, and its bubble glides into its pill there. */
  const moveInBox = (key: string, x: number, y: number, fromScale: number) => {
    const item = state.byKey.get(key);
    if (box.current) state.move(key, box.current.placeAt(x, y));
    if (item && !reduceMotion) setFlight({ id: performance.now(), item, fromX: x, fromY: y, fromScale, kind: 'move' });
  };

  /** Tap / click / Enter on a bubble in the field that is not in the box yet. */
  const addFromField = (key: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const face = el.querySelector<HTMLElement>('[data-bubble-face]');
    flyIn(key, r.left + r.width / 2, r.top + r.height / 2, face ? r.width / face.offsetWidth : 1);
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Bubbles are touch-action:none, so a finger drag starts as soon as it moves.
    useSensor(TouchSensor, { activationConstraint: { distance: 5 } }),
  );

  const nameOf = (id: unknown) => {
    const key = typeof id === 'string' ? id.replace(/^(bubble|slot):/, '') : '';
    return state.byKey.get(key)?.name ?? 'item';
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}.`,
    onDragOver: ({ active, over }) => (over?.id === WORKSPACE_ID ? `${nameOf(active.id)} is over your priorities.` : undefined),
    onDragEnd: ({ active, over }) => (over ? `${nameOf(active.id)} dropped.` : `${nameOf(active.id)} returned.`),
    onDragCancel: ({ active }) => `Cancelled. ${nameOf(active.id)} was not moved.`,
  };

  const onDragStart = (e: DragStartEvent) => {
    const data = (e.active.data.current as DragData) ?? null;
    setActive(data);
    setInField(data?.type === 'bubble'); // a loose bubble's drag always starts in the field
    setDragTo(data?.type === 'slot' ? state.order.indexOf(data.key) : null);
    setDroppedInField(false);
  };

  const onDragOver = (e: DragOverEvent) => {
    const data = e.active.data.current as DragData | undefined;
    const id = e.over?.id;
    setOverWorkspace(data?.type === 'bubble' && id === WORKSPACE_ID);
  };

  /**
   * A dragged bubble becomes a field bubble again only once the floating copy fits fully
   * inside the field (else it would snap inward at the edge); it leaves as soon as the
   * pointer leaves the field.
   */
  const onDragMove = (e: DragMoveEvent) => {
    const data = e.active.data.current as DragData | undefined;
    if (data && state.order.includes(data.key)) {
      // A topic that is in the box (its pill or its bubble), over the box: the others make room where it would land.
      const at = centreOf(e);
      setDragTo(at && e.over?.id === WORKSPACE_ID && box.current ? box.current.placeAt(at.x, at.y) : null);
    }
    if (data?.type !== 'bubble') return;
    if (e.over?.id !== PALETTE_ID) {
      if (inFieldRef.current) setInField((inFieldRef.current = false));
      return;
    }
    if (inFieldRef.current) return;
    if (reduceMotion || fitsInField(e.active.rect.current.translated, e.over.rect)) setInField((inFieldRef.current = true));
  };

  const onDragEnd = (e: DragEndEvent) => {
    cue('drop'); // let go anywhere (a pop or remove for the same release takes its place)
    setActive(null);
    setOverWorkspace(false);
    setDragTo(null);
    setInField(false);
    const { over } = e;
    const data = e.active.data.current as DragData | undefined;
    setDroppedIntoList(over?.id === WORKSPACE_ID);
    // Dropped inside the field: it simply stays where it was put (physics takes over).
    setDroppedInField(over?.id === PALETTE_ID);
    const at = centreOf(e);
    if (!over || !data || !at) return;

    if (data.type === 'bubble') {
      // Let go over the field's edge (not yet fully inside): it settles at the nearest spot inside.
      if (over.id === PALETTE_ID) {
        if (!inFieldRef.current && !reduceMotion) setPlaceAt({ key: data.key, ...at, id: performance.now() });
        return;
      }
      if (!state.order.includes(data.key)) return flyIn(data.key, at.x, at.y, LIFT_SCALE_OVER_LIST);
      // It is in the box already: it takes the nearest place there.
      return moveInBox(data.key, at.x, at.y, LIFT_SCALE_OVER_LIST);
    }

    // A pill from the box. Dropped in Step 1: its bubble lands right where it was let go.
    if (over.id === PALETTE_ID) {
      setPlaceAt({ key: data.key, ...at, id: performance.now() });
      return state.remove(data.key);
    }
    moveInBox(data.key, at.x, at.y, LIFT_SCALE);
  };

  const onDragCancel = () => {
    setDragTo(null);
    setDroppedIntoList(false);
    setDroppedInField(false);
    setInField(false);
    setActive(null);
    setOverWorkspace(false);
  };

  const activeBubble = active?.type === 'bubble' ? state.byKey.get(active.key) : undefined;
  const slotBubble = active?.type === 'slot' ? state.byKey.get(active.key) : undefined;
  // What moves in the box: a dragged pill, or the bubble of a topic that is in the box already, while it's over it.
  const draggingKey = active && (active.type === 'slot' || dragTo !== null) ? active.key : null;

  // ---- Phones -----------------------------------------------------------------
  // Step 1 and the box share one screen: as topics are added, the box gains rows and Step 1 gets smaller.
  const rows = phoneBoxRows(state.selected.length, state.bubbles.length);
  const panel = useRef<HTMLDivElement>(null);
  const shownRows = useRef(rows);
  useLayoutEffect(() => {
    const grew = rows - shownRows.current;
    shownRows.current = rows;
    if (grew <= 0 || reduceMotion || !PHONE.matches || !panel.current) return;
    // The pink block wipes up over the yellow one (paint only, so nothing moves under a finger).
    panel.current.animate([{ clipPath: `inset(${grew * PHONE_LIST.row}px 0 0 0)` }, { clipPath: 'inset(0 0 0 0)' }], { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  }, [rows, reduceMotion]);

  const field = (
    <BubbleField
      state={state}
      activeKey={active?.type === 'bubble' ? active.key : null}
      dragInField={inField}
      removingDrag={active?.type === 'slot'}
      onAdd={addFromField}
      placeAt={placeAt}
    />
  );
  const workspace = (
    <Workspace
      state={state}
      boxRef={box}
      incoming={overWorkspace || demoOver}
      arrivingKey={flight?.item.key ?? null}
      draggingKey={draggingKey}
      dragTo={dragTo}
      match={match}
      onSeeMatch={seeMatch}
    />
  );
  const results = (
    <Suggestions
      data={state.selected.length ? suggestions.data : null}
      stale={suggestions.stale}
      loading={suggestions.loading}
      error={suggestions.error}
      hasPriorities={state.selected.length > 0}
      onRetry={suggestions.retry}
      touched={state.touched}
    />
  );
  const dnd = {
    sensors,
    collisionDetection,
    onDragStart,
    onDragOver,
    onDragMove,
    onDragEnd,
    onDragCancel,
    accessibility: { announcements },
    // Arranging bubbles inside the field never scrolls the page; dragging out still can.
    autoScroll: { canScroll: () => !inFieldRef.current },
  };
  const overlays = (
    <>
      {/* Accepted drops hand over to the flight (no fly-back); others return home. */}
      {/* Inside the field the real bubble moves (overlay hidden); outside, the overlay carries it. */}
      <DragOverlay
        dropAnimation={droppedIntoList || droppedInField ? null : RETURN_HOME}
        zIndex={60}
        modifiers={active?.type === 'slot' ? [snapCenterToCursor] : undefined}
      >
        {activeBubble && <LiftedBubble item={activeBubble} overList={overWorkspace} hidden={inField && !reduceMotion} />}
        {slotBubble && <LiftedBubble item={slotBubble} overList={false} />}
      </DragOverlay>

      {/* Shows first-time visitors what to do: drag a bubble into Step 2. */}
      <GhostHandDemo
        enabled={state.order.length === 0 && state.bubbles.length > 0 && !active && !flight && !reduceMotion}
        onOver={setDemoOver}
      />

      {flight && (
        <BubbleFlight
          key={flight.id}
          flight={flight}
          onLanded={() => {
            if (flight.kind === 'add') cue('pop', state.order.length);
            setFlight((f) => (f?.id === flight.id ? null : f));
          }}
        />
      )}

      {celebrating && (
        <PouchReady
          ranked={state.order.map((key) => ({ key, color: state.byKey.get(key)?.color ?? 'pink' }))}
          reduceMotion={!!reduceMotion}
          onDone={() => {
            setCelebrating(false);
            // The celebration hands over to the full-screen result.
            setReady(true);
          }}
        />
      )}
    </>
  );

  const step = state.selected.length === 0 ? 1 : suggestions.data ? 3 : 2;
  const phoneVars = { '--field-height': `${phoneFieldMin(state.bubbles.length)}px`, '--box-rows': rows } as CSSProperties;
  return (
    <div
      style={phoneVars}
      className="flex min-h-dvh flex-col overflow-x-clip select-none fit:h-dvh fit:overflow-hidden"
    >
      {/* Top bar: logo, where the visitor is (Pick / Rank / Match), and the screen controls. */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b-[3px] border-ink bg-paper px-4 pt-[max(10px,env(safe-area-inset-top))] pb-2.5 sm:px-6 md:grid md:grid-cols-[1fr_auto_1fr] fit:min-h-[76px] fit:py-2.5">
        <HeaderLogo />
        <div className="hidden md:block">
          <Stepper step={step} />
        </div>
        <div className="flex items-center justify-end gap-2">
          <MotionControl />
          <SoundToggle />
          <KioskControls />
        </div>
      </header>
      <h1 className="sr-only">Rank what matters</h1>

      <DndContext {...dnd}>
        {/* Three full-bleed colour blocks: Pick (yellow), Rank (pink), Match (blue).
            Phones show the first two on one screen, and the match full screen ("See my match"). The box takes the
            height its pills need and Step 1 the rest, with a minimum for its bubbles (59px is its heading and the line
            below it): on a very short screen the page scrolls instead. */}
        {/* Up to 1279px (iPad mini/Air landscape, small laptops) every column gets a minimum and a share, so Rank is never squeezed. */}
        <main className="grid flex-1 grid-cols-1 phone:flex phone:flex-col phone:bg-pw-yellow fit:min-h-0 tab-narrow:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)_minmax(0,0.9fr)] lg:grid-cols-[minmax(250px,0.9fr)_minmax(330px,1.2fr)_minmax(280px,1fr)] xl:grid-cols-[minmax(320px,420px)_minmax(0,1fr)_minmax(360px,460px)]">
          <div className="min-w-0 border-b-[3px] border-ink bg-pw-yellow px-4 py-5 sm:px-6 tab-narrow:px-4 phone:flex phone:min-h-[calc(59px+var(--field-height))] phone:flex-1 phone:flex-col phone:p-0 fit:flex fit:min-h-0 fit:flex-col fit:overflow-hidden fit:border-r-[3px] fit:border-b-0 fit:pb-[max(16px,env(safe-area-inset-bottom))] short:py-4">
            {field}
          </div>
          <div
            ref={panel}
            data-priorities-panel
            className="flex min-w-0 flex-col border-b-[3px] border-ink bg-pw-pink px-4 py-5 sm:px-6 tab-narrow:px-4 phone:flex-none phone:border-b-0 phone:px-0 phone:pt-0 phone:pb-[env(safe-area-inset-bottom)] fit:flex fit:min-h-0 fit:flex-col fit:overflow-hidden fit:border-r-[3px] fit:border-b-0 fit:pb-[max(16px,env(safe-area-inset-bottom))] short:py-4">
            {workspace}
          </div>
          {/* Step 3 tightens itself to fit (see Suggestions); scrolling is only a last resort. The padding keeps the card's stamp shadow inside it. */}
          <aside className="min-w-0 bg-pw-blue phone:hidden px-4 pt-5 pb-[max(48px,env(safe-area-inset-bottom))] sm:px-6 tab-narrow:px-4 fit:min-h-0 fit:overflow-y-auto fit:overscroll-contain fit:pb-[max(20px,env(safe-area-inset-bottom))] short:pt-4">
            {results}
          </aside>
        </main>
        {overlays}
      </DndContext>

      <AnimatePresence>
        {ready && answer && answer.recommendations.length > 0 && <ReadyScreen result={answer} onClose={() => setReady(false)} />}
      </AnimatePresence>
    </div>
  );
}
