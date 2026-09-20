/**
 * ILLUSTRATIVE demo data, not police statistics. Positions are km / compass
 * bearing from the city centre so they can be drawn on the radar.
 */
export interface Hotspot {
  id: string;
  name: string;
  km: number;
  bearingDeg: number;
  thefts: number; // per year
  peak: string;
  recoveryPct: number;
  aliases: string[]; // lowercase keywords used to link a typed theft location
}

export const HOTSPOT_MAX_KM = 3;

export const HOTSPOTS: Hotspot[] = [
  { id: "station", name: "Station Centraal", km: 1.1, bearingDeg: 95, thefts: 412, peak: "Mon-Fri 07:30-09:00", recoveryPct: 6, aliases: ["station", "centraal"] },
  { id: "vrijthof", name: "Vrijthof", km: 0.5, bearingDeg: 250, thefts: 287, peak: "Fri-Sat 22:00-02:00", recoveryPct: 4, aliases: ["vrijthof"] },
  { id: "sbe", name: "SBE / Tongersestraat", km: 1.4, bearingDeg: 215, thefts: 231, peak: "Tue-Thu 10:00-16:00", recoveryPct: 7, aliases: ["sbe", "tongersestraat", "school of business"] },
  { id: "randwyck", name: "Randwyck Campus", km: 2.4, bearingDeg: 120, thefts: 176, peak: "Mon-Thu 09:00-17:00", recoveryPct: 9, aliases: ["randwyck", "campus"] },
  { id: "boschstraat", name: "Boschstraat", km: 0.6, bearingDeg: 305, thefts: 143, peak: "Thu-Sat 20:00-01:00", recoveryPct: 5, aliases: ["boschstraat"] },
  { id: "wyck", name: "Wyck", km: 0.9, bearingDeg: 60, thefts: 118, peak: "Fri-Sun 21:00-01:00", recoveryPct: 8, aliases: ["wyck"] },
  { id: "sintpieter", name: "Sint Pieter", km: 2.6, bearingDeg: 190, thefts: 64, peak: "Sat-Sun 11:00-17:00", recoveryPct: 12, aliases: ["sint pieter", "sint-pieter"] },
];

export const TOTAL_THEFTS = HOTSPOTS.reduce((n, h) => n + h.thefts, 0);
const RANKED = [...HOTSPOTS].sort((a, b) => b.thefts - a.thefts);

export const TOP3_SHARE = Math.round(
  (RANKED.slice(0, 3).reduce((n, h) => n + h.thefts, 0) / TOTAL_THEFTS) * 100
);

export const rankOf = (id: string) => RANKED.findIndex((h) => h.id === id) + 1;

/** Link free text ("Vrijthof, Maastricht") to a known hotspot. */
export function hotspotForLocation(text: string): Hotspot | undefined {
  const t = text.toLowerCase();
  return HOTSPOTS.find((h) => h.aliases.some((a) => t.includes(a)));
}
