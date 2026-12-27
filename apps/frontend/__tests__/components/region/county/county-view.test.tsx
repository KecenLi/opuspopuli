import { fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { useQuery } from "@apollo/client/react";
import "@/lib/i18n";
import { CountyView } from "@/components/region/county/CountyView";
import {
  GET_COUNTY_ACTIVITY,
  GET_COUNTY_STATISTICS,
  GET_COUNTY_THRESHOLDS,
  GET_COUNTY_VIEW,
  GET_NEXT_ELECTION,
  GET_NEXT_MEETING,
  type NextElection,
  type CountyActivityData,
  type CountyStatistic,
  type CountyBoard,
  type CountyMeeting,
  type CountyThreshold,
} from "@/lib/graphql/counties";
import {
  COUNTY_SUPERVISORS_AT,
  GET_REPRESENTATIVES_BY_DISTRICTS,
  MY_COUNTY_SUPERVISORS,
} from "@/lib/graphql/region";
import type { CountyShapes } from "@/lib/shapes";
import { resetFreshQueries } from "@/lib/use-fresh-query";
import { GET_COUNTY_DATA_SOURCES } from "@/lib/graphql/data-sources";

// What this device's cache holds, read when a refresh fails (#1536).
const mockReadQuery = jest.fn();
jest.mock("@apollo/client/react", () => ({
  useQuery: jest.fn(),
  useApolloClient: () => ({ readQuery: mockReadQuery }),
}));
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));
jest.mock("next/link", () => {
  return function MockLink({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode;
    href: string;
  }) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  };
});

let mockShapes: CountyShapes | null = null;
let mockShapeSettled = true;
jest.mock("@/lib/shapes/use-shape-file", () => ({
  useCountyShapesFileState: () => ({
    value: mockShapes,
    settled: mockShapeSettled,
  }),
}));
// The drawing has its own tests; here only whether it's on the page.
jest.mock("@/components/map/CountyShape", () => ({
  CountyShape: ({ highlightId }: { highlightId?: string }) => (
    <div data-testid="county-shape" data-highlight={highlightId ?? ""} />
  ),
}));

let mockPlace: {
  jurisdictions: unknown[];
  loading: boolean;
  source: "account" | "device" | null;
  /** A county chosen without districts (#1479); else the districts'. */
  homeFips?: string | null;
} = { jurisdictions: [], loading: false, source: null };
const mockSetCounty = jest.fn();
jest.mock("@/components/region/JurisdictionsContext", () => ({
  useJurisdictions: () => ({
    ...mockPlace,
    homeFips:
      mockPlace.homeFips ??
      jest
        .requireActual("../../../utils/home-fips")
        .homeFipsOf(mockPlace.jurisdictions),
    setCounty: mockSetCounty,
  }),
}));

const mockUseQuery = useQuery as jest.Mock;

const SONOMA: CountyThreshold = {
  fips: "06097",
  name: "Sonoma County",
  gubernatorialVotes: 197_460,
  gubernatorialYear: 2022,
  registeredVoters: 330_000,
  population: 485_375,
  populationSource: "https://census.example/co-est2024.csv",
  populationAsOf: "2024-07-01T00:00:00.000Z",
  signaturesRequired: 19_746,
  shareOfRegistered: 0.0598,
  rank: 50,
  cheapestNeighbor: null,
  sourceUrl: "https://sos.example/sov.xlsx",
  retrievedAt: "2026-09-04T14:07:08.852Z",
};
const ALPINE: CountyThreshold = {
  ...SONOMA,
  fips: "06003",
  name: "Alpine County",
  population: 1_099,
  signaturesRequired: 62,
  legalBasis: {
    citation: "Example Elections Code §100",
    url: "https://law.example.gov/100",
  },
};

const member = (id: string, district: string) => ({
  id,
  name: `Member ${district}`,
  district,
  contactInfo: {
    email: `d${district}@county.example`,
    offices: [{ name: "Office", phone: "(707) 565-2241" }],
  },
});

const BOARD: CountyBoard = {
  fips: "06097",
  loaded: true,
  seatCount: 5,
  districtLinesLoaded: true,
  members: ["1", "2", "3", "4", "5"].map((d) => member(`m${d}`, d)),
};
const NO_BOARD: CountyBoard = {
  fips: "06003",
  loaded: false,
  seatCount: 0,
  districtLinesLoaded: false,
  members: [],
};
const MEETING: CountyMeeting = {
  id: "mt",
  title: "Regular Meeting",
  body: "Board of Supervisors",
  scheduledAt: "2026-12-08T00:00:00.000Z",
  agendaUrl: "https://county.example/agenda",
};

const row = (id: string, type: string, name: string, fipsCode?: string) => ({
  resolvedBy: "device",
  resolvedAt: "",
  jurisdiction: {
    id,
    name,
    type,
    level: "DISTRICT",
    stateCode: "CA",
    fipsCode,
  },
});
const LOCATED_IN_SONOMA = [
  row("c", "COUNTY", "Sonoma County", "06097"),
  row(
    "s",
    "COUNTY_SUPERVISOR_DISTRICT",
    "Sonoma County Supervisorial District 3",
  ),
  row("a", "STATE_ASSEMBLY_DISTRICT", "California State Assembly District 2"),
  row("n", "STATE_SENATE_DISTRICT", "California State Senate District 2"),
];

interface Answers {
  board?: CountyBoard;
  meetings?: CountyMeeting[];
  meetingsError?: boolean;
  seat?: unknown[];
  thresholdsError?: boolean;
  /** The thresholds' check failed, leaving the device's saved copy. */
  thresholdsSaved?: boolean;
  viewError?: boolean;
  /** The board's check failed, leaving the device's saved copy. */
  viewSaved?: boolean;
  seatLoading?: boolean;
  statistics?: CountyStatistic[];
  statisticsError?: boolean;
  election?: NextElection | null;
  electionError?: boolean;
  activity?: CountyActivityData;
  activityError?: boolean;
}

/** No meetings or measures in the record: the default county. */
const NO_ACTIVITY: CountyActivityData = {
  meetingsCount: null,
  countyMeasures: { loaded: false, elections: [] },
};

/**
 * A read's answer: its data, or a failure. A saved copy is the data beside a
 * failure, as Apollo keeps the cached answer when its check fails (#1551).
 */
function answered({
  data,
  failed,
  saved = false,
}: {
  data: unknown;
  failed: boolean;
  saved?: boolean;
}) {
  if (failed)
    return { data: undefined, loading: false, error: new Error("down") };
  return {
    data,
    loading: false,
    error: saved ? new Error("offline") : undefined,
  };
}

/** The reader lives in Sonoma, on this device. */
function homeInSonoma() {
  mockPlace = {
    jurisdictions: LOCATED_IN_SONOMA,
    loading: false,
    source: "device",
  };
}

function answer({
  board = NO_BOARD,
  meetings = [],
  meetingsError = false,
  seat = [],
  thresholdsError = false,
  thresholdsSaved = false,
  viewError = false,
  viewSaved = false,
  seatLoading = false,
  alpine = ALPINE,
  statistics = [],
  statisticsError = false,
  election = null,
  electionError = false,
  activity = NO_ACTIVITY,
  activityError = false,
}: Answers & { alpine?: CountyThreshold } = {}) {
  // The page's own reads: each answered with its data, or failed.
  const reads = new Map<
    unknown,
    { data: unknown; failed: boolean; saved?: boolean }
  >([
    [
      GET_NEXT_ELECTION,
      { data: { nextElection: election }, failed: electionError },
    ],
    [
      GET_COUNTY_STATISTICS,
      { data: { countyStatistics: statistics }, failed: statisticsError },
    ],
    [GET_COUNTY_ACTIVITY, { data: activity, failed: activityError }],
    [
      GET_COUNTY_THRESHOLDS,
      {
        data: { countyThresholds: [alpine, SONOMA] },
        failed: thresholdsError,
        saved: thresholdsSaved,
      },
    ],
    [
      GET_COUNTY_VIEW,
      { data: { countyBoard: board }, failed: viewError, saved: viewSaved },
    ],
    [
      GET_NEXT_MEETING,
      { data: { upcomingMeetings: meetings }, failed: meetingsError },
    ],
  ]);
  mockUseQuery.mockImplementation(
    (document: unknown, options: { skip?: boolean } = {}) => {
      if (options.skip) return { data: undefined, loading: false };
      const read = reads.get(document);
      if (read) return answered(read);
      if (document === COUNTY_SUPERVISORS_AT) {
        return seatLoading
          ? { data: undefined, loading: true }
          : { data: { countySupervisorsAt: seat }, loading: false };
      }
      if (document === GET_REPRESENTATIVES_BY_DISTRICTS) {
        return {
          data: {
            representativesByDistricts: [
              {
                id: "a2",
                name: "Jim Wood",
                chamber: "Assembly",
                district: "2",
              },
            ],
          },
          loading: false,
        };
      }
      return { data: undefined, loading: false };
    },
  );
}

const tabNames = () =>
  within(screen.getByRole("navigation", { name: "County sections" }))
    .getAllByRole("link")
    .map((a) => a.textContent);

const sections = () =>
  Array.from(
    screen.getByTestId("county-sections").querySelectorAll("[data-section]"),
  ).map((el) => el.getAttribute("data-section"));

beforeEach(() => {
  jest.clearAllMocks();
  mockReplace.mockReset();
  mockReadQuery.mockReset();
  // Each test is a fresh page load: nothing checked yet (#1551).
  resetFreshQueries();
  mockShapes = null;
  mockShapeSettled = true;
  mockPlace = { jurisdictions: [], loading: false, source: null };
});

describe("CountyView: the law and what qualifying means (#1113)", () => {
  it("cites the statute the region names, linked to its text", () => {
    answer();
    render(<CountyView fips="06003" tab="measures" />);

    const law = screen.getByRole("link", {
      name: "Example Elections Code §100",
    });
    expect(law).toHaveAttribute("href", "https://law.example.gov/100");
    expect(law.closest("p")).toHaveTextContent(
      "Set by Example Elections Code §100.",
    );
    expect(
      screen.getByText(
        "Qualifying a measure is not passing one: the voters decide.",
      ),
    ).toBeInTheDocument();
  });

  it("cites no law the record doesn't have, and still says qualifying isn't passing", () => {
    answer({ alpine: { ...ALPINE, legalBasis: null } });
    render(<CountyView fips="06003" tab="measures" />);

    expect(screen.queryByText(/Set by/)).not.toBeInTheDocument();
    expect(screen.getByText(/is not passing one/)).toBeInTheDocument();
  });

  it("refuses a link that isn't https", () => {
    answer({
      alpine: {
        ...ALPINE,
        legalBasis: { citation: "Code §1", url: "javascript:alert(1)" },
      },
    });
    render(<CountyView fips="06003" tab="measures" />);

    expect(screen.queryByText(/Set by/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Code §1" })).toBeNull();
  });
});

describe("CountyView (#1477)", () => {
  it("renders a county with only its threshold as its ballot decision alone (plan §3, #1553)", () => {
    answer();
    render(<CountyView fips="06003" tab="measures" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Alpine County" }),
    ).toBeInTheDocument();
    expect(tabNames()).toEqual(["Overview", "Measures"]);
    expect(sections()).toEqual(["ballot"]);
    // No board, so no residents-per-seat figure, and no empty headings.
    expect(screen.queryByText(/Residents per seat/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: /The board/ }),
    ).not.toBeInTheDocument();
    // What you can do, on every county: here, how to find your own.
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["What you can do", "You can go around the board"]);
    expect(
      screen.getByRole("link", {
        name: "Tell us where you live to see who represents you.",
      }),
    ).toHaveAttribute("href", "/region/where");
    expect(screen.getByText(/^62 signatures/)).toBeInTheDocument();
  });

  it("reads another county's outline beside its next meeting and voice, then its board on its own tab (R8, Q10)", () => {
    mockShapes = { fips: "06097" } as CountyShapes;
    answer({ board: BOARD, meetings: [MEETING] });
    const { unmount } = render(<CountyView fips="06097" />);

    expect(sections()).toEqual(["shape", "voice"]);
    expect(
      screen.getByRole("region", { name: "Next board meeting" }),
    ).toHaveTextContent("Regular Meeting");
    const voice = screen.getByRole("region", {
      name: "How far your voice carries",
    });
    // 485,375 people over 5 seats.
    expect(within(voice).getByText("1 in 97,075")).toBeInTheDocument();
    // The fewer people an official represents, the longer the bar: the
    // board's is full and every other is shorter.
    const widths = Array.from(
      voice.querySelectorAll<HTMLElement>("dd[aria-hidden] > span"),
    ).map((bar) => Number.parseFloat(bar.style.width));
    expect(widths[0]).toBe(100);
    expect(widths.slice(1).every((w) => w < 100)).toBe(true);
    // Another county: no seat of yours, and no legislators (Q10), but its
    // next meeting and its agenda.
    const act = screen.getByRole("region", { name: "What you can do" });
    expect(within(act).getByRole("link", { name: "Agenda" })).toHaveAttribute(
      "href",
      "https://county.example/agenda",
    );
    expect(
      within(act).queryByText("Your state legislators"),
    ).not.toBeInTheDocument();
    unmount();

    render(<CountyView fips="06097" tab="representatives" />);
    expect(sections()).toEqual(["board"]);
    const board = screen.getByRole("region", { name: "The board: 5 seats" });
    expect(within(board).getAllByRole("listitem")).toHaveLength(5);
    expect(
      within(board).getByRole("link", { name: "d3@county.example" }),
    ).toHaveAttribute("href", "mailto:d3@county.example");
  });

  it("keeps the document in reading order, the order a screen reader and Tab follow", () => {
    mockShapes = { fips: "06097" } as CountyShapes;
    mockPlace = {
      jurisdictions: LOCATED_IN_SONOMA,
      loading: false,
      source: "device",
    };
    answer({ board: BOARD, meetings: [MEETING], seat: [member("m3", "3")] });
    render(<CountyView fips="06097" />);
    // Your county: what you can do comes first in the document itself, not
    // only on screen (WCAG 1.3.2, 2.4.3): above the tabs, then the tab.
    const act = document.querySelector('[data-section="act"]') as Element;
    const tabs = screen.getByRole("navigation", { name: "County sections" });
    const body = screen.getByTestId("county-sections");
    expect(
      act.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      tabs.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("sets the outline and how far your voice carries side by side on the overview", () => {
    mockShapes = { fips: "06097" } as CountyShapes;
    answer({ board: BOARD });
    render(<CountyView fips="06097" />);
    const shape = document.querySelector('[data-section="shape"]');
    expect(shape?.parentElement?.className).toContain(
      "min-[1000px]:grid-cols-",
    );
    expect(
      document.querySelector('[data-section="voice"]')?.parentElement,
    ).toBe(shape?.parentElement);
  });

  it("leads your own county with what you can do (R3)", () => {
    mockShapes = { fips: "06097" } as CountyShapes;
    mockPlace = {
      jurisdictions: LOCATED_IN_SONOMA,
      loading: false,
      source: "device",
    };
    answer({ board: BOARD, meetings: [MEETING], seat: [member("m3", "3")] });
    render(<CountyView fips="06097" />);

    expect(sections()).toEqual(["shape", "voice"]);
    const act = screen.getByRole("region", { name: "What you can do" });
    expect(within(act).getByText("Your board member")).toBeInTheDocument();
    expect(within(act).getByText("Member 3")).toBeInTheDocument();
    expect(within(act).getByText("Jim Wood")).toBeInTheDocument();
    // Your next meeting, with its agenda, in what you can do.
    expect(within(act).getByRole("link", { name: "Agenda" })).toHaveAttribute(
      "href",
      "https://county.example/agenda",
    );
  });

  it("points your Act band to the whole board when no district lines place you", () => {
    mockPlace = {
      jurisdictions: LOCATED_IN_SONOMA,
      loading: false,
      source: "device",
    };
    answer({
      board: { ...BOARD, districtLinesLoaded: false },
      seat: [member("m3", "3")],
    });
    render(<CountyView fips="06097" />);

    const act = screen.getByRole("region", { name: "What you can do" });
    expect(
      within(act).queryByText("Your board member"),
    ).not.toBeInTheDocument();
    // The whole board is on its own tab, every member's contact there.
    expect(
      within(act).getByText("Your board: write to any member"),
    ).toBeInTheDocument();
    expect(
      within(act).getByRole("link", { name: "Every member's contact" }),
    ).toHaveAttribute("href", "/region/county/06097/representatives");
  });

  it("reads a visitor's seat from their device, never the account's query (#1456)", () => {
    mockPlace = {
      jurisdictions: LOCATED_IN_SONOMA,
      loading: false,
      source: "device",
    };
    answer({ board: BOARD, seat: [member("m3", "3")] });
    const { container } = render(<CountyView fips="06097" />);

    const ran = (doc: unknown) =>
      mockUseQuery.mock.calls.some(([d, o]) => d === doc && !o?.skip);
    expect(ran(COUNTY_SUPERVISORS_AT)).toBe(true);
    expect(ran(MY_COUNTY_SUPERVISORS)).toBe(false);
    expect(container.querySelector('a[href^="/settings"]')).toBeNull();
  });

  it("doesn't look up your seat or legislators for another county", () => {
    mockPlace = {
      jurisdictions: LOCATED_IN_SONOMA,
      loading: false,
      source: "device",
    };
    answer({ board: NO_BOARD });
    render(<CountyView fips="06003" />);

    const ran = (doc: unknown) =>
      mockUseQuery.mock.calls.some(([d, o]) => d === doc && !o?.skip);
    expect(ran(COUNTY_SUPERVISORS_AT)).toBe(false);
    expect(ran(GET_REPRESENTATIVES_BY_DISTRICTS)).toBe(false);
  });

  it("says a well-formed code no county has isn't found", () => {
    answer();
    render(<CountyView fips="99999" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "County not found" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All counties" })).toHaveAttribute(
      "href",
      "/region/counties",
    );
  });

  it("refuses a malformed code without asking the API", () => {
    answer();
    render(<CountyView fips="sup-1" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "County not found" }),
    ).toBeInTheDocument();
    expect(
      mockUseQuery.mock.calls.every(
        ([doc, options]) =>
          ![GET_COUNTY_THRESHOLDS, GET_COUNTY_VIEW, GET_NEXT_MEETING].includes(
            doc as never,
          ) || options?.skip === true,
      ),
    ).toBe(true);
  });

  it("links every county page to all counties (Q5)", () => {
    answer();
    render(<CountyView fips="06003" />);
    expect(screen.getByRole("link", { name: "All counties" })).toHaveAttribute(
      "href",
      "/region/counties",
    );
  });

  it("says the county couldn't be read, rather than waiting forever", () => {
    answer({ thresholdsError: true });
    render(<CountyView fips="06097" />);
    expect(screen.queryByTestId("county-sections")).not.toBeInTheDocument();
    expect(screen.getByText(/this county/i)).toBeInTheDocument();
  });

  it("says the board couldn't be read, rather than show a county with no board", () => {
    answer({ viewError: true });
    render(<CountyView fips="06097" />);
    expect(screen.queryByTestId("county-sections")).not.toBeInTheDocument();
    expect(screen.getByText(/this county/i)).toBeInTheDocument();
  });

  it("waits for your own seat rather than show the whole board, then narrow it", () => {
    mockPlace = {
      jurisdictions: LOCATED_IN_SONOMA,
      loading: false,
      source: "device",
    };
    answer({ board: BOARD, seatLoading: true });
    render(<CountyView fips="06097" />);
    expect(screen.queryByTestId("county-sections")).not.toBeInTheDocument();
  });

  it("waits for the county's outline, so it isn't inserted into a drawn page (#1111)", () => {
    mockShapeSettled = false;
    answer({ board: BOARD });
    const { rerender } = render(<CountyView fips="06097" />);
    expect(screen.queryByTestId("county-sections")).not.toBeInTheDocument();

    // A failed read gives the page without the shape, not a skeleton forever.
    mockShapeSettled = true;
    rerender(<CountyView fips="06097" />);
    expect(sections()).not.toContain("shape");
  });

  it("calls a seat yours only on a board with more than one seat", () => {
    mockPlace = {
      jurisdictions: LOCATED_IN_SONOMA,
      loading: false,
      source: "device",
    };
    answer({
      board: { ...BOARD, seatCount: 1, members: [member("m3", "3")] },
      seat: [member("m3", "3")],
    });
    render(<CountyView fips="06097" />);
    const act = screen.getByRole("region", { name: "What you can do" });
    expect(
      within(act).queryByText("Your board member"),
    ).not.toBeInTheDocument();
  });

  it("lets a visitor with no county make this one theirs (#1479)", () => {
    mockPlace = { jurisdictions: [], loading: false, source: "device" };
    answer({ board: BOARD });
    const { rerender } = render(<CountyView fips="06097" />);
    fireEvent.click(screen.getByRole("button", { name: "I live here" }));
    expect(mockSetCounty).toHaveBeenCalledWith("06097");
    // The button goes; focus moves to what happened, not to the page top.
    mockPlace = { ...mockPlace, homeFips: "06097" };
    rerender(<CountyView fips="06097" />);
    expect(screen.getByText(/Saved as your county/)).toHaveFocus();
  });

  it("doesn't offer 'I live here' once you have a county, or signed in", () => {
    mockPlace = {
      jurisdictions: LOCATED_IN_SONOMA,
      loading: false,
      source: "device",
    };
    answer({ board: BOARD });
    const { unmount } = render(<CountyView fips="06003" />);
    expect(
      screen.queryByRole("button", { name: "I live here" }),
    ).not.toBeInTheDocument();
    unmount();
    mockPlace = { jurisdictions: [], loading: false, source: "account" };
    render(<CountyView fips="06097" />);
    expect(
      screen.queryByRole("button", { name: "I live here" }),
    ).not.toBeInTheDocument();
  });

  it("treats a county chosen without an address as your own", () => {
    mockPlace = {
      jurisdictions: [],
      loading: false,
      source: "device",
      homeFips: "06097",
    };
    answer({ board: BOARD });
    render(<CountyView fips="06097" />);
    // No districts, so no seat of your own: the band lists the whole board.
    expect(
      screen.getByRole("region", { name: "What you can do" }),
    ).toBeInTheDocument();
  });

  it("follows a location changed from your own county to the new county", () => {
    mockPlace = {
      jurisdictions: LOCATED_IN_SONOMA,
      loading: false,
      source: "device",
    };
    answer({ board: BOARD });
    const { rerender } = render(<CountyView fips="06097" />);
    expect(mockReplace).not.toHaveBeenCalled();

    mockPlace = {
      jurisdictions: [row("c2", "COUNTY", "Alpine County", "06003")],
      loading: false,
      source: "device",
    };
    rerender(<CountyView fips="06097" />);
    expect(mockReplace).toHaveBeenCalledWith("/region/county/06003");
  });

  it("stays on another county when the reader's own location is elsewhere", () => {
    mockPlace = {
      jurisdictions: LOCATED_IN_SONOMA,
      loading: false,
      source: "device",
    };
    answer();
    render(<CountyView fips="06003" />);
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe("CountyView: every figure, with its source (#1553)", () => {
  const SHARE: CountyStatistic = {
    metric: "unincorporated_share",
    value: 26.9,
    marginOfError: null,
    unit: "percent",
    vintage: "January 1, 2026",
    asOf: "2026-01-01",
    stateValue: null,
    sourceName: "Example Finance Department",
    sourceUrl: "https://finance.example.gov/e1.xlsx",
    retrievedAt: "2026-12-05T00:00:00.000Z",
  };

  beforeEach(() => {
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: true,
      media: query,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    })) as unknown as typeof window.matchMedia;
  });

  it("lists every figure last, below the decisions, when the county has figures", () => {
    answer({ statistics: [SHARE] });
    render(<CountyView fips="06097" tab="sources" />);
    const sections = [
      ...screen
        .getByTestId("county-sections")
        .querySelectorAll("[data-section]"),
    ].map((el) => el.getAttribute("data-section"));
    expect(sections.at(-1)).toBe("figures");
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Every figure, with its source",
      }),
    ).toBeInTheDocument();
  });

  it("checks the figures with the network on every visit, since the cache is kept (#1536)", () => {
    answer({ statistics: [SHARE] });
    render(<CountyView fips="06097" tab="sources" />);
    const asked = mockUseQuery.mock.calls.find(
      ([doc]) => doc === GET_COUNTY_STATISTICS,
    );
    expect(asked?.[1]).toMatchObject({ fetchPolicy: "cache-and-network" });
  });

  it("has no list, and no heading, for a county with no figures (§3)", () => {
    answer();
    render(<CountyView fips="06097" tab="sources" />);
    expect(
      screen.queryByText("Every figure, with its source"),
    ).not.toBeInTheDocument();
  });

  it("shows the figures this device holds when a refresh of them fails, offline (#1536)", () => {
    mockReadQuery.mockImplementation(
      ({ variables }: { variables: { fips: string } }) =>
        variables.fips === "06097" ? { countyStatistics: [SHARE] } : null,
    );
    answer({ statisticsError: true });
    render(<CountyView fips="06097" tab="sources" />);
    expect(
      screen.getByText("Share living outside any city"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("This county's figures couldn't be loaded just now."),
    ).not.toBeInTheDocument();
  });

  it("never stands another county's stored figures in for this one's", () => {
    mockReadQuery.mockImplementation(
      ({ variables }: { variables: { fips: string } }) =>
        variables.fips === "06001" ? { countyStatistics: [SHARE] } : null,
    );
    answer({ statisticsError: true });
    render(<CountyView fips="06097" tab="sources" />);
    expect(
      screen.queryByText("Share living outside any city"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("This county's figures couldn't be loaded just now."),
    ).toBeInTheDocument();
  });

  it("says the figures couldn't be read, and still shows the rest of the county", () => {
    answer({ statisticsError: true });
    render(<CountyView fips="06097" tab="sources" />);
    expect(
      screen.getByText("This county's figures couldn't be loaded just now."),
    ).toBeInTheDocument();
    expect(tabNames()).toContain("Measures");
  });

  const MEETINGS: CountyActivityData = {
    meetingsCount: {
      count: 48,
      sourceUrl: "https://meetings.example.gov/events",
      retrievedAt: "2026-12-05T00:00:00.000Z",
    },
    countyMeasures: { loaded: false, elections: [] },
  };

  it("asks for the meetings of the last 12 months, and lists them", () => {
    jest.useFakeTimers({ now: new Date("2026-12-06T19:00:00Z") });
    try {
      answer({ activity: MEETINGS });
      render(<CountyView fips="06097" tab="sources" />);
      expect(mockUseQuery).toHaveBeenCalledWith(
        GET_COUNTY_ACTIVITY,
        expect.objectContaining({
          variables: { fips: "06097", since: "2025-12-06T00:00:00.000Z" },
        }),
      );
      expect(
        screen.getByText("Board meetings, last 12 months"),
      ).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it("shows no meetings count it can't cite (§3)", () => {
    answer({
      activity: {
        ...MEETINGS,
        meetingsCount: {
          ...(MEETINGS.meetingsCount as NonNullable<
            CountyActivityData["meetingsCount"]
          >),
          sourceUrl: null,
        },
      },
    });
    render(<CountyView fips="06097" tab="sources" />);
    expect(
      screen.queryByText("Every figure, with its source"),
    ).not.toBeInTheDocument();
  });

  it("says the meetings and measures couldn't be read, and the figures stand", () => {
    answer({ statistics: [SHARE], activityError: true });
    render(<CountyView fips="06097" tab="sources" />);
    expect(
      screen.getByText(
        "This county's meetings and measures couldn't be loaded just now.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Share living outside any city"),
    ).toBeInTheDocument();
  });
});

describe("CountyView: the next election in your Act band (#1490)", () => {
  const ELECTION: NextElection = {
    fips: "06097",
    date: "2028-03-07",
    kind: "primary",
    name: "Presidential Primary Election",
    countySpecial: false,
    registrationDeadline: "2028-02-21",
    vbmRequestDeadline: "2028-02-29",
    sourceUrl: "https://elections.example.gov/key-dates",
    retrievedAt: "2026-12-06T00:00:00.000Z",
    measuresLoaded: true,
    measures: [
      { id: "m-a", title: "Measure A: Library Funding" },
      { id: "m-b", title: "Measure B: Roads" },
    ],
  };
  const home = homeInSonoma;
  const act = () => screen.getByRole("region", { name: "What you can do" });
  // West of UTC, where a date-only value read as an instant would slip a day.
  const realTz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "America/Los_Angeles";
  });
  afterAll(() => {
    process.env.TZ = realTz;
  });
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2027-11-01T12:00:00-07:00") });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("gives the day, the deadlines its calendar states, the county's measures and the source", () => {
    home();
    answer({ election: ELECTION, seat: [] });
    render(<CountyView fips="06097" />);
    const band = act();
    expect(within(band).getByText("Next election")).toBeInTheDocument();
    expect(
      within(band).getByText("Presidential Primary Election", { exact: false }),
    ).toBeInTheDocument();
    expect(within(band).getByText("Mar 7, 2028")).toBeInTheDocument();
    expect(
      within(band).getByText("Register to vote by Feb 21, 2028"),
    ).toBeInTheDocument();
    expect(
      within(band).getByText("Request a mail ballot by Feb 29, 2028"),
    ).toBeInTheDocument();
    expect(
      within(band).getByText("2 county measures on this ballot"),
    ).toBeInTheDocument();
    expect(
      within(band).getByRole("link", { name: "Measure A: Library Funding" }),
    ).toHaveAttribute("href", "/region/propositions/m-a");
    expect(
      within(band).getByRole("link", { name: "Election calendar" }),
    ).toHaveAttribute("href", "https://elections.example.gov/key-dates");
  });

  it("states no deadline the calendar doesn't, and says no measures only when they're loaded", () => {
    home();
    answer({
      election: {
        ...ELECTION,
        registrationDeadline: null,
        vbmRequestDeadline: null,
        measures: [],
      },
      seat: [],
    });
    const { unmount } = render(<CountyView fips="06097" />);
    expect(
      within(act()).queryByText(/Register to vote by/),
    ).not.toBeInTheDocument();
    expect(
      within(act()).getByText("No county measures on this ballot."),
    ).toBeInTheDocument();
    unmount();

    answer({
      election: { ...ELECTION, measuresLoaded: false, measures: [] },
      seat: [],
    });
    render(<CountyView fips="06097" />);
    expect(within(act()).queryByText(/county measure/)).not.toBeInTheDocument();
  });

  it("says the calendar couldn't be read, rather than showing no election", () => {
    home();
    answer({ electionError: true, seat: [] });
    render(<CountyView fips="06097" />);
    expect(within(act()).getByRole("status")).toHaveTextContent(
      "The election calendar couldn't be loaded just now.",
    );
  });

  it("keeps another county's Act to one line, and dates its seats from the election (Q10, #1553)", () => {
    answer({ election: ELECTION });
    render(<CountyView fips="06097" />);
    expect(screen.queryByText("Next election")).not.toBeInTheDocument();
    expect(screen.queryByText(/Register to vote by/)).not.toBeInTheDocument();
    const asked = mockUseQuery.mock.calls.filter(
      ([doc]) => doc === GET_NEXT_ELECTION,
    );
    expect(asked.some(([, options]) => !options?.skip)).toBe(true);
  });
});

describe("CountyView: the next election, kept current and in order (#1490)", () => {
  const ELECTION: NextElection = {
    fips: "06097",
    date: "2028-03-07",
    kind: "primary",
    name: "Presidential Primary Election",
    countySpecial: false,
    registrationDeadline: "2028-02-21",
    vbmRequestDeadline: null,
    sourceUrl: "https://elections.example.gov/key-dates",
    retrievedAt: "2026-12-06T00:00:00.000Z",
    measuresLoaded: true,
    measures: [{ id: "m-a", title: "Measure A: Library Funding" }],
  };
  const home = homeInSonoma;
  const act = () => screen.getByRole("region", { name: "What you can do" });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("always asks the network: next moves with the date, and the cache is kept", () => {
    home();
    answer({ election: ELECTION, seat: [] });
    render(<CountyView fips="06097" />);
    const asked = mockUseQuery.mock.calls.find(
      ([doc]) => doc === GET_NEXT_ELECTION,
    );
    expect(asked?.[1]).toMatchObject({ fetchPolicy: "network-only" });
  });

  it("says a deadline has passed once it has, without saying registration closed", () => {
    jest.useFakeTimers({ now: new Date("2028-03-01T12:00:00") });
    home();
    answer({ election: ELECTION, seat: [] });
    render(<CountyView fips="06097" />);
    expect(
      within(act()).getByText("The registration deadline was Feb 21, 2028"),
    ).toBeInTheDocument();
    expect(
      within(act()).queryByText(/Register to vote by/),
    ).not.toBeInTheDocument();
  });

  it("puts the election after your board and before your legislators (§2.9)", () => {
    home();
    answer({ election: ELECTION, board: BOARD, seat: [] });
    render(<CountyView fips="06097" />);
    const headings = within(act())
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent ?? "");
    const election = headings.indexOf("Next election");
    expect(election).toBeGreaterThan(
      headings.findIndex((h) => /board/i.test(h)),
    );
    const legislators = headings.findIndex((h) => /legislator/i.test(h));
    if (legislators >= 0) expect(election).toBeLessThan(legislators);
  });

  it("marks a county special election, and counts one measure in the singular", () => {
    home();
    answer({ election: { ...ELECTION, countySpecial: true }, seat: [] });
    render(<CountyView fips="06097" />);
    expect(
      within(act()).getByText(/county special election/),
    ).toBeInTheDocument();
    expect(
      within(act()).getByText("1 county measure on this ballot"),
    ).toBeInTheDocument();
  });

  it("reads in Spanish", async () => {
    const i18n = (await import("@/lib/i18n")).default;
    await i18n.changeLanguage("es");
    try {
      home();
      answer({ election: ELECTION, seat: [] });
      render(<CountyView fips="06097" />);
      expect(screen.getByText("Próxima elección")).toBeInTheDocument();
      expect(
        screen.getByText(/Inscríbete para votar antes del/),
      ).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("en");
    }
  });
});

describe("CountyView: how to comment at your next meeting (#1495)", () => {
  const WITH_COMMENT: CountyMeeting = {
    ...MEETING,
    publicComment: {
      text: "PUBLIC COMMENT: Comment in person, or in writing to clerk@county.example.gov.",
      sourceUrl: "https://meetings.example.gov/agenda/1.pdf",
      retrievedAt: "2026-12-06T10:00:00.000Z",
      language: "en",
    },
  };

  it("says how to comment under your next meeting, from its agenda", () => {
    homeInSonoma();
    answer({ board: BOARD, meetings: [WITH_COMMENT] });
    render(<CountyView fips="06097" />);
    expect(
      screen.getByRole("heading", { level: 4, name: "How to comment" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^PUBLIC COMMENT:/)).toBeInTheDocument();
  });

  it("has no comment line when the agenda hasn't said (§3)", () => {
    homeInSonoma();
    answer({ board: BOARD, meetings: [{ ...MEETING, publicComment: null }] });
    render(<CountyView fips="06097" />);
    expect(screen.queryByText("How to comment")).not.toBeInTheDocument();
  });

  it("keeps another county's Act to one line, without the passage (Q10)", () => {
    answer({ board: BOARD, meetings: [WITH_COMMENT] });
    render(<CountyView fips="06097" />);
    expect(screen.queryByText("How to comment")).not.toBeInTheDocument();
  });
});

describe("CountyView: the next meeting, kept current (#1495)", () => {
  it("always asks the network: next moves with the date, and the cache is kept", () => {
    answer({ board: BOARD, meetings: [MEETING] });
    render(<CountyView fips="06097" />);
    expect(mockUseQuery).toHaveBeenCalledWith(
      GET_NEXT_MEETING,
      expect.objectContaining({
        variables: { fips: "06097" },
        fetchPolicy: "network-only",
      }),
    );
  });

  it("says in your Act band the next meeting couldn't be read, and keeps the board", () => {
    homeInSonoma();
    answer({ board: BOARD, meetingsError: true });
    render(<CountyView fips="06097" />);
    expect(
      screen.getByText("The next meeting couldn't be loaded just now."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Your board: write to any member"),
    ).toBeInTheDocument();
  });

  it("says so in another county's one-line Act too, rather than nothing", () => {
    answer({ board: BOARD, meetingsError: true });
    render(<CountyView fips="06097" />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "The next meeting couldn't be loaded just now.",
    );
  });
});

describe("CountyView: a saved copy, said as one (#1551)", () => {
  const SAVED = "Saved copy: this couldn’t be updated just now.";

  it("says the thresholds are the device's saved copy when their check failed", () => {
    answer({ board: BOARD, thresholdsSaved: true });
    const { unmount } = render(<CountyView fips="06097" />);
    const voice = screen.getByRole("region", {
      name: "How far your voice carries",
    });
    expect(within(voice).getByText(SAVED)).toBeInTheDocument();
    expect(within(voice).getByText("1 in 97,075")).toBeInTheDocument();
    unmount();
    render(<CountyView fips="06097" tab="measures" />);
    // The signatures are the thresholds' too, on the measures tab.
    const ballot = screen.getByRole("region", {
      name: "You can go around the board",
    });
    expect(within(ballot).getByText(SAVED)).toBeInTheDocument();
    expect(within(ballot).getByText(/^19,746 signatures/)).toBeInTheDocument();
  });

  it("says the board is the device's saved copy when its check failed", () => {
    answer({ board: BOARD, viewSaved: true });
    render(<CountyView fips="06097" tab="representatives" />);
    const board = document
      .getElementById("county-board")
      ?.closest("section") as HTMLElement;
    expect(within(board).getByText(SAVED)).toBeInTheDocument();
    expect(screen.queryAllByText(SAVED).length).toBe(1);
  });

  it("says nothing of the kind when the figures are current", () => {
    answer({ board: BOARD });
    render(<CountyView fips="06097" />);
    expect(screen.queryByText(SAVED)).not.toBeInTheDocument();
  });
});

describe("CountyView: your district on the map (#1553)", () => {
  it("fills the reader's own supervisor district in their own county", () => {
    mockShapes = { fips: "06097" } as CountyShapes;
    homeInSonoma();
    answer({ board: BOARD });
    render(<CountyView fips="06097" />);
    expect(screen.getByTestId("county-shape")).toHaveAttribute(
      "data-highlight",
      "s",
    );
  });

  it("fills none in another county", () => {
    mockShapes = { fips: "06097" } as CountyShapes;
    homeInSonoma();
    answer({ board: BOARD });
    render(<CountyView fips="06003" />);
    expect(screen.getByTestId("county-shape")).toHaveAttribute(
      "data-highlight",
      "",
    );
  });
});

describe("CountyView: where its data comes from (#1600)", () => {
  const SOURCES = {
    regionId: "california-sonoma",
    regionName: "Sonoma County",
    fips: "06097",
    sources: [
      {
        dataType: "representatives",
        status: "READ",
        publisherName: "Sonoma County Board of Supervisors",
        publisherUrl: "https://sonomacounty.gov/board",
        method: "WEB_PAGE",
        lastCheckedAt: "2026-12-20T10:00:00.000Z",
        lastReadAt: "2026-12-20T10:00:00.000Z",
        reason: null,
        checkedOn: null,
        gaps: [],
      },
      {
        dataType: "campaign_finance",
        status: "UNAVAILABLE",
        publisherName: "Sonoma County Registrar of Voters (NetFile)",
        publisherUrl: "https://netfile.com/public/landing/SON/campaign",
        method: "WEB_PAGE",
        lastCheckedAt: null,
        lastReadAt: null,
        reason: "browser-check",
        checkedOn: "2026-12-17",
        gaps: [],
      },
    ],
  };

  /** The page's reads as `answer` sets them, plus its data sources. */
  function withSources(sources: unknown, failed = false) {
    const page = mockUseQuery.getMockImplementation()!;
    mockUseQuery.mockImplementation(
      (document: unknown, options: { skip?: boolean } = {}) => {
        if (document !== GET_COUNTY_DATA_SOURCES || options.skip)
          return page(document, options);
        return failed
          ? { data: undefined, loading: false, error: new Error("down") }
          : { data: { countyDataSources: sources }, loading: false };
      },
    );
  }

  it("ends with every kind of data, including what we can't read and why", () => {
    answer({ board: BOARD });
    withSources(SOURCES);
    render(<CountyView fips="06097" tab="sources" />);

    expect(sections()[0]).toBe("sources");
    const foot = screen.getByRole("region", { name: "Where this comes from" });
    const row = within(foot)
      .getByRole("rowheader", {
        name: "Campaign finance",
      })
      .closest("tr") as HTMLElement;
    expect(row).toHaveTextContent("Can't read yet");
    expect(row).toHaveTextContent("In the way: the site uses a browser check");
    expect(
      within(foot).getByRole("link", { name: "Every county's sources" }),
    ).toHaveAttribute("href", "/region/sources");
  });

  it("credits the board's source under the board", () => {
    answer({ board: BOARD });
    withSources(SOURCES);
    render(<CountyView fips="06097" tab="representatives" />);

    const board = screen.getByRole("region", { name: "The board: 5 seats" });
    expect(within(board).getByTestId("source-line")).toHaveTextContent(
      "Source: Sonoma County Board of Supervisors · read Dec 20, 2026",
    );
  });

  it("has no sources section for a county this node doesn't cover", () => {
    answer({ board: BOARD });
    withSources(null);
    render(<CountyView fips="06097" tab="sources" />);

    expect(tabNames()).not.toContain("Sources");
    expect(screen.queryByTestId("county-sections")).not.toBeInTheDocument();
  });

  it("says the sources couldn't be read, and still shows the rest", () => {
    answer({ board: BOARD });
    withSources(null, true);
    render(<CountyView fips="06097" tab="sources" />);

    expect(tabNames()).toContain("Representatives");
    const foot = screen.getByRole("region", { name: "Where this comes from" });
    expect(within(foot).getByRole("status")).toHaveTextContent(
      "We couldn't load where this data comes from.",
    );
  });
});

describe("CountyView: in tabs (#1635)", () => {
  const spend = (metric: string, value: number): CountyStatistic => ({
    metric,
    value,
    marginOfError: null,
    unit: "usd",
    vintage: "FY 2023–24",
    asOf: "2024-06-30",
    stateValue: null,
    sourceName: "Example Controller",
    sourceUrl: "https://controller.example.gov/spending.csv",
    retrievedAt: "2026-12-13T00:00:00.000Z",
  });
  const SPENDING = [
    spend("total_spending", 1_048_647_525),
    spend("spending_per_resident", 3994),
  ];
  const BALLOTS: CountyActivityData = {
    meetingsCount: null,
    countyMeasures: {
      loaded: true,
      elections: [
        {
          electionDate: "2026-11-03",
          measures: [
            {
              id: "pe",
              title: "Measure E",
              analysisSummary:
                "A temporary half-cent sales tax for five years.",
            },
            { id: "pd", title: "Measure D", analysisSummary: null },
          ],
        },
      ],
    },
  };

  it("names each tab the county has, marks the one it's on, and links each to its own address", () => {
    answer({ board: BOARD, statistics: SPENDING });
    render(<CountyView fips="06097" tab="budget" />);

    // The spending is a figure too, so every figure has a Sources tab.
    expect(tabNames()).toEqual([
      "Overview",
      "Representatives",
      "Measures",
      "Budget",
      "Sources",
    ]);
    const nav = screen.getByRole("navigation", { name: "County sections" });
    const current = within(nav).getByRole("link", { name: "Budget" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current).toHaveAttribute("href", "/region/county/06097/budget");
    expect(within(nav).getByRole("link", { name: "Overview" })).toHaveAttribute(
      "href",
      "/region/county/06097",
    );
    expect(
      within(nav).getByRole("link", { name: "Overview" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("opens the overview with a card for each other tab, each with a figure the tab shows", () => {
    answer({ board: BOARD, statistics: SPENDING, activity: BALLOTS });
    render(<CountyView fips="06097" />);

    const strip = screen.getByRole("navigation", { name: "In this county" });
    const cards = within(strip).getAllByRole("link");
    expect(cards.map((c) => c.getAttribute("href"))).toEqual([
      "/region/county/06097/representatives",
      "/region/county/06097/measures",
      "/region/county/06097/budget",
      "/region/county/06097/sources",
    ]);
    expect(cards[0]).toHaveTextContent("5 seats");
    expect(cards[0]).toHaveTextContent("97,075 residents each");
    expect(cards[1]).toHaveTextContent("2 measures on");
    expect(cards[1]).toHaveTextContent("19,746 signatures");
    expect(cards[2]).toHaveTextContent("$3,994 per resident");
    expect(cards[3]).toHaveTextContent("Every figure");
  });

  it("tells a visitor, above the tabs, how to find who represents them", () => {
    answer({ board: BOARD, statistics: SPENDING });
    render(<CountyView fips="06097" tab="budget" />);

    const band = screen.getByRole("region", { name: "What you can do" });
    expect(
      within(band).getByRole("link", {
        name: "Tell us where you live to see who represents you.",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Is this your county?")).not.toBeInTheDocument();
    expect(screen.queryByText("Your move")).not.toBeInTheDocument();
  });

  it("shows on the budget tab what the county spent, in all and per resident", () => {
    answer({ board: BOARD, statistics: SPENDING });
    const { container } = render(<CountyView fips="06097" tab="budget" />);

    const budget = container.querySelector<HTMLElement>(
      '[data-section="budget"]',
    );
    expect(budget).not.toBeNull();
    expect(budget).toHaveTextContent("$3,994");
    expect(budget).toHaveTextContent("$1.05B");
  });

  it("leaves out your county's band when there's nothing in it to act on", () => {
    // Home here, but placed in no district: no seat and no legislators.
    mockPlace = {
      jurisdictions: [],
      homeFips: "06097",
      loading: false,
      source: "device",
    };
    answer({});
    render(<CountyView fips="06097" />);

    expect(
      screen.queryByRole("region", { name: "What you can do" }),
    ).not.toBeInTheDocument();
  });

  it("offers no budget tab without the county's spending, and says so at its address", () => {
    answer();
    render(<CountyView fips="06097" tab="budget" />);

    expect(tabNames()).not.toContain("Budget");
    expect(
      screen.getByText("This county has nothing sourced for this tab yet."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to the county's overview" }),
    ).toHaveAttribute("href", "/region/county/06097");
  });

  it("lists each member with the start of their bio and their full profile", () => {
    answer({
      board: {
        ...BOARD,
        members: [
          {
            ...member("m1", "1"),
            photoUrl: "https://county.example/m1.jpg",
            bio: "Member 1 serves the First District.\n\nTheir second paragraph.",
            contactInfo: {
              ...member("m1", "1").contactInfo,
              website: "https://county.example/district1",
            },
          },
          {
            ...member("m2", "2"),
            photoUrl: "http://county.example/m2.jpg",
            bio: "Written by a model.",
            bioSource: "ai-generated",
          },
        ],
      },
    });
    render(<CountyView fips="06097" tab="representatives" />);

    const board = screen.getByRole("region", { name: /The board/ });
    const [first, second] = within(board).getAllByRole("listitem");
    expect(first).toHaveTextContent("Member 1 serves the First District.");
    expect(first).not.toHaveTextContent("Their second paragraph.");
    expect(first.querySelector("img")).toHaveAttribute(
      "src",
      "https://county.example/m1.jpg",
    );
    expect(
      within(first).getByRole("link", { name: "Website" }),
    ).toHaveAttribute("href", "https://county.example/district1");
    expect(
      within(first).getByRole("link", { name: "Full profile" }),
    ).toHaveAttribute("href", "/region/representatives/m1");
    // Only an https photo; otherwise the member's initials.
    expect(second.querySelector("img")).toBeNull();
    expect(second).toHaveTextContent("M2");
    expect(second).toHaveTextContent(
      "This summary was written by AI and may contain errors.",
    );
    expect(first).not.toHaveTextContent("written by AI");
  });

  it("gives each recent measure its AI summary, said to be one", () => {
    answer({ activity: BALLOTS });
    render(<CountyView fips="06097" tab="measures" />);

    expect(
      screen.getByText("A temporary half-cent sales tax for five years."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Measure D: text and analysis" }),
    ).toHaveAttribute("href", "/region/propositions/pd");
    expect(
      screen.getByText(/The summaries are AI-generated/),
    ).toBeInTheDocument();
  });

  it("reads in Spanish", async () => {
    const i18n = (await import("@/lib/i18n")).default;
    await i18n.changeLanguage("es");
    try {
      answer({ board: BOARD, statistics: SPENDING });
      render(<CountyView fips="06097" tab="budget" />);
      const nav = screen.getByRole("navigation", {
        name: "Secciones del condado",
      });
      expect(
        within(nav)
          .getAllByRole("link")
          .map((a) => a.textContent),
      ).toEqual([
        "Resumen",
        "Representantes",
        "Medidas",
        "Presupuesto",
        "Fuentes",
      ]);
    } finally {
      await i18n.changeLanguage("en");
    }
  });
});
