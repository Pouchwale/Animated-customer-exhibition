import { useDraggable, useDroppable } from '@dnd-kit/core';
import { forwardRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDownToLine, ChevronDown, ChevronUp, X } from 'lucide-react';
import type { PriorityLevel } from '@pw/shared';
import { COLOR_CLASSES, SECTIONS, type BubbleItem } from './model';
import type { PrioritiesState } from './usePriorities';
import { DUR, SPRING, T } from '../motion';

/** Droppable id of a Step 2 section. */
export const sectionId = (level: PriorityLevel) => `level:${level}`;
export const isSectionId = (id: unknown): boolean => typeof id === 'string' && id.startsWith('level:');
export const levelFromSection = (id: unknown) => String(id).slice('level:'.length) as PriorityLevel;

/** Each section is a solid brand-colour card; the bars show how strong the section is (3, 2, 1). */
const SECTION_COPY: Record<PriorityLevel, { title: string; hint: string; tone: string; bars: number }> = {
  HIGH: { title: 'High', hint: 'Must have', tone: 'bg-pw-pink', bars: 3 },
  MEDIUM: { title: 'Medium', hint: 'Nice to have', tone: 'bg-pw-yellow', bars: 2 },
  LOW: { title: 'Low', hint: 'Matters a little', tone: 'bg-paper', bars: 1 },
};

function Bars({ n }: { n: number }) {
  return (
    <span aria-hidden className="ml-auto flex shrink-0 gap-1 self-center">
      {[1, 2, 3].map((i) => (
        <span key={i} className={['h-[9px] w-[22px] rounded-full border-2 border-ink', i <= n ? 'bg-ink' : 'bg-paper'].join(' ')} />
      ))}
    </span>
  );
}

interface Props {
  state: PrioritiesState;
  /** A bubble is being dragged over Step 2 (or the demo hand is): the sections light up. */
  incoming: boolean;
  /** Section the dragged bubble or chip is over. */
  overLevel: PriorityLevel | null;
  arrivingKey: string | null;
  /** The chip being dragged (shown as its bubble under the pointer, so the chip fades). */
  draggingKey: string | null;
}

/** Step 2: the customer drops each topic into High, Medium or Low. Topics in the same section count equally. */
export function SectionBoard({ state, incoming, overLevel, arrivingKey, draggingKey }: Props) {
  return (
    // The sections are stamped cards, so they need clear air between them (the shadow takes 4px).
    <div className="flex flex-col gap-4 lg:min-h-[420px] fit:min-h-0 fit:flex-1 short:gap-3.5">
      {SECTIONS.map((level, i) => (
        <Section
          key={level}
          level={level}
          items={state.selected.filter((b) => b.level === level)}
          demoTarget={i === 0}
          lit={incoming}
          over={overLevel === level}
          arrivingKey={arrivingKey}
          draggingKey={draggingKey}
          onMove={(key, l) => state.setLevel(key, l)}
          onRemove={(key) => state.remove(key)}
        />
      ))}
    </div>
  );
}

interface SectionProps {
  level: PriorityLevel;
  items: BubbleItem[];
  demoTarget: boolean;
  lit: boolean;
  over: boolean;
  arrivingKey: string | null;
  draggingKey: string | null;
  onMove: (key: string, level: PriorityLevel) => void;
  onRemove: (key: string) => void;
}

function Section({ level, items, demoTarget, lit, over, arrivingKey, draggingKey, onMove, onRemove }: SectionProps) {
  const { setNodeRef } = useDroppable({ id: sectionId(level), data: { type: 'section', level } });
  const copy = SECTION_COPY[level];
  const titleId = `section-${level.toLowerCase()}`;
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={titleId}
      data-section={level}
      data-demo-target={demoTarget ? '' : undefined}
      className={[
        'relative flex min-h-[124px] flex-col rounded-[20px] border-[3px] border-ink p-3 transition-[box-shadow,transform] duration-250 ease-pw sm:p-4 short:min-h-[96px] short:p-3 @max-[330px]:p-2.5',
        level === 'HIGH' ? 'flex-[1.25_0_auto]' : 'flex-[1_0_auto]',
        copy.tone,
        over ? '-translate-y-0.5 shadow-stamp-lg' : lit ? 'shadow-stamp-lg' : 'shadow-stamp',
      ].join(' ')}
    >
      <header className="mb-2.5 flex items-baseline gap-2.5 short:mb-2 @max-[330px]:mb-2">
        <span id={titleId} className="pw-display text-[26px] sm:text-[30px] short:text-[24px]">
          {copy.title}
        </span>
        <span className="text-[15px] font-extrabold @max-[330px]:hidden">{copy.hint}</span>
        <span className="sr-only">
          , {items.length} {items.length === 1 ? 'topic' : 'topics'}
        </span>
        <Bars n={copy.bars} />
      </header>
      <ul className="flex min-h-11 flex-1 flex-wrap content-start gap-2" aria-label={`${copy.title} priorities`}>
        <AnimatePresence mode="popLayout" initial={false}>
          {items.map((item) => (
            <SectionChip
              key={item.key}
              item={item}
              level={level}
              arriving={item.key === arrivingKey}
              dragging={item.key === draggingKey}
              onMove={onMove}
              onRemove={onRemove}
            />
          ))}
        </AnimatePresence>
        {items.length === 0 && (
          <li
            className="flex min-h-14 flex-1 basis-full items-center justify-center gap-2 rounded-[13px] border-2 border-dashed border-ink text-[15px] font-extrabold"
            aria-hidden
          >
            <ArrowDownToLine className="size-4" strokeWidth={2.5} />
            {over ? 'Drop it here' : 'Drop topics here'}
          </li>
        )}
      </ul>
    </section>
  );
}

interface ChipProps {
  item: BubbleItem;
  level: PriorityLevel;
  arriving: boolean;
  dragging: boolean;
  onMove: (key: string, level: PriorityLevel) => void;
  onRemove: (key: string) => void;
}

const up: Record<PriorityLevel, PriorityLevel | null> = { HIGH: null, MEDIUM: 'HIGH', LOW: 'MEDIUM' };
const down: Record<PriorityLevel, PriorityLevel | null> = { HIGH: 'MEDIUM', MEDIUM: 'LOW', LOW: null };

// forwardRef: AnimatePresence "popLayout" needs the chip element to pop it out of the section.
const SectionChip = forwardRef<HTMLLIElement, ChipProps>(function SectionChip({ item, level, arriving, dragging, onMove, onRemove }, ref) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `slot:${item.key}`, data: { type: 'slot', key: item.key } });
  const c = COLOR_CLASSES[item.color];
  const higher = up[level];
  const lower = down[level];
  return (
    <motion.li
      ref={ref}
      layout="position"
      initial={arriving ? false : { opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.7, transition: T.exit }}
      transition={{ ...SPRING.settle, opacity: { duration: DUR.fast } }}
      className="max-w-full @max-[360px]:w-full"
    >
      <motion.div
        ref={setNodeRef}
        {...listeners}
        {...attributes}
        aria-label={`${item.name}, ${level.toLowerCase()} priority. Drag to another section.`}
        initial={false}
        animate={{ opacity: arriving || dragging ? 0.25 : 1 }}
        className={[
          'flex w-full max-w-full touch-none cursor-grab items-center gap-1.5 rounded-full border-2 border-ink bg-paper py-1 pr-1 pl-1 select-none hover:-translate-y-px active:cursor-grabbing',
          'min-h-11 shadow-stamp hover:shadow-[5px_5px_0_0_#111]',
        ].join(' ')}
      >
        <motion.span
          data-rank-anchor={item.key}
          initial={arriving ? { scale: 0 } : false}
          animate={{ scale: arriving ? 0 : 1 }}
          transition={SPRING.pop}
          className={['size-[30px] shrink-0 rounded-full border-2 border-ink', c.fill].join(' ')}
          aria-hidden
        />
        <span
          className={[
            'min-w-0 flex-1 font-display leading-[1.05] font-black uppercase [overflow-wrap:anywhere]',
            'text-[15px] sm:text-base @max-[330px]:text-[13px]',
          ].join(' ')}
        >
          {item.name}
        </span>
        <span className="flex shrink-0 items-center">
          <ChipButton label={higher ? `Move ${item.name} to ${higher.toLowerCase()}` : undefined} onClick={higher ? () => onMove(item.key, higher) : undefined}>
            <ChevronUp className="size-3.5" strokeWidth={3} />
          </ChipButton>
          <ChipButton label={lower ? `Move ${item.name} to ${lower.toLowerCase()}` : undefined} onClick={lower ? () => onMove(item.key, lower) : undefined}>
            <ChevronDown className="size-3.5" strokeWidth={3} />
          </ChipButton>
          <ChipButton label={`Remove ${item.name}`} onClick={() => onRemove(item.key)} remove>
            <X className="size-3.5" strokeWidth={3} />
          </ChipButton>
        </span>
      </motion.div>
    </motion.li>
  );
});

function ChipButton({ label, onClick, remove, children }: { label?: string; onClick?: () => void; remove?: boolean; children: React.ReactNode }) {
  if (!onClick) return null;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      // A button press never starts a drag.
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className={[
        'flex size-6 items-center justify-center rounded-full text-ink-3 transition-colors pointer-coarse:size-8',
        remove ? 'hover:bg-pw-pink-tint hover:text-ink' : 'hover:bg-ink/8 hover:text-ink',
      ].join(' ')}
    >
      {children}
    </button>
  );
}
