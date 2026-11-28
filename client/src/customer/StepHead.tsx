import { Check } from 'lucide-react';

/**
 * The heading of each colour block (a big step number, the title and one line of help),
 * and the Pick / Sort / Match stepper in the top bar.
 */
export function StepHead({
  n,
  id,
  title,
  sub,
  onBlue = false,
  action,
}: {
  n: number;
  /** The heading's id (the section is labelled by it). */
  id: string;
  title: string;
  sub: string;
  /** Step 3 sits on the blue block: white title, yellow number. */
  onBlue?: boolean;
  /** Something on the right, e.g. "Clear all". */
  action?: React.ReactNode;
}) {
  return (
    <header className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 short:mb-3">
      <span
        aria-hidden
        className={[
          'pw-display flex size-11 shrink-0 items-center justify-center rounded-full text-2xl sm:size-[52px] sm:text-[30px] short:size-11 short:text-2xl tab-narrow:size-10 tab-narrow:text-xl',
          onBlue ? 'border-2 border-ink bg-pw-yellow text-ink' : 'bg-ink text-paper',
        ].join(' ')}
      >
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <h2 id={id} className={['pw-display text-[30px] sm:text-[36px] short:text-[30px] tab-narrow:text-[24px]', onBlue ? 'text-paper' : 'text-ink'].join(' ')}>
          {title}
        </h2>
        <p className="mt-0.5 text-sm font-bold text-ink">{sub}</p>
      </div>
      {/* In a narrow column (iPad mini portrait) the action drops to its own line instead of squeezing the title. */}
      {action && <div className="flex shrink-0 justify-end self-start @max-[320px]:order-last @max-[320px]:basis-full">{action}</div>}
    </header>
  );
}

const STEPS = ['Pick', 'Sort', 'Match'] as const;

/** Where the visitor is: 1 = nothing picked yet, 2 = sorting, 3 = every topic sorted. */
export function Stepper({ step }: { step: 1 | 2 | 3 }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Progress">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < step;
        const now = n === step;
        return (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden className="h-[3px] w-6 rounded-full bg-ink lg:w-9" />}
            <span
              className={[
                'flex size-[34px] items-center justify-center rounded-full border-2 border-ink font-display text-lg font-black transition-colors duration-250',
                done ? 'bg-ink text-paper' : now ? 'bg-pw-pink text-ink shadow-stamp-sm' : 'bg-paper text-ink',
              ].join(' ')}
              aria-hidden
            >
              {done ? <Check className="size-4" strokeWidth={3.5} /> : n}
            </span>
            <span className="pw-display text-lg">
              {label}
              <span className="sr-only">{done ? ', done' : now ? ', current step' : ''}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
