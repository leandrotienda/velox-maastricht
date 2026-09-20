"use client";

import {
  HOTSPOTS,
  TOP3_SHARE,
  TOTAL_THEFTS,
  rankOf,
  type Hotspot,
} from "@/lib/hotspots";

const avgRecovery = Math.round(
  HOTSPOTS.reduce((n, h) => n + h.thefts * h.recoveryPct, 0) / TOTAL_THEFTS
);

interface HotspotPanelProps {
  selectedId: string | null;
  onSelect: (id: string) => void;
  caseHotspot: Hotspot | null;
  onSweep: () => void;
}

export function HotspotPanel({ selectedId, onSelect, caseHotspot, onSweep }: HotspotPanelProps) {
  const ranked = [...HOTSPOTS].sort((a, b) => b.thefts - a.thefts);
  const focus = HOTSPOTS.find((h) => h.id === (selectedId ?? caseHotspot?.id));

  const stats = [
    { k: "Thefts / yr", v: TOTAL_THEFTS.toLocaleString("en") },
    { k: "Top 3 spots", v: `${TOP3_SHARE}%` },
    { k: "Recovered", v: `${avgRecovery}%` },
  ];

  return (
    <section aria-label="Theft hotspots" className="space-y-4 min-w-0">
      <div className="grid grid-cols-3 border border-rule">
        {stats.map((s, i) => (
          <div key={s.k} className={`p-3 ${i > 0 ? "border-l border-rule" : ""}`}>
            <p className="font-display font-black text-4xl leading-none text-bone">{s.v}</p>
            <p className="mt-1 font-mono text-[10px] tracking-[0.16em] uppercase text-dim">{s.k}</p>
          </div>
        ))}
      </div>

      {caseHotspot && (
        <div className="v-brackets v-brackets-alarm border border-rule bg-panel p-3">
          <p className="font-mono text-[10px] tracking-[0.18em] uppercase text-alarm">Your case</p>
          <p className="mt-1 text-sm text-bone">
            Stolen at <strong>{caseHotspot.name}</strong>, hotspot #{rankOf(caseHotspot.id)} of {HOTSPOTS.length}.{" "}
            Only {caseHotspot.recoveryPct}% of bikes taken here are ever recovered.
          </p>
          <button
            type="button"
            onClick={onSweep}
            className="mt-3 w-full bg-signal px-4 py-2.5 font-mono text-[11px] font-bold tracking-[0.18em] uppercase text-desk hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal transition-colors"
          >
            Sweep marketplaces for this bike →
          </button>
        </div>
      )}

      <div>
        <p className="font-mono text-[10px] tracking-[0.16em] uppercase text-dim mb-1.5">
          Hotspots · ranked by thefts per year
        </p>
        <ol className="border-t border-rule">
          {ranked.map((h, i) => {
            const on = h.id === focus?.id;
            const isCase = h.id === caseHotspot?.id;
            return (
              <li key={h.id} className="border-b border-rule">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onSelect(h.id)}
                  className={`grid w-full grid-cols-[2rem_1fr_auto] items-center gap-3 border-l-2 px-2 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-signal ${
                    on ? "border-signal bg-panel-2" : "border-transparent hover:bg-panel"
                  }`}
                >
                  <span className="font-mono text-[10px] text-dim">#{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm">
                      {h.name}
                      {isCase && (
                        <span className="ml-2 font-mono text-[9px] tracking-[0.14em] text-alarm uppercase">
                          your case
                        </span>
                      )}
                    </span>
                    <span className="block truncate font-mono text-[10px] text-dim">Peak {h.peak}</span>
                  </span>
                  <span className="text-right">
                    <span className="block font-display text-2xl font-black leading-none text-bone">
                      {h.thefts}
                    </span>
                    <span className="block font-mono text-[9px] text-dim">{h.recoveryPct}% rec.</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-2 font-mono text-[9px] tracking-[0.14em] uppercase text-dim">
          Illustrative demo data · not police statistics
        </p>
      </div>
    </section>
  );
}
