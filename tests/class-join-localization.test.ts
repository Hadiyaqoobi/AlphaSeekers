import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import fa from "../messages/fa.json";

const mocks = vi.hoisted(() => ({ publicClass: vi.fn() }));
vi.mock("next-intl/server", () => ({ getTranslations: async ({ locale, namespace }: { locale: string; namespace: "classJoin" | "classPeriod" }) =>
  (key: string) => ((locale === "fa" ? fa : en)[namespace] as Record<string, unknown>)[key],
}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found"); }, redirect: (path: string) => { throw new Error(path); } }));
vi.mock("@/components/classes/class-join-form", () => ({ ClassJoinForm: () => null }));
vi.mock("@/lib/platform/public-data", () => ({ getPublicJoinClass: mocks.publicClass }));
vi.mock("@/lib/platform/class-join", () => ({ getPreviousAnswers: vi.fn() }));
vi.mock("@/lib/platform/store", () => ({ isStudentEnrolledInClass: vi.fn() }));
vi.mock("@/lib/security/session", () => ({ getSessionUser: async () => null }));

import JoinClassPage from "@/app/[locale]/join/[classId]/page";
import { ClassPeriodDates } from "@/components/classes/class-period-dates";

const fixture = {
  id: "class-fixture", name: "Synthetic Class", teacherName: "Instructor Fixture", subjectCategory: "Professional Skills",
  schedulePreference: "Sat 4:00 PM", seatsLeft: 25, startDate: "2027-01-09", endDate: "2027-03-09",
  description: "Synthetic description", registrationDeadline: null, isFull: false, questions: [],
};

// React 18's synchronous static renderer cannot await nested async server
// components. Resolve the real date component before rendering the page tree.
async function resolveDates(node: React.ReactNode): Promise<React.ReactNode> {
  if (Array.isArray(node)) return React.Children.toArray(await Promise.all(node.map(resolveDates)));
  if (!React.isValidElement(node)) return node;
  if (node.type === ClassPeriodDates) return ClassPeriodDates(node.props as Parameters<typeof ClassPeriodDates>[0]);
  const props = node.props as { children?: React.ReactNode };
  if (!props.children) return node;
  return React.cloneElement(node, {}, await resolveDates(props.children));
}
async function page(locale: string) {
  const result = await JoinClassPage({ params: { locale, classId: fixture.id } });
  return renderToStaticMarkup(React.createElement(React.Fragment, null, await resolveDates(result)));
}

beforeEach(() => {
  vi.stubGlobal("React", React);
  mocks.publicClass.mockResolvedValue(fixture);
});

describe("Public join summary localization", () => {
  it("shows both Gregorian English and Dari labels on the existing English-fallback /fa join route, with content-based direction", async () => {
    const html = await page("fa");
    expect(html).toContain('<dl dir="auto"');
    expect(html).toMatch(/<dt[^>]*>Teacher<\/dt>.*Instructor Fixture/);
    expect(html).toContain('dir="ltr" class="flex flex-wrap gap-x-2 text-start"');
    expect(html).toContain('dir="rtl" class="flex flex-wrap gap-x-2 text-start"');
    expect(html).toContain("Start Date");
    expect(html).toContain("End Date");
    expect(html).toContain(fa.classPeriod.startDate);
    expect(html).toContain(fa.classPeriod.endDate);
    expect(html).toContain('dateTime="2027-01-09">Jan 9, 2027');
    expect(html).toContain('dateTime="2027-03-09">Mar 9, 2027');
    expect(html.match(/dateTime="2027-01-09"/g)).toHaveLength(2);
    expect(html.match(/dateTime="2027-03-09"/g)).toHaveLength(2);
  });
  it("keeps English /en dates English and non-duplicated", async () => {
    const html = await page("en");
    expect(html).toContain('<dl dir="auto"');
    expect(html).toContain("Start Date");
    expect(html).toContain("End Date");
    expect(html).not.toContain(fa.classPeriod.startDate);
    expect(html.match(/dateTime="2027-01-09"/g)).toHaveLength(1);
    expect(html.match(/dateTime="2027-03-09"/g)).toHaveLength(1);
  });
  it("does not create blank date rows when dates were not configured", async () => {
    mocks.publicClass.mockResolvedValue({ ...fixture, startDate: null, endDate: null });
    for (const locale of ["en", "fa"]) {
      const html = await page(locale);
      expect(html).not.toContain("Start Date");
      expect(html).not.toContain(fa.classPeriod.startDate);
      expect(html).not.toContain("<time");
    }
  });
  it("preserves only the configured end date in both languages", async () => {
    mocks.publicClass.mockResolvedValue({ ...fixture, startDate: null });
    const html = await page("fa");
    expect(html).not.toContain("Start Date");
    expect(html).toContain("End Date");
    expect(html).toContain(fa.classPeriod.endDate);
    expect(html.match(/dateTime="2027-03-09"/g)).toHaveLength(2);
  });
});
