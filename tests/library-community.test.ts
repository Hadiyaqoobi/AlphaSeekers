import { beforeEach, describe, expect, it, vi } from "vitest";

import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import en from "../messages/en.json";
import fa from "../messages/fa.json";

const mocks = vi.hoisted(() => ({
  session: vi.fn(), member: vi.fn(), access: vi.fn(), find: vi.fn(), guests: vi.fn(), create: vi.fn(),
  withdraw: vi.fn(), upsert: vi.fn(), remove: vi.fn(), revalidate: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getTranslations: async ({ locale }: { locale: string }) =>
  (key: string) => (locale === "fa" ? fa : en).library.community[key as keyof typeof en.library.community],
}));
vi.mock("@/lib/security/session", () => ({ getSessionUser: mocks.session }));
vi.mock("@/lib/security/permissions", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/security/permissions")>(),
  getAccessControl: mocks.access,
}));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findFirst: mocks.member },
    libraryPrivateInvite: { findUnique: mocks.find, upsert: mocks.upsert, deleteMany: mocks.remove },
    libraryGuest: { findMany: mocks.guests, create: mocks.create, updateMany: mocks.withdraw },
  },
}));

import { LibraryBookClub } from "@/components/library-book-club";
import { publishLibraryGuest, updateLibraryInvite, withdrawLibraryGuest } from "@/app/[locale]/library/community-actions";
import { GET } from "@/app/api/library/whatsapp/route";
import { canManageLibraryCommunity } from "@/lib/platform/library-community-access";
import { libraryGuestInput, normaliseLibraryWhatsappInvite } from "@/lib/platform/library-community-fields";
import { getPublishedLibraryGuests } from "@/lib/platform/library-guests";
import { hasLibraryInvite, LIBRARY_INVITE_ID } from "@/lib/platform/library-private-invite";
import { resetPublicCacheForTests } from "@/lib/platform/public-cache";
import { type AccessControl } from "@/lib/security/permissions";

const code = "FixtureOnlyDoNotUse000";
const invite = `https://chat.whatsapp.com/${code}`;
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const guest = { firstName: "Test", lastName: "Guest", bookTitle: "Synthetic Reader" };
const account = (permissions: string[], extra: Partial<AccessControl> = {}): AccessControl => ({
  userId: "test-user", email: null, name: "Synthetic staff", role: "ADMIN", accessLevel: null,
  isSuper: false, isAdmin: true, unrestricted: false, deactivated: false, mustChangePassword: false,
  permissions: new Set(permissions), ...extra,
});

beforeEach(() => {
  vi.resetAllMocks();
  resetPublicCacheForTests();
  mocks.session.mockResolvedValue(null);
  mocks.member.mockResolvedValue({ id: "student-fixture" });
  mocks.access.mockResolvedValue(account(["library.view", "library.edit"]));
});

describe("Library guest fields and invite validation", () => {
  it("keeps community copy under the public Library namespace in both locales", () => {
    expect(en.library.community.title).toBe("Library community");
    expect(fa.library.community.title).toBe("انجمن کتابخانه");
  });
  it("accepts staff-entered names and title without markup interpolation", () => {
    expect(libraryGuestInput.safeParse(guest).success).toBe(true);
    expect(libraryGuestInput.safeParse({ ...guest, firstName: "  " }).success).toBe(false);
    expect(libraryGuestInput.safeParse({ ...guest, bookTitle: "X".repeat(201) }).success).toBe(false);
  });

  it("normalizes WhatsApp group links to the exact invite URL", () => {
    expect(normaliseLibraryWhatsappInvite(`${invite}?s=cl&src=share#tracking`)).toBe(invite);
  });

  it.each([
    `http://chat.whatsapp.com/${code}`,
    `https://chat.whatsapp.com.example.test/${code}`,
    `https://chat.whatsapp.com:9944/${code}`,
    `https://fake@chat.whatsapp.com/${code}`,
    `https://www.whatsapp.com/${code}`,
    `https://chat.whatsapp.com/invite/${code}`,
    `https://chat.whatsapp.com/${code}/extra`,
    "https://chat.whatsapp.com/",
    "javascript:invalid",
  ])("rejects non-invite input %s", (value) => expect(normaliseLibraryWhatsappInvite(value)).toBeNull());
});

describe("Library staff mutations", () => {
  it.each([
    null,
    account(["library.view"]),
    account(["library.edit"], { role: "STUDENT", isAdmin: false }),
    account(["library.edit"], { deactivated: true }),
    account(["library.edit"], { mustChangePassword: true }),
  ])("does not change guest or invite without staff permission", async (access) => {
    mocks.access.mockResolvedValue(access);
    expect(canManageLibraryCommunity(access)).toBe(false);
    await expect(publishLibraryGuest("fa", form({ ...guest, confirmPublic: "yes" }))).rejects.toThrow();
    await expect(updateLibraryInvite("fa", form({ intent: "save", invite }))).rejects.toThrow();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("requires permission to publish the exact guest and book fields", async () => {
    await expect(publishLibraryGuest("en", form(guest))).rejects.toThrow("needConsent");
    expect(mocks.create).not.toHaveBeenCalled();
    await expect(publishLibraryGuest("en", form({ ...guest, confirmPublic: "yes" }))).rejects.toThrow("guestPublished");
    expect(mocks.create).toHaveBeenCalledWith({ data: { ...guest, publishedAt: expect.any(Date) } });
    expect(mocks.revalidate.mock.calls).toEqual([["/en/library"], ["/fa/library"]]);
  });

  it("withdraws a guest from the public list", async () => {
    mocks.withdraw.mockResolvedValue({ count: 1 });
    await expect(withdrawLibraryGuest("en", form({ id: "synthetic-guest-id" }))).rejects.toThrow("guestWithdrawn");
    expect(mocks.withdraw).toHaveBeenCalledWith({
      where: { id: "synthetic-guest-id", publishedAt: { not: null } }, data: { publishedAt: null },
    });
  });

  it("stores only the canonical invite in the private row and can remove it", async () => {
    const row = { id: LIBRARY_INVITE_ID };
    await expect(updateLibraryInvite("en", form({ intent: "save", invite: "https://unrelated.test" }))).rejects.toThrow("invalidInvite");
    expect(mocks.upsert).not.toHaveBeenCalled();
    await expect(updateLibraryInvite("en", form({ intent: "save", invite: `${invite}?src=fake` }))).rejects.toThrow("inviteSaved");
    expect(mocks.upsert).toHaveBeenCalledWith({ where: row, create: { ...row, url: invite }, update: { url: invite } });
    mocks.remove.mockResolvedValue({ count: 1 });
    await expect(updateLibraryInvite("en", form({ intent: "remove" }))).rejects.toThrow("inviteRemoved");
    expect(mocks.remove).toHaveBeenCalledWith({ where: row });
  });
});

describe("Library private invite and public guest reads", () => {
  it("does not even look up the row for anonymous requests", async () => {
    expect(await hasLibraryInvite()).toBe(false);
    const response = await GET();
    expect(response.status).toBe(401);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.find).not.toHaveBeenCalled();
    expect(mocks.member).not.toHaveBeenCalled();
  });

  it("denies a stale session for a deleted, pending, or deactivated account", async () => {
    mocks.session.mockResolvedValue({ id: "student-fixture" });
    mocks.member.mockResolvedValue(null);
    expect(await hasLibraryInvite()).toBe(false);
    const response = await GET();
    expect(response.status).toBe(401);
    expect(response.headers.get("location")).toBeNull();
    expect(mocks.member).toHaveBeenCalledWith({
      where: { id: "student-fixture", deactivatedAt: null, mustChangePassword: false,
        OR: [{ role: "ADMIN" }, { approvedAt: { not: null } }] },
      select: { id: true },
    });
    expect(mocks.find).not.toHaveBeenCalled();
  });

  it("denies the invite if the member check fails", async () => {
    mocks.session.mockResolvedValue({ id: "student-fixture" });
    mocks.member.mockRejectedValue(new Error("Synthetic account lookup outage"));
    expect(await hasLibraryInvite()).toBe(false);
    expect((await GET()).status).toBe(401);
    expect(mocks.find).not.toHaveBeenCalled();
  });

  it("only requests an ID when a signed-in Library page measures presence", async () => {
    mocks.session.mockResolvedValue({ id: "student-fixture" });
    mocks.find.mockResolvedValue({ id: LIBRARY_INVITE_ID, url: invite });
    expect(await hasLibraryInvite()).toBe(true);
    expect(mocks.find).toHaveBeenCalledTimes(1);
    expect(mocks.find).toHaveBeenCalledWith({ where: { id: LIBRARY_INVITE_ID }, select: { id: true } });
  });

  it("only redirects an authenticated request and never stores it for subsequent access", async () => {
    mocks.session.mockResolvedValueOnce({ id: "student-fixture" });
    mocks.find.mockResolvedValue({ url: invite });
    const member = await GET();
    const anonymous = await GET();
    expect(member.status).toBe(303);
    expect(member.headers.get("location")).toBe(invite);
    expect(member.headers.get("cache-control")).toBe("private, no-store");
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get("location")).toBeNull();
    expect(mocks.find).toHaveBeenCalledTimes(1);
  });

  it("fails closed if an authenticated invite is missing, invalid, or unavailable", async () => {
    mocks.session.mockResolvedValue({ id: "student-fixture" });
    mocks.find.mockResolvedValueOnce(null).mockResolvedValueOnce({ url: "https://example.test" }).mockRejectedValueOnce(new Error("Synthetic DB outage"));
    for (let i = 0; i < 3; i++) {
      const response = await GET();
      expect(response.status).toBe(404);
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("caches only the bounded public guest projection and never the invite", async () => {
    mocks.guests.mockResolvedValue([{ id: "test", ...guest }]);
    expect(await getPublishedLibraryGuests()).toEqual([{ id: "test", ...guest }]);
    expect(await getPublishedLibraryGuests()).toEqual([{ id: "test", ...guest }]);
    expect(mocks.guests).toHaveBeenCalledTimes(1);
    expect(mocks.guests).toHaveBeenCalledWith({
      where: { publishedAt: { not: null } }, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take: 60,
      select: { id: true, firstName: true, lastName: true, bookTitle: true },
    });
    expect(mocks.find).not.toHaveBeenCalled();
  });
});

describe("Book club footer", () => {
  it("has one dedicated footer below Library content, not in the guest management section", () => {
    const page = readFileSync("src/app/[locale]/library/page.tsx", "utf8");
    const community = readFileSync("src/components/library-community.tsx", "utf8");
    expect(page.indexOf("<LibraryBookClub locale=")).toBeGreaterThan(page.lastIndexOf("<LibraryComingSoon"));
    expect(page.indexOf("<LibraryBookClub locale=")).toBeGreaterThan(page.indexOf("<LibraryCommunity"));
    expect(community).not.toContain("/api/library/whatsapp");
    expect(community).not.toContain("updateLibraryInvite");
  });

  it.each(["en", "fa"])("does not render a guest invitation and uses only the protected route for members (%s)", async (locale) => {
    expect(await LibraryBookClub({ locale, hasInvite: false, canManage: false })).toBeNull();
    const html = renderToStaticMarkup(await LibraryBookClub({ locale, hasInvite: true, canManage: false }) as React.ReactElement);
    expect(html).toContain((locale === "fa" ? fa : en).library.community.join);
    expect(html).toContain('href="/api/library/whatsapp"');
    expect(html).not.toContain("chat.whatsapp.com");
    expect(html).not.toContain('name="invite"');
  });
});
