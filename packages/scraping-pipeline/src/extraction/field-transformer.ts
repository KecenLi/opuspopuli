/**
 * Field Transformer
 *
 * Applies post-extraction transforms to field values.
 * Supports date parsing, name formatting, URL resolution,
 * regex replacement, and basic string transforms.
 */

import { Logger } from "@nestjs/common";
import type { FieldTransform } from "@opuspopuli/common";
import { safeRegex } from "./safe-regex.js";

/**
 * Applies a FieldTransform to an extracted string value.
 */
export class FieldTransformer {
  private static readonly logger = new Logger(FieldTransformer.name);

  /**
   * Set of transform types we've already warned about, so unknown types
   * encountered repeatedly during a sync don't spam the log. The set is
   * lifetime-of-process; restart clears it.
   */
  private static readonly warnedUnknownTypes = new Set<string>();

  /**
   * Apply a transform to a raw extracted value.
   *
   * @param value - The raw extracted string
   * @param transform - The transform to apply
   * @param baseUrl - Base URL for resolving relative URLs
   * @returns Transformed string value
   */
  static apply(
    value: string,
    transform: FieldTransform,
    baseUrl?: string,
  ): string {
    return FieldTransformer.tryApply(value, transform, baseUrl) ?? value;
  }

  /**
   * Report a date_parse miss as undefined so callers can count it, even
   * when a successful transform would also leave the input unchanged.
   */
  static tryApply(
    value: string,
    transform: FieldTransform,
    baseUrl?: string,
  ): string | undefined {
    switch (transform.type) {
      case "trim":
        return value.trim();

      case "lowercase":
        return value.toLowerCase();

      case "uppercase":
        return value.toUpperCase();

      case "strip_html":
        return FieldTransformer.stripHtml(value);

      case "url_resolve":
        return FieldTransformer.resolveUrl(value, baseUrl);

      case "regex_replace":
        return FieldTransformer.regexReplace(value, transform.params);

      case "name_format":
        return FieldTransformer.formatName(value);

      case "date_parse":
        return FieldTransformer.parseDate(value, transform.params);

      default:
        // Unknown transform type — log once per type per process so a
        // typo or LLM hallucination ("regex" instead of "regex_replace")
        // surfaces instead of silently passing the value through. The
        // FieldTransformType union enforces this at compile time, but
        // manifests loaded from the DB are typed `unknown` at runtime
        // and bypass the check. See scraping-pipeline #604 / region #632
        // — debugging this took hours because the symptom was "extraction
        // returns 0 items" with no error pointing at the cause.
        FieldTransformer.warnUnknownType(transform.type);
        return value;
    }
  }

  private static warnUnknownType(type: string): void {
    if (FieldTransformer.warnedUnknownTypes.has(type)) return;
    FieldTransformer.warnedUnknownTypes.add(type);
    FieldTransformer.logger.warn(
      `Unknown transform type "${type}" — value passed through unchanged. ` +
        `Valid types: trim, lowercase, uppercase, strip_html, url_resolve, ` +
        `regex_replace, name_format, date_parse. ` +
        `If you need substring extraction via regex, use ` +
        `extractionMethod: "regex" with regexPattern + regexGroup on the ` +
        `field mapping itself, NOT a transform.`,
    );
  }

  /**
   * Strip HTML tags from a string, returning only text content.
   */
  private static stripHtml(value: string): string {
    // Use iterative parsing instead of regex to avoid ReDoS concerns
    let result = "";
    let inTag = false;
    for (const ch of value) {
      if (ch === "<") {
        inTag = true;
      } else if (ch === ">") {
        inTag = false;
      } else if (!inTag) {
        result += ch;
      }
    }
    return result.trim();
  }

  /**
   * Resolve a relative URL against a base URL.
   */
  private static resolveUrl(value: string, baseUrl?: string): string {
    if (!baseUrl || !value) {
      return value;
    }

    // Already absolute
    if (value.startsWith("http://") || value.startsWith("https://")) {
      return value;
    }

    try {
      return new URL(value, baseUrl).href;
    } catch {
      return value;
    }
  }

  /**
   * Apply a regex replacement.
   * Expects params.pattern and params.replacement.
   */
  private static regexReplace(
    value: string,
    params?: Record<string, string>,
  ): string {
    if (!params?.pattern) {
      return value;
    }
    const regex = safeRegex(params.pattern, params.flags ?? "g");
    if (!regex) {
      return value;
    }
    return value.replace(regex, params.replacement ?? "");
  }

  /**
   * Format a name from "Last, First" to "First Last".
   * If no comma found, returns the value as-is with normalized whitespace.
   */
  private static formatName(value: string): string {
    const trimmed = value.trim();

    if (trimmed.includes(",")) {
      const parts = trimmed.split(",").map((p) => p.trim());
      if (parts.length >= 2 && parts[0] && parts[1]) {
        return `${parts[1]} ${parts[0]}`;
      }
    }

    // Normalize whitespace
    return trimmed.replaceAll(/\s+/g, " ");
  }

  /**
   * Extract the calendar date from a cell or heading. A format limits
   * matching to that syntax. Without one, try all three supported forms.
   */
  private static parseDate(
    value: string,
    params?: Record<string, string>,
  ): string | undefined {
    const format = params?.format;
    if (!format || format === "long") {
      const longDate = FieldTransformer.matchLongDate(value);
      if (longDate) return longDate;
    }

    if (!format || format === "us") {
      const us = /\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/.exec(value);
      if (us) {
        const year = us[3].length === 2 ? 2000 + Number(us[3]) : Number(us[3]);
        return FieldTransformer.calendarDate(
          year,
          Number(us[1]) - 1,
          Number(us[2]),
        );
      }
    }

    if (!format || format === "iso") {
      const iso = /\b(\d{4})-(\d{2})-(\d{2})(?!\d)/.exec(value);
      if (iso) {
        return FieldTransformer.calendarDate(
          Number(iso[1]),
          Number(iso[2]) - 1,
          Number(iso[3]),
        );
      }
    }
    return undefined;
  }

  private static calendarDate(
    year: number,
    month: number,
    day: number,
  ): string | undefined {
    // Start at UTC midnight. Unlike Date.UTC, setUTCFullYear preserves
    // four-digit years below 0100 instead of treating them as 19xx.
    const date = new Date(0);
    date.setUTCFullYear(year, month, day);
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month ||
      date.getUTCDate() !== day
    ) {
      return undefined;
    }
    return date.toISOString();
  }

  /**
   * Try to match a long-form date like "January 1, 2026", "Feb 17, 2026" or
   * "November 3rd, 2026". Returns ISO string on success, undefined on failure.
   *
   * The ordinal suffix is optional because county election pages write
   * dates both ways (Solano heads its election "November 3rd, 2026
   * Statewide General Election"). Without it the whole heading fell through
   * to parseDate's as-is return and reached `{electionDate:date}` as text.
   */
  private static matchLongDate(value: string): string | undefined {
    // Match: word, 1-2 digits with an optional ordinal suffix, optional
    // comma, then a 4-digit year
    const match =
      /\b([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i.exec(value);
    if (!match) {
      return undefined;
    }
    const month = FieldTransformer.monthToNumber(match[1]);
    if (month < 0) {
      return undefined;
    }
    return FieldTransformer.calendarDate(
      Number(match[3]),
      month,
      Number(match[2]),
    );
  }

  /**
   * Convert month name or abbreviation to zero-based month number.
   */
  private static monthToNumber(month: string): number {
    const months: Record<string, number> = {
      january: 0,
      jan: 0,
      february: 1,
      feb: 1,
      march: 2,
      mar: 2,
      april: 3,
      apr: 3,
      may: 4,
      june: 5,
      jun: 5,
      july: 6,
      jul: 6,
      august: 7,
      aug: 7,
      september: 8,
      sep: 8,
      october: 9,
      oct: 9,
      november: 10,
      nov: 10,
      december: 11,
      dec: 11,
    };
    return months[month.toLowerCase()] ?? -1;
  }
}
