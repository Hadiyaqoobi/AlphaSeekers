import { describe,it,expect } from "vitest";
import { announcementInput,eligible,bulkBudget,failureDisposition,canQueueSupplement,validDeliveryDeadline,deliveryExpired } from "@/lib/platform/announcements-policy";
const user={email:"a@example.test",announcementVerifiedEmail:"a@example.test",announcementSubscribedEmail:"a@example.test",notificationPrefs:'{"email":true}',deactivatedAt:null,approvedAt:new Date(),role:"STUDENT",mustChangePassword:false};
describe("announcements policy",()=>{
 it("requires verified address, explicit preference, active approved user",()=>{
  expect(eligible(user)).toBe(true);
  for(const change of [{announcementVerifiedEmail:null},{announcementVerifiedEmail:"other@example.test"},{announcementSubscribedEmail:null},{announcementSubscribedEmail:"other@example.test"},{notificationPrefs:'{"email":false}'},{notificationPrefs:'invalid'},{deactivatedAt:new Date()},{approvedAt:null},{mustChangePassword:true}]) expect(eligible({...user,...change})).toBe(false);
 });
 it("requires distinct subscribed address even if ordinary email is on",()=>{
  expect(eligible({...user,announcementSubscribedEmail:null})).toBe(false);
  expect(eligible({...user,notificationPrefs:null})).toBe(true);
  expect(eligible({...user,notificationPrefs:'{"email":false}'})).toBe(false);
 });
 it("limits supplementary eligibility to never-attempted initial skips and a future cutoff",()=>{
  const skipped={status:"SKIPPED",attempts:0,detail:"Not eligible at publication"};
  expect(canQueueSupplement(skipped)).toBe(true);
  for(const bad of [{status:"SENT"},{status:"UNCERTAIN"},{attempts:1},{detail:"Announcement withdrawn"}])expect(canQueueSupplement({...skipped,...bad})).toBe(false);
  const now=new Date(),later=new Date(+now+3600000);
  expect(validDeliveryDeadline(later,now)).toBe(true);
  expect(validDeliveryDeadline(now,now)).toBe(false);
  expect(deliveryExpired(now,null,"ANNOUNCEMENT",now)).toBe(true);
  expect(deliveryExpired(later,null,"ANNOUNCEMENT",now)).toBe(false);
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
