import type { Metadata } from "next";
import { countyTabMetadata } from "@/lib/server/county-metadata";

/**
 * A county's representatives tab (#1635): its address and title. The layout renders
 * the county, with this tab selected by its address.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ fips: string }>;
}): Promise<Metadata> {
  const { fips } = await params;
  return countyTabMetadata(fips, "representatives");
}

export default function CountyRepresentativesPage() {
  return null;
}
