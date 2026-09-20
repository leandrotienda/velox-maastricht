"use client";

import type { ScanListing } from "@/lib/scan-types";
import { HOTSPOTS, HOTSPOT_MAX_KM, type Hotspot } from "@/lib/hotspots";

export type ScanStatus = "idle" | "scanning" | "done" | "error";
export type RadarMode = "matches" | "hotspots";

const CX = 200;
const CY = 200;
const R_MAX = 176;

const SCALES = {
  matches: { maxKm: 30, rings: [5, 10, 20, 30], unit: "km" },
  hotspots: { maxKm: HOTSPOT_MAX_KM, rings: [0.5, 1, 2, 3], unit: "km" },
} as const;

export const CRITICAL_AT = 75;
export const POSSIBLE_AT = 40;

export function verdictFor(score: number) {
  if (score >= CRITICAL_AT) return { label: "HIGH CONFIDENCE", tone: "alarm" as const };
  if (score >= POSSIBLE_AT) return { label: "POSSIBLE", tone: "signal" as const };
  return { label: "REJECTED", tone: "dim" as const };
}

const toneColor = {
  alarm: "var(--color-alarm)",
  signal: "var(--color-signal)",
  dim: "var(--color-dim)",
};

function polar(km: number, bearingDeg: number, maxKm: number) {
  const r = (Math.min(km, maxKm) / maxKm) * R_MAX;
  const a = (bearingDeg * Math.PI) / 180;
  return { x: CX + r * Math.sin(a), y: CY - r * Math.cos(a) };
}

const topThefts = Math.max(...HOTSPOTS.map((h) => h.thefts));

interface RadarProps {
  mode?: RadarMode;
  status: ScanStatus;
  listings: ScanListing[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  hotspots?: Hotspot[];
  selectedHotspotId?: string | null;
  onSelectHotspot?: (id: string) => void;
  /** Hotspot that matches this case's theft location, drawn with a bracket. */
  caseHotspotId?: string | null;
}

export function Radar({
  mode = "matches",
  status,
  listings,
  selectedId,
  onSelect,
  hotspots = HOTSPOTS,
  selectedHotspotId = null,
  onSelectHotspot,
  caseHotspotId = null,
}: RadarProps) {
  const scale = SCALES[mode];
  const scanning = mode === "matches" && status === "scanning";
  const spinning = mode === "hotspots" || scanning || status === "idle";

  const handleKey = (fn: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
    }
  };

  return (
    <svg
      viewBox="0 0 400 400"
      className="w-full h-auto select-none"
      role="img"
      aria-label={
        mode === "matches"
          ? `Radar of marketplace listings within ${scale.maxKm} km of Maastricht`
          : "Radar of historical bike theft hotspots in Maastricht city centre"
      }
    >
      <defs>
        <linearGradient id="v-wedge" gradientUnits="userSpaceOnUse" x1="65" y1="87" x2="200" y2="24">
          <stop offset="0" stopColor="#ebe8dc" stopOpacity="0" />
          <stop offset="1" stopColor="#ebe8dc" stopOpacity="0.22" />
        </linearGradient>
        <clipPath id="v-disc">
          <circle cx={CX} cy={CY} r={R_MAX} />
        </clipPath>
      </defs>

      <circle cx={CX} cy={CY} r={R_MAX} fill="var(--color-panel)" />

      {/* rings + range labels */}
      {scale.rings.map((km) => (
        <g key={km}>
          <circle
            cx={CX}
            cy={CY}
            r={(km / scale.maxKm) * R_MAX}
            fill="none"
            stroke="var(--color-rule)"
            strokeWidth={km === scale.maxKm ? 1.5 : 1}
            strokeDasharray={km === scale.maxKm ? undefined : "2 4"}
          />
          <text
            x={CX + 3}
            y={CY - (km / scale.maxKm) * R_MAX + 13}
            fontSize="11"
            fill="var(--color-dim)"
            className="font-mono"
          >
            {km}
            {scale.unit}
          </text>
        </g>
      ))}

      {/* crosshair + cardinal ticks */}
      <g stroke="var(--color-rule)" strokeWidth="1">
        <line x1={CX - R_MAX} y1={CY} x2={CX + R_MAX} y2={CY} />
        <line x1={CX} y1={CY - R_MAX} x2={CX} y2={CY + R_MAX} />
      </g>
      <g fill="var(--color-dim)" fontSize="13" textAnchor="middle" className="font-mono">
        <text x={CX} y={15}>N</text>
        <text x={CX} y={395}>S</text>
        <text x={9} y={CY + 4}>W</text>
        <text x={391} y={CY + 4}>E</text>
      </g>

      {/* sweep */}
      {spinning && (
        <g clipPath="url(#v-disc)">
          <g className={`v-sweep ${scanning ? "" : "v-sweep-idle"}`}>
            <path d={`M${CX} ${CY} L65.2 86.9 A${R_MAX} ${R_MAX} 0 0 1 ${CX} ${CY - R_MAX} Z`} fill="url(#v-wedge)" />
            <line x1={CX} y1={CY} x2={CX} y2={CY - R_MAX} stroke="var(--color-bone)" strokeOpacity="0.7" strokeWidth="1.5" />
          </g>
        </g>
      )}

      {/* origin */}
      <g>
        <rect
          x={CX - 4}
          y={CY - 4}
          width="8"
          height="8"
          transform={`rotate(45 ${CX} ${CY})`}
          fill="var(--color-bone)"
        />
        <text x={CX + 9} y={CY + 19} fontSize="11" fill="var(--color-bone)" className="font-mono">
          {mode === "hotspots" ? "MARKT" : "MAASTRICHT"}
        </text>
      </g>

      {/* marketplace blips */}
      {mode === "matches" &&
        status === "done" &&
        listings.map((l, i) => {
          const { x, y } = polar(l.distanceKm, l.bearingDeg, scale.maxKm);
          const tone = verdictFor(l.matchScore).tone;
          const color = toneColor[tone];
          const selected = l.id === selectedId;
          return (
            <g
              key={l.id}
              role="button"
              tabIndex={0}
              aria-label={`${l.title}, ${l.matchScore}% match, ${l.distance}`}
              aria-pressed={selected}
              onClick={() => onSelect(l.id)}
              onKeyDown={handleKey(() => onSelect(l.id))}
              className="cursor-pointer outline-none [&:focus-visible_.v-focus]:opacity-100"
            >
              <circle cx={x} cy={y} r="16" fill="transparent" />
              <g className="v-blip" style={{ animationDelay: `${i * 0.28}s` }}>
                {tone === "alarm" && (
                  <circle className="v-ring" cx={x} cy={y} r="9" fill="none" stroke={color} strokeWidth="2" />
                )}
                <circle cx={x} cy={y} r="8" fill={tone === "dim" ? "none" : color} stroke={color} strokeWidth="2" />
                {selected && (
                  <rect x={x - 14} y={y - 14} width="28" height="28" fill="none" stroke="var(--color-bone)" strokeWidth="2" />
                )}
                <rect
                  className="v-focus opacity-0"
                  x={x - 13}
                  y={y - 13}
                  width="26"
                  height="26"
                  fill="none"
                  stroke="var(--color-signal)"
                  strokeDasharray="3 3"
                />
                <text
                  x={x + (x > CX + 90 ? -18 : 18)}
                  y={y + 5}
                  textAnchor={x > CX + 90 ? "end" : "start"}
                  fontSize="16"
                  fontWeight="700"
                  fill={color}
                  className="font-mono"
                >
                  {l.matchScore}
                </text>
              </g>
            </g>
          );
        })}

      {/* theft hotspots: blip size = thefts per year, red for the worst third */}
      {mode === "hotspots" &&
        hotspots.map((h, i) => {
          const { x, y } = polar(h.km, h.bearingDeg, scale.maxKm);
          const heat = h.thefts / topThefts;
          const r = 5 + heat * 11;
          const color = heat >= 0.55 ? toneColor.alarm : toneColor.signal;
          const selected = h.id === selectedHotspotId;
          const isCase = h.id === caseHotspotId;
          const flip = x > CX + 60;
          return (
            <g
              key={h.id}
              role="button"
              tabIndex={0}
              aria-label={`${h.name}, ${h.thefts} thefts per year`}
              aria-pressed={selected}
              onClick={() => onSelectHotspot?.(h.id)}
              onKeyDown={handleKey(() => onSelectHotspot?.(h.id))}
              className="cursor-pointer outline-none [&:focus-visible_.v-focus]:opacity-100"
            >
              <circle cx={x} cy={y} r={Math.max(16, r + 5)} fill="transparent" />
              <g className="v-blip" style={{ animationDelay: `${i * 0.12}s` }}>
                <circle cx={x} cy={y} r={r} fill={color} fillOpacity="0.22" stroke={color} strokeWidth="1.5" />
                <circle cx={x} cy={y} r="2" fill={color} />
                {(selected || isCase) && (
                  <rect
                    x={x - r - 4}
                    y={y - r - 4}
                    width={(r + 4) * 2}
                    height={(r + 4) * 2}
                    fill="none"
                    stroke={isCase ? "var(--color-bone)" : color}
                    strokeWidth="1.5"
                    strokeDasharray={isCase ? undefined : "3 3"}
                  />
                )}
                <rect
                  className="v-focus opacity-0"
                  x={x - r - 6}
                  y={y - r - 6}
                  width={(r + 6) * 2}
                  height={(r + 6) * 2}
                  fill="none"
                  stroke="var(--color-signal)"
                  strokeDasharray="3 3"
                />
                <text
                  x={x + (flip ? -(r + 6) : r + 6)}
                  y={y + 3}
                  textAnchor={flip ? "end" : "start"}
                  fontSize="12"
                  fontWeight="700"
                  fill={isCase ? "var(--color-bone)" : color}
                  className="font-mono"
                >
                  {h.name.split(" ")[0]} {h.thefts}
                </text>
              </g>
            </g>
          );
        })}

      <circle cx={CX} cy={CY} r={R_MAX} fill="none" stroke="var(--color-dim)" strokeWidth="1" opacity="0.6" />
    </svg>
  );
}
