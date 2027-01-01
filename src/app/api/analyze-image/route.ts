import { ApiError, GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { NextResponse } from "next/server";
import type { AnalyzeResponse, MarkerPoint, ScanError } from "@/lib/scan-types";

export const runtime = "nodejs";

// gemini-2.5-flash is closed to new API keys; override with GEMINI_MODEL if needed.
const MODEL = process.env.GEMINI_MODEL ?? "gemini-3.6-flash";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
// One hard deadline covers image fetch + Gemini + the retry, so the stage demo
// never waits longer than this before the fallback answer is returned.
const GEMINI_TIMEOUT_MS = 6_000;
const RETRY_DELAY_MS = 500;
const FALLBACK_DELAY_MS = 1_000; // minimum time before the fallback answer, so it feels like analysis
const MEDIA_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
// This server fetches imageUrl itself (Gemini can't), so only known hosts are allowed.
const ALLOWED_IMAGE_HOSTS = new Set(["images.unsplash.com"]);

const PROMPT = `You are a forensic bicycle examiner helping police and owners recover stolen bikes.
Look at the photo and report only what is visibly there.

- brand/model: read from decals or logos. If nothing is legible, brand is "Unknown" (never guess from frame shape alone). model may be "Unknown".
- markers: 3 to 6 distinctive, hard-to-replicate features a thief would struggle to remove: decals, stickers, stripes, scratches or dents, unusual saddle or grips, bar tape, racks, crates, locks, lights, custom parts. Skip generic parts (wheels, plain frame).
- label: 2 to 5 English words, "colour/material + component", e.g. "Brown leather saddle", "Orange top-tube stripe".
- x and y: the centre of the feature on a normalized 0-1000 scale, where (0,0) is the top-left corner of the image and (1000,1000) is the bottom-right. Example: a feature in the exact middle is x=500, y=500.
- Do not invent features that are not visible. Fewer markers is better than a guess.`;

const SCHEMA = {
  type: Type.OBJECT,
  properties: {
    brand: { type: Type.STRING },
    model: { type: Type.STRING },
    color: { type: Type.STRING },
    bikeType: { type: Type.STRING },
    markers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          x: { type: Type.NUMBER },
          y: { type: Type.NUMBER },
        },
        required: ["label", "x", "y"],
      },
    },
  },
  required: ["brand", "model", "color", "bikeType", "markers"],
};

/** Stable demo output (matches the Peugeot demo photo and the /api/scan pool). */
const DEMO_RESULT: Omit<AnalyzeResponse, "meta"> = {
  brand: "Peugeot",
  model: "Fixie",
  color: "White",
  bikeType: "Fixed-gear road bike",
  markers: [
    { label: "Brown leather saddle", x: 35, y: 30 },
    { label: "Brown leather bar tape", x: 67, y: 31 },
    { label: "Orange top-tube stripe", x: 54, y: 41 },
    { label: "Orange seat-tube stripe", x: 41, y: 57 },
    { label: "Peugeot down-tube decal", x: 54, y: 56 },
  ],
};

interface InlineImage {
  mimeType: string;
  data: string; // base64
}

type Input =
  | { kind: "inline"; image: InlineImage }
  | { kind: "url"; url: string }
  | { kind: "error"; error: string };

/** Only the demo photo may fall back to the demo result. A visitor's own photo gets an honest error instead. */
const DEMO_PHOTO_ID = "photo-1485965120184-e220f721d03e";
const isDemoPhoto = (input: Input) => input.kind === "url" && new URL(input.url).pathname.includes(DEMO_PHOTO_ID);

const badRequest = (error: string) => NextResponse.json<ScanError>({ error }, { status: 400 });

/** Accepts multipart form (`image` file) or JSON `{ imageUrl }`. */
async function readImage(req: Request): Promise<Input> {
  const contentType = req.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const file = (await req.formData()).get("image");
    if (!(file instanceof File)) return { kind: "error", error: "Missing `image` file field" };
    if (!MEDIA_TYPES.includes(file.type)) return { kind: "error", error: "Image must be JPEG, PNG, GIF or WebP" };
    if (file.size > MAX_IMAGE_BYTES) return { kind: "error", error: "Image exceeds 5 MB" };
    const data = Buffer.from(await file.arrayBuffer()).toString("base64");
    return { kind: "inline", image: { mimeType: file.type, data } };
  }

  const body: unknown = await req.json().catch(() => null);
  const imageUrl = (body as { imageUrl?: unknown } | null)?.imageUrl;
  if (typeof imageUrl !== "string") {
    return { kind: "error", error: "Send an `image` file (multipart) or JSON { imageUrl }" };
  }
  let url: URL;
  try {
    url = new URL(imageUrl);
  } catch {
    return { kind: "error", error: "imageUrl is not a valid URL" };
  }
  if (url.protocol !== "https:" || !ALLOWED_IMAGE_HOSTS.has(url.hostname)) {
    return { kind: "error", error: "imageUrl host not allowed. Upload the file instead." };
  }
  return { kind: "url", url: url.toString() };
}

async function fetchImage(url: string, signal: AbortSignal): Promise<InlineImage> {
  const res = await fetch(url, { redirect: "error", signal });
  if (!res.ok) throw new Error(`Image fetch failed: HTTP ${res.status}`);
  const mimeType = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!MEDIA_TYPES.includes(mimeType)) throw new Error(`Unsupported image type: ${mimeType}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength > MAX_IMAGE_BYTES) throw new Error("Image exceeds 5 MB");
  return { mimeType, data: buf.toString("base64") };
}

// Gemini locates things on a 0-1000 normalized grid; the UI wants 0-100 percent.
const toPercent = (n: number) => Math.min(100, Math.max(0, Math.round(n / 10)));

async function analyzeWithGemini(
  image: InlineImage,
  apiKey: string,
  signal: AbortSignal
): Promise<AnalyzeResponse> {
  const started = Date.now();
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: MODEL,
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType: image.mimeType, data: image.data } },
          { text: PROMPT },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: SCHEMA,
      temperature: 0.2,
      thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }, // latency matters more than deliberation here
      abortSignal: signal,
    },
  });

  if (!response.text) throw new Error("Gemini returned no text (blocked or empty)");
  const parsed = JSON.parse(response.text) as Omit<AnalyzeResponse, "meta">;
  if (!Array.isArray(parsed.markers)) throw new Error("Gemini JSON missing markers");

  const markers: MarkerPoint[] = parsed.markers
    .filter((m) => typeof m.label === "string" && m.label.trim())
    .map((m) => ({ label: m.label.trim(), x: toPercent(Number(m.x)), y: toPercent(Number(m.y)) }));
  if (markers.length === 0) throw new Error("Gemini found no markers");
  // Stacked pins mean the model ignored the coordinate scale: better the demo fallback than a broken overlay.
  if (markers.length > 1 && new Set(markers.map((m) => `${m.x},${m.y}`)).size < 2) {
    throw new Error("Gemini coordinates collapsed to a single point");
  }

  return {
    brand: parsed.brand || "Unknown",
    model: parsed.model || "Unknown",
    color: parsed.color || "",
    bikeType: parsed.bikeType || "",
    markers,
    meta: {
      model: MODEL,
      inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      ms: Date.now() - started,
      fallback: false,
    },
  };
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Rejects as soon as the signal aborts, even if the SDK call itself is still hanging. */
function raceAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error(`Timed out after ${GEMINI_TIMEOUT_MS}ms`));
    if (signal.aborted) return onAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

const isRetryable = (err: unknown) => err instanceof ApiError && (err.status === 503 || err.status === 429);

/** At most one retry, only for 503/429, and only if the deadline hasn't passed. */
async function withRetry<T>(fn: () => Promise<T>, signal: AbortSignal): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isRetryable(err) || signal.aborted) throw err;
    console.warn(`[analyze-image] Gemini ${(err as ApiError).status}, retrying once in ${RETRY_DELAY_MS}ms`);
    await sleep(RETRY_DELAY_MS);
    if (signal.aborted) throw err;
    return fn();
  }
}

/** Never let the stage demo crash: log, wait a beat, return the stable demo result. */
async function demoFallback(reason: string, started: number): Promise<NextResponse<AnalyzeResponse>> {
  console.warn(`[analyze-image] Using demo fallback: ${reason}`);
  // Total time is max(elapsed, 1s): never add a pointless wait on top of a timeout.
  await sleep(Math.max(0, FALLBACK_DELAY_MS - (Date.now() - started)));
  return NextResponse.json<AnalyzeResponse>({
    ...DEMO_RESULT,
    meta: { model: "demo-fallback", inputTokens: 0, outputTokens: 0, ms: Date.now() - started, fallback: true },
  });
}

export async function POST(req: Request) {
  const started = Date.now();
  const input = await readImage(req).catch(
    (): Input => ({ kind: "error", error: "Could not read request body" })
  );
  if (input.kind === "error") return badRequest(input.error);

  const apiKey = process.env.GEMINI_API_KEY;
  const isDemo = isDemoPhoto(input);
  if (!apiKey) {
    if (isDemo) return demoFallback("GEMINI_API_KEY is not set", started);
    return NextResponse.json<ScanError>(
      { error: "Reading your own photo needs a GEMINI_API_KEY. See the README." },
      { status: 503 }
    );
  }

  const signal = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
  try {
    const result = await raceAbort(
      (async () => {
        const image = input.kind === "url" ? await fetchImage(input.url, signal) : input.image;
        return withRetry(() => analyzeWithGemini(image, apiKey, signal), signal);
      })(),
      signal
    );
    return NextResponse.json<AnalyzeResponse>(result);
  } catch (err) {
    const reason = err instanceof Error ? err.message.slice(0, 300) : "unknown error";
    if (isDemo) return demoFallback(reason, started);
    console.warn(`[analyze-image] ${reason}`);
    return NextResponse.json<ScanError>(
      { error: "The photo could not be read. Please try again or use another photo." },
      { status: 502 }
    );
  }
}
