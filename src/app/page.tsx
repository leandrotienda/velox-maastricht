"use client";

import React, { useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { verdictFor, type RadarMode, type ScanStatus } from "@/components/velox/radar";
import { RadarStage } from "@/components/velox/radar-stage";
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
  const findingsRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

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
      pushLog("> POST /api/analyze-image (VISION AI) ...");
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
      // let the towers rise, then bring the comparison into view
      window.setTimeout(() => {
        if (id !== runId.current) return;
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        findingsRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
      }, 2000);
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
      <div className="mx-auto max-w-[1920px] space-y-8 px-4 py-6 md:px-8 md:py-8">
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

        {/* Top: your case on the left, the 3D radar stage on the right */}
        <div className="grid gap-6 xl:grid-cols-[minmax(380px,470px)_minmax(0,1fr)]">
          <div className="v-frame border border-rule">
          {/* Case intake + evidence ladder */}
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
          </div>

          <div ref={stageRef} className="xl:sticky xl:top-4 xl:self-start">
            <RadarStage
              mode={mapMode}
              setMode={setMapMode}
              status={status}
              listings={results}
              selectedId={selectedId}
              onSelect={setSelectedId}
              selectedHotspotId={selectedHotspotId}
              onSelectHotspot={setSelectedHotspotId}
              caseHotspotId={caseHotspot?.id ?? null}
              onScan={handleTriggerScan}
              canScan={canScan}
              ctaLabel={
                status === "scanning"
                ? "Sweeping feeds…"
                : status === "done"
                  ? "Re-run sweep"
                  : analyzed
                    ? "Arm scan"
                    : "Analyze photo + scan"
              }
              statusLine={lastLog}
              statusChip={chip}
            />
          </div>
        </div>

        {/* Findings: what the search found, compared below */}
        <div ref={findingsRef} className="v-frame scroll-mt-4 border border-rule">
          <Zone
            n="02"
            title={mapMode === "matches" ? "Findings" : "Hotspot intel"}
            aside={
              <button
                type="button"
                onClick={() => stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                className="font-mono text-sm tracking-[0.06em] uppercase text-dim hover:text-bone focus-visible:outline-2 focus-visible:outline-bone"
              >
                Back to radar ↑
              </button>
            }
          >
            {mapMode === "hotspots" ? (
              <HotspotPanel
                selectedId={selectedHotspotId}
                onSelect={setSelectedHotspotId}
                caseHotspot={caseHotspot}
                onSweep={() => {
                  setMapMode("matches");
                  stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                  if (canScan) void handleTriggerScan();
                }}
              />
            ) : results.length === 0 ? (
              <div className="grid min-h-64 place-items-center border border-dashed border-rule p-8 text-center">
                <div>
                  <p className="font-display text-4xl font-extrabold uppercase text-bone">
                    {status === "scanning" ? "Sweeping the feeds…" : "Nothing found yet"}
                  </p>
                  <p className="mx-auto mt-3 max-w-xl text-lg text-dim">
                    {status === "error"
                      ? "The scan failed. Check the status line on the radar, then run it again."
                      : "Arm the scan on the radar. Every listing it finds is ranked here and compared with your bike, marker by marker."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-10">
                <ol className="grid gap-4 md:grid-cols-3" aria-label="Contacts, ranked by score">
                  {results.map((r, i) => {
                    const v = verdictFor(r.matchScore);
                    const isSel = r.id === selectedId;
                    const tone = v.tone === "alarm" ? "text-alarm" : v.tone === "signal" ? "text-signal" : "text-dim";
                    return (
                      <li key={r.id}>
                        <button
                          type="button"
                          aria-pressed={isSel}
                          onClick={() => setSelectedId(r.id)}
                          className={`flex h-full w-full items-center gap-5 border p-5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-bone ${
                            isSel ? "border-bone bg-panel-2" : "border-rule bg-panel hover:border-dim"
                          }`}
                        >
                          <span className={`font-display text-7xl font-black leading-none ${tone}`}>{r.matchScore}</span>
                          <span className="min-w-0">
                            <span className="block font-mono text-sm text-dim">#{i + 1} · {v.label}</span>
                            <span className="block truncate text-xl text-bone">{r.title}</span>
                            <span className="block truncate text-base text-dim">
                              {r.platform} · {r.distance}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>

                {selected && (
                  <Inspection
                    key={selected.id}
                    listing={selected}
                    referenceImage={refImage}
                    referenceMarkers={activeMarkers}
                    onExport={() => generatePoliceReport(selected)}
                  />
                )}
              </div>
            )}
          </Zone>
        </div>
      </div>
    </div>
  );
}
