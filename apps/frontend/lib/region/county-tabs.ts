/**
 * A county's page in tabs (#1635): which tabs it has, where each lives, and
 * what each holds.
 *
 * Pure, so "no source, no display" is a property a test can state: a tab is
 * offered only when it has sourced content.
 */

import { countyHref } from "./counties";
import type { CountyFacts } from "./county-sections";

export const COUNTY_TABS = [
  "overview",
  "representatives",
  "measures",
  "budget",
  "sources",
] as const;

export type CountyTab = (typeof COUNTY_TABS)[number];

/** What decides the tabs, beyond what decides the sections. */
export interface TabFacts extends CountyFacts {
  /** The county's spending is loaded: the money decision has a stake. */
  readonly hasMoney: boolean;
}

/**
 * The tab a URL segment names: none is the overview, the county's own page.
 * Anything else is no tab, so a mistyped path isn't shown as the overview.
 */
export function tabOfSegment(segment: string | null): CountyTab | null {
  if (segment === null) return "overview";
  // The overview is the county's own page, never `/overview`.
  if (segment === "overview") return null;
  return (COUNTY_TABS as readonly string[]).includes(segment)
    ? (segment as CountyTab)
    : null;
}

/** Where a county's tab lives: the overview is the county's own page. */
export function countyTabHref(fips: string, tab: CountyTab): string {
  const base = countyHref(fips);
  return tab === "overview" ? base : `${base}/${tab}`;
}

/**
 * The tabs a county has, in order. The overview and the measures always:
 * the ballot decision needs only the county's threshold. The others only
 * with something sourced to show.
 */
export function countyTabs(facts: TabFacts): CountyTab[] {
  return COUNTY_TABS.filter((tab) => {
    switch (tab) {
      case "representatives":
        return facts.boardLoaded;
      case "budget":
        return facts.hasMoney;
      case "sources":
        return Boolean(facts.hasSources) || facts.hasFigures;
      default:
        return true;
    }
  });
}
