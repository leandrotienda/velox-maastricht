# Velox Maastricht: Stolen Bike Recovery Engine

## 1. Executive Summary
- **Track:** Maastricht Challenge
- **Core Problem:** Maastricht is a hotspot for bicycle theft. Official recovery rates are below 10%, yet ~25% of stolen bikes are listed on platforms like Marktplaats and eBay within 72 hours.
- **Solution:** An AI-powered recovery hub. Instead of manually scanning listings, users register their bike with a photo. Vision AI extracts distinct visual fingerprints (stickers, scratches, accessories) and matches them against regional marketplace feeds.
- **The Wow-Factor:** Visual marker verification + 1-Click official Police Dossier PDF generator.

---

## 2. 5-Hour Schedule (13:00 – 18:00)

| Time | Goal | Responsibility |
| :--- | :--- | :--- |
| **13:00 – 13:30** | Team Kickoff, Role Lock & Repo Sharing | All |
| **13:30 – 15:30** | Connect Live/Mock Scraper & Vision Extraction | Dev 1 & Dev 2 |
| **13:30 – 15:30** | Dashboard UI Polish & Interaction Flows | Leandro |
| **15:30 – 16:30** | PDF Dossier Generation & Side-by-Side Diff Check | Leandro + Dev 1 |
| **16:30 – 17:30** | Slide Deck (3 Slides max) & 2-Min Pitch Practice | Pitch Lead |
| **17:30 – 18:00** | Final Build Test, Screen Recording Backup & Submission | All |

---

## 3. Winning 2-Minute Pitch Script

* **0:00 – 0:30 (Problem):** "Yesterday evening at Vrijthof, your €700 bike is stolen. Maastricht has hundreds of reported bike thefts each year, and the recovery rate is under 10%. Over a quarter of stolen bikes end up on Marktplaats or Kleinanzeigen within 72 hours—but who has time to monitor listings 24/7?"
* **0:30 – 1:15 (Live Demo):** 
  1. Upload photo of the stolen bike.
  2. The Vision model instantly extracts unique markers: yellow fender sticker, black crate zip-ties, worn leather saddle.
  3. Hit 'Scan Regional Feeds' -> Critical Match found in Sittard (92% match).
  4. Hit 'Export Police Dossier' -> Clean, official PDF opens with all evidence intact.
* **1:15 – 1:45 (Tech & Business):** Architecture uses automated scrapers (Apify) + Vision embeddings + automated evidence packaging. Monetization via partnerships with student bike subscriptions (Swapfiets), local insurers, and freemium radar alerts.
* **1:45 – 2:00 (Closing):** "We don't just complain about bike theft in Maastricht—we make it unprofitable. This is Velox."
