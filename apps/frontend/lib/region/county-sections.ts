/**
 * The sections a county's page is built from, and the facts that decide
 * which it shows (#1477, plan §2.7, §2.9, §3). Which tab holds each is
 * `county-tabs.ts` (#1635).
 *
 * Pure, so "no source, no display" is a property a test can state: a
 * section is listed only when it has sourced data. A county with nothing
 * but its threshold gets the ballot decision and nothing else: no empty
 * heading, no "not available yet".
 */

export type CountySection =
  /** Your county: what you can do, first (R3). */
  | "act"
  /**
   * How far your voice carries, with the next chance to be heard (#1553,
   * R8): what "Where your effort counts" became.
   */
  | "voice"
  | "shape"
  | "board"
  /**
   * The board's decisions, each with its stake and the reader's move
   * (#1553, R8). The ballot decision needs only the county's threshold, so a
   * county page always has it.
   */
  | "decisions"
  /** Every figure, with its source, at the foot (#1553, R8). */
  | "figures"
  /**
   * Where each kind of data comes from, and what we can't read and why
   * (#1600): last, for a county this node covers. A kind of data we can't
   * read is said here, so it never looks like a county with nothing to
   * report.
   */
  | "sources";

export interface CountyFacts {
  /** Is this the reader's own county? */
  readonly isHome: boolean;
  /**
   * Residents per seat can be worked out: a sourced population and a loaded
   * roster. With the next meeting, what "How far your voice carries" holds.
   */
  readonly hasVoice: boolean;
  readonly hasShape: boolean;
  /** A board roster is loaded for this county. */
  readonly boardLoaded: boolean;
  readonly hasNextMeeting: boolean;
  /** The next election is on its calendar (your county's Act band, #1490). */
  readonly hasNextElection: boolean;
  /** Your own supervisor resolved to one seat (your county only). */
  readonly hasOwnSeat: boolean;
  /** Your state legislators resolved (your county only). */
  readonly hasLegislators: boolean;
  /**
   * The list of every figure has something to show: a loaded figure, the
   * meetings or measures, or a read that failed, which it says rather than
   * showing none (#1553).
   */
  readonly hasFigures: boolean;
  /** This node covers the county: it has data sources, or their read failed. */
  readonly hasSources?: boolean;
}

/**
 * Whether your county's Act band has anything to act on. The board's
 * contacts count: without district lines, the band lists the whole board
 * rather than "find yours" (§2.9).
 */
export function actHasContent(facts: CountyFacts): boolean {
  // A visitor is always told where to find their own (#1635); the band also
  // carries the next meeting.
  return (
    !facts.isHome ||
    facts.hasNextMeeting ||
    facts.hasNextElection ||
    facts.hasOwnSeat ||
    facts.boardLoaded ||
    facts.hasLegislators
  );
}

/**
 * Where the board's contacts go in your county: in the Act band when no
 * single seat is yours, so the band always says who to contact; then the
 * board isn't listed a second time below.
 */
export function boardInAct(facts: CountyFacts): boolean {
  return facts.isHome && facts.boardLoaded && !facts.hasOwnSeat;
}
