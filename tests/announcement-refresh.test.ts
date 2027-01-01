import {beforeEach,afterEach,describe,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({transaction:vi.fn(),lock:vi.fn(),find:vi.fn(),rows:vi.fn(),update:vi.fn(),audit:vi.fn(),drain:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:m.transaction}}));
vi.mock("@/lib/jobs/background-drain",()=>({scheduleBackgroundDrain:m.drain}));
vi.mock("@/lib/integrations/notifications",()=>({sendReservedAnnouncementEmail:vi.fn()}));
import {refreshSkippedRecipients} from "@/lib/platform/announcements";
const email="synthetic@example.test";
const eligible={email,announcementVerifiedEmail:email,approvedAt:new Date(),role:"STUDENT",deactivatedAt:null,mustChangePassword:false,notificationPrefs:'{"email":true}'};
describe("refresh only untouched, newly eligible campaign recipients",()=>{
 beforeEach(()=>{
  vi.resetAllMocks();vi.stubEnv("ANNOUNCEMENT_EMAIL_ENABLED","false");
  m.transaction.mockImplementation(async fn=>fn({$queryRaw:m.lock,publishedAnnouncement:{findUnique:m.find},announcementRecipient:{findMany:m.rows,updateMany:m.update},auditLog:{create:m.audit}}));
  m.find.mockResolvedValue({publishedAt:new Date(),withdrawnAt:null,kind:"ANNOUNCEMENT"});m.update.mockResolvedValue({count:1});
 });
 afterEach(()=>vi.unstubAllEnvs());
 it("does nothing for a missing or withdrawn campaign",async()=>{
  for(const item of [null,{publishedAt:null},{publishedAt:new Date(),withdrawnAt:new Date()}]){
   m.find.mockResolvedValue(item);expect(await refreshSkippedRecipients("campaign","actor")).toBeNull();
  }
  expect(m.rows).not.toHaveBeenCalled();expect(m.drain).not.toHaveBeenCalled();
 });
 it("does nothing for an elapsed meeting",async()=>{
  m.find.mockResolvedValue({publishedAt:new Date(),kind:"MEETING",meetingAt:new Date(0)});
  expect(await refreshSkippedRecipients("campaign","actor")).toBeNull();expect(m.rows).not.toHaveBeenCalled();
 });
 it("preserves the original audience and attempts filter; rejects invalid addresses and opt-outs",async()=>{
  m.rows.mockResolvedValue([{id:"ok",user:eligible},{id:"off",user:{...eligible,notificationPrefs:'{"email":false}'}},{id:"unknown",user:{...eligible,notificationPrefs:null}},{id:"unverified",user:{...eligible,announcementVerifiedEmail:null}},{id:"disabled",user:{...eligible,deactivatedAt:new Date()}},{id:"deleted",user:null}]);
  expect(await refreshSkippedRecipients("campaign","actor")).toBe(1);
  expect(m.rows.mock.calls[0][0].where).toEqual({announcementId:"campaign",status:"SKIPPED",attempts:0,detail:"Not eligible at publication"});
  expect(m.update.mock.calls[0][0].where).toEqual({announcementId:"campaign",status:"SKIPPED",attempts:0,detail:"Not eligible at publication",id:{in:["ok"]}});
  expect(m.audit.mock.calls[0][0].data).toMatchObject({actorId:"actor",action:"announcement.refresh_recipients",targetId:"campaign"});
  expect(m.drain).not.toHaveBeenCalled();
 });
 it("does not change anything when none qualifies",async()=>{
  m.rows.mockResolvedValue([{id:"unverified",user:{...eligible,announcementVerifiedEmail:null}}]);
  expect(await refreshSkippedRecipients("campaign","actor")).toBe(0);expect(m.update).not.toHaveBeenCalled();expect(m.audit).not.toHaveBeenCalled();expect(m.drain).not.toHaveBeenCalled();
 });
 it("uses the normal quota gated scheduler only when configured and something was queued",async()=>{
  vi.stubEnv("ANNOUNCEMENT_EMAIL_ENABLED","true");vi.stubEnv("ANNOUNCEMENT_PROVIDER_DAILY_LIMIT","20");vi.stubEnv("ANNOUNCEMENT_ORDINARY_DAILY_RESERVE","10");
  m.rows.mockResolvedValue([{id:"ok",user:eligible}]);expect(await refreshSkippedRecipients("campaign","actor")).toBe(1);expect(m.drain).toHaveBeenCalledOnce();
  m.rows.mockResolvedValue([]);expect(await refreshSkippedRecipients("campaign","actor")).toBe(0);expect(m.drain).toHaveBeenCalledOnce();
 });
});
