import Link from "next/link";
import clsx from "clsx";
import type { ReactNode } from "react";
import { humanize } from "@/lib/format";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-brand-800">{title}</h1>
        {description ? <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Card({
  title,
  action,
  children,
  className,
  padded = true,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section className={clsx("rounded-xl border border-line bg-white shadow-sm", className)}>
      {title || action ? (
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="text-sm font-semibold text-brand-800">{title}</h2>
          {action}
        </header>
      ) : null}
      <div className={padded ? "p-5" : undefined}>{children}</div>
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  href,
  tone = "default",
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  href?: string;
  tone?: "default" | "warn" | "danger" | "good";
  icon?: ReactNode;
}) {
  const body = (
    <div
      className={clsx(
        "h-full rounded-xl border bg-white p-4 shadow-sm transition",
        href && "hover:border-brand-300 hover:shadow",
        tone === "warn" && "border-amber-200",
        tone === "danger" && "border-red-200",
        tone === "good" && "border-brand-200",
        tone === "default" && "border-line",
      )}
    >
      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted">
        {label}
        {icon ? <span className="text-brand-500">{icon}</span> : null}
      </div>
      <div
        className={clsx(
          "mt-2 text-2xl font-bold",
          tone === "warn" ? "text-amber-700" : tone === "danger" ? "text-red-700" : "text-brand-800",
        )}
      >
        {value}
      </div>
      {hint ? <div className="mt-1 text-xs text-muted">{hint}</div> : null}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

const TONES: Record<string, string> = {
  green: "bg-brand-50 text-brand-700 ring-brand-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
  gray: "bg-stone-100 text-stone-600 ring-stone-200",
  purple: "bg-violet-50 text-violet-700 ring-violet-200",
};

const STATUS_TONE: Record<string, keyof typeof TONES> = {
  // generic
  pending: "amber",
  new: "amber",
  open: "amber",
  more_info_needed: "purple",
  under_investigation: "purple",
  draft: "gray",
  approved: "green",
  active: "green",
  accepted: "green",
  confirmed: "green",
  verified: "green",
  completed: "green",
  delivered: "green",
  fulfilled: "green",
  resolved: "green",
  synced: "green",
  live: "green",
  available: "green",
  processing: "blue",
  ready: "blue",
  shipped: "blue",
  in_transit: "blue",
  in_progress: "blue",
  matched: "blue",
  agreement_sent: "blue",
  growing: "blue",
  harvested: "blue",
  listed: "blue",
  rejected: "red",
  declined: "red",
  cancelled: "red",
  revoked: "red",
  disputed: "red",
  dismissed: "gray",
  withdrawn: "gray",
  closed: "gray",
  sold: "gray",
  contracted: "purple",
  paused: "gray",
  hidden: "gray",
  unverified: "gray",
  none: "gray",
  // roles
  farmer: "green",
  buyer: "blue",
  supplier: "purple",
  admin: "red",
  super_admin: "red",
  viewer: "gray",
};

export function Badge({ children, tone }: { children: ReactNode; tone?: keyof typeof TONES }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        TONES[tone ?? "gray"],
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string | null | undefined }) {
  const key = (status ?? "none").toLowerCase();
  return <Badge tone={STATUS_TONE[key] ?? "gray"}>{humanize(status ?? "none")}</Badge>;
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <p className="text-sm font-semibold text-brand-800">{title}</p>
      {description ? <p className="mt-1 max-w-md text-sm text-muted">{description}</p> : null}
    </div>
  );
}

export function DetailList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{item.label}</dt>
          <dd className="mt-0.5 break-words text-sm text-foreground">{item.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function buttonClass(variant: "primary" | "secondary" | "danger" | "ghost" = "secondary", size: "sm" | "md" = "md") {
  return clsx(
    "inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition disabled:cursor-not-allowed disabled:opacity-60",
    size === "sm" ? "px-2.5 py-1.5 text-xs" : "px-3.5 py-2 text-sm",
    variant === "primary" && "bg-brand-600 text-white hover:bg-brand-700",
    variant === "secondary" && "border border-line bg-white text-brand-800 hover:border-brand-300 hover:bg-brand-50",
    variant === "danger" && "bg-red-600 text-white hover:bg-red-700",
    variant === "ghost" && "text-brand-700 hover:bg-brand-50",
  );
}

export function LinkButton({
  href,
  children,
  variant = "secondary",
  size = "md",
  prefetch,
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
  prefetch?: boolean;
}) {
  return (
    <Link href={href} className={buttonClass(variant, size)} prefetch={prefetch}>
      {children}
    </Link>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("animate-pulse rounded-lg bg-stone-200/70", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-64" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-96" />
    </div>
  );
}

/** URL-driven tab strip (server rendered). */
export function Tabs({
  tabs,
  active,
}: {
  tabs: { key: string; label: string; href: string; count?: number }[];
  active: string;
}) {
  return (
    <nav className="mb-4 flex gap-1 border-b border-line" aria-label="Sections">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={clsx(
            "-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-semibold transition",
            t.key === active ? "border-brand-600 text-brand-800" : "border-transparent text-muted hover:text-brand-700",
          )}
        >
          {t.label}
          {t.count !== undefined ? (
            <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[11px] text-stone-600">{t.count}</span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
