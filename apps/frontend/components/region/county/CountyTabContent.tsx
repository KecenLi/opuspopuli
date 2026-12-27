"use client";

import { useTranslation } from "react-i18next";
import type { CountyThreshold } from "@/lib/graphql/counties";
import type { DataSource } from "@/lib/graphql/data-sources";
import type { CivicActivity } from "@/lib/region/county-figures";
import type { MoneyStake } from "@/lib/region/county-decisions";
import type { Voice } from "@/lib/region/county-voice";
import type { CountyTab } from "@/lib/region/county-tabs";
import { useDates } from "@/lib/use-dates";
import { useFigureFormat } from "./useFigureFormat";
import type { StripItem } from "./CountyTabs";

/** What the overview's strip is drawn from: what each tab holds. */
export interface StripInput {
  readonly tabs: readonly CountyTab[];
  readonly county: CountyThreshold;
  readonly seatCount: number;
  readonly voice: Voice | null;
  readonly activity: CivicActivity | null;
  readonly money: MoneyStake | null;
  /** Null when this node doesn't cover the county. */
  readonly sources: readonly DataSource[] | null;
}

/**
 * The overview strip's cards (#1635): one for each tab the county has
 * besides the overview, each with a figure the tab itself shows.
 */
export function useStripItems(input: StripInput): StripItem[] {
  const { t } = useTranslation("map");
  const format = useFigureFormat();
  const { formatDate } = useDates();
  const { county, seatCount, voice, activity, money, sources } = input;

  const card = (tab: CountyTab): StripItem | null => {
    switch (tab) {
      case "representatives":
        return {
          tab,
          headline: t("countyView.strip.seats", { count: seatCount }),
          line: voice
            ? t("countyView.strip.perSeat", {
                residents: format(voice.perSeat, "number"),
              })
            : t("countyView.strip.board"),
        };
      case "measures": {
        const ballot = activity?.ballots[0];
        return {
          tab,
          headline: ballot
            ? t("countyView.strip.measures", {
                count: ballot.measures.length,
                date: formatDate(ballot.electionDate),
              })
            : t("countyView.strip.ballot"),
          line: t("countyView.strip.signatures", {
            signatures: format(county.signaturesRequired, "number"),
          }),
        };
      }
      case "budget":
        return money
          ? {
              tab,
              headline: money.perResident
                ? t("countyView.strip.perResident", {
                    amount: format(money.perResident.value, "usd"),
                  })
                : format(money.total.value, "usdCompact"),
              line: t("countyView.strip.spent", {
                total: format(money.total.value, "usdCompact"),
                vintage: money.total.vintage,
              }),
            }
          : null;
      case "sources":
        return sourcesCard(sources, t);
      default:
        return null;
    }
  };
  return input.tabs.map(card).filter((c): c is StripItem => c !== null);
}

function sourcesCard(
  sources: readonly DataSource[] | null,
  t: (key: string, options?: Record<string, unknown>) => string,
): StripItem {
  if (!sources || sources.length === 0) {
    return {
      tab: "sources",
      headline: t("countyView.strip.figures"),
      line: t("countyView.strip.figuresLine"),
    };
  }
  const unread = sources.filter((s) => s.status === "UNAVAILABLE").length;
  return {
    tab: "sources",
    headline: t("countyView.strip.sources", { count: sources.length }),
    line:
      unread > 0
        ? t("countyView.strip.unread", { count: unread })
        : t("countyView.strip.allRead"),
  };
}
