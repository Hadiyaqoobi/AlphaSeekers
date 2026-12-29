import { describe, expect, it } from "vitest";

import {
  achievementDraft, achievementPublication, normaliseAchievementDriveUrl, parseAchievementDate,
} from "@/lib/platform/achievement-fields";

const validDraft = {
  title: "Synthetic learner project", className: "Training class",
  teacherDisplayName: "Test Instructor", studentDisplayName: "Practice Alias",
  achievementDate: "2028-02-29", driveUrl: "https://drive.google.com/file/d/example_file/view",
};

describe("Achievement fields and publishing", () => {
  it("accepts copied Drive links and preserves only a valid resource key", () => {
    expect(normaliseAchievementDriveUrl("https://drive.google.com/file/d/example_file/view?usp=sharing&resourcekey=0-test_value#x"))
      .toBe("https://drive.google.com/file/d/example_file/view?resourcekey=0-test_value");
    expect(normaliseAchievementDriveUrl("https://drive.google.com/open?id=example_file"))
      .toBe(validDraft.driveUrl);
  });

  it.each([
    "https://example.org/file/d/example_file/view",
    "https://drive.google.com.example.org/file/d/example_file/view",
    "http://drive.google.com/file/d/example_file/view",
    "https://drive.google.com:444/file/d/example_file/view",
    "https://user@drive.google.com/file/d/example_file/view",
    "https://drive.google.com/drive/folders/example_file",
    "https://drive.google.com/open?id=example_file&id=second_file",
    "https://drive.google.com/file/d/example_file/view?resourcekey=one_value&resourcekey=two_value",
    "https://drive.google.com/file/d/example_file/view?resourcekey=https%3A%2F%2Fexample.org",
    "javascript:invalid",
  ])("rejects a nonapproved file URL (%s)", (url) => {
    expect(normaliseAchievementDriveUrl(url)).toBeNull();
  });

  it("uses a calendar date without a timezone shift or rollover", () => {
    expect(parseAchievementDate("2028-02-29")?.toISOString()).toBe("2028-02-29T00:00:00.000Z");
    expect(parseAchievementDate("2027-02-29")).toBeNull();
    expect(parseAchievementDate("2028-02-29T10:00:00")).toBeNull();
    expect(parseAchievementDate("2028-04-31")).toBeNull();
  });

  it("validates the draft and limits it to approved visible fields", () => {
    expect(achievementDraft.safeParse(validDraft).success).toBe(true);
    expect(achievementDraft.safeParse({ ...validDraft, title: "  " }).success).toBe(false);
    expect(achievementDraft.safeParse({ ...validDraft, studentId: "test" }).success).toBe(false);
    expect(achievementDraft.safeParse({ ...validDraft, teacherDisplayName: "a".repeat(121) }).success).toBe(false);
  });

  it("does not authorize publishing without consent and clears it on withdrawal", () => {
    const now = new Date("2026-12-08Z");
    expect(achievementPublication("publish", false, now)).toBeNull();
    expect(achievementPublication("publish", true, now)).toEqual({ publishedAt: now, consentConfirmedAt: now });
    expect(achievementPublication("unpublish", false, now)).toEqual({ publishedAt: null, consentConfirmedAt: null });
  });
});
