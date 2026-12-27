import {
  actHasContent,
  boardInAct,
  type CountyFacts,
} from "@/lib/region/county-sections";
import {
  countyTabHref,
  countyTabs,
  tabOfSegment,
  type TabFacts,
} from "@/lib/region/county-tabs";

const NOTHING: TabFacts = {
  isHome: false,
  hasVoice: true,
  hasShape: false,
  boardLoaded: false,
  hasNextMeeting: false,
  hasNextElection: false,
  hasOwnSeat: false,
  hasLegislators: false,
  hasFigures: false,
  hasMoney: false,
};

describe("a county's tabs (#1635)", () => {
  it("always has the overview and the measures: the ballot needs only the threshold", () => {
    expect(countyTabs({ ...NOTHING, hasVoice: false })).toEqual([
      "overview",
      "measures",
    ]);
  });

  it("offers each other tab only with something sourced to show (§3)", () => {
    expect(
      countyTabs({
        ...NOTHING,
        boardLoaded: true,
        hasMoney: true,
        hasSources: true,
      }),
    ).toEqual(["overview", "representatives", "measures", "budget", "sources"]);
    expect(countyTabs({ ...NOTHING, hasFigures: true })).toContain("sources");
  });

  it("puts the overview at the county's own address, each other tab below it", () => {
    expect(countyTabHref("06087", "overview")).toBe("/region/county/06087");
    expect(countyTabHref("06087", "budget")).toBe(
      "/region/county/06087/budget",
    );
  });

  it("reads the tab from the address, and no tab from anything else", () => {
    expect(tabOfSegment(null)).toBe("overview");
    expect(tabOfSegment("measures")).toBe("measures");
    expect(tabOfSegment("overview")).toBeNull();
    expect(tabOfSegment("figures")).toBeNull();
  });
});

describe("the Act band (#1477, #1490)", () => {
  const facts: CountyFacts = NOTHING;

  it("has an Act band only with something to act on: a visitor always has where to find theirs (#1635)", () => {
    expect(actHasContent({ ...facts, isHome: true })).toBe(false);
    expect(actHasContent({ ...facts, isHome: false })).toBe(true);
    expect(
      actHasContent({ ...facts, isHome: true, hasNextMeeting: true }),
    ).toBe(true);
    expect(
      actHasContent({ ...facts, isHome: true, hasLegislators: true }),
    ).toBe(true);
    expect(
      actHasContent({ ...facts, isHome: true, hasNextElection: true }),
    ).toBe(true);
  });

  it("puts the board in your Act band only when no single seat is yours", () => {
    expect(boardInAct({ ...facts, isHome: true, boardLoaded: true })).toBe(
      true,
    );
    expect(
      boardInAct({
        ...facts,
        isHome: true,
        boardLoaded: true,
        hasOwnSeat: true,
      }),
    ).toBe(false);
    expect(boardInAct({ ...facts, boardLoaded: true })).toBe(false);
  });
});
