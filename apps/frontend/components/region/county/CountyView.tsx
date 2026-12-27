"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@apollo/client/react";
import { useTranslation } from "react-i18next";
import {
  GET_COUNTY_ACTIVITY,
  GET_NEXT_MEETING,
  GET_COUNTY_STATISTICS,
  GET_COUNTY_THRESHOLDS,
  GET_COUNTY_VIEW,
  GET_NEXT_ELECTION,
  GET_STATE_LEGISLATURE,
  type NextElectionData,
  type StateLegislatureData,
  type CountyActivityData,
  type NextMeetingData,
  type CountyStatisticsData,
  type CountyThresholdsData,
  type CountyViewData,
  type CountyBoard,
  type CountyMeeting,
  type CountyStatistic,
  type CountyThreshold,
} from "@/lib/graphql/counties";
import {
  activitySince,
  civicActivityOf,
  listOf,
  type CivicActivity,
} from "@/lib/region/county-figures";
import { isCountyFips, type CountyShapes } from "@/lib/shapes";
import { findByType } from "@/lib/region-stack";
import { useFreshQuery } from "@/lib/use-fresh-query";
import { countyHref } from "@/lib/region/counties";
import { useCountyShapesFileState } from "@/lib/shapes/use-shape-file";
import { actHasContent, type CountyFacts } from "@/lib/region/county-sections";
import { countyTabs, type CountyTab } from "@/lib/region/county-tabs";
import { moneyStakeOf, type MoneyStake } from "@/lib/region/county-decisions";
import { useCountySupervisorsStatus } from "@/lib/hooks/useCountySupervisors";
import {
  GET_COUNTY_DATA_SOURCES,
  sourcesOf,
  type CountyDataSourcesData,
  type DataSource,
} from "@/lib/graphql/data-sources";
import { useStateLegislatorsStatus } from "@/lib/hooks/useStateLegislators";
import { useJurisdictions } from "@/components/region/JurisdictionsContext";
import { ViewHeading } from "@/components/ui/ViewHeading";
import { Button } from "@/components/ui/Button";
import { LevelNav } from "@/components/region/LevelNav";
import { CountyShape } from "@/components/map/CountyShape";
import { ErrorState, LoadingSkeleton } from "@/components/region/ListStates";
import { useCountyLabel } from "@/components/region/statewide/useCountyLabel";
import { BoardProfiles } from "./BoardProfiles";
import { CountyTabNav, OverviewStrip, TabMissing } from "./CountyTabs";
import { useStripItems } from "./CountyTabContent";
import { ActionBand } from "./CountyBand";
import {
  BallotCards,
  BoardSummary,
  BudgetPanel,
  FigureTiles,
  MeasureCards,
  MeetingCard,
  SourcesTable,
  VoiceCard,
} from "./CountyPanels";
import { voiceOf, type Voice } from "@/lib/region/county-voice";
import { EveryFigure } from "./EveryFigure";

/**
 * Any county, for anyone (#1477), in tabs (#1635). Above them, on every tab,
 * what you can do (R3): in your own county your supervisor and legislators,
 * in another where to find yours; the next meeting in both. A tab, or a
 * card in it, without sourced data isn't rendered (§3).
 */
export function CountyView({
  fips,
  tab = "overview",
}: Readonly<{
  fips: string;
  /** The tab its address names (#1635); the county's own page is the overview. */
  tab?: CountyTab;
}>) {
  const { t } = useTranslation("map");
  const label = useCountyLabel();
  const valid = isCountyFips(fips);

  // Thresholds move with each certified election, the board with each new
  // member, and the figures with each year's sync: checked with the network
  // on every visit, keeping what the device holds when that fails (#1551).
  const thresholds = useFreshQuery<CountyThresholdsData>(
    GET_COUNTY_THRESHOLDS,
    { skip: !valid },
  );
  const view = useFreshQuery<CountyViewData>(GET_COUNTY_VIEW, {
    variables: { fips },
    skip: !valid,
  });
  // How many districts the state's chambers have, from its drawn map: moves
  // only when the lines are redrawn. Its own read; without it, the voice
  // section gives the board's share alone.
  const legislature = useFreshQuery<StateLegislatureData>(
    GET_STATE_LEGISLATURE,
    { variables: { fips }, skip: !valid },
  );
  // Its own read, so a failure here can't take the board and meetings with it.
  const stats = useFreshQuery<CountyStatisticsData>(GET_COUNTY_STATISTICS, {
    variables: { fips },
    skip: !valid,
  });
  // The next meeting: always from the network, as the election is. "Next"
  // moves with the date and its comment instructions change each meeting,
  // and the cache is persisted, so a cached answer could show a past one.
  const nextMeeting = useQuery<NextMeetingData>(GET_NEXT_MEETING, {
    variables: { fips },
    skip: !valid,
    fetchPolicy: "network-only",
  });
  // Meetings and measures: their own read, failing in their own theme.
  const activityRead = useQuery<CountyActivityData>(GET_COUNTY_ACTIVITY, {
    variables: { fips, since: activitySince() },
    skip: !valid,
  });
  // Where each kind of data comes from (#1600): its own read, so a failure
  // here takes nothing else with it, and is said at the foot.
  const sourcesRead = useFreshQuery<CountyDataSourcesData>(
    GET_COUNTY_DATA_SOURCES,
    { variables: { fips }, skip: !valid },
  );
  const shapeRead = useCountyShapesFileState(fips, !valid);
  const shapes = shapeRead.value;

  const { jurisdictions, homeFips, loading: placeLoading } = useJurisdictions();
  const isHome = homeFips === fips;
  // The next election: its date is the seats decision's "when" for anyone
  // (#1553); its deadlines are only your own county's Act band (Q10).
  // Always from the network: "next" moves with the date, and the cache is
  // persisted, so a cached answer could show a past election as next.
  const nextElection = useQuery<NextElectionData>(GET_NEXT_ELECTION, {
    variables: { fips },
    skip: !valid,
    fetchPolicy: "network-only",
  });
  const seat = useCountySupervisorsStatus({ skip: !isHome });
  const reps = useStateLegislatorsStatus(isHome ? jurisdictions : []);
  const supervisors = seat.supervisors;
  const legislators = reps.legislators;
  useFollowHomeCounty(fips, homeFips);

  const county = useMemo(
    () =>
      thresholds.data?.countyThresholds.find((c) => c.fips === fips) ?? null,
    [thresholds.data, fips],
  );

  if (!valid || (!thresholds.loading && !county && !thresholds.error)) {
    return <CountyNotFound />;
  }
  // The county's own record couldn't be read: say so, rather than wait on
  // a skeleton that will never resolve.
  // Or its board and meetings couldn't be: also an error, not a county that
  // seems to have no board (§3 hides what has no source, so a failed read
  // would otherwise look like a real absence).
  if ((thresholds.error && !county) || view.error) {
    return <ErrorState entity={t("countyView.entity")} />;
  }
  // Wait for the reader's own seat and legislators too, so the page doesn't
  // render "your board" and then narrow it to one seat a moment later. And
  // for the county's outline, whatever its proportions, so the shape isn't
  // inserted into a page that has already drawn (#1111).
  const waiting = anyLoading([
    { loading: !shapeRead.settled },
    thresholds,
    view,
    nextMeeting,
    stats,
    legislature,
    activityRead,
    nextElection,
    sourcesRead,
    { loading: placeLoading },
    seat,
    reps,
  ]);
  if (waiting || !county) {
    return <LoadingSkeleton count={4} height="h-20" />;
  }

  const board = view.data?.countyBoard;
  const meeting = nextMeeting.data?.upcomingMeetings[0] ?? null;
  // A failed read is said where the meeting would be, not shown as none.
  const meetingFailed = Boolean(nextMeeting.error);
  const electionFailed = isHome && Boolean(nextElection.error);
  const upcoming = nextElection.data?.nextElection ?? null;
  const election = isHome ? upcoming : null;
  const ownSeat = isHome ? ownSeatOf(board, supervisors) : null;

  // The reader's own supervisor district, from where they live, filled on
  // the map (#1553). Only in their own county; the map draws it only if it
  // is one of the county's districts.
  const ownDistrictId = isHome
    ? findByType(jurisdictions, "COUNTY_SUPERVISOR_DISTRICT")?.jurisdiction.id
    : undefined;
  const statistics = stats.data?.countyStatistics ?? [];
  const loadedBoard = board?.loaded ? board : null;
  const seatCount = loadedBoard?.seatCount ?? 0;
  const voice = voiceOf(
    county,
    statistics,
    seatCount,
    legislature.data?.stateLegislature?.chambers ?? [],
  );
  const activity = civicActivityOf(activityRead.data);
  const activityFailed = Boolean(activityRead.error);
  const facts: CountyFacts = {
    isHome,
    hasVoice: voice !== null,
    hasShape: shapes !== null,
    boardLoaded: Boolean(board?.loaded),
    hasNextMeeting: meeting !== null || meetingFailed,
    // A failed read is said in the band, not shown as no election.
    hasNextElection: election !== null || electionFailed,
    hasOwnSeat: ownSeat !== null,
    hasLegislators: legislators.length > 0,
    hasFigures:
      Boolean(stats.error) ||
      listOf(statistics).some((row) => row.kind === "figure") ||
      activityFailed ||
      activity !== null,
  };
  const dataSources = sourcesRead.data?.countyDataSources ?? null;
  const sourcesFailed = Boolean(sourcesRead.error) && !dataSources;
  const money = moneyStakeOf(statistics);
  const tabs = countyTabs({
    ...facts,
    hasSources: dataSources !== null || sourcesFailed,
    hasMoney: money !== null,
  });
  const name = label(county.name);
  const panel: PanelInput = {
    tab,
    tabs,
    county,
    statistics,
    statsFailed: Boolean(stats.error),
    board: loadedBoard,
    boardSaved: view.stale,
    boardSources: sourcesOf(dataSources, "representatives"),
    voice,
    voiceSaved: thresholds.stale || stats.stale || legislature.stale,
    thresholdsSaved: thresholds.stale,
    meeting,
    activity,
    activityFailed,
    money,
    sources: dataSources?.sources ?? null,
    sourcesFailed,
    shapes,
    ownDistrictId,
  };

  return (
    <article>
      <LevelNav
        current="COUNTY"
        county={{ fips: county.fips, name: county.name }}
        compact
      />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <ViewHeading className="font-serif text-4xl text-content">
            {name}
          </ViewHeading>
          <p className="mt-1 text-sm">
            <Link
              href="/region/counties"
              className="underline underline-offset-2"
            >
              {t("countyView.allCounties")}
            </Link>
          </p>
        </div>
        <MakeHomeCounty fips={county.fips} />
      </header>
      {actHasContent(facts) && (
        <ActionBand
          input={{
            fips: county.fips,
            isHome,
            ownSeat,
            boardLoaded: Boolean(board?.loaded),
            boardSaved: ownSeat ? seat.saved : view.stale,
            homeHref: isHome ? null : homeHrefOf(homeFips),
            meeting,
            meetingFailed,
            election,
            electionFailed,
            legislators,
          }}
        />
      )}
      <CountyTabNav fips={county.fips} tabs={tabs} current={tab} />
      {tabs.includes(tab) ? (
        <div
          className="mt-6 flex flex-col gap-6"
          data-testid="county-sections"
          data-tab={tab}
        >
          <TabPanel input={panel} />
        </div>
      ) : (
        <TabMissing fips={county.fips} />
      )}
    </article>
  );
}

/** Where a visitor's own county is, if they've told us. */
function homeHrefOf(homeFips: string | null | undefined): string | null {
  return homeFips ? countyHref(homeFips) : null;
}

/** Whether any of the page's reads is still out. */
function anyLoading(reads: readonly { loading: boolean }[]): boolean {
  return reads.some((read) => read.loading);
}

/**
 * Your own seat only where district lines place you in one (§2.9). The seat
 * lookup returns the whole board when it can't place you, so one row means
 * "yours" only on a board with more than one seat.
 */
function ownSeatOf<T>(
  board: CountyViewData["countyBoard"] | undefined,
  supervisors: readonly T[],
): T | null {
  if (!board?.districtLinesLoaded || board.seatCount <= 1) return null;
  return supervisors.length === 1 ? supervisors[0] : null;
}

/** What a tab's panel is drawn from: everything the page has read. */
interface PanelInput {
  readonly tab: CountyTab;
  readonly tabs: readonly CountyTab[];
  readonly county: CountyThreshold;
  readonly statistics: readonly CountyStatistic[];
  readonly statsFailed: boolean;
  readonly board: CountyBoard | null;
  readonly boardSaved: boolean;
  readonly boardSources: readonly DataSource[];
  readonly voice: Voice | null;
  /** The voice's figures are the device's saved copy (#1551). */
  readonly voiceSaved: boolean;
  /** The threshold is the device's saved copy (#1551). */
  readonly thresholdsSaved: boolean;
  readonly meeting: CountyMeeting | null;
  readonly activity: CivicActivity | null;
  readonly activityFailed: boolean;
  readonly money: MoneyStake | null;
  readonly sources: readonly DataSource[] | null;
  readonly sourcesFailed: boolean;
  readonly shapes: CountyShapes | null;
  readonly ownDistrictId: string | undefined;
}

/** The tab's own content, as the design draws it (#1635). */
function TabPanel({ input }: Readonly<{ input: PanelInput }>) {
  switch (input.tab) {
    case "overview":
      return <OverviewPanel input={input} />;
    case "representatives":
      return input.board ? (
        <div data-section="board" className="flex flex-col gap-4">
          <BoardSummary
            seatCount={input.board.seatCount}
            districts={input.board.districtLinesLoaded}
            voice={input.voice}
            statistics={input.statistics}
          />
          <BoardProfiles
            members={input.board.members}
            seatCount={input.board.seatCount}
            saved={input.boardSaved}
            sources={input.boardSources}
          />
        </div>
      ) : null;
    case "measures":
      return (
        <>
          <div data-section="ballot">
            <BallotCards
              county={input.county}
              statistics={input.statistics}
              activity={input.activity}
              saved={input.thresholdsSaved}
            />
          </div>
          {(input.activityFailed ||
            (input.activity?.ballots.length ?? 0) > 0) && (
            <div data-section="measures">
              <MeasureCards
                activity={input.activity}
                failed={input.activityFailed}
              />
            </div>
          )}
        </>
      );
    case "budget":
      return input.money ? (
        <div data-section="budget">
          <BudgetPanel money={input.money} />
        </div>
      ) : null;
    case "sources":
      return <SourcesPanel input={input} />;
  }
}

/**
 * The overview: a card for each other tab, the map beside the next meeting
 * and how far your voice carries, then the county's figures at a glance.
 */
function OverviewPanel({ input }: Readonly<{ input: PanelInput }>) {
  const items = useStripItems({
    tabs: input.tabs.filter((t) => t !== "overview"),
    county: input.county,
    seatCount: input.board?.seatCount ?? 0,
    voice: input.voice,
    activity: input.activity,
    money: input.money,
    sources: input.sources,
  });
  const side = input.meeting !== null || input.voice !== null;
  return (
    <>
      <OverviewStrip fips={input.county.fips} items={items} />
      {(input.shapes || side) && (
        <div className="grid gap-4 min-[1000px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          {input.shapes && (
            <div
              data-section="shape"
              className="rounded-lg border border-line bg-surface p-5"
            >
              <CountyShape
                shapes={input.shapes}
                highlightId={input.ownDistrictId}
              />
            </div>
          )}
          {side && (
            <div className="flex flex-col gap-4" data-section="voice">
              <MeetingCard meeting={input.meeting} />
              <VoiceCard voice={input.voice} saved={input.voiceSaved} />
            </div>
          )}
        </div>
      )}
      {(input.statsFailed || input.statistics.length > 0) && (
        <div data-section="figures-glance">
          <FigureTiles
            fips={input.county.fips}
            statistics={input.statistics}
            failed={input.statsFailed}
          />
        </div>
      )}
    </>
  );
}

/** Every source in one table, then every figure with its own, folded. */
function SourcesPanel({ input }: Readonly<{ input: PanelInput }>) {
  const { t } = useTranslation("map");
  const hasFigures =
    input.statsFailed ||
    input.activityFailed ||
    input.activity !== null ||
    input.statistics.length > 0;
  return (
    <>
      {(input.sources ||
        input.sourcesFailed ||
        input.statistics.length > 0) && (
        <div data-section="sources">
          <SourcesTable
            sources={input.sources}
            failed={input.sourcesFailed}
            statistics={input.statistics}
          />
        </div>
      )}
      {hasFigures && (
        <details data-section="figures" className="group">
          <summary className="cursor-pointer font-semibold underline underline-offset-2">
            {t("countyView.figures.title")}
          </summary>
          <div className="mt-4">
            <EveryFigure
              county={input.county}
              statistics={input.statistics}
              seatCount={input.board?.seatCount ?? 0}
              failed={input.statsFailed}
              activity={input.activity}
              activityFailed={input.activityFailed}
            />
          </div>
        </details>
      )}
    </>
  );
}

/**
 * A reader who changes their location from their own county's page goes to
 * their new county, rather than staying on the old one as a visitor (#1477).
 * Only after a change: a page opened for another county stays put.
 */
function useFollowHomeCounty(fips: string, homeFips: string | null) {
  const router = useRouter();
  // Per county: a page reused for another county starts afresh.
  const wasHome = useRef<{ fips: string; home: boolean }>({
    fips,
    home: homeFips === fips,
  });
  useEffect(() => {
    if (wasHome.current.fips !== fips) {
      wasHome.current = { fips, home: homeFips === fips };
      return;
    }
    if (homeFips === fips) {
      wasHome.current.home = true;
      return;
    }
    if (wasHome.current.home && homeFips) router.replace(countyHref(homeFips));
  }, [fips, homeFips, router]);
}

/**
 * "I live here", for a visitor who hasn't said where they live (#1479): the
 * shortest way to step 1 of the where-flow, from the county they're on.
 * Only the county's public code is kept, on this device. Nothing for a
 * signed-in reader, whose county is their address, or a visitor who
 * already has one (the header's location chip changes it).
 */
function MakeHomeCounty({ fips }: Readonly<{ fips: string }>) {
  const { t } = useTranslation("map");
  const { source, homeFips, setCounty } = useJurisdictions();
  const [saved, setSaved] = useState(false);
  // The button goes once the county is yours, and the page reorders around
  // it: focus moves to the line saying what happened as it appears, rather
  // than falling to the top of the document with the button.
  const focusOnMount = useCallback(
    (el: HTMLParagraphElement | null) => el?.focus(),
    [],
  );

  if (source !== "device") return null;
  if (saved && homeFips === fips) {
    return (
      <p
        ref={focusOnMount}
        tabIndex={-1}
        className="mt-3 text-sm text-content-dim focus:outline-none"
      >
        {t("countyView.madeHome")}
      </p>
    );
  }
  if (homeFips) return null;
  return (
    <Button
      size="sm"
      variant="secondary"
      className="mt-3"
      onClick={() => {
        setCounty(fips);
        setSaved(true);
      }}
    >
      {t("countyView.makeHome")}
    </Button>
  );
}

function CountyNotFound() {
  const { t } = useTranslation("map");
  return (
    <div>
      <ViewHeading className="font-serif text-3xl text-content">
        {t("countyView.notFound.title")}
      </ViewHeading>
      <p className="mt-3 text-content-dim">{t("countyView.notFound.body")}</p>
      <p className="mt-4">
        <Link href="/region/counties" className="underline underline-offset-2">
          {t("countyView.allCounties")}
        </Link>
      </p>
    </div>
  );
}
