import type { Metadata } from "next";
import { countyMetadata } from "@/lib/server/county-metadata";
import { CountyRoute } from "@/components/region/county/CountyRoute";

/**
 * Server-side metadata for a county's page (#1477, the #1456 pattern): what
 * a search result or a shared link shows. The page itself is client-side.
 * Each tab's own page overrides it with its own title (#1635).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ fips: string }>;
}): Promise<Metadata> {
  const { fips } = await params;
  return countyMetadata(fips);
}

/**
 * Any county, for anyone (#1477, Q8), in tabs (#1635): `/region/county/06097`
 * and its `/representatives`, `/measures`, `/budget` and `/sources`.
 *
 * The county is rendered here, not by each tab's page, so moving between
 * tabs keeps what has been read rather than asking for it again: a layout
 * isn't re-rendered on navigation. The tab pages give each its address and
 * title, and render nothing themselves.
 *
 * A code that isn't a county renders the view's "not found", kept out of the
 * index by the metadata. Not a 404 status: the region layout streams its
 * pages inside a Suspense boundary, so by the time a page could call
 * notFound() the response has begun with 200.
 */
export default async function CountyLayout({
  children,
  params,
}: Readonly<{ children: React.ReactNode; params: Promise<{ fips: string }> }>) {
  const { fips } = await params;
  return (
    <div className="mx-auto max-w-6xl px-8 py-12">
      <CountyRoute fips={fips} />
      {children}
    </div>
  );
}
