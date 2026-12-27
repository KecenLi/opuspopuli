"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/ui/cn";
import { countyTabHref, type CountyTab } from "@/lib/region/county-tabs";

/**
 * The county's tabs (#1635). Each is its own page, so they are links, not an
 * ARIA tab widget: the current one is `aria-current="page"`, and a reader
 * can open, share or bookmark any of them. On a phone the row scrolls
 * sideways rather than wrapping into a second row.
 */
export function CountyTabNav({
  fips,
  tabs,
  current,
}: Readonly<{
  fips: string;
  tabs: readonly CountyTab[];
  current: CountyTab;
}>) {
  const { t } = useTranslation("map");
  return (
    <nav
      aria-label={t("countyView.tabs.label")}
      className="mt-8 overflow-x-auto border-b border-line"
    >
      <ul className="flex min-w-max gap-1">
        {tabs.map((tab) => {
          const here = tab === current;
          return (
            <li key={tab}>
              <Link
                href={countyTabHref(fips, tab)}
                prefetch={false}
                aria-current={here ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center border-b-[3px] px-4 text-base focus-visible:-outline-offset-2",
                  here
                    ? "border-content font-semibold text-content"
                    : "border-transparent text-content-dim hover:text-content",
                )}
              >
                {t(`countyView.tabs.${tab}`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** One card in the overview's strip: a tab, its headline and a line. */
export interface StripItem {
  readonly tab: CountyTab;
  readonly headline: string;
  readonly line: string;
}

/**
 * "In this county" (#1635): one card per other tab, with its headline
 * figure, so a reader who never looks past the overview still sees what the
 * other tabs hold.
 */
export function OverviewStrip({
  fips,
  items,
}: Readonly<{ fips: string; items: readonly StripItem[] }>) {
  const { t } = useTranslation("map");
  if (items.length === 0) return null;
  return (
    <nav aria-labelledby="county-strip">
      <h2 id="county-strip" className="sr-only">
        {t("countyView.strip.title")}
      </h2>
      <ul className="grid gap-3 min-[640px]:grid-cols-2 min-[1000px]:grid-cols-4">
        {items.map((item) => (
          <li key={item.tab}>
            <Link
              href={countyTabHref(fips, item.tab)}
              prefetch={false}
              className="flex h-full min-h-11 flex-col gap-1 rounded-lg border border-line bg-surface p-4 hover:border-content"
            >
              <span className="text-xs font-semibold uppercase tracking-wider text-content-dim">
                {t(`countyView.tabs.${item.tab}`)}
              </span>
              <span className="font-serif text-xl text-content">
                {item.headline}
              </span>
              <span className="text-sm text-content-dim">
                {item.line} <span aria-hidden="true">›</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A tab this county has nothing sourced for, reached by its address. */
export function TabMissing({ fips }: Readonly<{ fips: string }>) {
  const { t } = useTranslation("map");
  return (
    <div className="mt-8">
      <p className="text-content-dim">{t("countyView.tabs.missing")}</p>
      <p className="mt-3">
        <Link
          href={countyTabHref(fips, "overview")}
          prefetch={false}
          className="underline underline-offset-2"
        >
          {t("countyView.tabs.toOverview")}
        </Link>
      </p>
    </div>
  );
}
