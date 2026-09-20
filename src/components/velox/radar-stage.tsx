"use client";

import dynamic from "next/dynamic";
import { Component, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Radar, type RadarMode } from "./radar";
import type { Radar3DProps } from "./radar-3d";

const Radar3D = dynamic(() => import("./radar-3d"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center font-mono text-sm text-dim">
      Initialising radar<span className="v-blink">_</span>
    </div>
  ),
});

/** If the 3D scene throws (driver, GPU), swap in the flat SVG radar instead of a blank stage. */
class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

let webglSupport: boolean | null = null;
function hasWebGL() {
  if (webglSupport === null) {
    try {
      const c = document.createElement("canvas");
      webglSupport = !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
      webglSupport = false;
    }
  }
  return webglSupport;
}
const noopSubscribe = () => () => {};

export interface RadarStageProps extends Radar3DProps {
  setMode: (m: RadarMode) => void;
  onScan: () => void;
  canScan: boolean;
  ctaLabel: string;
  statusLine: string;
  statusChip: { text: string; cls: string };
}

export function RadarStage(p: RadarStageProps) {
  // "checking" on the server and first paint, then the real answer without a hydration mismatch.
  const webgl = useSyncExternalStore(
    noopSubscribe,
    () => (hasWebGL() ? "yes" : "no"),
    () => "checking"
  );

  const flat = (
    <div className="mx-auto grid h-full max-w-[640px] place-items-center p-6">
      <Radar
        mode={p.mode}
        status={p.status}
        listings={p.listings}
        selectedId={p.selectedId}
        onSelect={p.onSelect}
        selectedHotspotId={p.selectedHotspotId}
        onSelectHotspot={p.onSelectHotspot}
        caseHotspotId={p.caseHotspotId}
      />
    </div>
  );

  const { setMode, onScan, canScan, ctaLabel, statusLine, statusChip, ...sceneProps } = p;

  return (
    <div className="v-frame relative h-[74vh] min-h-[600px] overflow-hidden border border-rule bg-[radial-gradient(ellipse_at_50%_38%,#1d1c17_0%,#0e0e0b_60%,#0b0b09_100%)]">
      <div className="absolute inset-0">
        {webgl === "yes" ? <Boundary fallback={flat}>{<Radar3D {...sceneProps} />}</Boundary> : webgl === "no" ? flat : null}
      </div>

      {/* HUD: floats over the scene, but only its controls catch the pointer */}
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-4 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div role="group" aria-label="Radar mode" className="pointer-events-auto grid grid-cols-2 bg-desk/80 backdrop-blur">
            {(
              [
                { id: "matches", label: "Live matches" },
                { id: "hotspots", label: "Theft hotspots" },
              ] as const
            ).map((m, i) => {
              const on = p.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setMode(m.id)}
                  className={`h-12 border px-5 font-mono text-sm tracking-[0.08em] uppercase focus-visible:outline-2 focus-visible:outline-bone ${
                    i > 0 ? "-ml-px" : ""
                  } ${on ? "border-bone bg-bone font-bold text-desk" : "border-rule text-dim hover:text-bone"}`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
          <div className="bg-desk/80 px-4 py-2 text-right backdrop-blur">
            <p className="font-mono text-xs tracking-[0.1em] uppercase text-dim">Radar</p>
            <p className={`font-mono text-base ${statusChip.cls}`}>{statusChip.text}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <p className="max-w-xs bg-desk/70 px-3 py-2 text-sm leading-snug text-dim backdrop-blur">
            {webgl !== "yes"
              ? p.mode === "matches"
                ? "Each blip is a listing. The number is its match score."
                : "Blip size is thefts per year. Red marks the worst spots."
              : p.mode === "matches"
                ? "Tower height is the match score. Red towers are high confidence. Drag to orbit."
                : "Tower height is thefts per year. Red marks the worst spots. Drag to orbit."}
          </p>
          {p.mode === "matches" && (
            <div className="pointer-events-auto ml-auto flex w-full max-w-md flex-col gap-2">
              <p
                className={`truncate bg-desk/80 px-3 py-1.5 font-mono text-sm backdrop-blur ${
                  statusLine.startsWith("!") ? "text-alarm" : "text-dim"
                }`}
              >
                {statusLine || "> ready"}
                {p.status === "scanning" && <span className="v-blink">_</span>}
              </p>
              <Button
                onClick={onScan}
                disabled={!canScan}
                className="h-14 w-full rounded-none bg-bone font-mono text-base font-bold tracking-[0.1em] uppercase text-desk hover:bg-white"
              >
                {ctaLabel}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
