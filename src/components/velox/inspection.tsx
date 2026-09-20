"use client";

import { useState } from "react";
import type { MarkerPoint, ScanListing } from "@/lib/scan-types";
import { verdictFor } from "./radar";

interface PaneProps {
  tag: string;
  caption: string;
  src: string;
  alt: string;
  pins: { n: number; point: MarkerPoint; confirmed: boolean }[];
  activeN: number | null;
  onActive: (n: number | null) => void;
}

function Pane({ tag, caption, src, alt, pins, activeN, onActive }: PaneProps) {
  return (
    <figure className="v-brackets bg-desk border border-rule">
      <figcaption className="flex items-center justify-between px-3 py-1.5 border-b border-rule font-mono text-[10px] tracking-[0.14em] uppercase">
        <span className="text-signal">{tag}</span>
        <span className="text-dim truncate ml-3">{caption}</span>
      </figcaption>
      <div className="relative aspect-[3/2] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-desk/10" />
        {pins.map(({ n, point, confirmed }) => {
          const active = activeN === n;
          const color = confirmed ? "var(--color-signal)" : "var(--color-alarm)";
          return (
            <button
              key={n}
              type="button"
              aria-label={`Marker ${n}: ${point.label}${confirmed ? "" : " (unconfirmed)"}`}
              onMouseEnter={() => onActive(n)}
              onMouseLeave={() => onActive(null)}
              onFocus={() => onActive(n)}
              onBlur={() => onActive(null)}
              className="absolute -translate-x-1/2 -translate-y-1/2 outline-none"
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
            >
              {active && confirmed && (
                <span
                  className="absolute inset-0 -m-2 border animate-ping"
                  style={{ borderColor: color }}
                />
              )}
              <span
                className={`relative block h-7 w-7 border-2 transition-transform ${
                  confirmed ? "" : "border-dashed"
                } ${active ? "scale-125 bg-desk/40" : ""}`}
                style={{ borderColor: color }}
              >
                <span
                  className="absolute -top-2.5 -left-2.5 h-5 min-w-5 px-1 grid place-items-center font-mono text-[10px] font-bold text-desk"
                  style={{ background: color }}
                >
                  {n}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </figure>
  );
}

interface InspectionProps {
  listing: ScanListing;
  referenceImage: string;
  referenceMarkers: MarkerPoint[];
  onExport: () => void;
}

export function Inspection({ listing, referenceImage, referenceMarkers, onExport }: InspectionProps) {
  const [activeN, setActiveN] = useState<number | null>(null);
  const verdict = verdictFor(listing.matchScore);

  // Marker numbering follows the reference photo so pin N means the same thing in both panes.
  const rows = referenceMarkers.map((ref, i) => {
    const found = listing.matchingMarkers.find((m) => m.label === ref.label);
    return { n: i + 1, ref, found };
  });
  const confirmedCount = rows.filter((r) => r.found).length;

  const refPins = rows.map((r) => ({ n: r.n, point: r.ref, confirmed: !!r.found }));
  const listingPins = rows.flatMap((r) => (r.found ? [{ n: r.n, point: r.found, confirmed: true }] : []));

  const bars = [
    { k: "BRAND", v: listing.breakdown.brand, max: 20 },
    { k: "GEO", v: listing.breakdown.geo, max: 15 },
    { k: "MARKERS", v: listing.breakdown.markers, max: 65 },
  ];

  const scoreColor =
    verdict.tone === "alarm" ? "text-alarm" : verdict.tone === "signal" ? "text-signal" : "text-dim";

  return (
    <section aria-labelledby="inspection-title" className="border border-rule bg-panel">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-rule p-4 md:p-5">
        <div className="min-w-0">
          <p className="font-mono text-[10px] tracking-[0.18em] uppercase text-dim">
            Visual inspection · {listing.id} · {listing.platform}
          </p>
          <h2
            id="inspection-title"
            className="font-display font-extrabold text-2xl md:text-3xl uppercase tracking-wide text-bone truncate"
          >
            {listing.title}
          </h2>
          <p className="font-mono text-[11px] text-dim mt-1">
            {listing.sellerName} · {listing.location} · {listing.distance} · {listing.price} · listed {listing.postedTime}
          </p>
        </div>

        <div className="text-right">
          <div className={`font-display font-black leading-none text-6xl md:text-7xl ${scoreColor}`}>
            {listing.matchScore}
            <span className="text-2xl align-top ml-0.5">%</span>
          </div>
          <div className={`font-mono text-[10px] tracking-[0.2em] ${scoreColor}`}>{verdict.label}</div>
        </div>
      </header>

      <div className="grid md:grid-cols-2 gap-4 p-4 md:p-5">
        <Pane
          tag="A · Owner reference"
          caption={`${referenceMarkers.length} markers on file`}
          src={referenceImage}
          alt="Reference photo of the stolen bike with marker points"
          pins={refPins}
          activeN={activeN}
          onActive={setActiveN}
        />
        <Pane
          tag="B · Listing photo"
          caption={`${confirmedCount}/${referenceMarkers.length} markers confirmed`}
          src={listing.image}
          alt={`Listing photo: ${listing.title}`}
          pins={listingPins}
          activeN={activeN}
          onActive={setActiveN}
        />
      </div>

      <div className="grid md:grid-cols-[1fr_260px] gap-x-8 gap-y-5 px-4 md:px-5 pb-4 md:pb-5">
        <ol className="border-t border-rule">
          {rows.map(({ n, ref, found }) => (
            <li
              key={ref.label}
              onMouseEnter={() => setActiveN(n)}
              onMouseLeave={() => setActiveN(null)}
              className={`flex items-center gap-3 border-b border-rule px-1 py-2 font-mono text-xs transition-colors ${
                activeN === n ? "bg-panel-2" : ""
              }`}
            >
              <span
                className={`grid place-items-center h-5 min-w-5 text-[10px] font-bold text-desk ${
                  found ? "bg-signal" : "bg-alarm"
                }`}
              >
                {n}
              </span>
              <span className={found ? "text-bone" : "text-dim"}>{ref.label}</span>
              <span className={`ml-auto tracking-[0.14em] text-[10px] ${found ? "text-signal" : "text-alarm"}`}>
                {found ? "CONFIRMED" : "NOT VISIBLE"}
              </span>
            </li>
          ))}
        </ol>

        <div className="space-y-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] uppercase text-dim mb-2">Score build-up</p>
            <div className="space-y-2">
              {bars.map((b) => (
                <div key={b.k} className="font-mono text-[10px]">
                  <div className="flex justify-between text-dim">
                    <span>{b.k}</span>
                    <span className="text-bone">
                      {b.v}/{b.max}
                    </span>
                  </div>
                  <div className="h-1.5 bg-rule">
                    <div className="h-full bg-signal" style={{ width: `${(b.v / b.max) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {listing.unconfirmedMarkers.length > 0 && listing.matchScore >= 40 && (
            <p className="border-l-2 border-alarm pl-3 text-xs text-bone/80 leading-snug">
              Ask the seller for a photo of the bottom bracket. A matching frame number is the only proof the
              police will accept.
            </p>
          )}

          <button
            type="button"
            onClick={onExport}
            className="w-full bg-signal text-desk font-mono text-xs font-bold tracking-[0.16em] uppercase py-3 px-4 hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal transition-colors"
          >
            Export police dossier ↓
          </button>
        </div>
      </div>
    </section>
  );
}
