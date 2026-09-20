"use client";

import type { ScanListing } from "@/lib/scan-types";

export type ScanStatus = "idle" | "scanning" | "done" | "error";

const CX = 200;
const CY = 200;
const R_MAX = 176;
const MAX_KM = 30;
const RINGS_KM = [5, 10, 20, 30];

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

function polar(km: number, bearingDeg: number) {
  const r = (Math.min(km, MAX_KM) / MAX_KM) * R_MAX;
  const a = (bearingDeg * Math.PI) / 180;
  return { x: CX + r * Math.sin(a), y: CY - r * Math.cos(a) };
}

interface RadarProps {
  status: ScanStatus;
  listings: ScanListing[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function Radar({ status, listings, selectedId, onSelect }: RadarProps) {
  const scanning = status === "scanning";
  const spinning = scanning || status === "idle";

  return (
    <svg
      viewBox="0 0 400 400"
      className="w-full h-auto select-none"
      role="img"
      aria-label={`Radar of marketplace listings within ${MAX_KM} km of Maastricht`}
    >
      <defs>
        <linearGradient id="v-wedge" gradientUnits="userSpaceOnUse" x1="65" y1="87" x2="200" y2="24">
          <stop offset="0" stopColor="#ffd60a" stopOpacity="0" />
          <stop offset="1" stopColor="#ffd60a" stopOpacity="0.38" />
        </linearGradient>
        <clipPath id="v-disc">
          <circle cx={CX} cy={CY} r={R_MAX} />
        </clipPath>
      </defs>

      <circle cx={CX} cy={CY} r={R_MAX} fill="var(--color-panel)" />

      {/* rings + range labels */}
      {RINGS_KM.map((km) => (
        <g key={km}>
          <circle
            cx={CX}
            cy={CY}
            r={(km / MAX_KM) * R_MAX}
            fill="none"
            stroke="var(--color-rule)"
            strokeWidth={km === MAX_KM ? 1.5 : 1}
            strokeDasharray={km === MAX_KM ? undefined : "2 4"}
          />
          <text
            x={CX + 3}
            y={CY - (km / MAX_KM) * R_MAX + 10}
            fontSize="8"
            fill="var(--color-dim)"
            className="font-mono"
          >
            {km}km
          </text>
        </g>
      ))}

      {/* crosshair + cardinal ticks */}
      <g stroke="var(--color-rule)" strokeWidth="1">
        <line x1={CX - R_MAX} y1={CY} x2={CX + R_MAX} y2={CY} />
        <line x1={CX} y1={CY - R_MAX} x2={CX} y2={CY + R_MAX} />
      </g>
      <g fill="var(--color-dim)" fontSize="9" textAnchor="middle" className="font-mono">
        <text x={CX} y={14}>N</text>
        <text x={CX} y={394}>S</text>
        <text x={8} y={CY + 3}>W</text>
        <text x={392} y={CY + 3}>E</text>
      </g>

      {/* sweep */}
      {spinning && (
        <g clipPath="url(#v-disc)">
          <g className={`v-sweep ${scanning ? "" : "v-sweep-idle"}`}>
            <path d={`M${CX} ${CY} L65.2 86.9 A${R_MAX} ${R_MAX} 0 0 1 ${CX} ${CY - R_MAX} Z`} fill="url(#v-wedge)" />
            <line x1={CX} y1={CY} x2={CX} y2={CY - R_MAX} stroke="var(--color-signal)" strokeWidth="1.5" />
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
        <text x={CX + 9} y={CY + 16} fontSize="8" fill="var(--color-bone)" className="font-mono">
          MAASTRICHT
        </text>
      </g>

      {/* blips */}
      {status === "done" &&
        listings.map((l, i) => {
          const { x, y } = polar(l.distanceKm, l.bearingDeg);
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
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(l.id);
                }
              }}
              className="cursor-pointer outline-none [&:focus-visible_.v-focus]:opacity-100"
            >
              <circle cx={x} cy={y} r="16" fill="transparent" />
              <g className="v-blip" style={{ animationDelay: `${i * 0.28}s` }}>
                {tone === "alarm" && (
                  <circle className="v-ring" cx={x} cy={y} r="6" fill="none" stroke={color} strokeWidth="1.5" />
                )}
                <circle cx={x} cy={y} r="5" fill={tone === "dim" ? "none" : color} stroke={color} strokeWidth="1.5" />
                {selected && (
                  <rect
                    x={x - 11}
                    y={y - 11}
                    width="22"
                    height="22"
                    fill="none"
                    stroke="var(--color-bone)"
                    strokeWidth="1.5"
                  />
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
                  x={x + (x > CX + 90 ? -12 : 12)}
                  y={y + 3}
                  textAnchor={x > CX + 90 ? "end" : "start"}
                  fontSize="10"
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

      <circle cx={CX} cy={CY} r={R_MAX} fill="none" stroke="var(--color-dim)" strokeWidth="1" opacity="0.6" />
    </svg>
  );
}
