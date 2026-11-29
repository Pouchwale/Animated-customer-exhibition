import { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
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
import { LIFT_SCALE_OVER_LIST, LiftedBubble } from './Bubble';
import { BubbleFlight, type Flight } from './BubbleFlight';
import { KioskControls } from '../kiosk/KioskControls';
import { BubbleField, PALETTE_ID } from './BubbleField';
import { GhostHandDemo } from './GhostHandDemo';
import { PouchReady } from './PouchReady';
import { MotionControl } from './tilt/MotionControl';
import { SoundToggle } from './sound/SoundToggle';
import { cue } from './sound/sound';
import { orderCue } from './sound/gate';
import { HeaderLogo } from './HeaderLogo';
import { Suggestions } from './Suggestions';
import { usePriorities } from './usePriorities';
import { useSuggestions } from './useSuggestions';
import { WORKSPACE_ID, Workspace } from './Workspace';
import { isSectionId, levelFromSection } from './SectionBoard';
import type { PriorityLevel } from '@pw/shared';
import { ReadyScreen } from './ReadyScreen';
import { Stepper } from './StepHead';

type DragData = { type: 'bubble' | 'slot'; key: string };

/** Keeps the floating bubble centred under the finger/cursor (chips are much wider than bubbles). */
const snapCenterToCursor: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
  const start = activatorEvent && getEventCoordinates(activatorEvent);
  if (!draggingNodeRect || !start) return transform;
  return {
    ...transform,
    x: transform.x + start.x - draggingNodeRect.left - draggingNodeRect.width / 2,
    y: transform.y + start.y - draggingNodeRect.top - draggingNodeRect.height / 2,
  };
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
 * Pointer over a Step 2 section → that section (anywhere else inside Step 2 → the nearest one).
 * Pointer over the bubble field → a bubble moves around in it; a dragged chip is removed.
 * Keyboard (no pointer) → the nearest section.
 */
const collisionDetection: CollisionDetection = (args) => {
  const sections = args.droppableContainers.filter((c) => isSectionId(c.id));
  if (!args.pointerCoordinates) return closestCenter({ ...args, droppableContainers: sections }).slice(0, 1);
  const within = pointerWithin(args);
  const section = within.find((c) => isSectionId(c.id));
  if (section) return [section];
  if (within.some((c) => c.id === WORKSPACE_ID)) return closestCenter({ ...args, droppableContainers: sections }).slice(0, 1);
  const palette = within.find((c) => c.id === PALETTE_ID);
  return palette ? [palette] : [];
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
  /** The Step 2 section a drag is over. */
  const [overLevel, setOverLevel] = useState<PriorityLevel | null>(null);
  const [droppedIntoList, setDroppedIntoList] = useState(false);
  /** Dragged bubble is inside the bubble field: it moves there as a physics body. */
  const [inField, setInField] = useState(false);
  const [droppedInField, setDroppedInField] = useState(false);
  const inFieldRef = useRef(false);
  inFieldRef.current = inField;
  const [flight, setFlight] = useState<Flight | null>(null);
  /** A dragged Step 2 chip is over Step 1 (it can be dropped there to remove it). */
  const [slotOverField, setSlotOverField] = useState(false);
  /** Where a bubble dragged back from Step 2 was dropped in Step 1 (viewport px). */
  const [placeAt, setPlaceAt] = useState<{ key: string; x: number; y: number; id: number } | null>(null);
  /** The ghost-hand demo is "dragging" over Step 2. */
  const [demoOver, setDemoOver] = useState(false);
  const reduceMotion = useReducedMotion();

  // Sound (when on): every way the list changes — tap, drag, keyboard, remove, clear.
  // A bubble still flying in pops when it lands instead.
  // "Your pouch is ready": every time the list becomes complete, once the last topic has landed in
  // Step 2 (nothing in the air or in hand). Reordering a complete list doesn't replay it; taking a
  // topic out and sorting it again does. A fully sorted list restored on page load doesn't count.
  const complete = state.bubbles.length > 0 && state.bubbles.every((b) => state.order.includes(b.key));
  const [celebrating, setCelebrating] = useState(false);
  /** The full-screen "Your pouch is ready" result is open (after the celebration). */
  const [ready, setReady] = useState(false);
  const celebrated = useRef<boolean | null>(null);
  useEffect(() => {
    if (state.loading || state.bubbles.length === 0) return;
    if (celebrated.current === null) {
      celebrated.current = complete;
      return;
    }
    if (!complete) {
      celebrated.current = false; // incomplete again: the next completion celebrates
      return;
    }
    if (celebrated.current || flight || active) return;
    const t = window.setTimeout(() => {
      celebrated.current = true;
      setCelebrating(true);
    }, 280);
    return () => window.clearTimeout(t);
  }, [complete, flight, active, state.loading, state.bubbles.length]);

  const prevOrder = useRef(state.order);
  useEffect(() => {
    const c = orderCue(prevOrder.current, state.order, flight?.item.key ?? null);
    prevOrder.current = state.order;
    if (c) cue(c, state.order.length);
  }, [state.order]); // only when the order changes (the flight is read as it is then)

  /** Add to a Step 2 section (default Medium) and fly the bubble from (x, y) into its chip. */
  const flyIn = (key: string, fromX: number, fromY: number, fromScale: number | null, level?: PriorityLevel) => {
    const item = state.byKey.get(key);
    const face = document.querySelector<HTMLElement>(`[data-body="${window.CSS.escape(key)}"] [data-bubble-face]`);
    state.add(key, level);
    if (reduceMotion || !item || !face) return;
    const size = face.offsetWidth;
    setFlight({ id: performance.now(), item, fromX, fromY, fromScale: fromScale ?? 1, size });
  };

  /** Tap / click / Enter on a bubble in the field. */
  const addFromField = (key: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const face = el.querySelector<HTMLElement>('[data-bubble-face]');
    flyIn(key, r.left + r.width / 2, r.top + r.height / 2, face ? r.width / face.offsetWidth : 1);
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Bubbles and chips are touch-action:none, so a finger drag starts as soon as it moves.
    useSensor(TouchSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  const nameOf = (id: unknown) => {
    const key = typeof id === 'string' ? id.replace(/^(bubble|slot):/, '') : '';
    return state.byKey.get(key)?.name ?? 'item';
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over && isSectionId(over.id) ? `${nameOf(active.id)} is over ${levelFromSection(over.id).toLowerCase()} priority.` : undefined,
    onDragEnd: ({ active, over }) => (over ? `${nameOf(active.id)} dropped.` : `${nameOf(active.id)} returned.`),
    onDragCancel: ({ active }) => `Cancelled. ${nameOf(active.id)} was not moved.`,
  };

  const onDragStart = (e: DragStartEvent) => {
    const data = (e.active.data.current as DragData) ?? null;
    setActive(data);
    setInField(data?.type === 'bubble'); // drags always start in the field
    setDroppedInField(false);
  };

  const onDragOver = (e: DragOverEvent) => {
    const data = e.active.data.current as DragData | undefined;
    const id = e.over?.id;
    setOverWorkspace(data?.type === 'bubble' && (id === WORKSPACE_ID || isSectionId(id)));
    setOverLevel(isSectionId(id) ? levelFromSection(id) : null);
    setSlotOverField(data?.type === 'slot' && id === PALETTE_ID);
  };

  /**
   * A dragged bubble becomes a field bubble again only once the floating copy fits fully
   * inside the field (else it would snap inward at the edge); it leaves as soon as the
   * pointer leaves the field.
   */
  const onDragMove = (e: DragMoveEvent) => {
    const data = e.active.data.current as DragData | undefined;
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
    setOverLevel(null);
    setInField(false);
    setSlotOverField(false);
    const { over } = e;
    const data = e.active.data.current as DragData | undefined;
    const isBubble = data?.type === 'bubble';
    const alreadyRanked = isBubble && state.order.includes(data.key);
    setDroppedIntoList(isBubble && !alreadyRanked && !!over && (over.id === WORKSPACE_ID || isSectionId(over.id)));
    // Dropped inside the field: it simply stays where it was put (physics takes over).
    setDroppedInField(over?.id === PALETTE_ID);
    if (!over || !data) return;

    if (data.type === 'bubble') {
      const dropped = e.active.rect.current.translated;
      // Let go over the field's edge (not yet fully inside): it settles at the nearest spot inside.
      if (over.id === PALETTE_ID && !inFieldRef.current && dropped && !reduceMotion) {
        setPlaceAt({ key: data.key, x: dropped.left + dropped.width / 2, y: dropped.top + dropped.height / 2, id: performance.now() });
        return;
      }
      if (over.id === PALETTE_ID) return;
      // A bubble already in Step 2, dropped on a section: it moves there.
      if (alreadyRanked) return isSectionId(over.id) ? state.setLevel(data.key, levelFromSection(over.id)) : undefined;
      const cx = dropped ? dropped.left + dropped.width / 2 : 0;
      const cy = dropped ? dropped.top + dropped.height / 2 : 0;
      if (isSectionId(over.id)) return flyIn(data.key, cx, cy, LIFT_SCALE_OVER_LIST, levelFromSection(over.id));
      if (over.id === WORKSPACE_ID) return flyIn(data.key, cx, cy, LIFT_SCALE_OVER_LIST);
      return;
    }

    // A Step 2 chip was dragged. Dropped in Step 1: its bubble lands right where it was let go.
    if (over.id === PALETTE_ID) {
      const start = getEventCoordinates(e.activatorEvent);
      if (start) setPlaceAt({ key: data.key, x: start.x + e.delta.x, y: start.y + e.delta.y, id: performance.now() });
      return state.remove(data.key);
    }
    if (isSectionId(over.id)) state.setLevel(data.key, levelFromSection(over.id));
  };

  const onDragCancel = () => {
    setSlotOverField(false);
    setDroppedIntoList(false);
    setDroppedInField(false);
    setInField(false);
    setActive(null);
    setOverWorkspace(false);
    setOverLevel(null);
  };

  const activeBubble = active?.type === 'bubble' ? state.byKey.get(active.key) : undefined;
  // A dragged Step 2 chip travels as its bubble.
  const draggingKey = active?.type === 'slot' ? active.key : null;
  const slotBubble = draggingKey ? state.byKey.get(draggingKey) : undefined;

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
      incoming={overWorkspace || demoOver}
      arrivingKey={flight?.item.key ?? null}
      draggingKey={draggingKey}
      overLevel={overLevel}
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
        {slotBubble && <LiftedBubble item={slotBubble} overList={!slotOverField} />}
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
            cue('pop', state.order.length);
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

  const step = complete ? 3 : state.order.length > 0 ? 2 : 1;
  const result = suggestions.data;
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip select-none fit:h-dvh fit:overflow-hidden">
      {/* Top bar: logo, where the visitor is (Pick / Sort / Match), and the screen controls. */}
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
        {/* Three full-bleed colour blocks: Pick (yellow), Sort (white), Match (blue). Phones stack them. */}
        {/* Up to 1279px (iPad mini/Air landscape, small laptops) every column gets a minimum and a share, so Sort is never squeezed. */}
        <main className="grid flex-1 grid-cols-1 fit:min-h-0 tab-narrow:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)_minmax(0,0.9fr)] lg:grid-cols-[minmax(250px,0.9fr)_minmax(330px,1.2fr)_minmax(280px,1fr)] xl:grid-cols-[minmax(320px,420px)_minmax(0,1fr)_minmax(360px,460px)]">
          <div className="min-w-0 border-b-[3px] border-ink bg-pw-yellow px-4 py-5 sm:px-6 tab-narrow:px-4 fit:flex fit:min-h-0 fit:flex-col fit:overflow-hidden fit:border-r-[3px] fit:border-b-0 fit:pb-[max(16px,env(safe-area-inset-bottom))] short:py-4">
            {field}
          </div>
          <div className="min-w-0 border-b-[3px] border-ink bg-paper px-4 py-5 sm:px-6 tab-narrow:px-4 fit:flex fit:min-h-0 fit:flex-col fit:overflow-hidden fit:border-r-[3px] fit:border-b-0 fit:pb-[max(16px,env(safe-area-inset-bottom))] short:py-4">
            {workspace}
          </div>
          {/* Step 3 tightens itself to fit (see Suggestions); scrolling is only a last resort. The padding keeps the card's stamp shadow inside it. */}
          <aside className="min-w-0 bg-pw-blue px-4 pt-5 pb-[max(48px,env(safe-area-inset-bottom))] sm:px-6 tab-narrow:px-4 fit:min-h-0 fit:overflow-y-auto fit:overscroll-contain fit:pb-[max(20px,env(safe-area-inset-bottom))] short:pt-4">
            {results}
          </aside>
        </main>
        {overlays}
      </DndContext>

      <AnimatePresence>
        {ready && complete && result && result.recommendations.length > 0 && <ReadyScreen result={result} onClose={() => setReady(false)} />}
      </AnimatePresence>
    </div>
  );
}
