"use client";

import { HOTSPOTS, TOP3_SHARE, TOTAL_THEFTS, rankOf, type Hotspot } from "@/lib/hotspots";
import { labelCls } from "./zone";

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
    { k: "Thefts per year", v: TOTAL_THEFTS.toLocaleString("en"), tone: "text-bone" },
    { k: "In the top 3 spots", v: `${TOP3_SHARE}%`, tone: "text-bone" },
    { k: "Ever recovered", v: `${avgRecovery}%`, tone: "text-alarm" },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 border border-rule">
        {stats.map((s, i) => (
          <div key={s.k} className={`p-4 ${i > 0 ? "border-l border-rule" : ""}`}>
            <p className={`font-display text-6xl font-black leading-none md:text-7xl ${s.tone}`}>{s.v}</p>
            <p className="mt-2 text-sm leading-tight text-dim">{s.k}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      {caseHotspot && (
        <div className="v-frame v-frame-alarm self-start border border-rule bg-panel p-5">
          <p className="font-mono text-sm tracking-[0.1em] uppercase text-alarm">Your case</p>
          <p className="mt-2 text-xl leading-snug text-bone">
            Stolen at <strong>{caseHotspot.name}</strong>, hotspot #{rankOf(caseHotspot.id)} of {HOTSPOTS.length}.
            Only <strong className="text-alarm">{caseHotspot.recoveryPct}%</strong> of bikes taken here are ever
            recovered.
          </p>
          <button
            type="button"
            onClick={onSweep}
            className="mt-4 h-14 w-full bg-bone font-mono text-base font-bold tracking-[0.08em] uppercase text-desk transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bone"
          >
            Sweep marketplaces for this bike →
          </button>
        </div>
      )}

      <div>
        <p className={`${labelCls} mb-2`}>Ranked by thefts per year</p>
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
                  className={`grid w-full grid-cols-[2.5rem_1fr_auto] items-center gap-4 border-l-2 px-3 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-bone ${
                    on ? "border-bone bg-panel-2" : "border-transparent hover:bg-panel"
                  }`}
                >
                  <span className="font-mono text-base text-dim">#{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-lg text-bone">
                      {h.name}
                      {isCase && <span className="ml-3 font-mono text-sm tracking-[0.06em] uppercase text-alarm">your case</span>}
                    </span>
                    <span className="block truncate text-sm text-dim">Peak {h.peak}</span>
                  </span>
                  <span className="text-right">
                    <span className="block font-display text-3xl font-black leading-none text-bone">{h.thefts}</span>
                    <span className="block text-sm text-dim">{h.recoveryPct}% recovered</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-xs text-dim">Illustrative demo data, not police statistics.</p>
      </div>
      </div>
    </div>
  );
}
