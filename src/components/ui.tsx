import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "launch";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: LucideIcon;
}

const VARIANTS: Record<Variant, string> = {
  primary:
    "border-[rgba(125,180,255,0.55)] bg-[linear-gradient(180deg,#2f74f0,#1d4ed8)] text-white shadow-[0_6px_22px_rgba(37,99,235,0.45)]",
  launch:
    "border-[rgba(125,211,252,0.55)] bg-[linear-gradient(180deg,#0ea5e9,#0284c7)] text-white shadow-[0_6px_22px_rgba(14,165,233,0.4)]",
  secondary: "border-line-strong bg-elevated text-text hover:bg-hover",
  ghost: "border-transparent bg-transparent text-muted hover:bg-white/5 hover:text-text",
  danger: "border-[rgba(248,113,113,0.4)] bg-[rgba(248,113,113,0.12)] text-danger hover:bg-[rgba(248,113,113,0.2)]",
};

export function Button({ variant = "secondary", icon: Icon, children, className = "", type = "button", ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3.5 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {Icon && <Icon size={15} strokeWidth={2} aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Badge({ children, tone = "blue" }: { children: ReactNode; tone?: "blue" | "amber" | "green" | "gray" }) {
  const tones: Record<string, string> = {
    blue: "border-[rgba(125,180,255,0.4)] bg-[rgba(37,99,235,0.22)] text-cloud-soft",
    amber: "border-[rgba(251,191,36,0.45)] bg-[rgba(251,191,36,0.14)] text-warning",
    green: "border-[rgba(52,211,153,0.45)] bg-[rgba(52,211,153,0.14)] text-success",
    gray: "border-line bg-white/5 text-muted",
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 flex-none rounded-full border transition-colors ${
        checked ? "border-[rgba(125,180,255,0.6)] bg-cloud" : "border-line-strong bg-surface"
      }`}
    >
      <span
        className={`absolute top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow transition-all ${
          checked ? "left-[22px]" : "left-0.5"
        }`}
      />
    </button>
  );
}

export function ProgressBar({
  value,
  total,
  indeterminate,
}: {
  value: number;
  total: number | null;
  indeterminate?: boolean;
}) {
  const percent =
    !indeterminate && total && total > 0 ? Math.max(0, Math.min(100, (value / total) * 100)) : null;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-[rgba(8,25,56,0.9)]">
      <div
        className={`h-full rounded-full bg-[linear-gradient(90deg,#2563eb,#38bdf8)] transition-[width] duration-200 ${
          percent == null ? "skeleton w-1/2" : ""
        }`}
        style={percent == null ? undefined : { width: `${percent}%` }}
      />
    </div>
  );
}

export function SectionTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-lg font-extrabold tracking-tight text-white">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="glass grid place-items-center rounded-card px-6 py-12 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-xl border border-line bg-elevated text-cloud-soft">
        <Icon size={22} strokeWidth={1.8} aria-hidden="true" />
      </div>
      <div className="text-base font-bold text-white">{title}</div>
      <p className="mt-1 max-w-md text-[13px] text-muted">{text}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
