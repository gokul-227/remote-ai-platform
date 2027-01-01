import { API_URL } from "./site";
import { internalPublicReadHeaders } from "./internalPublicRead";

export type Distribution = { count: number; median: number; p25: number; p75: number };
export type PayGroup = Distribution & {
  currency: string;
  period: "year" | "month" | "hour";
  levels: (Distribution & { name: string })[];
  employers: { name: string; count: number; median: number }[];
};
export type Snapshot = {
  explorer?: Record<
    string,
    (Pick<PayGroup, "count" | "median" | "currency"> & {
      period: PayGroup["period"] | "day" | "week";
    })[]
  >;
  jobs?: Record<string, { id: string; title: string; company: string }[]>;
  updated: string;
  counts: Record<string, number>;
  salaries: Record<string, PayGroup[]>;
};

export async function snapshot(signal = AbortSignal.timeout(3000)): Promise<Snapshot | null> {
  try {
    const response = await fetch(`${API_URL}/api/v1/jobs/landing-snapshot`, {
      headers: internalPublicReadHeaders(),
      next: { revalidate: 900 },
      signal,
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.counts && data.salaries && data.updated ? data : null;
  } catch {
    return null;
  }
}
export const published = (data: Snapshot | null, role: string) =>
  data?.salaries[role]?.filter((g) => g.count >= 20) ?? [];

/** Pay bands a role/place salary page may show: at least 5 stated salaries each (the API's minimum). */
export const MIN_PLACE_PAY_SAMPLE = 5;
/** The page is indexed when one band rests on at least this many ads. */
export const MIN_INDEXABLE_PAY_SAMPLE = 10;
export const placePay = (data: Snapshot | null, role: string, place: string) =>
  (data?.explorer?.[`${role}/${place}`] ?? [])
    .filter((g) => g.count >= MIN_PLACE_PAY_SAMPLE)
    .sort((a, b) => b.count - a.count);
export const placePayIndexable = (data: Snapshot | null, role: string, place: string) =>
  placePay(data, role, place).some((g) => g.count >= MIN_INDEXABLE_PAY_SAMPLE);
