import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };

const buttonBase =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded px-5 text-[0.9375rem] font-medium transition-[background-color,border-color,opacity,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40';
const variants = {
  primary: 'bg-paper text-ink hover:bg-paper/85',
  secondary: 'border border-fog/50 text-paper hover:border-paper',
  quiet: 'px-3 text-fog hover:text-paper',
  danger: 'border border-wrong/60 text-wrong hover:bg-wrong/10',
};
type Variant = keyof typeof variants;

export function Button({
  variant = 'secondary',
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={cx(buttonBase, variants[variant], className)} {...rest} />;
}

export function ButtonLink({ variant = 'secondary', className, ...rest }: LinkProps & { variant?: Variant }) {
  return <Link className={cx(buttonBase, variants[variant], className)} {...rest} />;
}

/** Standard page frame for the non-immersive screens. */
export function Page({
  title,
  intro,
  children,
  wide,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={cx('mx-auto px-5 pb-28 pt-12 md:px-10 md:pb-20 md:pt-16', wide ? 'max-w-6xl' : 'max-w-3xl')}>
      <header className="mb-10 md:mb-14">
        <h1 className="font-display text-title">{title}</h1>
        {intro && <p className="mt-4 max-w-[58ch] text-lg leading-relaxed text-fog">{intro}</p>}
      </header>
      {children}
    </div>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-14 items-center justify-between gap-6 py-3">
      <div>
        <div id={id}>{label}</div>
        {hint && <div className="mt-0.5 max-w-[48ch] text-sm text-fog">{hint}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        onClick={() => onChange(!checked)}
        className="flex h-11 w-16 shrink-0 items-center justify-end"
      >
        <span
          className={cx(
            'flex h-7 w-12 items-center rounded-sm border px-1 transition-colors',
            checked ? 'justify-end border-paper bg-paper' : 'border-fog',
          )}
        >
          <motion.span
            layout
            transition={{ type: 'spring', stiffness: 600, damping: 35 }}
            className={cx('h-5 w-3 rounded-sm', checked ? 'bg-ink' : 'bg-fog')}
          />
        </span>
      </button>
    </div>
  );
}

export function Slider({
  label,
  hint,
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.05,
  format,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  format: (v: number) => string;
}) {
  const id = useId();
  return (
    <div className="py-3">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id}>{label}</label>
        <output className="data text-sm text-fog">{format(value)}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="ticks -mt-3" aria-hidden />
      {hint && <p className="mt-2 max-w-[56ch] text-sm text-fog">{hint}</p>}
    </div>
  );
}

export const fieldClass =
  'min-h-11 w-full rounded border border-fog/50 bg-ink px-3 text-base text-paper placeholder:text-fog hover:border-fog';

/** A radio group drawn as one segmented control. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap gap-px overflow-hidden rounded border bg-hairline">
        {options.map((o) => (
          <label
            key={o.value}
            className={cx(
              'relative flex min-h-11 flex-1 cursor-pointer items-center justify-center whitespace-nowrap px-4 text-[0.9375rem] transition-colors has-[:focus-visible]:z-10 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus',
              value === o.value ? 'bg-paper text-ink' : 'bg-graphite text-fog hover:text-paper',
            )}
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Modal sheet on the native dialog element: focus trap and Escape come free. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (open && !d?.open) d?.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-auto border-t bg-graphite p-0 text-paper backdrop:bg-ink/75 md:m-auto md:max-w-lg md:rounded md:border"
    >
      <div className="p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id={id} className="font-display text-heading">
            {title}
          </h2>
          <Button variant="quiet" onClick={onClose}>
            Close
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** A strip for conditions the user should act on. */
export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn'; children: ReactNode }) {
  return (
    <div
      role={tone === 'warn' ? 'alert' : 'status'}
      className={cx(
        'flex flex-wrap items-center gap-x-4 gap-y-2 rounded border px-4 py-3 text-[0.9375rem] leading-snug',
        tone === 'warn' ? 'border-wrong/60 text-wrong' : 'bg-graphite text-fog',
      )}
    >
      {children}
    </div>
  );
}

/** Transient confirmation text next to the control that caused it. */
export function Flash({ text }: { text: string | null }) {
  return (
    <span role="status" className="text-sm text-fog">
      <AnimatePresence mode="wait">
        {text && (
          <motion.span key={text} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {text}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

export const percent = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;
