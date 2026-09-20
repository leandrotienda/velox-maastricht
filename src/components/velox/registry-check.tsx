"use client";

import { Input } from "@/components/ui/input";
import { DEMO_FRAME_NUMBER, type RegistryResult } from "@/lib/mock-intake";

interface RegistryCheckProps {
  frameNumber: string;
  onFrameChange: (v: string) => void;
  checking: boolean;
  result: RegistryResult | null;
  onCheck: () => void;
}

export function RegistryCheck({ frameNumber, onFrameChange, checking, result, onCheck }: RegistryCheckProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <label htmlFor="frame-number" className="font-mono text-[10px] tracking-[0.16em] uppercase text-dim">
          Frame number · register check
        </label>
        <button
          type="button"
          onClick={() => onFrameChange(DEMO_FRAME_NUMBER)}
          className="font-mono text-[9px] tracking-[0.14em] uppercase text-dim underline-offset-2 hover:text-signal hover:underline focus-visible:outline-2 focus-visible:outline-signal"
        >
          use demo no.
        </button>
      </div>

      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Input
          id="frame-number"
          value={frameNumber}
          onChange={(e) => onFrameChange(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === "Enter" && frameNumber.trim() && !checking && onCheck()}
          placeholder={DEMO_FRAME_NUMBER}
          spellCheck={false}
          className="rounded-none bg-desk border-rule text-bone font-mono text-xs h-9 tracking-[0.1em] focus-visible:border-signal focus-visible:ring-signal/30"
        />
        <button
          type="button"
          onClick={onCheck}
          disabled={!frameNumber.trim() || checking}
          className="h-9 border border-signal px-3 font-mono text-[10px] font-bold tracking-[0.16em] uppercase text-signal hover:bg-signal hover:text-desk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal disabled:opacity-40 disabled:pointer-events-none"
        >
          Check
        </button>
      </div>

      {checking && (
        <p className="font-mono text-[11px] text-signal" role="status">
          Querying national register<span className="v-blink">_</span>
        </p>
      )}

      {result?.status === "verified" && !checking && (
        <div
          role="status"
          className="border-2 border-alarm p-1 -rotate-1 text-alarm"
          aria-label="Verified stolen"
        >
          <div className="border border-alarm px-3 py-2">
            <p className="font-mono text-[9px] tracking-[0.2em] uppercase">National register · lookup result</p>
            <p className="font-display font-black uppercase text-3xl leading-none tracking-wide my-1">
              Verified stolen
            </p>
            <p className="font-mono text-[10px] text-bone leading-relaxed">
              Frame {frameNumber}
              <br />
              Ref {result.ref}
              <br />
              Reported {result.reportedAt} · {result.office}
            </p>
            <p className="mt-2 border-t border-alarm/50 pt-1 font-mono text-[9px] tracking-[0.16em] uppercase">
              Simulated lookup · demo data
            </p>
          </div>
        </div>
      )}

      {result?.status === "no_record" && !checking && (
        <div role="status" className="border border-dashed border-dim p-3 font-mono text-[11px] text-dim">
          <p className="tracking-[0.16em] uppercase text-bone">No record found</p>
          <p>Frame {frameNumber} is not in the register. Simulated lookup · demo data.</p>
        </div>
      )}
    </div>
  );
}
