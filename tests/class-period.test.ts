import { describe, expect, it } from "vitest";

import { formatDate } from "@/lib/format-date";
import { parseCreateClassBody } from "@/lib/platform/class-create";
import { classDateSchema, toClassDateString } from "@/lib/platform/class-period";

const body = {
  name: "Course dates",
  subjectCategory: "English",
  description: "Fixture",
  teacherId: "teacher-test",
  days: ["Tue"],
  time: "18:00",
};

describe("display-only class dates", () => {
  it("accepts missing dates, clears explicit blanks, and rejects malformed or impossible days", () => {
    expect(classDateSchema.parse(undefined)).toBeUndefined();
    expect(classDateSchema.parse(null)).toBeNull();
    expect(classDateSchema.parse("")).toBeNull();

    for (const invalid of ["2027-2-02", "2026-02-29", "2027-04-31", "2027-00-02", "0000-01-01", "2027-06-01T00:00Z", 20270601]) {
      expect(classDateSchema.safeParse(invalid).success).toBe(false);
    }
    expect(toClassDateString(classDateSchema.parse("2028-02-29"))).toBe("2028-02-29");
  });

  it("validates order for class creation without treating dates as schedule or deadline", () => {
    const legacy = parseCreateClassBody(body);
    if (!legacy.ok) throw new Error(legacy.body.message);
    expect(legacy.data.startDate).toBeUndefined();
    expect(legacy.data.endDate).toBeUndefined();
    expect(parseCreateClassBody({ ...body, endDate: "2027-01-20" }).ok).toBe(true);
    const sameDay = parseCreateClassBody({ ...body, startDate: "2027-01-20", endDate: "2027-01-20" });
    expect(sameDay).toMatchObject({
      ok: true,
      data: {
        startDate: new Date("2027-01-20"),
        endDate: new Date("2027-01-20"),
        registrationDeadline: null,
        schedulePreference: "Tue 6:00 PM",
      },
    });
    expect(parseCreateClassBody({ ...body, startDate: "2027-01-20", endDate: "2027-01-19" })).toMatchObject({
      ok: false,
      body: { errors: [{ field: "endDate" }] },
    });
  });

  it("formats the selected calendar day in English and Dari with no timezone offset", () => {
    const date = toClassDateString(classDateSchema.parse("2027-01-20"))!;
    expect(formatDate(date, "en", "UTC")).toBe("Jan 20, 2027");
    expect(formatDate(date, "fa", "UTC")).toBe(new Intl.DateTimeFormat("fa-AF", {
      timeZone: "UTC", year: "numeric", month: "short", day: "numeric",
    }).format(new Date(date)));
  });
});
