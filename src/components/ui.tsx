import clsx from 'clsx';
import { AlertTriangle, ChevronLeft, ChevronRight, Eye, EyeOff, Inbox, Loader2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { errorMessage } from '../lib/format';
import { prettyDate, shiftDate, todayISO } from '../lib/dates';

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-500 text-black hover:bg-brand-400 active:bg-brand-400 disabled:bg-brand-300 disabled:text-black/60',
  secondary: 'bg-surface-2 text-gray-900 hover:bg-gray-200 active:bg-gray-200 disabled:text-gray-400',
  ghost: 'text-brand-500 hover:bg-gray-100 active:bg-gray-100 disabled:text-gray-400',
  danger: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-700 disabled:bg-red-300',
};

export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
      className={clsx('inline-flex select-none items-center justify-center gap-2 rounded-full font-semibold transition-[background-color,transform] active:scale-[0.97] disabled:cursor-not-allowed disabled:active:scale-100',
        size === 'sm' ? 'min-h-9 px-3.5 py-1.5 text-sm' : 'min-h-11 px-5 py-2.5 text-[15px] sm:min-h-10 sm:text-sm', variants[variant], className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button aria-label={label} title={label}
      className={clsx('inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800 active:bg-gray-100 disabled:opacity-40 sm:h-9 sm:w-9', className)}
      {...rest}>
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Form fields
// ---------------------------------------------------------------------------
interface FieldProps { label: string; error?: string; hint?: ReactNode; className?: string }

export function Field({ label, error, hint, className, children, id }: FieldProps & { children: ReactNode; id: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}</label>
      {children}
      {error ? <p id={`${id}-err`} className="mt-1 text-xs text-red-600">{error}</p>
        : hint ? <p className="mt-1 text-xs text-gray-500">{hint}</p> : null}
    </div>
  );
}

export function TextInput({ label, error, hint, className, ...rest }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <Field id={id} label={label} error={error} hint={hint} className={className}>
      <input id={id} className={clsx('input', error && 'border-red-300')} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} {...rest} />
    </Field>
  );
}

/** Password field with a show/hide (eye) toggle. */
export function PasswordInput({ label, error, hint, className, ...rest }: FieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <Field id={id} label={label} error={error} hint={hint} className={className}>
      <div className="relative">
        <input id={id} type={visible ? 'text' : 'password'} className={clsx('input pr-11', error && 'border-red-300')}
          aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} autoCapitalize="none" autoCorrect="off" spellCheck={false} {...rest} />
        <button type="button" onClick={() => setVisible((v) => !v)} aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible}
          title={visible ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-gray-500 hover:text-gray-800 focus-visible:text-gray-800">
          {visible ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
        </button>
      </div>
    </Field>
  );
}

export function SelectInput({ label, error, hint, className, children, ...rest }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <Field id={id} label={label} error={error} hint={hint} className={className}>
      <select id={id} className={clsx('input', error && 'border-red-300')} aria-invalid={!!error} {...rest}>{children}</select>
    </Field>
  );
}

export function TextArea({ label, error, hint, className, ...rest }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <Field id={id} label={label} error={error} hint={hint} className={className}>
      <textarea id={id} className={clsx('input min-h-[72px]', error && 'border-red-300')} aria-invalid={!!error} {...rest} />
    </Field>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <label htmlFor={id} className="text-sm font-medium text-gray-800">{label}</label>
        {description && <p className="text-xs text-gray-500">{description}</p>}
      </div>
      <button id={id} type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={clsx('relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors', checked ? 'bg-[#30d158]' : 'bg-gray-300')}>
        <span className={clsx('absolute top-0.5 h-[27px] w-[27px] rounded-full bg-white shadow-md transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layout primitives
// ---------------------------------------------------------------------------
export function Card({ className, children, title, action, subtitle }: { className?: string; children: ReactNode; title?: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <section className={clsx('card p-4 sm:p-5', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-[17px] font-semibold text-gray-900 sm:text-base">{title}</h2>}
            {subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-0.5">{eyebrow}</p>}
        <h1 className="text-[32px] font-bold leading-tight tracking-tight text-gray-900 sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}</div>}
    </div>
  );
}

export function Badge({ tone = 'gray', children, title }: { tone?: 'gray' | 'green' | 'amber' | 'red' | 'blue'; children: ReactNode; title?: string }) {
  const tones = {
    gray: 'bg-gray-100 text-gray-600', green: 'bg-brand-50 text-brand-700', amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700', blue: 'bg-sky-50 text-sky-700',
  };
  return <span title={title} className={clsx('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium', tones[tone])}>{children}</span>;
}

export const SeedBadge = () => <Badge tone="amber" title="Pre-loaded sample data – values are approximate">Sample</Badge>;

/** warnOver: colour the bar orange once the target is exceeded (for limits like calories, not for goals like steps). */
export function ProgressBar({ value, max, tone = 'brand', label, warnOver = false }: { value: number; max: number; tone?: 'brand' | 'amber' | 'sky' | 'rose' | 'violet'; label?: string; warnOver?: boolean }) {
  const pctVal = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const over = warnOver && max > 0 && value > max;
  const tones = { brand: 'bg-brand-500', amber: 'bg-amber-400', sky: 'bg-sky-400', rose: 'bg-rose-400', violet: 'bg-violet-400' };
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-label={label}
      aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={Math.round(max)}>
      <div className={clsx('h-full rounded-full transition-all', over ? 'bg-orange-400' : tones[tone])} style={{ width: `${pctVal}%` }} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// States
// ---------------------------------------------------------------------------
export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-brand-600" /> {label}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded-xl bg-gray-100', className)} />;
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl bg-surface px-6 py-10 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-600">{icon ?? <Inbox className="h-5 w-5" />}</div>
      <p className="text-sm font-medium text-gray-800">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-gray-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl bg-red-50 px-6 py-8 text-center">
      <AlertTriangle className="h-6 w-6 text-red-500" />
      <p className="text-sm text-red-800">{errorMessage(error)}</p>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/** Render loading / error / content for a React Query result. */
export function QueryState<T>({ query, children, loading }: { query: { data: T | undefined; isPending: boolean; error: unknown; refetch: () => unknown }; children: (data: T) => ReactNode; loading?: ReactNode }) {
  if (query.isPending) return <>{loading ?? <Spinner />}</>;
  if (query.error || query.data === undefined) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  return <>{children(query.data)}</>;
}

// ---------------------------------------------------------------------------
// Modal / bottom sheet
// ---------------------------------------------------------------------------
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])')?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 animate-[fade-in_.2s_ease-out] bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={clsx('relative flex max-h-[92dvh] w-full animate-[sheet-up_.28s_cubic-bezier(.2,.9,.3,1)] flex-col rounded-t-[28px] bg-surface shadow-2xl sm:animate-[fade-in_.15s_ease-out] sm:rounded-3xl',
          wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-gray-300 sm:hidden" aria-hidden />
        <div className="flex items-center justify-between px-5 pb-2 pt-3 sm:pt-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <IconButton label="Close" onClick={onClose} data-close className="bg-surface-2 text-gray-600"><X className="h-5 w-5" /></IconButton>
        </div>
        <div className={clsx('flex-1 overflow-y-auto overscroll-contain px-5 py-3', !footer && 'pb-[max(1.5rem,env(safe-area-inset-bottom))]')}>{children}</div>
        {footer && <div className="flex gap-2 border-t border-gray-100 px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 *:flex-1 sm:justify-end sm:*:flex-none">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Delete', onConfirm, onClose, loading, tone = 'danger' }: {
  open: boolean; title: string; message: ReactNode; confirmLabel?: string; onConfirm: () => void; onClose: () => void; loading?: boolean; tone?: 'danger' | 'primary';
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant={tone} loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}>
      <div className="text-sm text-gray-600">{message}</div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Date navigator
// ---------------------------------------------------------------------------
export function DateNav({ value, onChange, allowFuture = false }: { value: string; onChange: (d: string) => void; allowFuture?: boolean }) {
  const today = todayISO();
  const nextDisabled = !allowFuture && value >= today;
  return (
    <div className="flex items-center gap-1 rounded-full bg-surface p-1">
      <IconButton label="Previous day" onClick={() => onChange(shiftDate(value, -1))}><ChevronLeft className="h-4 w-4" /></IconButton>
      <label className="relative flex-1 cursor-pointer whitespace-nowrap px-2 text-center text-sm font-semibold text-gray-800">
        <span>{prettyDate(value)}</span>
        <input type="date" aria-label="Pick date" value={value} max={allowFuture ? undefined : today}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      <IconButton label="Next day" disabled={nextDisabled} onClick={() => onChange(shiftDate(value, 1))}><ChevronRight className="h-4 w-4" /></IconButton>
      {value !== today && <Button size="sm" variant="ghost" onClick={() => onChange(today)}>Today</Button>}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-[10px] bg-surface-2 p-0.5">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={clsx('shrink-0 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition-colors', value === o.value ? 'bg-gray-400 text-white shadow-sm' : 'text-gray-600 hover:text-gray-800')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
