import type { ReactNode } from "react";

/** One anchor zone of the stage grid: big numbered heading, then content. */
export function Zone({
  n,
  title,
  aside,
  children,
}: {
  n: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="bg-desk p-5 md:p-7 min-w-0">
      <header className="mb-6 flex items-baseline justify-between gap-4 border-b border-rule pb-3">
        <h2 className="font-display text-3xl font-extrabold uppercase tracking-wide text-bone md:text-4xl">
          <span className="mr-3 text-dim">{n}</span>
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

export const labelCls = "font-mono text-sm tracking-[0.08em] uppercase text-dim";
