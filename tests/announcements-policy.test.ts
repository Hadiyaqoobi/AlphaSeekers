import { describe,it,expect } from "vitest";
import { announcementInput,eligible,bulkBudget,failureDisposition } from "@/lib/platform/announcements-policy";
const user={email:"a@example.test",announcementVerifiedEmail:"a@example.test",notificationPrefs:'{"email":true}',deactivatedAt:null,approvedAt:new Date(),role:"STUDENT",mustChangePassword:false};
describe("announcements policy",()=>{
 it("requires verified address, explicit preference, active approved user",()=>{
  expect(eligible(user)).toBe(true);
  for(const change of [{announcementVerifiedEmail:null},{announcementVerifiedEmail:"other@example.test"},{notificationPrefs:null},{notificationPrefs:'{"email":false}'},{notificationPrefs:'invalid'},{deactivatedAt:new Date()},{approvedAt:null},{mustChangePassword:true}]) expect(eligible({...user,...change})).toBe(false);
 });
 it("permits individual admin confirmation only with full provenance, exact address and explicit recipient preference",()=>{
  const attested={...user,announcementVerifiedEmail:null,announcementAdminVerifiedEmail:user.email,announcementAdminVerifiedAt:new Date(),announcementAdminVerifiedById:"admin-1",announcementAdminVerificationRef:"test-record-1"};
  expect(eligible(attested)).toBe(true);
  for(const change of [{email:"changed@example.test"},{notificationPrefs:null},{notificationPrefs:'{"email":false}'},{announcementAdminVerifiedAt:null},{announcementAdminVerifiedById:null},{announcementAdminVerificationRef:null},{deactivatedAt:new Date()}]) expect(eligible({...attested,...change})).toBe(false);
 });
 it("disables bulk email without explicit quota and reserve",()=>{
  expect(bulkBudget({})).toBe(0);
  const conf={ANNOUNCEMENT_EMAIL_ENABLED:"true",ANNOUNCEMENT_PROVIDER_DAILY_LIMIT:"500",ANNOUNCEMENT_ORDINARY_DAILY_RESERVE:"400"};
  expect(bulkBudget(conf)).toBe(100);
  expect(bulkBudget({...conf,ANNOUNCEMENT_ORDINARY_DAILY_RESERVE:"0"})).toBe(0);
  expect(bulkBudget({...conf,ANNOUNCEMENT_PROVIDER_DAILY_LIMIT:"400"})).toBe(0);
 });
 it("does not retry ambiguous dispatch",()=>{
  expect(failureDisposition(new Error("socket timeout"),1)).toBe("UNCERTAIN");
  expect(failureDisposition({responseCode:450},1)).toBe("QUEUED");
  expect(failureDisposition({responseCode:450},3)).toBe("FAILED");
  expect(failureDisposition({responseCode:550},1)).toBe("FAILED");
 });
 it("keeps unsafe URLs and invalid meeting metadata out",()=>{
  const input={title:"QA_TITLE_023",body:"Read together",kind:"MEETING",meetingAt:new Date(Date.now()+86400000).toISOString()};
  expect(announcementInput.safeParse({...input,link:"https://meet.google.com/aaa-bbbb-ccc"}).success).toBe(true);
  for(const link of ["http://meet.google.com","https://meet.google.com.evil.example","javascript:alert(1)","https://user@meet.google.com/abc"]) expect(announcementInput.safeParse({...input,link}).success).toBe(false);
  expect(announcementInput.safeParse({...input,meetingAt:"2020-01-01T00:00:00Z",link:"https://meet.google.com/a"}).success).toBe(false);
 });
});
