"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";
import { useGovernmentNames } from "@/lib/region/government-names";
import type {
  CountyBoardMember,
  CountyMeeting,
  NextElection,
} from "@/lib/graphql/counties";
import type { Representative } from "@/lib/graphql/region";
import { countyTabHref } from "@/lib/region/county-tabs";
import { useDates } from "@/lib/use-dates";
import { SavedCopyNote } from "@/components/region/SavedCopyNote";
import { ElectionBlock, plainEmail } from "./CountySections";
import { PublicComment } from "./PublicComment";

/** What the band is drawn from: the reader, their seat and the calendar. */
export interface BandInput {
  readonly fips: string;
  readonly isHome: boolean;
  /** Their own supervisor, when their district resolved to one seat. */
  readonly ownSeat: Representative | CountyBoardMember | null;
  /** The board is loaded: a reader without one seat writes to any member. */
  readonly boardLoaded: boolean;
  readonly boardSaved: boolean;
  /** Where their own county's page is, when it is another. */
  readonly homeHref: string | null;
  readonly meeting: CountyMeeting | null;
  readonly meetingFailed: boolean;
  /** The next election, your own county only (Q10). */
  readonly election: NextElection | null;
  readonly electionFailed: boolean;
  /** Your state legislators, your own county only. */
  readonly legislators: readonly Representative[];
}

/** One cell of the band: a small label, then what it says. */
function Cell({
  label,
  children,
}: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <h3 className="font-sans font-semibold text-content-dim">{label}</h3>
      {children}
    </div>
  );
}

/**
 * Who represents you, or how to find out (R3). In your own county with one
 * seat, your supervisor; with none placed, the whole board on its tab; in
 * any other county, where your own is.
 */
function SeatCell({ input }: Readonly<{ input: BandInput }>) {
  const { t } = useTranslation("map");
  const { boardMember } = useGovernmentNames();
  const label = t("countyView.act.yourSupervisor", { boardMember });
  const { ownSeat } = input;
  if (input.isHome && ownSeat) {
    const email = plainEmail(ownSeat.contactInfo?.email);
    return (
      <Cell label={label}>
        {input.boardSaved && <SavedCopyNote />}
        <p>
          <Link
            href={`/region/representatives/${encodeURIComponent(ownSeat.id)}`}
            prefetch={false}
            className="font-semibold text-content underline-offset-2 hover:underline"
          >
            {ownSeat.name}
          </Link>
          <span className="text-content-dim">
            {" · "}
            {t("countyView.board.district", { district: ownSeat.district })}
          </span>
        </p>
        {email && (
          <a
            href={`mailto:${email}`}
            className="block break-words underline underline-offset-2"
          >
            {email}
          </a>
        )}
      </Cell>
    );
  }
  if (input.isHome && input.boardLoaded) {
    return (
      <Cell label={t("countyView.act.yourBoard")}>
        <Link
          href={countyTabHref(input.fips, "representatives")}
          prefetch={false}
          className="font-semibold underline underline-offset-2"
        >
          {t("countyView.band.everyMember")}
        </Link>
      </Cell>
    );
  }
  if (input.isHome) return null;
  return (
    <Cell label={label}>
      {input.homeHref && (
        <p className="text-content-dim">
          {t("countyView.band.yoursElsewhere", { boardMember })}
        </p>
      )}
      <Link
        href={input.homeHref ?? "/region/where"}
        prefetch={false}
        className="font-semibold underline underline-offset-2"
      >
        {input.homeHref
          ? t("countyView.decisions.visitor.goHome")
          : t("countyView.band.findYours")}
      </Link>
    </Cell>
  );
}

/** The next board meeting, and how to comment at it when its agenda says. */
function MeetingCell({ input }: Readonly<{ input: BandInput }>) {
  const { t } = useTranslation("map");
  const { formatDate } = useDates();
  const { meeting } = input;
  if (!meeting && !input.meetingFailed) return null;
  return (
    <Cell label={t("countyView.act.nextMeeting")}>
      {meeting ? (
        <>
          <p className="font-semibold text-content">
            {formatDate(meeting.scheduledAt)}
          </p>
          {meeting.agendaUrl?.startsWith("https://") && (
            <a
              href={meeting.agendaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              {t("countyView.act.agenda")}
            </a>
          )}
          {input.isHome && meeting.publicComment && (
            <details>
              <summary className="cursor-pointer font-semibold underline underline-offset-2">
                {t("countyView.act.howToComment")}
              </summary>
              <PublicComment comment={meeting.publicComment} />
            </details>
          )}
        </>
      ) : (
        <p role="status" className="text-content-dim">
          {t("countyView.act.meetingFailed")}
        </p>
      )}
    </Cell>
  );
}

function LegislatorsCell({
  legislators,
}: Readonly<{ legislators: readonly Representative[] }>) {
  const { t } = useTranslation("map");
  if (legislators.length === 0) return null;
  return (
    <Cell label={t("countyView.act.legislators")}>
      <ul className="space-y-0.5">
        {legislators.map((rep) => (
          <li key={rep.id}>
            <Link
              href={`/region/representatives/${encodeURIComponent(rep.id)}`}
              prefetch={false}
              className="font-semibold text-content underline-offset-2 hover:underline"
            >
              {rep.name}
            </Link>
            <span className="text-content-dim">
              {" · "}
              {t("countyView.act.seat", {
                chamber: rep.chamber,
                district: rep.district,
              })}
            </span>
          </li>
        ))}
      </ul>
    </Cell>
  );
}

/**
 * "What you can do" (R3, #1635): above the tabs, so it is on every one. Who
 * represents you (or how to find out), the next meeting and how to comment,
 * and in your own county the next election and your state legislators.
 */
export function ActionBand({ input }: Readonly<{ input: BandInput }>) {
  const { t } = useTranslation("map");
  return (
    <section
      aria-labelledby="county-act"
      data-section="act"
      className="mt-6 flex flex-col gap-4 rounded-lg border-l-[3px] border-accent bg-surface-sunk p-5 min-[900px]:flex-row min-[900px]:gap-8"
    >
      <h2
        id="county-act"
        className="font-serif text-lg text-content min-[900px]:w-36 min-[900px]:flex-none"
      >
        {t("countyView.act.title")}
      </h2>
      <div className="grid flex-1 gap-4 min-[640px]:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
        <SeatCell input={input} />
        <MeetingCell input={input} />
        {input.isHome && input.election && (
          <ElectionBlock election={input.election} />
        )}
        {input.isHome && !input.election && input.electionFailed && (
          <Cell label={t("countyView.act.nextElection")}>
            <p role="status" className="text-content-dim">
              {t("countyView.act.electionFailed")}
            </p>
          </Cell>
        )}
        {input.isHome && <LegislatorsCell legislators={input.legislators} />}
      </div>
    </section>
  );
}
