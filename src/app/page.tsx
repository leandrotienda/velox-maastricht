"use client";

import React, { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Radar, verdictFor, type RadarMode, type ScanStatus } from "@/components/velox/radar";
import { Intake } from "@/components/velox/intake";
import { RegistryCheck } from "@/components/velox/registry-check";
import { HotspotPanel } from "@/components/velox/hotspot-panel";
import { Inspection } from "@/components/velox/inspection";
import { DEMO_CASE, REFERENCE_IMAGE } from "@/lib/case";
import { hotspotForLocation } from "@/lib/hotspots";
import { checkRegistry, type IntakeExtraction, type RegistryResult } from "@/lib/mock-intake";
import type {
  AnalyzeResponse,
  MarkerPoint,
  ScanError,
  ScanListing,
  ScanQuery,
  ScanResponse,
} from "@/lib/scan-types";
import jsPDF from "jspdf";

const MIN_SWEEP_MS = 2600; // let the radar complete a couple of visible sweeps

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const statusChip: Record<ScanStatus, { text: string; cls: string }> = {
  idle: { text: "STANDBY", cls: "text-dim" },
  scanning: { text: "SWEEPING", cls: "text-signal v-blink" },
  done: { text: "CONTACTS LOGGED", cls: "text-signal" },
  error: { text: "FAULT", cls: "text-alarm" },
};

export default function VeloxDashboard() {
  const [status, setStatus] = useState<ScanStatus>("idle");
  const [results, setResults] = useState<ScanListing[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>(["> RADAR ARMED. AWAITING OPERATOR."]);
  const [bikeBrand, setBikeBrand] = useState("");
  const [refImage, setRefImage] = useState(REFERENCE_IMAGE);
  const [refFile, setRefFile] = useState<File | null>(null);
  const [markers, setMarkers] = useState<MarkerPoint[]>([]); // filled by /api/analyze-image
  const [theftLocation, setTheftLocation] = useState(DEMO_CASE.theftLocation);
  const [theftDate, setTheftDate] = useState(DEMO_CASE.theftDate);
  const [enabled, setEnabled] = useState<Set<string>>(new Set());
  const runId = useRef(0);

  // multimodal intake, registry check and radar mode (all simulated services)
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [hasProof, setHasProof] = useState(false);
  const [frameNumber, setFrameNumber] = useState("");
  const [registry, setRegistry] = useState<RegistryResult | null>(null);
  const [registryChecking, setRegistryChecking] = useState(false);
  const [mapMode, setMapMode] = useState<RadarMode>("matches");
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null);

  const activeMarkers = useMemo(
    () => markers.filter((m) => enabled.has(m.label)),
    [markers, enabled]
  );
  const analyzed = markers.length > 0;
  const caseHotspot = useMemo(() => hotspotForLocation(theftLocation) ?? null, [theftLocation]);
  const registryVerified = registry?.status === "verified";
  const evidenceLevel = [analyzed, hasProof, registryVerified].filter(Boolean).length;
  const selected = results.find((r) => r.id === selectedId) ?? null;

  const toggleMarker = (label: string) =>
    setEnabled((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });

  const handlePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (refImage.startsWith("blob:")) URL.revokeObjectURL(refImage);
    setRefFile(file);
    setPhotoName(file.name);
    setRefImage(URL.createObjectURL(file));
    setMarkers([]);
    setEnabled(new Set());
    setBikeBrand("");
    setResults([]);
    setSelectedId(null);
    setStatus("idle");
    setLog([`> PHOTO LOADED: ${file.name}. RUN SCAN TO ANALYZE.`]);
    e.target.value = "";
  };

  /** One Claude vision call: uploaded file, or the demo photo by URL. */
  const analyzePhoto = async (): Promise<AnalyzeResponse> => {
    const res = refFile
      ? await fetch("/api/analyze-image", {
          method: "POST",
          body: (() => {
            const fd = new FormData();
            fd.append("image", refFile);
            return fd;
          })(),
        })
      : await fetch("/api/analyze-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageUrl: refImage }),
        });
    const data: AnalyzeResponse | ScanError = await res.json();
    if (!res.ok || !("markers" in data)) {
      throw new Error("error" in data ? data.error : `HTTP ${res.status}`);
    }
    return data;
  };

  const handleExtracted = (x: IntakeExtraction) => {
    if (x.brand && !analyzed) setBikeBrand(x.brand);
    if (x.location) setTheftLocation(x.location);
    if (x.date) setTheftDate(x.date);
    if (x.frameNumber) {
      setFrameNumber(x.frameNumber);
      setRegistry(null);
    }
    if (x.source === "receipt") setHasProof(true);
  };

  const runRegistryCheck = async () => {
    setRegistryChecking(true);
    setRegistry(null);
    setRegistry(await checkRegistry(frameNumber));
    setRegistryChecking(false);
  };

  const pushLog = (line: string) => setLog((prev) => [...prev, line].slice(-7));

  const handleTriggerScan = async () => {
    if (status === "scanning") return;
    const id = ++runId.current;

    setStatus("scanning");
    setResults([]);
    setSelectedId(null);
    setLog([]);

    let brand = bikeBrand;
    let labels = activeMarkers.map((m) => m.label);
    if (!analyzed) {
      pushLog("> POST /api/analyze-image (CLAUDE VISION) ...");
      try {
        const a = await analyzePhoto();
        if (id !== runId.current) return;
        brand = a.brand === "Unknown" ? [a.color, a.bikeType].filter(Boolean).join(" ") : `${a.brand} ${a.model !== "Unknown" ? a.model : ""}`.trim();
        labels = a.markers.map((m) => m.label);
        setBikeBrand(brand);
        setMarkers(a.markers);
        setEnabled(new Set(labels));
        pushLog(`> ${a.meta.model}: "${brand}", ${labels.length} MARKERS, ${a.meta.ms}ms`);
      } catch (err) {
        if (id !== runId.current) return;
        pushLog(`! ANALYSIS FAILED: ${err instanceof Error ? err.message : "unknown error"}`);
        setStatus("error");
        return;
      }
    }

    const query: ScanQuery = { brand, location: theftLocation, uniqueMarkers: labels };
    pushLog(`> QUERY LOCKED: "${brand}" + ${labels.length} MARKERS`);
    pushLog("> POST /api/scan ...");

    const started = performance.now();
    const request = (async () => {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(query),
      });
      const data: ScanResponse | ScanError = await res.json();
      if (!res.ok || !("results" in data)) {
        throw new Error("error" in data ? data.error : `HTTP ${res.status}`);
      }
      if (id === runId.current) {
        pushLog(`> ${res.status} OK, ${data.results.length} LISTINGS IN ${Math.round(performance.now() - started)}ms`);
      }
      return data;
    })();

    try {
      const [data] = await Promise.all([request, sleep(MIN_SWEEP_MS)]);
      if (id !== runId.current) return;
      const platforms = [...new Set(data.results.map((r) => r.platform))].join(" / ");
      pushLog(`> FEEDS: ${platforms}`);
      pushLog(`> TOP CONTACT: ${data.results[0]?.matchScore ?? 0}% (${data.results[0]?.id ?? "none"})`);
      setResults(data.results);
      setSelectedId(data.results[0]?.id ?? null);
      setStatus("done");
    } catch (err) {
      if (id !== runId.current) return;
      pushLog(`! SCAN FAILED: ${err instanceof Error ? err.message : "unknown error"}`);
      setStatus("error");
    }
  };

  const generatePoliceReport = (listing: ScanListing) => {
    const doc = new jsPDF();

    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.setTextColor(20, 30, 60);
    doc.text("VELOX MAASTRICHT // POLICE EVIDENCE DOSSIER", 15, 20);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100);
    doc.text(`Report Generated: ${new Date().toLocaleString()} | Case Ref: VLX-${Date.now().toString().slice(-6)}`, 15, 27);
    doc.line(15, 30, 195, 30);

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(20);
    doc.text("1. Incident & Stolen Property Details", 15, 42);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`Item: ${bikeBrand}`, 15, 50);
    doc.text(`Theft Location: ${theftLocation}`, 15, 57);
    doc.text(`Incident Date: ${theftDate}`, 15, 64);
    doc.text("Jurisdiction: Politie Eenheid Limburg (Basisteam Maastricht)", 15, 71);

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("2. Autonomous Marketplace Match", 15, 85);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`Platform: ${listing.platform} | Listing ID: ${listing.id}`, 15, 93);
    doc.text(`Listing Title: "${listing.title}"`, 15, 100);
    doc.text(`Asking Price: ${listing.price} | Distance: ${listing.distance} (${listing.location})`, 15, 107);
    doc.text(`Seller Handle: ${listing.sellerName}`, 15, 114);
    doc.text(`Listing URL: ${listing.listingUrl}`, 15, 121);
    doc.text(`Match Confidence Score: ${listing.matchScore}% (${verdictFor(listing.matchScore).label})`, 15, 128);

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("3. Visual Evidence & Matching Markers", 15, 142);

    // Helvetica has no check-mark glyph, so plain ASCII markers keep the PDF legible.
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    const rows = [
      ...listing.matchingMarkers.map((m) => `[x] ${m.label}`),
      ...listing.unconfirmedMarkers.map((m) => `[ ] ${m} (not visible in listing photo)`),
    ];
    rows.forEach((row, idx) => {
      doc.text(row, 20, 150 + idx * 7);
    });

    doc.line(15, 190, 195, 190);
    doc.setFontSize(9);
    doc.setTextColor(120);
    doc.text("Notice: This automated report contains timestamped evidence harvested via Velox AI Radar.", 15, 197);
    doc.text("Confidential. Intended for law enforcement submission (Politie Maastricht).", 15, 202);
    doc.text(
      "The score is a similarity estimate, not proof of ownership. Verify the frame number before any action.",
      15,
      207
    );

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(20);
    doc.text("4. Case Evidence Level", 15, 220);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(
      `Level ${evidenceLevel}/3 | Photo analysis: ${analyzed ? "yes" : "no"} | Proof of ownership: ${hasProof ? "yes (simulated extraction)" : "no"} | Register: ${registryVerified ? "verified" : "not verified"}`,
      15,
      228
    );
    doc.text(`Frame number: ${frameNumber.trim() || "not provided"}`, 15, 235);
    if (registry?.status === "verified") {
      doc.text(`Register lookup: VERIFIED STOLEN | Ref ${registry.ref} | Reported ${registry.reportedAt}`, 15, 242);
      doc.setTextColor(150, 30, 20);
      doc.text("SIMULATED DEMO LOOKUP. This is not an official register record.", 15, 249);
    }

    doc.save(`Velox_Police_Dossier_${listing.id}.pdf`);
  };

  const chip = statusChip[status];
  const canScan =
    status !== "scanning" && (!analyzed || (activeMarkers.length > 0 && bikeBrand.trim().length > 0));

  const inputCls =
    "rounded-none bg-desk border-rule text-bone font-mono text-xs h-9 focus-visible:border-signal focus-visible:ring-signal/30";

  return (
    <div className="min-h-screen bg-desk text-bone v-grid">
      <div className="mx-auto max-w-[1400px] px-4 md:px-8 py-5 md:py-8 space-y-6">
        {/* Masthead */}
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b-2 border-bone pb-4">
          <div>
            <p className="font-mono text-[10px] tracking-[0.3em] uppercase text-dim">
              Recovery desk · Politie Eenheid Limburg liaison
            </p>
            <h1 className="font-display font-black uppercase text-5xl md:text-6xl leading-[0.85] tracking-tight">
              Velox<span className="text-signal">/</span>Maastricht
            </h1>
          </div>
          <dl className="grid grid-cols-3 gap-x-6 font-mono text-[10px] tracking-[0.14em] uppercase">
            <div>
              <dt className="text-dim">Radar</dt>
              <dd className={chip.cls}>{chip.text}</dd>
            </div>
            <div>
              <dt className="text-dim">Range</dt>
              <dd>{mapMode === "matches" ? "30 km" : "3 km"}</dd>
            </div>
            <div>
              <dt className="text-dim">Feeds</dt>
              <dd>3 online</dd>
            </div>
          </dl>
        </header>

        <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          {/* Case file */}
          <aside className="border border-rule bg-panel self-start">
            <div className="flex items-center justify-between border-b border-rule px-4 py-2 font-mono text-[10px] tracking-[0.16em] uppercase">
              <span className="text-signal">Case file</span>
              <span className="text-dim">VLX-2026-0920-A</span>
            </div>

            <div
              className="grid grid-cols-3 gap-px border-b border-rule bg-rule"
              role="group"
              aria-label={`Evidence level ${evidenceLevel} of 3`}
            >
              {[
                { k: "Photo", on: analyzed },
                { k: "Proof", on: hasProof },
                { k: "Registry", on: registryVerified },
              ].map((r) => (
                <div key={r.k} className="bg-panel px-3 pt-2 pb-1.5">
                  <div className={`h-1 ${r.on ? "bg-signal" : "bg-rule"}`} />
                  <p className={`mt-1 font-mono text-[10px] tracking-[0.16em] uppercase ${r.on ? "text-signal" : "text-dim"}`}>
                    {r.on ? "■" : "□"} {r.k}
                  </p>
                </div>
              ))}
            </div>

            <div className="p-4 space-y-4">
              <div className="v-brackets relative aspect-[3/2] overflow-hidden border border-rule bg-desk">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={refImage} alt="Stolen bike reference" className="absolute inset-0 h-full w-full object-cover" />
                {activeMarkers.length > 0 && status === "scanning" && (
                  <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-transparent to-signal/25 v-scanline" />
                )}
                {markers.map((m, i) => {
                  const on = enabled.has(m.label);
                  return (
                    <span
                      key={m.label}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 h-5 w-5 border-2 grid place-items-center font-mono text-[9px] font-bold transition-opacity ${
                        on ? "border-signal text-signal bg-desk/60" : "border-dim/40 text-dim/50 opacity-40"
                      }`}
                      style={{ left: `${m.x}%`, top: `${m.y}%` }}
                    >
                      {i + 1}
                    </span>
                  );
                })}
              </div>

              <Intake photoName={photoName} onPhoto={handlePhoto} onExtracted={handleExtracted} />

              <div className="space-y-3">
                <label className="block">
                  <span className="font-mono text-[10px] tracking-[0.16em] uppercase text-dim">Make / model</span>
                  <Input
                    value={bikeBrand}
                    onChange={(e) => setBikeBrand(e.target.value)}
                    placeholder="Read from the photo by vision AI"
                    className={`${inputCls} mt-1`}
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="font-mono text-[10px] tracking-[0.16em] uppercase text-dim">Stolen at</span>
                    <Input value={theftLocation} onChange={(e) => setTheftLocation(e.target.value)} className={`${inputCls} mt-1`} />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] tracking-[0.16em] uppercase text-dim">Date</span>
                    <Input value={theftDate} onChange={(e) => setTheftDate(e.target.value)} className={`${inputCls} mt-1`} />
                  </label>
                </div>
              </div>

              <RegistryCheck
                frameNumber={frameNumber}
                onFrameChange={(v) => {
                  setFrameNumber(v);
                  setRegistry(null);
                }}
                checking={registryChecking}
                result={registry}
                onCheck={runRegistryCheck}
              />

              <fieldset>
                <legend className="font-mono text-[10px] tracking-[0.16em] uppercase text-dim mb-1.5">
                  Fingerprint · {analyzed ? `${activeMarkers.length}/${markers.length} in query` : "not analyzed"}
                </legend>
                {!analyzed && (
                  <p className="border border-dashed border-rule p-3 text-xs text-dim">
                    Vision AI reads the brand and markers from the photo when you run the scan.
                  </p>
                )}
                <ul className="border-t border-rule">
                  {markers.map((m, i) => {
                    const on = enabled.has(m.label);
                    return (
                      <li key={m.label} className="border-b border-rule">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          onClick={() => toggleMarker(m.label)}
                          className="flex w-full items-center gap-3 px-1 py-2 text-left font-mono text-xs hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-signal"
                        >
                          <span
                            className={`grid h-5 min-w-5 place-items-center text-[10px] font-bold ${
                              on ? "bg-signal text-desk" : "border border-dim/50 text-dim"
                            }`}
                          >
                            {i + 1}
                          </span>
                          <span className={on ? "text-bone" : "text-dim line-through"}>{m.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            </div>
          </aside>

          {/* Right: radar + contacts + inspection */}
          <main className="space-y-6 min-w-0">
            <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
              <section aria-label="Radar" className="self-start space-y-2">
                <div role="group" aria-label="Radar mode" className="grid grid-cols-2">
                  {(
                    [
                      { id: "matches", label: "Live matches" },
                      { id: "hotspots", label: "Theft hotspots" },
                    ] as const
                  ).map((m, i) => {
                    const on = mapMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setMapMode(m.id)}
                        className={`border px-2 py-2 font-mono text-[10px] tracking-[0.16em] uppercase focus-visible:outline-2 focus-visible:outline-signal ${
                          i > 0 ? "-ml-px" : ""
                        } ${on ? "border-signal bg-signal text-desk font-bold" : "border-rule text-dim hover:text-bone"}`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
                <div className="v-brackets border border-rule bg-panel p-3">
                  <Radar
                    mode={mapMode}
                    status={status}
                    listings={results}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    selectedHotspotId={selectedHotspotId}
                    onSelectHotspot={setSelectedHotspotId}
                    caseHotspotId={caseHotspot?.id ?? null}
                  />
                </div>
              </section>

              {mapMode === "hotspots" ? (
                <HotspotPanel
                  selectedId={selectedHotspotId}
                  onSelect={setSelectedHotspotId}
                  caseHotspot={caseHotspot}
                  onSweep={() => {
                    setMapMode("matches");
                    if (canScan) void handleTriggerScan();
                  }}
                />
              ) : (
              <section aria-label="Scan console" className="space-y-4 min-w-0">
                <Button
                  onClick={handleTriggerScan}
                  disabled={!canScan}
                  className="h-12 w-full rounded-none bg-signal text-desk hover:bg-bone font-mono text-xs font-bold tracking-[0.22em] uppercase"
                >
                  {status === "scanning" ? "Sweeping feeds…" : status === "done" ? "Re-run sweep" : analyzed ? "Arm scan" : "Analyze photo + scan"}
                </Button>

                <div
                  className="border border-rule bg-desk p-3 font-mono text-[11px] leading-relaxed h-[9.5rem] overflow-hidden flex flex-col justify-end"
                  role="log"
                  aria-live="polite"
                >
                  {log.map((line, i) => (
                    <p
                      key={`${i}-${line}`}
                      className={line.startsWith("!") ? "text-alarm" : i === log.length - 1 ? "text-signal" : "text-dim"}
                    >
                      {line}
                      {i === log.length - 1 && status === "scanning" && <span className="v-blink">_</span>}
                    </p>
                  ))}
                </div>

                <div>
                  <p className="font-mono text-[10px] tracking-[0.16em] uppercase text-dim mb-1.5">
                    Contacts · ranked by score
                  </p>
                  {results.length === 0 ? (
                    <p className="border border-dashed border-rule p-4 text-xs text-dim">
                      {status === "scanning"
                        ? "Sweeping…"
                        : status === "error"
                          ? "The scan failed. Check the console and re-run."
                          : "No scan run yet. Arm the radar to sweep every feed within 30 km."}
                    </p>
                  ) : (
                    <ol className="border-t border-rule">
                      {results.map((r, i) => {
                        const v = verdictFor(r.matchScore);
                        const isSel = r.id === selectedId;
                        return (
                          <li key={r.id} className="border-b border-rule">
                            <button
                              type="button"
                              aria-pressed={isSel}
                              onClick={() => setSelectedId(r.id)}
                              className={`grid w-full grid-cols-[2rem_3.5rem_1fr_auto] items-center gap-3 border-l-2 px-2 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-signal ${
                                isSel ? "border-signal bg-panel-2" : "border-transparent hover:bg-panel"
                              }`}
                            >
                              <span className="font-mono text-[10px] text-dim">#{i + 1}</span>
                              <span
                                className={`font-display text-3xl font-black leading-none ${
                                  v.tone === "alarm" ? "text-alarm" : v.tone === "signal" ? "text-signal" : "text-dim"
                                }`}
                              >
                                {r.matchScore}
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate text-sm">{r.title}</span>
                                <span className="block truncate font-mono text-[10px] text-dim">
                                  {r.platform} · {r.distance} · {r.postedTime}
                                </span>
                              </span>
                              <span className="hidden sm:block font-mono text-[10px] tracking-[0.14em] text-dim">
                                {v.label}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              </section>
              )}
            </div>

            {mapMode === "matches" && selected && (
              <Inspection
                key={selected.id}
                listing={selected}
                referenceImage={refImage}
                referenceMarkers={activeMarkers}
                onExport={() => generatePoliceReport(selected)}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
