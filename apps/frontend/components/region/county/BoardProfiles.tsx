"use client";

import Image from "next/image";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import type { CountyBoardMember } from "@/lib/graphql/counties";
import type { DataSource } from "@/lib/graphql/data-sources";
import { SourceLine } from "@/components/region/sources/DataSources";
import { SavedCopyNote } from "@/components/region/SavedCopyNote";
import { plainEmail } from "./CountySections";

/**
 * The first paragraph of a bio, for a list: the rest is on the member's own
 * page. Null when there is no bio, so the row says nothing rather than
 * "no bio" (§3).
 */
export function bioLead(bio: string | null | undefined): string | null {
  const first = bio
    ?.split(/\n\s*\n/)
    .map((p) => p.trim())
    .find(Boolean);
  return first ?? null;
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/**
 * Their photo, as the region publishes it, or their initials. `alt=""`: the
 * name beside it is the link, so a reader isn't told the name twice.
 * `unoptimized`, as on every representative photo: county sites aren't in
 * the image host allowlist.
 */
function Portrait({ member }: Readonly<{ member: CountyBoardMember }>) {
  if (member.photoUrl?.startsWith("https://")) {
    return (
      <Image
        src={member.photoUrl}
        alt=""
        width={80}
        height={96}
        className="h-24 w-20 flex-none rounded-md bg-surface-sunk object-cover"
        unoptimized
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className="flex h-24 w-20 flex-none items-center justify-center rounded-md bg-surface-sunk text-lg font-semibold text-content-dim"
    >
      {initialsOf(member.name)}
    </div>
  );
}

function Contacts({ member }: Readonly<{ member: CountyBoardMember }>) {
  const { t } = useTranslation("map");
  const email = plainEmail(member.contactInfo?.email);
  const phone = member.contactInfo?.offices?.find((o) => o.phone)?.phone;
  const website = member.contactInfo?.website?.startsWith("https://")
    ? member.contactInfo.website
    : null;
  return (
    <div className="flex flex-col gap-1 text-sm min-[800px]:w-80 min-[800px]:flex-none">
      {email && (
        <a
          href={`mailto:${email}`}
          className="break-words underline underline-offset-2"
        >
          {email}
        </a>
      )}
      {phone && (
        <a
          href={`tel:${phone.replaceAll(/[^\d+]/g, "")}`}
          className="underline underline-offset-2"
        >
          {phone}
        </a>
      )}
      {website && (
        <a
          href={website}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          {t("countyView.board.website")}
        </a>
      )}
      <Link
        href={`/region/representatives/${encodeURIComponent(member.id)}`}
        prefetch={false}
        className="font-semibold underline underline-offset-2"
      >
        {t("countyView.board.profile")}
      </Link>
    </div>
  );
}

function ProfileRow({ member }: Readonly<{ member: CountyBoardMember }>) {
  const { t } = useTranslation("map");
  const lead = bioLead(member.bio);
  return (
    <li className="flex flex-col gap-4 py-5 min-[800px]:flex-row min-[800px]:items-start">
      <div className="flex min-w-0 flex-1 gap-4">
        <Portrait member={member} />
        <div className="min-w-0 space-y-1">
          <p>
            <Link
              href={`/region/representatives/${encodeURIComponent(member.id)}`}
              prefetch={false}
              className="font-serif text-xl text-content underline-offset-2 hover:underline"
            >
              {member.name}
            </Link>
            <span className="text-content-dim">
              {" · "}
              {t("countyView.board.district", { district: member.district })}
            </span>
          </p>
          {lead && (
            <p className="line-clamp-3 max-w-prose text-sm text-content-dim">
              {lead}
            </p>
          )}
          {lead && member.bioSource === "ai-generated" && (
            <p className="text-xs text-content-dim">
              {t("countyView.board.aiBio")}
            </p>
          )}
        </div>
      </div>
      <Contacts member={member} />
    </li>
  );
}

/**
 * The board, for its own tab (#1635): every member with their photo, the
 * start of their bio and how to reach them, each linked to their full
 * profile.
 */
export function BoardProfiles({
  members,
  seatCount,
  saved = false,
  sources = [],
}: Readonly<{
  members: readonly CountyBoardMember[];
  seatCount: number;
  saved?: boolean;
  /** Where the board comes from (#1600). */
  sources?: readonly DataSource[];
}>) {
  const { t } = useTranslation("map");
  return (
    <section aria-labelledby="county-board">
      {/* The tab's summary line says the seats; the heading names the list. */}
      <h2 id="county-board" className="sr-only">
        {t("countyView.board.title", { count: seatCount })}
      </h2>
      {saved && <SavedCopyNote className="mt-1" />}
      <ul className="mt-2 divide-y divide-line">
        {members.map((member) => (
          <ProfileRow key={member.id} member={member} />
        ))}
      </ul>
      <SourceLine sources={sources} />
    </section>
  );
}
