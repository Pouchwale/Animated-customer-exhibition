import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { PHONE_LIST, boxSpots, moveKey, nearestSpot, phoneBoxRows, phoneSpots, type Spot } from './boxLayout';
import { PHONE, usePhone } from './phone';
import { COLOR_CLASSES, type BubbleItem } from './model';
import type { PrioritiesState } from './usePriorities';
import { SPRING } from '../motion';

export const boxItemSelector = (key: string) => `[data-box-item="${CSS.escape(key)}"]`;

/** A pill narrower than this has no room for the move buttons: pressing it opens a menu instead. */
const COMPACT = 290;

/** What the page needs to know about the box while something is dragged. */
export interface BoxHandle {
  /** The place (0-based) a topic dropped at this point (viewport px) would take. */
  placeAt: (x: number, y: number) => number;
}

interface Props {
  state: PrioritiesState;
  handle: Ref<BoxHandle>;
  /** A bubble from Step 1 is over Step 2 (or the demo hand is): the next free place lights up. */
  incoming: boolean;
  /** The topic whose bubble is still flying in: its pill is faint until it lands. */
  arrivingKey: string | null;
  /** The topic in the box that is being dragged (its pill or its bubble), and the place it would take (null: not over the box). */
  draggingKey: string | null;
  dragTo: number | null;
  /** The topic whose menu is open. */
  menuKey: string | null;
  onOpen: (key: string) => void;
}

const placeStyle = (s: Spot) => ({ left: s.x, top: s.y, width: s.w, height: s.h });
/** The coloured dot at the start of a pill, and its distance to the pill's edges. */
const dotSize = (s: Spot) => Math.round(s.w < COMPACT ? Math.min(s.h - 16, s.w < 190 ? 30 : 36) : Math.min(s.h - (s.h < 44 ? 8 : 14), 40));
const dotInset = (s: Spot) => (s.h - dotSize(s)) / 2;

/**
 * The Step 2 box: one list, most important first. Every topic the customer adds is a pill with its colour, number
 * and name; the next free place is yellow and the ones after it are faint, since the customer fills as many as they
 * like. Places come from boxLayout; pills glide to theirs when the order changes or while another one is dragged past.
 */
export function PriorityBox({ state, handle, incoming, arrivingKey, draggingKey, dragTo, menuKey, onOpen }: Props) {
  const { selected, bubbles } = state;
  const phone = usePhone();
  const total = bubbles.length;
  const count = selected.length;
  const rows = phoneBoxRows(count, total);
  // Every place is there from the start (on phones: as many as the box has rows for right now).
  const places = phone ? Math.min(rows * PHONE_LIST.columns, total) : total;

  // The inside of the box. Measured before paint whenever its rows change, so nothing is drawn in the wrong place.
  const inside = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const measure = useCallback(() => {
    const el = inside.current;
    if (el) setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
  }, []);
  useLayoutEffect(measure, [measure, rows, total, phone]);
  useEffect(() => {
    const el = inside.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const spots = useMemo(() => (phone ? phoneSpots(size.w, places) : boxSpots(size.w, size.h, places)), [phone, size, places]);
  const compact = (spots[0]?.w ?? 0) < COMPACT;

  useImperativeHandle(
    handle,
    () => ({
      placeAt: (x, y) => {
        const r = inside.current?.getBoundingClientRect();
        return r ? nearestSpot(spots, x - r.left, y - r.top, count) : 0;
      },
    }),
    [spots, count],
  );

  // A pill's own buttons can move or remove the button that has the keyboard focus: keep the focus close by.
  const move = (key: string, to: number, button: 'up' | 'down') => {
    state.move(key, to);
    requestAnimationFrame(() => {
      const pill = document.querySelector(boxItemSelector(key));
      if (!pill || pill.contains(document.activeElement)) return;
      (pill.querySelector<HTMLElement>(`[data-move="${button}"]`) ?? pill.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
    });
  };
  const remove = (key: string, index: number) => {
    const next = selected[index + 1] ?? selected[index - 1];
    state.remove(key);
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const back = next ? `${boxItemSelector(next.key)} [data-remove]` : `[data-body="${CSS.escape(key)}"] button`;
      document.querySelector<HTMLElement>(back)?.focus({ preventScroll: true });
    });
  };

  // While a topic is dragged over the box, the others already make room for it.
  const keys = selected.map((b) => b.key);
  const shown = draggingKey && dragTo !== null ? moveKey(keys, draggingKey, dragTo) : keys;
  const target = draggingKey && dragTo !== null ? spots[dragTo] : undefined;

  return (
    <div
      ref={inside}
      className="relative min-h-[560px] flex-1 rounded-[24px] border-[3px] border-ink bg-paper shadow-[6px_6px_0_0_#111] fit:min-h-0 phone:mx-2.5 phone:h-[calc(var(--box-rows)*54px+12px)] phone:min-h-0 phone:flex-none phone:rounded-[26px] phone:shadow-none"
    >
      {spots.map(
        (spot, i) =>
          i >= count && <FreePlace key={i} spot={spot} n={i + 1} look={i > count ? 'later' : incoming ? 'lit' : 'next'} compact={compact} quiet={!!draggingKey} />,
      )}
      {target && <FreePlace spot={target} n={dragTo! + 1} look="lit" compact={compact} />}

      <ol aria-label="Your priorities, most important first">
        {selected.map((item, i) => {
          const dragging = item.key === draggingKey;
          // The dragged pill itself stays put (dnd-kit measures it); the lit place shows where it would go.
          const at = dragging ? i : shown.indexOf(item.key);
          const spot = spots[at];
          if (!spot) return null;
          return (
            <Pill
              key={item.key}
              item={item}
              index={at}
              count={count}
              spot={spot}
              compact={compact}
              opacity={dragging && target ? 0 : dragging || item.key === arrivingKey ? 0.25 : 1}
              landed={item.key !== arrivingKey}
              menuOpen={item.key === menuKey}
              onOpen={onOpen}
              onMove={move}
              onRemove={remove}
            />
          );
        })}
      </ol>
      {/* Where each pill's dot belongs, never animated: what a flying bubble aims for. */}
      {selected.map((item, i) => {
        const s = spots[i];
        if (!s) return null;
        const d = dotSize(s);
        const at = { left: s.x + dotInset(s), top: s.y + dotInset(s), width: d, height: d };
        return <span key={item.key} data-rank-anchor={item.key} aria-hidden className="pointer-events-none invisible absolute" style={at} />;
      })}
    </div>
  );
}

interface FreePlaceProps {
  spot: Spot;
  n: number;
  /** The `next` one to fill (`lit` while something is over it), or one for `later`. */
  look: 'next' | 'lit' | 'later';
  compact: boolean;
  /** No pulsing (something is being dragged). */
  quiet?: boolean;
}

/** An empty place in the list. */
function FreePlace({ spot, n, look, compact, quiet = false }: FreePlaceProps) {
  const d = dotSize(spot);
  const invite = n === 1 ? (compact ? 'Drag one here' : 'Drag what matters most here') : compact ? 'Add another' : 'Add another, if you like';
  return (
    <div aria-hidden data-free-place={n} data-demo-target={look === 'later' ? undefined : ''} className="pointer-events-none absolute" style={placeStyle(spot)}>
      <div
        className={[
          'flex h-full w-full items-center gap-3 rounded-full transition-[background-color,box-shadow] duration-150 phone:gap-1.5',
          look === 'later' ? 'border-2 border-transparent bg-pw-pink-tint/30' : 'border-2 border-ink bg-pw-yellow',
          look === 'next' ? 'border-dashed' : '',
          look === 'next' && !quiet ? 'pw-invite' : '',
          look === 'lit' ? 'shadow-stamp' : '',
        ].join(' ')}
        style={{ paddingLeft: dotInset(spot) - 2 }}
      >
        <span
          className={[
            'flex shrink-0 items-center justify-center rounded-full bg-paper font-display leading-none font-black',
            look === 'later' ? 'text-ink/40' : 'border-2 border-dashed border-ink text-ink',
          ].join(' ')}
          style={{ width: d, height: d, fontSize: d * 0.56 }}
        >
          {n}
        </span>
        {look !== 'later' && (
          <span className={['min-w-0 truncate pr-3 font-extrabold', compact ? 'text-[13px]' : 'text-[15px]'].join(' ')}>
            {look === 'lit' ? 'Drop it here' : invite}
          </span>
        )}
      </div>
    </div>
  );
}

interface PillProps {
  item: BubbleItem;
  index: number;
  count: number;
  spot: Spot;
  compact: boolean;
  opacity: number;
  /** False while its bubble is still flying in: the dot waits for it. */
  landed: boolean;
  menuOpen: boolean;
  onOpen: (key: string) => void;
  onMove: (key: string, to: number, button: 'up' | 'down') => void;
  onRemove: (key: string, index: number) => void;
}

/**
 * A topic in the box. Drag it to another place or out of the box (it travels as its bubble), or use its buttons.
 * A compact pill has no move buttons: pressing it opens a menu with the same choices.
 */
function Pill({ item, index, count, spot, compact, opacity, landed, menuOpen, onOpen, onMove, onRemove }: PillProps) {
  const reduceMotion = useReducedMotion();
  // Pointer only: the buttons and the menu do everything dragging does.
  const { setNodeRef, listeners } = useDraggable({ id: `slot:${item.key}`, data: { type: 'slot', key: item.key } });
  const d = dotSize(spot);
  // A compact pill's menu arrow shows where there is room. The text size lets the longest word fit on one line
  // (next to the buttons: one of 28px, or three of up to 44px).
  const arrow = compact && spot.w >= 162;
  const longest = Math.max(4, ...item.name.trim().split(/\s+/).map((w) => w.length));
  const room = spot.w - dotInset(spot) - d - (compact ? 40 + (arrow ? 16 : 0) : 156);
  const fontSize = Math.max(compact ? 10 : 13, Math.min(compact ? spot.h * 0.28 : Math.max(15, spot.h * 0.36), compact ? 16 : 21, room / (longest * 0.63)));

  const face = (
    <>
      <motion.span
        aria-hidden
        data-dot
        initial={false}
        animate={{ scale: landed ? 1 : 0 }}
        transition={SPRING.pop}
        className={[
          'flex shrink-0 items-center justify-center rounded-full border-2 border-ink font-display leading-none font-black text-ink',
          COLOR_CLASSES[item.color].fill,
        ].join(' ')}
        style={{ width: d, height: d, fontSize: d * 0.56 }}
      >
        {index + 1}
      </motion.span>
      <span
        className={[compact ? 'line-clamp-3' : 'line-clamp-2', 'min-w-0 flex-1 py-0.5 text-left font-display leading-none font-black uppercase [overflow-wrap:anywhere]'].join(' ')}
        style={{ fontSize }}
      >
        <span className="sr-only">Number {index + 1}: </span>
        {item.name}
      </span>
    </>
  );

  return (
    <motion.li
      layout={!reduceMotion}
      layoutDependency={`${spot.x}|${spot.y}|${spot.w}|${spot.h}`}
      transition={{ layout: SPRING.settle }}
      data-box-item={item.key}
      className="absolute"
      style={{ ...placeStyle(spot), opacity }}
    >
      <div
        ref={setNodeRef}
        {...listeners}
        className={[
          'flex h-full w-full cursor-grab touch-none items-center rounded-full border-2 border-ink bg-paper pr-1.5 shadow-stamp select-none active:cursor-grabbing phone:pr-0.5',
          'transition-[transform,box-shadow] duration-150 ease-pw hover:-translate-y-px hover:shadow-[5px_5px_0_0_#111]',
          menuOpen ? 'outline-3 outline-offset-2 outline-ink' : '',
        ].join(' ')}
        style={{ paddingLeft: dotInset(spot) - 2 }}
      >
        {compact ? (
          <button
            type="button"
            onClick={() => onOpen(item.key)}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            className="flex h-full min-w-0 flex-1 cursor-grab items-center gap-[5px] rounded-full active:cursor-grabbing"
          >
            {face}
            {arrow && <ChevronDown className="-ml-0.5 size-3.5 shrink-0 text-ink-3" strokeWidth={3} aria-hidden />}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">{face}</div>
        )}
        <span className="flex h-full shrink-0 items-center">
          {!compact && index > 0 && (
            <PillButton label={`Move ${item.name} up`} move="up" onClick={() => onMove(item.key, index - 1, 'up')}>
              <ChevronUp className="size-5" strokeWidth={2.75} />
            </PillButton>
          )}
          {!compact && index < count - 1 && (
            <PillButton label={`Move ${item.name} down`} move="down" onClick={() => onMove(item.key, index + 1, 'down')}>
              <ChevronDown className="size-5" strokeWidth={2.75} />
            </PillButton>
          )}
          <PillButton label={`Take out ${item.name}`} compact={compact} onClick={() => onRemove(item.key, index)}>
            <X className={compact ? 'size-4' : 'size-5'} strokeWidth={2.75} />
          </PillButton>
        </span>
      </div>
    </motion.li>
  );
}

interface PillButtonProps {
  label: string;
  /** Which way it moves the topic. Without it, the button takes the topic out. */
  move?: 'up' | 'down';
  compact?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

/** A quiet icon button at the end of a pill, as tall as the pill allows. */
function PillButton({ label, move, compact, onClick, children }: PillButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-move={move}
      data-remove={move ? undefined : ''}
      onClick={onClick}
      // Pressing a button never starts a drag.
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className={[
        'flex h-full max-h-11 items-center justify-center rounded-full text-ink-3 transition-colors',
        compact ? 'w-7' : 'w-9 pointer-coarse:w-11',
        move ? 'hover:bg-ink/8 hover:text-ink' : 'hover:bg-pw-pink-tint hover:text-ink',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

/** Where the Step 2 block starts on the screen right now, for things drawn above it (the menu). Phones only. */
export const phonePanelTop = () => (PHONE.matches ? (document.querySelector('[data-priorities-panel]')?.getBoundingClientRect().top ?? null) : null);
