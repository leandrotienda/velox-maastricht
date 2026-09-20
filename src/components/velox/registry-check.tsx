"use client";

import { Input } from "@/components/ui/input";
import { DEMO_FRAME_NUMBER, type RegistryResult } from "@/lib/mock-intake";
import { labelCls } from "./zone";

interface RegistryCheckProps {
  frameNumber: string;
  onFrameChange: (v: string) => void;
  checking: boolean;
  result: RegistryResult | null;
  onCheck: () => void;
}

export function RegistryCheck({ frameNumber, onFrameChange, checking, result, onCheck }: RegistryCheckProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <label htmlFor="frame-number" className={labelCls}>
          Frame number
        </label>
        <button
          type="button"
          onClick={() => onFrameChange(DEMO_FRAME_NUMBER)}
          className="text-sm text-dim underline underline-offset-4 hover:text-bone focus-visible:outline-2 focus-visible:outline-bone"
        >
          use demo number
        </button>
      </div>

      <div className="grid grid-cols-[1fr_auto] gap-3">
        <Input
          id="frame-number"
          value={frameNumber}
          onChange={(e) => onFrameChange(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === "Enter" && frameNumber.trim() && !checking && onCheck()}
          placeholder={DEMO_FRAME_NUMBER}
          spellCheck={false}
          className="h-12 rounded-none border-rule bg-panel font-mono text-base tracking-[0.08em] text-bone focus-visible:border-bone focus-visible:ring-bone/20"
        />
        <button
          type="button"
          onClick={onCheck}
          disabled={!frameNumber.trim() || checking}
          className="h-12 border border-bone px-5 font-mono text-sm font-bold tracking-[0.08em] uppercase text-bone hover:bg-bone hover:text-desk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bone disabled:pointer-events-none disabled:opacity-40"
        >
          Check
        </button>
      </div>

      {checking && (
        <p className="text-[15px] text-bone" role="status">
          Querying national register<span className="v-blink">_</span>
        </p>
      )}

      {result?.status === "verified" && !checking && (
        <div role="status" aria-label="Verified stolen" className="-rotate-1 border-2 border-alarm p-1 text-alarm">
          <div className="border border-alarm px-4 py-3">
            <p className="font-mono text-xs tracking-[0.16em] uppercase">National register lookup</p>
            <p className="my-1 font-display text-5xl font-black uppercase leading-none tracking-wide">
              Verified stolen
            </p>
            <p className="text-[15px] leading-relaxed text-bone">
              Frame {frameNumber}
              <br />
              Ref {result.ref}
              <br />
              Reported {result.reportedAt}, {result.office}
            </p>
            <p className="mt-2 border-t border-alarm/50 pt-2 font-mono text-xs tracking-[0.12em] uppercase">
              Simulated lookup, demo data
            </p>
          </div>
        </div>
      )}

      {result?.status === "no_record" && !checking && (
        <div role="status" className="border border-dashed border-dim p-4 text-[15px] text-dim">
          <p className="font-mono text-sm tracking-[0.08em] uppercase text-bone">No record found</p>
          <p className="mt-1">Frame {frameNumber} is not in the register. Simulated lookup, demo data.</p>
        </div>
      )}
    </div>
  );
}
