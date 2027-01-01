import type { Metadata } from "next";
import { LandingPage, landingMetadata } from "../Landing";
import { visaSpec } from "../specs";

// Dynamic because it reads searchParams. Not force-dynamic: that would turn off
// the fetch cache (every request would hit the API for every aggregate).
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return landingMetadata(visaSpec(), searchParams);
}

export default async function VisaPage({ searchParams }: Props) {
  return <LandingPage spec={visaSpec()} searchParams={searchParams} />;
}
