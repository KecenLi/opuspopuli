import { FieldTransformer } from "../src/extraction/field-transformer";

describe("FieldTransformer", () => {
  describe("trim", () => {
    it("should trim whitespace", () => {
      expect(FieldTransformer.apply("  hello world  ", { type: "trim" })).toBe(
        "hello world",
      );
    });
  });

  describe("lowercase", () => {
    it("should convert to lowercase", () => {
      expect(FieldTransformer.apply("HELLO WORLD", { type: "lowercase" })).toBe(
        "hello world",
      );
    });
  });

  describe("uppercase", () => {
    it("should convert to uppercase", () => {
      expect(FieldTransformer.apply("hello world", { type: "uppercase" })).toBe(
        "HELLO WORLD",
      );
    });
  });

  describe("strip_html", () => {
    it("should remove HTML tags", () => {
      expect(
        FieldTransformer.apply("<b>Bold</b> and <i>italic</i>", {
          type: "strip_html",
        }),
      ).toBe("Bold and italic");
    });

    it("should handle nested tags", () => {
      expect(
        FieldTransformer.apply("<div><p><a href='x'>Link</a></p></div>", {
          type: "strip_html",
        }),
      ).toBe("Link");
    });
  });

  describe("url_resolve", () => {
    it("should resolve relative URLs", () => {
      expect(
        FieldTransformer.apply(
          "/members/42",
          { type: "url_resolve" },
          "https://www.assembly.ca.gov",
        ),
      ).toBe("https://www.assembly.ca.gov/members/42");
    });

    it("should preserve absolute URLs", () => {
      expect(
        FieldTransformer.apply(
          "https://other.com/page",
          { type: "url_resolve" },
          "https://www.assembly.ca.gov",
        ),
      ).toBe("https://other.com/page");
    });

    it("should return value as-is when no base URL", () => {
      expect(
        FieldTransformer.apply("/members/42", { type: "url_resolve" }),
      ).toBe("/members/42");
    });
  });

  describe("regex_replace", () => {
    it("should apply regex replacement", () => {
      expect(
        FieldTransformer.apply("District: 30", {
          type: "regex_replace",
          params: { pattern: "District:\\s*", replacement: "District " },
        }),
      ).toBe("District 30");
    });

    it("should return value if no pattern provided", () => {
      expect(FieldTransformer.apply("test", { type: "regex_replace" })).toBe(
        "test",
      );
    });

    it("should handle global flag", () => {
      expect(
        FieldTransformer.apply("a-b-c", {
          type: "regex_replace",
          params: { pattern: "-", replacement: "_", flags: "g" },
        }),
      ).toBe("a_b_c");
    });
  });

  describe("name_format", () => {
    it("should convert 'Last, First' to 'First Last'", () => {
      expect(
        FieldTransformer.apply("Smith, John", { type: "name_format" }),
      ).toBe("John Smith");
    });

    it("should handle names without comma", () => {
      expect(
        FieldTransformer.apply("John Smith", { type: "name_format" }),
      ).toBe("John Smith");
    });

    it("should normalize whitespace", () => {
      expect(
        FieldTransformer.apply("  John   Smith  ", { type: "name_format" }),
      ).toBe("John Smith");
    });

    it("should handle extra whitespace around comma", () => {
      expect(
        FieldTransformer.apply("  Smith ,  John  ", { type: "name_format" }),
      ).toBe("John Smith");
    });
  });

  describe("date_parse", () => {
    it("should parse long date format (January 1, 2026)", () => {
      const result = FieldTransformer.apply("November 3, 2026", {
        type: "date_parse",
      });
      expect(result).toBe("2026-11-03T00:00:00.000Z");
    });

    it("should parse abbreviated month (Feb 17, 2026)", () => {
      const result = FieldTransformer.apply("Feb 17, 2026", {
        type: "date_parse",
      });
      expect(result).toBe("2026-02-17T00:00:00.000Z");
    });

    it.each([
      ["November 3rd, 2026 Statewide General Election", 2026, 10, 3],
      ["June 2nd, 2026", 2026, 5, 2],
      ["March 1st 2027", 2027, 2, 1],
      ["August 22ND, 2026", 2026, 7, 22],
      ["September 14th, 2021 Recall", 2021, 8, 14],
    ])(
      "should parse a long date with an ordinal suffix (%s)",
      (input, year, month, day) => {
        const date = new Date(
          FieldTransformer.apply(input, { type: "date_parse" }),
        );
        expect(date.getTime()).toBe(Date.UTC(year, month, day));
      },
    );

    it("should not read a number followed by other letters as an ordinal", () => {
      expect(
        FieldTransformer.apply("November 3x, 2026", { type: "date_parse" }),
      ).toBe("November 3x, 2026");
    });

    it("should parse US format MM/DD/YY", () => {
      const result = FieldTransformer.apply("02/17/26", { type: "date_parse" });
      expect(result).toBe("2026-02-17T00:00:00.000Z");
    });

    it("should parse US format MM/DD/YYYY", () => {
      const result = FieldTransformer.apply("12/25/2025", {
        type: "date_parse",
      });
      expect(result).toBe("2025-12-25T00:00:00.000Z");
    });

    it("should parse ISO format YYYY-MM-DD", () => {
      const result = FieldTransformer.apply("2026-03-15", {
        type: "date_parse",
      });
      expect(result).toBe("2026-03-15T00:00:00.000Z");
    });

    it.each([
      ["iso", "2026-01-15 (rescheduled)", "2026-01-15"],
      ["iso", "0099-02-28", "0099-02-28"],
      ["us", "Filed 2/29/24", "2024-02-29"],
      ["long", "February 29th, 2000", "2000-02-29"],
    ])("extracts the %s calendar date from %s", (format, input, day) => {
      expect(
        FieldTransformer.apply(input, {
          type: "date_parse",
          params: { format },
        }),
      ).toBe(day + "T00:00:00.000Z");
    });

    it.each([
      ["us", "2026-01-15"],
      ["iso", "January 15, 2026"],
      ["long", "01/15/2026"],
    ])("honours format %s when given %s", (format, input) => {
      expect(
        FieldTransformer.apply(input, {
          type: "date_parse",
          params: { format },
        }),
      ).toBe(input);
    });

    it.each([
      "02/31/2026",
      "2026-02-29",
      "2024-13-01",
      "2026-01-00",
      "2026-01-155",
      "02/17/123",
      "February 29, 1900",
      "April 31st, 2026",
      "  date pending  ",
    ])("preserves an invalid date unchanged (%s)", (input) => {
      expect(FieldTransformer.apply(input, { type: "date_parse" })).toBe(input);
    });

    it("should return original string for unparseable dates", () => {
      const result = FieldTransformer.apply("not a date", {
        type: "date_parse",
      });
      expect(result).toBe("not a date");
    });
  });

  describe("unknown transform type", () => {
    // Per-process dedup means we need a fresh module per test to
    // consistently observe the first-warning path.
    let warnSpy: jest.SpyInstance;
    let Fresh: typeof FieldTransformer;

    beforeEach(() => {
      jest.resetModules();
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const NestCommon = require("@nestjs/common");
      warnSpy = jest
        .spyOn(NestCommon.Logger.prototype, "warn")
        .mockImplementation();
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      Fresh = require("../src/extraction/field-transformer").FieldTransformer;
    });

    afterEach(() => {
      warnSpy.mockRestore();
    });

    it('warns when transform.type is unknown (e.g. "regex" instead of "regex_replace")', () => {
      // Cast through unknown — TS literal-union forbids "regex" at compile
      // time, but DB-loaded manifests bypass that check at runtime.
      const result = Fresh.apply(
        "ACA 13 (Ward) Voting thresholds. (Res. Ch. 176, 2023) (PDF)",
        {
          type: "regex" as unknown as "regex_replace",
          params: { pattern: "^([A-Z]+\\s*\\d+)" },
        },
      );

      // Value passes through unchanged — we don't break callers with bad data,
      // but the warning surfaces the bug instead of failing silently.
      expect(result).toBe(
        "ACA 13 (Ward) Voting thresholds. (Res. Ch. 176, 2023) (PDF)",
      );
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const message = warnSpy.mock.calls[0][0] as string;
      expect(message).toContain('Unknown transform type "regex"');
      expect(message).toContain("regex_replace");
      expect(message).toContain('extractionMethod: "regex"');
    });

    it("dedupes warnings — same unknown type repeated does not spam the log", () => {
      Fresh.apply("a", { type: "bogus" as unknown as "regex_replace" });
      Fresh.apply("b", { type: "bogus" as unknown as "regex_replace" });
      Fresh.apply("c", { type: "bogus" as unknown as "regex_replace" });
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });

    it("warns separately for distinct unknown types", () => {
      Fresh.apply("a", { type: "regex" as unknown as "regex_replace" });
      Fresh.apply("b", { type: "extract" as unknown as "regex_replace" });
      expect(warnSpy).toHaveBeenCalledTimes(2);
    });
  });
});
