/**
 * SIMULATED services for the stage demo. No network, so they cannot fail live.
 * Each one resolves after a short delay so the UI shows a believable "working" state.
 */
import { hotspotForLocation, HOTSPOTS } from "./hotspots";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The one frame number the simulated registry recognises as stolen. */
export const DEMO_FRAME_NUMBER = "PGT-88412-NL";

export interface IntakeExtraction {
  source: "receipt" | "chat";
  brand?: string;
  color?: string;
  location?: string;
  date?: string;
  frameNumber?: string;
  fields: { k: string; v: string }[];
}

/** Pretend OCR of a PDF receipt / insurance policy. Same result for any file. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function extractReceipt(_file?: File): Promise<IntakeExtraction> {
  await sleep(1200);
  return {
    source: "receipt",
    brand: "Peugeot Fixie",
    color: "White",
    frameNumber: DEMO_FRAME_NUMBER,
    fields: [
      { k: "Retailer", v: "Fietsenwinkel Maastricht" },
      { k: "Purchased", v: "14 March 2024" },
      { k: "Amount", v: "EUR 649,00" },
      { k: "Model", v: "Peugeot Fixie, white" },
      { k: "Frame no.", v: DEMO_FRAME_NUMBER },
    ],
  };
}

const BRANDS = ["Gazelle", "Batavus", "Peugeot", "Trek", "Cortina", "Giant", "Sparta"];
// English name plus Dutch stems, so "zwarte Gazelle" reads as black.
const COLORS: { en: string; stems: string[] }[] = [
  { en: "white", stems: ["white", "wit"] },
  { en: "black", stems: ["black", "zwart"] },
  { en: "blue", stems: ["blue", "blauw"] },
  { en: "red", stems: ["red", "rood", "rode"] },
  { en: "green", stems: ["green", "groen"] },
  { en: "grey", stems: ["grey", "gray", "grijs"] },
  { en: "orange", stems: ["orange", "oranje"] },
  { en: "yellow", stems: ["yellow", "geel", "gele"] },
  { en: "silver", stems: ["silver", "zilver"] },
];

/** Pretend LLM parse of a free-text (Dutch or English) theft report. Keyword based. */
export async function extractChat(text: string): Promise<IntakeExtraction> {
  await sleep(800);
  const t = text.toLowerCase();
  const brand = BRANDS.find((b) => t.includes(b.toLowerCase())) ?? "Peugeot";
  const color = COLORS.find((c) => c.stems.some((st) => t.includes(st)))?.en ?? "white";
  const spot = hotspotForLocation(text) ?? HOTSPOTS.find((h) => h.id === "vrijthof")!;
  const brandLabel = brand === "Peugeot" ? "Peugeot Fixie" : brand;
  return {
    source: "chat",
    brand: brandLabel,
    color: color[0].toUpperCase() + color.slice(1),
    location: `${spot.name}, Maastricht`,
    date: "September 19, 2026",
    fields: [
      { k: "Bike", v: `${color} ${brandLabel}` },
      { k: "Location", v: `${spot.name}, Maastricht` },
      { k: "When", v: "Last night, approx. 22:30" },
      { k: "Lock", v: "Cable lock, cut" },
    ],
  };
}

export const CHAT_EXAMPLE =
  "Mijn witte Peugeot fixie is gisteravond rond half elf gestolen bij het Vrijthof. Bruin leren zadel, oranje streep op de bovenbuis. Het kabelslot was doorgeknipt.";

export type RegistryResult =
  | { status: "verified"; ref: string; reportedAt: string; office: string; checkedAt: string }
  | { status: "no_record"; checkedAt: string };

const normalizeFrame = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Simulated national registry lookup. Only the demo frame number is "stolen". */
export async function checkRegistry(frameNumber: string): Promise<RegistryResult> {
  await sleep(1600);
  const checkedAt = new Date().toISOString().slice(0, 16).replace("T", " ");
  if (normalizeFrame(frameNumber) === normalizeFrame(DEMO_FRAME_NUMBER)) {
    return {
      status: "verified",
      ref: "SIM-2026-0920-4417",
      reportedAt: "2026-09-19 22:41",
      office: "Basisteam Maastricht",
      checkedAt,
    };
  }
  return { status: "no_record", checkedAt };
}
