import { Skeleton } from "./feedback";

type Variant = "dashboard" | "table" | "form" | "cards";

const Title = () => (
  <div className="flex flex-col gap-2.5">
    <Skeleton className="h-[26px] w-64" />
    <Skeleton className="h-3.5 w-80 max-w-full" />
  </div>
);

const Kpis = () => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {Array.from({ length: 4 }, (_, i) => (
      <div key={i} className="flex h-[122px] flex-col justify-between rounded-2xl bg-subtle p-4">
        <Skeleton className="h-3.5 w-28 bg-line" />
        <Skeleton className="h-7 w-16 bg-line" />
      </div>
    ))}
  </div>
);

const Panel = ({ rows = 4, className }: { rows?: number; className?: string }) => (
  <div className={`flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-surface px-5 py-[18px] ${className ?? ""}`}>
    <div className="flex flex-col gap-1.5">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-3 w-24" />
    </div>
    {Array.from({ length: rows }, (_, i) => (
      <Skeleton key={i} className="h-11 w-full rounded-[10px]" />
    ))}
  </div>
);

/** Route-level loading UI shaped like the real page (title → KPI/filters → cards or table). Shown instantly on navigation. */
export function PageSkeleton({ variant = "dashboard" }: { variant?: Variant }) {
  return (
    <div className="flex flex-col gap-5" role="status" aria-busy="true" aria-label="Loading">
      <Title />
      {variant === "dashboard" ? (
        <>
          <Kpis />
          <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
            <Panel rows={3} />
            <Panel rows={2} />
          </div>
        </>
      ) : null}
      {variant === "table" ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-9 w-64 rounded-lg" />
            <Skeleton className="h-9 w-32 rounded-lg" />
            <Skeleton className="h-9 w-32 rounded-lg" />
          </div>
          <div className="flex flex-col gap-px overflow-hidden rounded-2xl border border-line bg-surface">
            <Skeleton className="h-10 w-full rounded-none bg-subtle" />
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-none" />
            ))}
          </div>
        </>
      ) : null}
      {variant === "form" ? (
        <div className="grid gap-3 lg:grid-cols-2">
          <Panel rows={5} />
          <Panel rows={5} />
        </div>
      ) : null}
      {variant === "cards" ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Panel key={i} rows={2} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
