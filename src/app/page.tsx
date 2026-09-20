"use client";

import React, { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Radar, verdictFor, type RadarMode, type ScanStatus } from "@/components/velox/radar";
import { Intake } from "@/components/velox/intake";
import { RegistryCheck } from "@/components/velox/registry-check";
import { HotspotPanel } from "@/components/velox/hotspot-panel";
import { Zone, labelCls } from "@/components/velox/zone";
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
  const lastLog = log[log.length - 1] ?? "";

  const inputCls =
    "h-12 rounded-none border-rule bg-panel font-mono text-base text-bone focus-visible:border-bone focus-visible:ring-bone/20";

  const rungs = [
    { k: "Photo", on: analyzed, done: "Fingerprinted", todo: "Run the scan" },
    { k: "Proof", on: hasProof, done: "Receipt read", todo: "Add a receipt" },
    { k: "Registry", on: registryVerified, done: "Verified stolen", todo: "Check frame no." },
  ];

  return (
    <div className="min-h-screen bg-desk text-bone v-grid">
      <div className="mx-auto max-w-[1920px] space-y-6 px-4 py-6 md:px-8 md:py-8">
        {/* Masthead */}
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-b-2 border-bone pb-4">
          <div>
            <p className="font-mono text-sm tracking-[0.2em] uppercase text-dim">
              Recovery desk · Politie Eenheid Limburg liaison
            </p>
            <h1 className="font-display text-6xl font-black uppercase leading-[0.85] tracking-tight md:text-7xl">
              Velox<span className="text-dim">/</span>Maastricht
            </h1>
          </div>
          <dl className="grid grid-cols-3 gap-x-10 text-base">
            <div>
              <dt className={labelCls}>Radar</dt>
              <dd className={`font-mono ${chip.cls}`}>{chip.text}</dd>
            </div>
            <div>
              <dt className={labelCls}>Range</dt>
              <dd className="font-mono">{mapMode === "matches" ? "30 km" : "3 km"}</dd>
            </div>
            <div>
              <dt className={labelCls}>Feeds</dt>
              <dd className="font-mono">3 online</dd>
            </div>
          </dl>
        </header>

        {/* Stage grid: three anchor zones separated by hairlines */}
        <div className="v-frame grid gap-px border border-rule bg-rule lg:grid-cols-2 2xl:grid-cols-[minmax(360px,27%)_minmax(440px,1fr)_minmax(0,1.5fr)]">
          {/* 01 · Case intake + evidence ladder */}
          <Zone n="01" title="Case" aside={<span className="font-mono text-base text-dim">{evidenceLevel} / 3 evidence</span>}>
            <div className="space-y-7">
              <ol className="grid grid-cols-3 gap-3" aria-label={`Evidence level ${evidenceLevel} of 3`}>
                {rungs.map((r, i) => (
                  <li key={r.k}>
                    <div className={`h-2 ${r.on ? "bg-bone" : "bg-rule"}`} />
                    <p className={`mt-2 font-mono text-sm tracking-[0.06em] uppercase ${r.on ? "text-bone" : "text-dim"}`}>
                      {i + 1} {r.k}
                    </p>
                    <p className={`text-sm leading-tight ${r.on ? "text-bone" : "text-dim"}`}>{r.on ? r.done : r.todo}</p>
                  </li>
                ))}
              </ol>

              <div className="v-frame relative aspect-[3/2] overflow-hidden border border-rule bg-panel">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={refImage} alt="Stolen bike reference" className="absolute inset-0 h-full w-full object-cover" />
                {activeMarkers.length > 0 && status === "scanning" && (
                  <div className="v-scanline absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-transparent to-bone/20" />
                )}
                {markers.map((m, i) => {
                  const on = enabled.has(m.label);
                  return (
                    <span
                      key={m.label}
                      className={`absolute grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center border-2 font-mono text-sm font-bold transition-opacity ${
                        on ? "border-signal bg-desk/60 text-signal" : "border-dim/40 bg-desk/40 text-dim/60 opacity-50"
                      }`}
                      style={{ left: `${m.x}%`, top: `${m.y}%` }}
                    >
                      {i + 1}
                    </span>
                  );
                })}
              </div>

              <Intake photoName={photoName} onPhoto={handlePhoto} onExtracted={handleExtracted} />

              <div className="space-y-4">
                <label className="block">
                  <span className={labelCls}>Make / model</span>
                  <Input
                    value={bikeBrand}
                    onChange={(e) => setBikeBrand(e.target.value)}
                    placeholder="Read from the photo by vision AI"
                    className={`${inputCls} mt-1.5`}
                  />
                </label>
                <div className="grid grid-cols-2 gap-4">
                  <label className="block">
                    <span className={labelCls}>Stolen at</span>
                    <Input value={theftLocation} onChange={(e) => setTheftLocation(e.target.value)} className={`${inputCls} mt-1.5`} />
                  </label>
                  <label className="block">
                    <span className={labelCls}>Date</span>
                    <Input value={theftDate} onChange={(e) => setTheftDate(e.target.value)} className={`${inputCls} mt-1.5`} />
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
                <legend className={`${labelCls} mb-2`}>
                  Fingerprint {analyzed ? `· ${activeMarkers.length} of ${markers.length} in query` : ""}
                </legend>
                {!analyzed && (
                  <p className="border border-dashed border-rule p-4 text-[15px] text-dim">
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
                          className="flex min-h-12 w-full items-center gap-4 px-2 py-2 text-left text-base hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-bone"
                        >
                          <span
                            className={`grid h-7 min-w-7 place-items-center font-mono text-sm font-bold ${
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
          </Zone>

          {/* 02 · Radar */}
          <Zone n="02" title="Radar">
            <div className="space-y-5">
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
                      className={`h-12 border font-mono text-sm tracking-[0.08em] uppercase focus-visible:outline-2 focus-visible:outline-bone ${
                        i > 0 ? "-ml-px" : ""
                      } ${on ? "border-bone bg-bone font-bold text-desk" : "border-rule text-dim hover:text-bone"}`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <div className="v-frame border border-rule bg-panel p-3">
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

              {mapMode === "hotspots" ? (
                <p className="text-[15px] leading-snug text-dim">
                  Circle size shows thefts per year. Red marks the worst spots. Click one for details.
                </p>
              ) : (
                <div className="space-y-4">
                  <Button
                    onClick={handleTriggerScan}
                    disabled={!canScan}
                    className="h-14 w-full rounded-none bg-bone font-mono text-base font-bold tracking-[0.1em] uppercase text-desk hover:bg-white"
                  >
                    {status === "scanning"
                      ? "Sweeping feeds…"
                      : status === "done"
                        ? "Re-run sweep"
                        : analyzed
                          ? "Arm scan"
                          : "Analyze photo + scan"}
                  </Button>

                  <details className="border border-rule bg-panel">
                    <summary
                      className={`cursor-pointer px-4 py-3 font-mono text-sm ${lastLog.startsWith("!") ? "text-alarm" : "text-dim"}`}
                    >
                      {lastLog || "> ready"}
                      {status === "scanning" && <span className="v-blink">_</span>}
                    </summary>
                    <div className="space-y-0.5 border-t border-rule px-4 py-3 font-mono text-sm" role="log" aria-live="polite">
                      {log.map((line, i) => (
                        <p key={`${i}-${line}`} className={line.startsWith("!") ? "text-alarm" : "text-dim"}>
                          {line}
                        </p>
                      ))}
                    </div>
                  </details>

                  <div>
                    <p className={`${labelCls} mb-2`}>Contacts, ranked by score</p>
                    {results.length === 0 ? (
                      <p className="border border-dashed border-rule p-4 text-[15px] text-dim">
                        {status === "scanning"
                          ? "Sweeping…"
                          : status === "error"
                            ? "The scan failed. Open the log above, then re-run."
                            : "No scan yet. Arm the radar to sweep every feed within 30 km."}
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
                                className={`grid w-full grid-cols-[2.5rem_5rem_1fr] items-center gap-3 border-l-2 px-3 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-bone ${
                                  isSel ? "border-bone bg-panel-2" : "border-transparent hover:bg-panel"
                                }`}
                              >
                                <span className="font-mono text-base text-dim">#{i + 1}</span>
                                <span
                                  className={`font-display text-5xl font-black leading-none ${
                                    v.tone === "alarm" ? "text-alarm" : v.tone === "signal" ? "text-signal" : "text-dim"
                                  }`}
                                >
                                  {r.matchScore}
                                </span>
                                <span className="min-w-0">
                                  <span className="block truncate text-lg text-bone">{r.title}</span>
                                  <span className="block truncate text-sm text-dim">
                                    {r.platform} · {r.distance} · {v.label}
                                  </span>
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>
                </div>
              )}
            </div>
          </Zone>

          {/* 03 · Inspection diff (or hotspot intel) */}
          <div className="bg-desk lg:col-span-2 2xl:col-span-1">
            <Zone n="03" title={mapMode === "matches" ? "Inspection" : "Hotspot intel"}>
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
              ) : selected ? (
                <Inspection
                  key={selected.id}
                  listing={selected}
                  referenceImage={refImage}
                  referenceMarkers={activeMarkers}
                  onExport={() => generatePoliceReport(selected)}
                />
              ) : (
                <div className="grid min-h-[28rem] place-items-center border border-dashed border-rule p-8 text-center">
                  <div>
                    <p className="font-display text-4xl font-extrabold uppercase text-bone">Nothing to compare yet</p>
                    <p className="mx-auto mt-3 max-w-md text-lg text-dim">
                      Run the scan. The best match opens here, side by side with your bike, one marker at a time.
                    </p>
                  </div>
                </div>
              )}
            </Zone>
          </div>
        </div>
      </div>
    </div>
  );
}
