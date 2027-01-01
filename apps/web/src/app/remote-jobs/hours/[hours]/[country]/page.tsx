import type { Metadata } from "next";
import { LandingPage, landingMetadata } from "../../../Landing";
import { hoursSpec } from "../../../specs";

// Dynamic because it reads searchParams. Not force-dynamic: that would turn off
// the fetch cache (every request would hit the API for every aggregate).
type Props = {
  params: Promise<{ hours: string; country: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { hours, country } = await params;
  return landingMetadata(hoursSpec(hours, country), searchParams);
}

export default async function HoursPage({ params, searchParams }: Props) {
  const { hours, country } = await params;
  return <LandingPage spec={hoursSpec(hours, country)} searchParams={searchParams} />;
}
