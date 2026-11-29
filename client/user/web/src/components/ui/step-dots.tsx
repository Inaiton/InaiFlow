import { Check } from "lucide-react";
import { Fragment } from "react";
import { cn } from "@/lib/utils";

/**
 * `1 ── 2 ── 3` progress: done = green ring + tick (pops in), current = primary with a soft halo,
 * upcoming = grey. Connectors fill green left-to-right as steps complete.
 */
export function StepDots({ steps, current, onSelect }: { steps: string[]; current: number; onSelect?: (i: number) => void }) {
  return (
    <ol aria-label="Progress" className="m-0 flex flex-none list-none items-center p-0">
      {steps.map((title, i) => {
        const done = i < current;
        const active = i === current;
        const dot = (
          <span
            className={cn(
              "tabular relative grid size-8 place-items-center rounded-full border-2 bg-surface text-[13px] font-semibold transition-all duration-300",
              done && "border-success bg-success-tint text-success-text",
              active && "border-primary text-primary-text ring-4 ring-primary/15",
              !done && !active && "border-line-strong text-fg-muted",
            )}
          >
            {done ? <Check key="done" className="size-4 animate-pop" strokeWidth={3} aria-hidden /> : <span key="num">{i + 1}</span>}
          </span>
        );
        return (
          <Fragment key={title}>
            {i > 0 ? (
              <li aria-hidden className="relative h-0.5 w-4 overflow-hidden rounded-full bg-line-strong sm:w-9">
                <span className={cn("absolute inset-y-0 left-0 bg-success transition-[width] duration-500 ease-out", i <= current ? "w-full" : "w-0")} />
              </li>
            ) : null}
            <li aria-current={active ? "step" : undefined} title={title}>
              {done && onSelect ? (
                <button type="button" aria-label={`Back to step ${i + 1}: ${title}`} onClick={() => onSelect(i)} className="rounded-full transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                  {dot}
                </button>
              ) : (
                <span aria-label={`Step ${i + 1}: ${title}${done ? " (done)" : active ? " (current)" : ""}`}>{dot}</span>
              )}
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
