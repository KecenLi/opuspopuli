# #1635 — County page in tabs

- **Issue:** [#1635](https://github.com/OpusPopuli/opuspopuli/issues/1635)
- **Date:** 2026-12-26
- **Author:** Rodney Gagnon, with Claude Code
- **Design:** owner-approved "County money views" canvas, artboard A · Tabs (2026-12-26)
- **Data classification:** public records only. Board members' names, district, published contact details, photo and bio as the county publishes them; measures and their AI summaries. No personal information about readers is added, logged or sent anywhere. Public (CCPA personal information: none new).

## What changes

A county's page was one long scroll of seven sections. It becomes the mockup's layout: a quiet one-line level strip, the county's name with "I live here" beside it, a "What you can do" band, then five tabs, each its own route under the county layout, built only from data the page already reads.

- **What you can do** (every tab, every county): your supervisor in your own county (or the board's tab when no district places you); "Tell us where you live" or "Go to your county" anywhere else; the next board meeting, its agenda and how to comment; in your own county, the next election and your state legislators.

| Tab | Route | Holds |
|---|---|---|
| Overview | `/region/county/{fips}` | "In this county" strip; the district map beside the next-meeting and how-far-your-voice-carries cards; the county's figures as tiles |
| Representatives | `…/representatives` | One summary line (seats, residents each, turnout); every member with photo, district, bio lead, contacts |
| Measures | `…/measures` | "On the ballot" and "You can go around the board" cards; each recent measure as a card with its AI summary (labelled) |
| Budget | `…/budget` | What the county spent, every $100 by area, beside total and per-resident cards |
| Sources | `…/sources` | One table of every source (status, last read, why one can't be read); every figure with its source, folded |

The board's decision rows (#1553) are no longer on the county page; their components are kept, unused, for the deeper pages that come next.

## How

- `lib/region/county-tabs.ts` (pure): which tabs a county has and their addresses.
- The county layout renders the view (`CountyRoute` reads the tab from `useSelectedLayoutSegment`); tab pages give address and metadata only. Moving between tabs keeps what was read.
- New components: `CountyBand` (What you can do), `CountyPanels` (each tab's cards), `CountyTabs` (tab bar, strip), `BoardProfiles` (member list). `LevelNav` gains `compact`.
- Queries gain `bio`, `bioSource` (board) and `analysisSummary` (measures): existing fields, no backend change.
- The standalone `CountySourcesView` is removed; the Sources tab replaces it at the same address.

No schema, migration, GraphQL or federation change.

## Tests

Unit (tab logic, view per tab, strip, visitor band, board list, measure summaries, Spanish), accessibility per tab, Playwright county and level specs.

## Risk register

| Risk | Severity × likelihood | Mitigation |
|---|---|---|
| Readers never leave the overview | medium × likely | Overview strip links every tab with its headline figure; "What you can do" on every tab |
| "Your move" per decision is gone | medium × possible | One "What you can do" band carries the actions; decision components kept for the deeper pages |
| A tab's address shows nothing for a county without its data | low × possible | Tab hidden from the bar; its address says so and links the overview |
| Old `/sources` links | low × rare | Same address, now the Sources tab |
| Bio text is long or AI-written | low × possible | First paragraph, three lines; "written by AI" label when `bioSource` says so |
| External photo hosts | low × possible | https only, `unoptimized` as on every representative photo; initials otherwise |
| GPL / AGPL dependency | none | No new dependency |
