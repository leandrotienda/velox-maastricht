/** Shared contract between the scan UI (`page.tsx`) and `/api/scan`. */

export interface ScanQuery {
  brand: string;
  location?: string;
  uniqueMarkers: string[];
}

/** A marker located on an image. x/y are percentages (0-100) of image width/height. */
export interface MarkerPoint {
  label: string;
  x: number;
  y: number;
}

export interface ScoreBreakdown {
  brand: number;
  geo: number;
  markers: number;
}

export interface ScanListing {
  id: string;
  title: string;
  platform: string;
  location: string;
  distanceKm: number;
  distance: string;
  /** Compass bearing from Maastricht centre, degrees clockwise from north. */
  bearingDeg: number;
  price: string;
  image: string;
  postedTime: string;
  sellerName: string;
  listingUrl: string;
  matchScore: number;
  breakdown: ScoreBreakdown;
  matchingMarkers: MarkerPoint[];
  /** Query markers that could not be confirmed in the listing. */
  unconfirmedMarkers: string[];
}

export interface ScanResponse {
  success: true;
  timestamp: string;
  results: ScanListing[];
}

export interface ScanError {
  error: string;
}

/** Result of the Claude vision pass over the owner's reference photo. */
export interface AnalyzeResponse {
  brand: string;
  model: string;
  color: string;
  bikeType: string;
  markers: MarkerPoint[];
  meta: { model: string; inputTokens: number; outputTokens: number; ms: number; fallback: boolean };
}
