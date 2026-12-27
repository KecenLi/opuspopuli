"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { tabOfSegment } from "@/lib/region/county-tabs";
import { CountyView } from "./CountyView";

/**
 * The county, with the tab its address names (#1635). Rendered by the
 * county's layout, so moving between tabs re-renders this, not the reads.
 */
export function CountyRoute({ fips }: Readonly<{ fips: string }>) {
  const tab = tabOfSegment(useSelectedLayoutSegment());
  // Only the tab routes exist, so any other segment is Next's own 404.
  return tab ? <CountyView fips={fips} tab={tab} /> : null;
}
