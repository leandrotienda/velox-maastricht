"use client";

import { useState } from "react";
import type { MarkerPoint, ScanListing } from "@/lib/scan-types";
import { verdictFor } from "./radar";
import { labelCls } from "./zone";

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
    <figure className="v-frame border border-rule bg-panel">
      <figcaption className="flex items-baseline justify-between gap-2 border-b border-rule px-3 py-2">
        <span className="font-mono text-sm font-bold tracking-[0.08em] uppercase text-bone">{tag}</span>
        <span className="truncate text-sm text-dim">{caption}</span>
      </figcaption>
      <div className="relative aspect-[3/2] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover" />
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
              <span
                className={`relative block h-8 w-8 border-2 bg-desk/30 transition-transform ${
                  confirmed ? "" : "border-dashed"
                } ${active ? "scale-125" : ""}`}
                style={{ borderColor: color }}
              >
                <span
                  className="absolute -left-3 -top-3 grid h-6 min-w-6 place-items-center px-1 font-mono text-sm font-bold text-desk"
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
    { k: "Brand", v: listing.breakdown.brand, max: 20 },
    { k: "Distance", v: listing.breakdown.geo, max: 15 },
    { k: "Markers", v: listing.breakdown.markers, max: 65 },
  ];

  const scoreColor =
    verdict.tone === "alarm" ? "text-alarm" : verdict.tone === "signal" ? "text-signal" : "text-dim";

  return (
    <div>
      <div className="min-w-0">
        <p className={labelCls}>
          {listing.platform} · {listing.id}
        </p>
        <h3 className="mt-1 font-display text-3xl font-extrabold uppercase leading-tight tracking-wide text-bone md:text-5xl">
          {listing.title}
        </h3>
        <p className="mt-1 text-lg text-dim">
          {listing.sellerName} · {listing.location} · {listing.distance} · {listing.price} · {listing.postedTime}
        </p>
      </div>

      <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* the comparison: your bike vs the listing, pin for pin */}
        <div className="grid gap-4 self-start md:grid-cols-2">
          <Pane
            tag="A · Owner"
            caption={`${referenceMarkers.length} markers`}
            src={referenceImage}
            alt="Owner reference photo with marker points"
            pins={refPins}
            activeN={activeN}
            onActive={setActiveN}
          />
          <Pane
            tag="B · Listing"
            caption={`${confirmedCount} of ${referenceMarkers.length} confirmed`}
            src={listing.image}
            alt={`Listing photo: ${listing.title}`}
            pins={listingPins}
            activeN={activeN}
            onActive={setActiveN}
          />
          <ol className="mt-2 border-t border-rule md:col-span-2">
            {rows.map(({ n, ref, found }) => (
              <li
                key={ref.label}
                onMouseEnter={() => setActiveN(n)}
                onMouseLeave={() => setActiveN(null)}
                className={`flex items-center gap-4 border-b border-rule px-2 py-3 text-base transition-colors ${
                  activeN === n ? "bg-panel-2" : ""
                }`}
              >
                <span
                  className={`grid h-7 min-w-7 place-items-center font-mono text-sm font-bold text-desk ${
                    found ? "bg-signal" : "bg-alarm"
                  }`}
                >
                  {n}
                </span>
                <span className={found ? "text-bone" : "text-dim"}>{ref.label}</span>
                <span className={`ml-auto font-mono text-sm tracking-[0.06em] ${found ? "text-signal" : "text-alarm"}`}>
                  {found ? "MATCH" : "MISSING"}
                </span>
              </li>
            ))}
          </ol>
        </div>

        {/* evidence rail: the number a room can read, then the proof behind it */}
        <aside className="space-y-6">
          <div className="flex items-end justify-between gap-4 border-b border-rule pb-5">
            <div className={`font-display text-9xl font-black leading-[0.75] ${scoreColor}`}>
              {listing.matchScore}
              <span className="ml-1 align-top text-4xl">%</span>
            </div>
            <div className={`pb-1 text-right font-mono text-base font-bold tracking-[0.1em] ${scoreColor}`}>
              {verdict.label}
            </div>
          </div>

          <div className="space-y-3">
            <p className={labelCls}>Score build-up</p>
            {bars.map((b) => (
              <div key={b.k}>
                <div className="flex justify-between text-[15px]">
                  <span className="text-dim">{b.k}</span>
                  <span className="font-mono text-bone">
                    {b.v}/{b.max}
                  </span>
                </div>
                <div className="mt-1 h-2 bg-rule">
                  <div className="h-full bg-bone" style={{ width: `${(b.v / b.max) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>

          {listing.matchScore >= 40 && (
            <p className="border-l-2 border-alarm pl-3 text-[15px] leading-snug text-bone/90">
              Photos can match by chance. Ask the seller for a photo of the bottom bracket: a matching frame
              number is the only proof the police will accept.
            </p>
          )}

          <button
            type="button"
            onClick={onExport}
            className="h-14 w-full bg-bone font-mono text-base font-bold tracking-[0.1em] uppercase text-desk transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bone"
          >
            Export dossier ↓
          </button>
        </aside>
      </div>
    </div>
  );
}
