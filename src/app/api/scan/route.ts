import { NextResponse } from "next/server";
import type {
  MarkerPoint,
  ScanListing,
  ScanQuery,
  ScanResponse,
  ScanError,
} from "@/lib/scan-types";

// Match formula from CLAUDE.md: Brand 20% + Geo 15% + Unique visual markers 65%.
const WEIGHTS = { brand: 20, geo: 15, markers: 65 } as const;

const REF_IMAGE =
  "https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=800&q=80";

interface PoolListing {
  id: string;
  title: string;
  platform: string;
  location: string;
  distanceKm: number;
  bearingDeg: number;
  price: string;
  image: string;
  postedTime: string;
  sellerName: string;
  listingUrl: string;
  /** Vision-detected features, with where they sit in the listing photo (% of w/h). */
  detected: MarkerPoint[];
}

// Stand-in for a live scraper (Apify) + vision pass. Pins are hand-annotated
// against the demo photo, not model output.
const listingsPool: PoolListing[] = [
  {
    id: "NL-MP-84920",
    title: "Peugeot fixie wit, prima staat",
    platform: "Marktplaats.nl",
    location: "Sittard",
    distanceKm: 18,
    bearingDeg: 20,
    price: "€140",
    image: REF_IMAGE,
    postedTime: "2 hours ago",
    sellerName: "Mark_V91",
    listingUrl: "https://marktplaats.nl",
    // The listing photo is the same photo as the owner reference, so every marker is present.
    detected: [
      { label: "Brown leather saddle", x: 35, y: 30 },
      { label: "Brown leather bar tape", x: 67, y: 31 },
      { label: "Orange top-tube stripe", x: 54, y: 41 },
      { label: "Orange seat-tube stripe", x: 41, y: 57 },
      { label: "Peugeot down-tube decal", x: 54, y: 56 },
    ],
  },
  {
    id: "DE-KA-30192",
    title: "Peugeot Fixie blau, orange Felgen",
    platform: "Kleinanzeigen.de",
    location: "Aachen",
    distanceKm: 28,
    bearingDeg: 62,
    price: "€160",
    image: "https://images.unsplash.com/photo-1507035895480-2b3156c31fc8?w=800&q=80",
    postedTime: "5 hours ago",
    sellerName: "BikeShopAC",
    listingUrl: "https://kleinanzeigen.de",
    // Brand keyword matches, but the photo shows a blue frame + black saddle.
    detected: [],
  },
  {
    id: "BE-2H-11029",
    title: "Racefiets zwart, carbon",
    platform: "2dehands.be",
    location: "Lanaken",
    distanceKm: 6,
    bearingDeg: 340,
    price: "€210",
    image: "https://images.unsplash.com/photo-1532298229144-0ec0c57515c7?w=800&q=80",
    postedTime: "1 day ago",
    sellerName: "Karel_B",
    listingUrl: "https://2dehands.be",
    detected: [],
  },
];

const norm = (s: string) => s.trim().toLowerCase();

// Marker labels now come from the vision model as free text, so match on shared
// content words after folding bike-part synonyms ("bullhorn handlebars" ~ "bar tape").
const STOP = new Set(["the", "a", "an", "of", "on", "with", "and", "left", "right"]);
const COLORS = new Set([
  "black", "white", "brown", "tan", "orange", "yellow", "red", "blue", "green",
  "silver", "grey", "gray", "gold", "pink", "purple",
]);
// Location words say where, not what: sharing only these is not evidence either.
const WEAK = new Set([...COLORS, "frame", "leather", "metal", "steel", "plastic", "rubber"]);
const SYNONYMS: Record<string, string> = {
  tape: "bars", wrap: "bars", grip: "bars", grips: "bars", handlebar: "bars", handlebars: "bars",
  bar: "bars", bullhorn: "bars", drop: "bars",
  decal: "decal", sticker: "decal", logo: "decal", badge: "decal", label: "decal",
  seat: "saddle",
  tube: "frame", top: "frame", down: "frame",
};
const MATCH_THRESHOLD = 0.4;

const words = (s: string) =>
  norm(s)
    .replace(/seat[\s-]?tube/g, "frame") // "seat tube" is frame, not saddle
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !STOP.has(t));
const tokens = (s: string) => new Set(words(s).map((t) => SYNONYMS[t] ?? t));
const rawTokens = (s: string) => new Set(norm(s).split(/[^a-z0-9]+/).filter((t) => t && !STOP.has(t)));

/** 0 = no match. Higher = better; the raw-word overlap breaks ties (top-tube vs seat-tube). */
function markerAffinity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  const shared = [...ta].filter((t) => tb.has(t));
  // A shared colour, material or "frame" alone ("brown saddle" vs "brown bars") is not evidence.
  if (!shared.some((t) => !WEAK.has(t))) return 0;
  const ratio = shared.length / Math.min(ta.size, tb.size);
  if (ratio < MATCH_THRESHOLD) return 0;
  const rb = rawTokens(b);
  const rawShared = [...rawTokens(a)].filter((t) => rb.has(t)).length;
  return ratio + rawShared * 0.01;
}

function parseQuery(body: unknown): ScanQuery | null {
  if (!body || typeof body !== "object") return null;
  const { brand, location, uniqueMarkers } = body as Record<string, unknown>;
  if (typeof brand !== "string" || !brand.trim()) return null;
  if (
    !Array.isArray(uniqueMarkers) ||
    !uniqueMarkers.every((m): m is string => typeof m === "string")
  ) {
    return null;
  }
  return {
    brand,
    location: typeof location === "string" ? location : undefined,
    uniqueMarkers: uniqueMarkers.map((m) => m.trim()).filter(Boolean),
  };
}

export async function POST(req: Request) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json<ScanError>({ error: "Invalid JSON body" }, { status: 400 });
  }

  const query = parseQuery(raw);
  if (!query) {
    return NextResponse.json<ScanError>(
      { error: "Expected { brand: string, uniqueMarkers: string[] }" },
      { status: 400 }
    );
  }

  const brandKeyword = norm(query.brand).split(/\s+/)[0];

  const results: ScanListing[] = listingsPool.map((l) => {
    const brand = norm(l.title).includes(brandKeyword) ? WEIGHTS.brand : 0;
    const geo = Math.round(Math.max(0, WEIGHTS.geo - l.distanceKm * 0.35));

    const matchingMarkers: MarkerPoint[] = [];
    const unconfirmedMarkers: string[] = [];
    const used = new Set<number>(); // each detected feature confirms at most one marker
    for (const marker of query.uniqueMarkers) {
      let best = -1;
      let bestScore = 0;
      l.detected.forEach((d, i) => {
        if (used.has(i)) return;
        const a = markerAffinity(d.label, marker);
        if (a > bestScore) {
          best = i;
          bestScore = a;
        }
      });
      if (best >= 0) {
        used.add(best);
        matchingMarkers.push({ ...l.detected[best], label: marker });
      } else {
        unconfirmedMarkers.push(marker);
      }
    }
    const markers = query.uniqueMarkers.length
      ? Math.round((WEIGHTS.markers * matchingMarkers.length) / query.uniqueMarkers.length)
      : 0;

    return {
      id: l.id,
      title: l.title,
      platform: l.platform,
      location: l.location,
      distanceKm: l.distanceKm,
      distance: `${l.distanceKm} km away`,
      bearingDeg: l.bearingDeg,
      price: l.price,
      image: l.image,
      postedTime: l.postedTime,
      sellerName: l.sellerName,
      listingUrl: l.listingUrl,
      matchScore: Math.min(99, brand + geo + markers),
      breakdown: { brand, geo, markers },
      matchingMarkers,
      unconfirmedMarkers,
    };
  });

  results.sort((a, b) => b.matchScore - a.matchScore);

  return NextResponse.json<ScanResponse>({
    success: true,
    timestamp: new Date().toISOString(),
    results,
  });
}
