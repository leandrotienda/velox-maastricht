# Velox Maastricht

**An autonomous stolen-bike recovery desk for Maastricht.** Upload a photo of your bike. Vision AI reads the brand and the distinctive markers (decals, stripes, saddle, bar tape). Velox then sweeps regional marketplace listings, scores every listing against those markers, and lets you inspect the best match side by side and export a police evidence dossier as a PDF.

> Built for the Maastricht Challenge (Smart City track) at an AI hackathon.

## Why

Bike theft is a daily problem in Maastricht, and recovery rates are low. Stolen bikes are often resold online within days, but nobody can watch Marktplaats, Kleinanzeigen and 2dehands around the clock. Velox does the watching, and it shows its evidence: two photos, numbered marker pins, and a score you can audit.

## Demo flow

1. Load the app. The demo photo (a white Peugeot fixie) is preloaded, or upload your own.
2. Click **Analyze photo + scan**. Gemini extracts the brand and markers, and pins appear on the photo.
3. The radar sweeps 30 km around Maastricht. Each marketplace listing appears as a blip, coloured by confidence.
4. Click a blip or a ranked row. The **visual inspection** view shows your photo next to the listing photo, with matching markers pinned in both and a breakdown of the score.
5. **Export police dossier** downloads a PDF with the case details, listing data, confirmed markers and a verification notice.

## Quick start

```bash
npm install
echo 'GEMINI_API_KEY=your-key' > .env.local   # optional, see below
npm run dev                        # http://localhost:3000
```

Requires Node 20+. Get a key at [Google AI Studio](https://aistudio.google.com/apikey).

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `GEMINI_API_KEY` | no | none | Enables the live vision call. Without it the app runs on the demo fallback. |
| `GEMINI_MODEL` | no | `gemini-3.6-flash` | Override the Gemini model (`gemini-2.5-flash` is closed to new API keys). |

`.env*` is git-ignored. Never commit your key.

## How it works

```
photo ──► POST /api/analyze-image ──► brand + markers (with x/y on the photo)
                                              │
                                              ▼
              POST /api/scan  ◄── brand + selected markers
                    │
                    ▼
        ranked listings, score breakdown, matched / unconfirmed markers
                    │
                    ▼
     radar · side-by-side inspection · jsPDF police dossier
```

**Score formula** (in `src/app/api/scan/route.ts`): `Brand 20% + Geo 15% + Visual markers 65%`.

- **Brand:** the first word of the brand appears in the listing title.
- **Geo:** decays linearly with distance from Maastricht (about 0.35 points per km).
- **Markers:** 65 points multiplied by the fraction of your markers confirmed in the listing.

Verdicts: **HIGH CONFIDENCE** at 75 or above, **POSSIBLE** at 40 or above, otherwise **REJECTED**.

**Marker matching** compares free-text labels from the vision model. It folds bike-part synonyms (tape, wrap and grips all count as handlebars; decal, sticker and logo are the same; saddle and seat) and needs at least 40% word overlap. Sharing only a colour or the word "frame" never counts as a match.

**Fallback for the demo photo only.** The vision endpoint has one hard 6-second deadline covering the image download, the Gemini call and one retry (503 and 429 only). If the key is missing or the call fails, the demo photo still works: the endpoint returns its stored markers, and the scan log shows `demo-fallback`. Your own photo never gets a made-up result. You see an error message instead.

## Project structure

```
src/
  app/
    page.tsx                     dashboard, state machine, jsPDF export
    api/analyze-image/route.ts   Gemini vision extraction + fallback
    api/scan/route.ts            listing pool, scoring, marker matching
  components/
    velox/radar.tsx              SVG radar with sweep and blips
    velox/inspection.tsx         side-by-side pins, score breakdown
    ui/                          shadcn/ui primitives
  lib/
    scan-types.ts                API contract shared by UI and routes
    case.ts                      demo case data
```

**Stack:** Next.js 16 (App Router, Turbopack), React 19, TypeScript (strict), Tailwind CSS v4, shadcn/ui, Google Gen AI SDK, jsPDF.

```bash
npm run build    # production build and type check
npm run start    # serve the production build
```

## Honest limitations

This is a hackathon prototype. Please read this before judging it as a product.

- **Marketplace listings are simulated.** The three listings in `/api/scan` are a fixed pool with hand-annotated marker pins. There is no live scraper yet. Only the analysis of *your* photo is real AI. The intended production path is a scraper (e.g. Apify) plus the same vision pass over every listing photo.
- **A match is a lead, not proof.** Decals and saddles are weak evidence. A frame number is the only thing police will accept, so the inspection view tells you to ask the seller for a bottom-bracket photo, and the PDF carries a verification notice.
- **Pin positions from the model are approximate.** Check them on your demo photo.
- **Legal and privacy questions are open.** Scraping marketplaces and placing seller handles in a report raise terms-of-service and GDPR issues. A real deployment would hand leads to police rather than contact sellers, and would need legal review first.
- **Demo images are stock photos** from Unsplash, loaded from their CDN.
- **Free-tier Gemini limits.** The free tier can return 503 or 429 under load. That is exactly what the retry and fallback are for.

## Roadmap

- Live listing ingestion and a vision pass over every listing photo
- Frame-number OCR and stolen-bike register lookup
- Alerts when a new listing crosses the confidence threshold
- Case hand-off to Politie Eenheid Limburg, and partnerships with student bike subscriptions and insurers
