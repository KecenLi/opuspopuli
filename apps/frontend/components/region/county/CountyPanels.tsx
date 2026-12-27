"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useGovernmentNames } from "@/lib/region/government-names";
import type {
  CountyMeeting,
  CountyStatistic,
  CountyThreshold,
} from "@/lib/graphql/counties";
import type { DataSource } from "@/lib/graphql/data-sources";
import type { CivicActivity, FigureFormat } from "@/lib/region/county-figures";
import { comparable, formatOf } from "@/lib/region/county-figures";
import {
  ballotStakeOf,
  landStakeOf,
  seatsStakeOf,
  type MoneyStake,
} from "@/lib/region/county-decisions";
import type { Voice } from "@/lib/region/county-voice";
import { countyTabHref } from "@/lib/region/county-tabs";
import { useDates } from "@/lib/use-dates";
import { reasonText, typeLabel } from "@/components/region/sources/DataSources";
import { SourceLink } from "@/components/map/ShapeSources";
import { useFigureFormat } from "./useFigureFormat";
import { Sources, useStateName } from "./DecisionParts";
import { LawNote } from "./CountySections";
import { SavedCopyNote } from "@/components/region/SavedCopyNote";

/** A panel's card: the page's surface, a hairline, rounded. */
const CARD = "rounded-lg border border-line bg-surface p-5";
const EYEBROW =
  "font-sans text-xs font-semibold uppercase tracking-wider text-content-dim";

// ─── Overview ─────────────────────────────────────────────────────────────

/** The next board meeting, as a card beside the map. */
export function MeetingCard({
  meeting,
}: Readonly<{ meeting: CountyMeeting | null }>) {
  const { t } = useTranslation("map");
  const { formatDate } = useDates();
  if (!meeting) return null;
  return (
    <section
      aria-labelledby="county-next-meeting"
      className={`${CARD} border-t-[3px] border-t-accent`}
    >
      <h2 id="county-next-meeting" className={EYEBROW}>
        {t("countyView.act.nextMeeting")}
      </h2>
      <p className="mt-1 font-serif text-2xl text-content">
        {formatDate(meeting.scheduledAt)}
      </p>
      <p className="text-sm text-content-dim">{meeting.title}</p>
    </section>
  );
}

/**
 * How far your voice carries (#1553), as a card: residents per seat beside
 * each state chamber's district, as bars on one scale.
 */
export function VoiceCard({
  voice,
  saved = false,
}: Readonly<{
  voice: Voice | null;
  /** Its figures are the device's saved copy: the check failed (#1551). */
  saved?: boolean;
}>) {
  const { t } = useTranslation("map");
  const names = useGovernmentNames();
  const format = useFigureFormat();
  if (!voice) return null;
  const rows = [
    {
      key: "board",
      label: t("countyView.voice.each", { member: names.boardMember }),
      value: voice.perSeat,
      shown: t("countyView.voice.oneIn", {
        value: format(voice.perSeat, "number"),
      }),
    },
    ...voice.chambers.map(({ chamber, perDistrict }) => ({
      key: chamber.type,
      label: t("countyView.voice.each", { member: names.member(chamber.type) }),
      value: perDistrict,
      shown: t("countyView.voice.oneInAbout", {
        value: format(perDistrict, "number"),
      }),
    })),
  ];
  // A bar is your share of one official's ear, one voice among the people
  // they represent: the fewer, the longer, so the board reads loudest.
  const fewest = Math.min(...rows.map((r) => r.value));
  return (
    <section aria-labelledby="county-voice" className={CARD}>
      <h2 id="county-voice" className={EYEBROW}>
        {t("countyView.voice.title")}
      </h2>
      {saved && <SavedCopyNote className="mt-1" />}
      <p className="mt-2 text-sm text-content">
        {voice.times
          ? t("countyView.voice.times", {
              member: names.member(voice.times.chamber),
              times: voice.times.times,
              boardMember: names.boardMember,
            })
          : t("countyView.voice.fewer")}
      </p>
      <p className="mt-4 font-sans text-xs text-content-dim">
        {t("countyView.voice.scale")}
      </p>
      <dl className="mt-2 space-y-3">
        {rows.map((row, i) => (
          <div
            key={row.key}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm"
          >
            <dt className={i === 0 ? "font-semibold" : undefined}>
              {row.label}
            </dt>
            <dd className="text-right tabular-nums">{row.shown}</dd>
            <dd
              aria-hidden="true"
              className="col-span-2 h-2.5 rounded-full bg-surface-sunk"
            >
              <span
                className={`block h-2.5 rounded-full ${i === 0 ? "bg-accent" : "bg-content-dim"}`}
                style={{ width: `${Math.max(2, (fewest / row.value) * 100)}%` }}
              />
            </dd>
          </div>
        ))}
      </dl>
      {voice.times && (
        <p className="mt-3 text-xs text-content-dim">
          {t("countyView.voice.fewer")}
        </p>
      )}
    </section>
  );
}

/** A tile: a figure, its name, and the state's beside it where telling. */
interface Tile {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly note: string | null;
}

/** The overview's figures, in this order, each only when loaded (§3). */
const TILE_METRICS = [
  "population",
  "registered_voters",
  "turnout_registered",
  "unincorporated_share",
  "median_household_income",
  "poverty_rate",
  "median_gross_rent",
  "language_other_than_english",
  "median_age",
] as const;

function useTiles(
  fips: string,
  statistics: readonly CountyStatistic[],
): Tile[] {
  const { t } = useTranslation("map");
  const format = useFigureFormat();
  // Beside a share, a median or a per-person figure, where it is telling.
  const stateName = useStateName(fips);
  const find = (metric: string) => statistics.find((s) => s.metric === metric);
  const state = (s: CountyStatistic, f: FigureFormat) =>
    s.stateValue === null || !stateName || !comparable(f)
      ? null
      : t("countyView.figures.state", {
          state: stateName,
          value: format(s.stateValue, f),
        });

  const tiles: Tile[] = TILE_METRICS.flatMap((metric): Tile[] => {
    const s = find(metric);
    const f = formatOf(metric);
    if (!s || !f) return [];
    const note =
      metric === "unincorporated_share"
        ? (() => {
            const people = find("unincorporated_population");
            return people
              ? t("countyView.overview.people", {
                  count: people.value,
                  people: format(people.value, "number"),
                })
              : null;
          })()
        : state(s, f);
    return [
      {
        key: metric,
        label: t(`countyView.overview.tiles.${metric}`),
        value: format(s.value, f),
        note,
      },
    ];
  });
  // Renters paying 30%+, as households of every 100: the land decision's.
  const households = landStakeOf(statistics)?.households;
  if (households) {
    tiles.splice(tiles.length - 2, 0, {
      key: "rent_burden",
      label: t("countyView.overview.tiles.rent_burden"),
      value: t("countyView.overview.ofHundred", {
        count: households.burdened,
      }),
      note: t("countyView.overview.households"),
    });
  }
  return tiles;
}

/** The county's figures at a glance; their sources are on the Sources tab. */
export function FigureTiles({
  fips,
  statistics,
  failed,
}: Readonly<{
  fips: string;
  statistics: readonly CountyStatistic[];
  failed: boolean;
}>) {
  const { t } = useTranslation("map");
  const tiles = useTiles(fips, statistics);
  if (failed) {
    return (
      <p role="status" className="text-sm text-content-dim">
        {t("countyView.figures.failed")}
      </p>
    );
  }
  if (tiles.length === 0) return null;
  return (
    <section aria-labelledby="county-figures-glance">
      <h2 id="county-figures-glance" className="sr-only">
        {t("countyView.overview.figures")}
      </h2>
      <dl className="grid gap-3 min-[480px]:grid-cols-2 min-[800px]:grid-cols-3 min-[1000px]:grid-cols-5">
        {tiles.map((tile) => (
          <div key={tile.key} className={`${CARD} flex flex-col p-4`}>
            <dt className="order-1 text-sm text-content-dim">{tile.label}</dt>
            <dd className="order-2 font-serif text-2xl text-content">
              {tile.value}
            </dd>
            {tile.note && (
              <dd className="order-3 text-xs text-content-dim">{tile.note}</dd>
            )}
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-content-dim">
        <Link
          href={countyTabHref(fips, "sources")}
          prefetch={false}
          className="underline underline-offset-2"
        >
          {t("countyView.overview.sourcesLink")}
        </Link>
      </p>
    </section>
  );
}

// ─── Representatives ──────────────────────────────────────────────────────

/** The board in one line: its seats, residents each, and the turnout. */
export function BoardSummary({
  seatCount,
  districts,
  voice,
  statistics,
}: Readonly<{
  seatCount: number;
  districts: boolean;
  voice: Voice | null;
  statistics: readonly CountyStatistic[];
}>) {
  const { t } = useTranslation("map");
  const format = useFigureFormat();
  const seats = seatsStakeOf(statistics);
  const parts = [
    districts
      ? t("countyView.reps.seatsByDistrict", { count: seatCount })
      : t("countyView.reps.seats", { count: seatCount }),
    ...(voice
      ? [
          t("countyView.reps.perSeat", {
            residents: format(voice.perSeat, "number"),
          }),
        ]
      : []),
    ...(seats?.turnout
      ? [
          t("countyView.reps.turnout", {
            turnout: format(seats.turnout.value, "percent"),
            vintage: seats.turnout.vintage,
          }),
        ]
      : []),
  ];
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-1 text-content">
      {parts.map((part) => (
        <li key={part}>{part}</li>
      ))}
    </ul>
  );
}

// ─── Measures ─────────────────────────────────────────────────────────────

/** The ballot in two cards: what is on it, and the signatures to add one. */
export function BallotCards({
  county,
  statistics,
  activity,
  saved = false,
}: Readonly<{
  county: CountyThreshold;
  statistics: readonly CountyStatistic[];
  activity: CivicActivity | null;
  /** The threshold is the device's saved copy (#1551). */
  saved?: boolean;
}>) {
  const { t } = useTranslation("map");
  const { formatDate } = useDates();
  const format = useFigureFormat();
  const stake = ballotStakeOf(county, statistics);
  const latest = activity?.ballots[0];
  return (
    <div className="grid gap-3 min-[800px]:grid-cols-2">
      {latest && (
        <div className={CARD}>
          <p className={EYEBROW}>{t("countyView.measures.onBallot")}</p>
          <p className="mt-1 text-content">
            {t("countyView.figures.ballot", {
              date: formatDate(latest.electionDate),
              count: latest.measures.length,
            })}
          </p>
        </div>
      )}
      <section aria-labelledby="county-around" className={CARD}>
        <h2 id="county-around" className={EYEBROW}>
          {t("countyView.measures.aroundBoard")}
        </h2>
        {saved && <SavedCopyNote className="mt-1" />}
        <p className="mt-1 text-content">
          {stake.oneIn
            ? t("countyView.measures.signaturesOneIn", {
                signatures: format(stake.signatures, "number"),
                oneIn: format(stake.oneIn, "number"),
              })
            : t("countyView.measures.signatures", {
                signatures: format(stake.signatures, "number"),
              })}
        </p>
        <LawNote law={county.legalBasis ?? null} />
      </section>
    </div>
  );
}

/** Each recent measure as a card, with its AI summary, said to be one. */
export function MeasureCards({
  activity,
  failed,
}: Readonly<{ activity: CivicActivity | null; failed: boolean }>) {
  const { t } = useTranslation("map");
  const { formatDate } = useDates();
  if (failed) {
    return (
      <p role="status" className="text-sm text-content-dim">
        {t("countyView.figures.activityFailed")}
      </p>
    );
  }
  const ballots = activity?.ballots ?? [];
  if (ballots.length === 0) return null;
  const anySummary = ballots.some((b) =>
    b.measures.some((m) => m.analysisSummary),
  );
  return (
    <section aria-labelledby="county-measures" data-testid="recent-measures">
      <h2 id="county-measures" className="sr-only">
        {t("countyView.figures.labels.measures")}
      </h2>
      {ballots.map((ballot) => (
        <div key={ballot.electionDate} className="mt-4 first:mt-0">
          {/* One ballot is the "On the ballot" card's; several need dates. */}
          {ballots.length > 1 && (
            <h3 className="text-sm font-semibold text-content-dim">
              {t("countyView.figures.ballot", {
                date: formatDate(ballot.electionDate),
                count: ballot.measures.length,
              })}
            </h3>
          )}
          <ul className="mt-2 space-y-3">
            {ballot.measures.map((m) => (
              <li
                key={m.id}
                className={`${CARD} flex flex-col gap-2 min-[800px]:flex-row min-[800px]:items-start min-[800px]:gap-6`}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-content">{m.title}</p>
                  {m.analysisSummary && (
                    <p className="mt-1 line-clamp-3 max-w-prose text-sm text-content-dim">
                      {m.analysisSummary}
                    </p>
                  )}
                </div>
                <Link
                  href={`/region/propositions/${encodeURIComponent(m.id)}`}
                  prefetch={false}
                  aria-label={t("countyView.measures.openNamed", {
                    title: m.title,
                  })}
                  className="text-sm font-semibold underline underline-offset-2 min-[800px]:whitespace-nowrap"
                >
                  {t("countyView.measures.open")}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {anySummary && (
        <p className="mt-3 text-xs text-content-dim">
          {t("countyView.decisions.aiSummaries")}
        </p>
      )}
    </section>
  );
}

// ─── Budget ───────────────────────────────────────────────────────────────

/** What the county spent, every $100 by area, beside its total and per head. */
export function BudgetPanel({ money }: Readonly<{ money: MoneyStake }>) {
  const { t } = useTranslation("map");
  const format = useFigureFormat();
  const vintage = money.total.vintage;
  const shares = money.split?.shares ?? [];
  const most = Math.max(1, ...shares.map((s) => s.dollars));
  return (
    <div className="flex flex-col gap-4 min-[1000px]:flex-row">
      <section
        aria-labelledby="county-spent"
        className={`${CARD} min-w-0 flex-[2]`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="county-spent" className="font-serif text-xl text-content">
            {t("countyView.budget.spent", { vintage })}
          </h2>
          {shares.length > 0 && (
            <p className="text-sm text-content-dim">
              {t("countyView.budget.perHundred")}
            </p>
          )}
        </div>
        {shares.length > 0 && (
          <dl className="mt-4 space-y-2">
            {shares.map((share) => (
              <div
                key={share.area}
                className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)_3rem] items-center gap-3 text-sm"
              >
                <dt>
                  {share.area === "outside"
                    ? t("countyView.decisions.money.outside")
                    : t(`countyView.figures.areas.${share.area}`)}
                </dt>
                <dd
                  aria-hidden="true"
                  className="h-3 rounded-full bg-surface-sunk"
                >
                  <span
                    className={`block h-3 rounded-full ${share.area === "outside" ? "bg-line" : "bg-content"}`}
                    style={{ width: `${(share.dollars / most) * 100}%` }}
                  />
                </dd>
                <dd className="text-right font-semibold tabular-nums">
                  {format(share.dollars, "usd")}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-4">
          <Sources figures={money.sources} />
        </div>
      </section>
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className={CARD}>
          <p className={EYEBROW}>
            {t("countyView.figures.labels.total_spending")}
          </p>
          <p className="mt-1 font-serif text-3xl text-content">
            {format(money.total.value, "usdCompact")}
          </p>
          <p className="text-sm text-content-dim">
            {t("countyView.decisions.money.eyebrow")}
          </p>
        </div>
        {money.perResident && (
          <div className={CARD}>
            <p className={EYEBROW}>
              {t("countyView.figures.labels.spending_per_resident")}
            </p>
            <p className="mt-1 font-serif text-3xl text-content">
              {format(money.perResident.value, "usd")}
            </p>
            <p className="text-sm text-content-dim">{vintage}</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Sources ──────────────────────────────────────────────────────────────

/** What a publisher's figures are about, for the table's first column. */
const TOPIC_OF: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(population|unincorporated_)/, "population"],
  [/^(registered_voters|ballots_cast|turnout_)/, "voting"],
  [/^(total_spending|spending_)/, "spending"],
  [/^(renter_share|rent_burden|median_gross_rent)$/, "housing"],
  [/^(median_household_income|poverty_rate)$/, "income"],
  [/^(language_other_than_english|median_age)$/, "people"],
];

function topicsOf(stats: readonly CountyStatistic[]): string[] {
  const topics = new Set<string>();
  for (const s of stats) {
    topics.add(TOPIC_OF.find(([re]) => re.test(s.metric))?.[1] ?? "other");
  }
  return Array.from(topics);
}

/** One row of the sources table. */
interface SourceRow {
  readonly key: string;
  readonly data: string;
  readonly publisher: string;
  readonly url: string | null;
  readonly kind: string;
  readonly when: string | null;
  readonly readable: boolean;
  /** Why we can't read it, for one we can't. */
  readonly why: string | null;
}

/**
 * When a source was last read; for one we can't read, when that was last
 * confirmed. Null when neither is known.
 */
function whenOf(
  s: DataSource,
  t: TFunction<["region", "map"]>,
  retrievedOn: (iso: string) => string,
): string | null {
  if (s.status === "UNAVAILABLE") {
    return s.checkedOn
      ? t("map:countyView.sources.confirmed", {
          date: retrievedOn(s.checkedOn),
        })
      : null;
  }
  return s.lastReadAt ? retrievedOn(s.lastReadAt) : null;
}

/**
 * Every source behind the page in one table (#1635): each kind of data we
 * read from the county, then each publisher of its figures.
 */
export function SourcesTable({
  sources,
  failed,
  statistics,
}: Readonly<{
  sources: readonly DataSource[] | null;
  failed: boolean;
  statistics: readonly CountyStatistic[];
}>) {
  const { t } = useTranslation(["region", "map"]);
  const { retrievedOn } = useDates();
  const read: SourceRow[] = (sources ?? []).map((s) => ({
    key: `${s.dataType}|${s.publisherName}`,
    data: typeLabel(t, s.dataType),
    publisher: s.publisherName ?? "",
    url: s.publisherUrl,
    kind: s.method ? t(`region:dataSources.method.${s.method}`) : "",
    when: whenOf(s, t, retrievedOn),
    readable: s.status !== "UNAVAILABLE" && s.status !== "NOT_CONFIGURED",
    why:
      s.status === "UNAVAILABLE"
        ? t("map:countyView.sources.why", { reason: reasonText(t, s.reason) })
        : null,
  }));
  const published = new Map<string, CountyStatistic[]>();
  for (const s of statistics) {
    const group = published.get(s.sourceName) ?? [];
    group.push(s);
    published.set(s.sourceName, group);
  }
  const figures: SourceRow[] = Array.from(published.entries()).map(
    ([name, stats]) => ({
      key: `figures|${name}`,
      data: topicsOf(stats)
        .map((topic) => t(`map:countyView.sources.topics.${topic}`))
        .join(", "),
      publisher: name,
      url: stats[0].sourceUrl,
      kind: t("map:countyView.sources.published", {
        vintage: stats[0].vintage,
      }),
      when: retrievedOn(stats[0].retrievedAt),
      readable: true,
      why: null,
    }),
  );
  const rows = [...read, ...figures];
  return (
    <section aria-labelledby="county-sources">
      <h2 id="county-sources" className="font-serif text-xl text-content">
        {t("region:dataSources.title")}
      </h2>
      <p className="mt-2 max-w-prose text-sm text-content-dim">
        {t("region:dataSources.readNote")}
      </p>
      {failed && (
        <p role="status" className="mt-3 text-sm text-content-dim">
          {t("region:dataSources.failed")}
        </p>
      )}
      {rows.length > 0 && (
        <div className="mt-4 overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className={EYEBROW}>
              <tr>
                <th scope="col" className="px-4 py-3">
                  {t("map:countyView.sources.data")}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t("map:countyView.sources.publisher")}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t("map:countyView.sources.kind")}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t("map:countyView.sources.lastRead")}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t("map:countyView.sources.status")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row" className="px-4 py-3 font-semibold">
                    {row.data}
                  </th>
                  <td className="px-4 py-3">
                    {row.url ? (
                      <SourceLink
                        source={{
                          name: row.publisher,
                          url: row.url,
                          retrievedAt: "",
                        }}
                      >
                        {row.publisher}
                      </SourceLink>
                    ) : (
                      row.publisher
                    )}
                  </td>
                  <td className="px-4 py-3 text-content-dim">{row.kind}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {row.when ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${row.readable ? "bg-surface-sunk text-content" : "bg-warning-surface text-warning"}`}
                    >
                      {row.readable
                        ? t("map:countyView.sources.read")
                        : t("map:countyView.sources.cantRead")}
                    </span>
                    {row.why && (
                      <p className="mt-1 max-w-56 text-xs text-content-dim">
                        {row.why}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-sm">
        <Link href="/region/sources" className="underline underline-offset-2">
          {t("region:dataSources.everyCounty")}
        </Link>
      </p>
    </section>
  );
}
