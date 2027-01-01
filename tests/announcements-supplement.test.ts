import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
const m=vi.hoisted(()=>({tx:{ $queryRaw:vi.fn(),publishedAnnouncement:{findUnique:vi.fn(),update:vi.fn()},announcementRecipient:{findMany:vi.fn(),updateMany:vi.fn()}},transaction:vi.fn(),user:{findUnique:vi.fn(),updateMany:vi.fn()},drain:vi.fn(),rootRecipient:{updateMany:vi.fn()},rootAnnouncement:{findUnique:vi.fn()},rootAttempts:{deleteMany:vi.fn()}}));
vi.mock('@/lib/prisma',()=>({prisma:{$transaction:m.transaction,user:m.user,announcementRecipient:m.rootRecipient,publishedAnnouncement:m.rootAnnouncement,announcementEmailAttempt:m.rootAttempts}}));
vi.mock('@/lib/jobs/background-drain',()=>({scheduleBackgroundDrain:m.drain}));
vi.mock('@/lib/integrations/notifications',()=>({sendReservedAnnouncementEmail:vi.fn()}));
import { queueSupplement,setAnnouncementSubscription,drainAnnouncementEmails } from '@/lib/platform/announcements';
const member={id:'synthetic-member',email:'test@example.test',announcementVerifiedEmail:'test@example.test',announcementSubscribedEmail:'test@example.test',notificationPrefs:null,deactivatedAt:null,approvedAt:new Date(),role:'STUDENT',mustChangePassword:false};
const now=new Date();let cutoff:Date;
beforeEach(()=>{
 vi.clearAllMocks();vi.stubEnv('ANNOUNCEMENT_EMAIL_ENABLED','true');vi.stubEnv('ANNOUNCEMENT_PROVIDER_DAILY_LIMIT','100');vi.stubEnv('ANNOUNCEMENT_ORDINARY_DAILY_RESERVE','80');
 cutoff=new Date(Date.now()+3600000);
 m.transaction.mockImplementation(async f=>f(m.tx));m.tx.publishedAnnouncement.findUnique.mockResolvedValue({publishedAt:now,withdrawnAt:null,emailDeliveryDeadline:null,meetingAt:null,kind:'ANNOUNCEMENT'});
 m.tx.announcementRecipient.findMany.mockResolvedValue([{id:'eligible',user:member},{id:'unverified',user:{...member,announcementVerifiedEmail:null}},{id:'unsubscribed',user:{...member,announcementSubscribedEmail:null}},{id:'optout',user:{...member,notificationPrefs:'{"email":false}'}}]);m.tx.announcementRecipient.updateMany.mockResolvedValue({count:1});
 m.user.findUnique.mockResolvedValue(member);m.user.updateMany.mockResolvedValue({count:1});
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
describe('supplementary announcement delivery',()=>{
 it('fails closed with paused sender and past cutoff',async()=>{vi.stubEnv('ANNOUNCEMENT_EMAIL_ENABLED','false');await expect(queueSupplement('notice',cutoff)).rejects.toThrow();expect(m.transaction).not.toHaveBeenCalled();vi.stubEnv('ANNOUNCEMENT_EMAIL_ENABLED','true');await expect(queueSupplement('notice',new Date(0))).rejects.toThrow();expect(m.transaction).not.toHaveBeenCalled();});
 it('selects only initial skipped, zero attempts, verified subscribed and still opted-in users under one lock',async()=>{expect(await queueSupplement('notice',cutoff)).toBe(1);expect(m.tx.$queryRaw).toHaveBeenCalledTimes(1);expect(m.tx.announcementRecipient.findMany.mock.calls[0][0].where).toMatchObject({announcementId:'notice',status:'SKIPPED',attempts:0,detail:'Not eligible at publication'});expect(m.tx.announcementRecipient.updateMany.mock.calls[0][0].where).toMatchObject({id:{in:['eligible']},status:'SKIPPED',attempts:0,detail:'Not eligible at publication'});expect(m.tx.publishedAnnouncement.update).toHaveBeenCalledWith({where:{id:'notice'},data:{emailDeliveryDeadline:cutoff}});expect(m.drain).toHaveBeenCalledTimes(1);});
 it('never queues withdrawn notices, changes an existing cutoff, or wakes when no newly eligible users exist',async()=>{m.tx.publishedAnnouncement.findUnique.mockResolvedValueOnce({publishedAt:now,withdrawnAt:now});await expect(queueSupplement('notice',cutoff)).rejects.toThrow();m.tx.publishedAnnouncement.findUnique.mockResolvedValueOnce({publishedAt:now,withdrawnAt:null,emailDeliveryDeadline:new Date(+cutoff+60000)});await expect(queueSupplement('notice',cutoff)).rejects.toThrow();m.tx.announcementRecipient.findMany.mockResolvedValue([]);expect(await queueSupplement('notice',cutoff)).toBe(0);expect(m.tx.announcementRecipient.updateMany).not.toHaveBeenCalled();expect(m.drain).not.toHaveBeenCalled();});
 it('never subscribes unverified or opted-out accounts, and unsubscribe requires no invented verification',async()=>{for(const other of [{announcementVerifiedEmail:null},{notificationPrefs:'{"email":false}'},{approvedAt:null},{deactivatedAt:now}]) {m.user.findUnique.mockResolvedValueOnce({...member,...other});expect(await setAnnouncementSubscription(member.id,true)).toBe(false);}expect(m.user.updateMany).not.toHaveBeenCalled();expect(await setAnnouncementSubscription(member.id,true)).toBe(true);expect(m.user.updateMany.mock.calls[0][0].where).toMatchObject({id:member.id,email:member.email,announcementVerifiedEmail:member.email,deactivatedAt:null,mustChangePassword:false});expect(await setAnnouncementSubscription(member.id,false)).toBe(true);expect(m.user.updateMany.mock.calls[1][0]).toEqual({where:{id:member.id},data:{announcementSubscribedEmail:null}});});
});

describe('supplement cutoff and consent at the SMTP boundary',()=>{
 const deadline=new Date('2027-01-02T15:30:00Z');
 async function exercise(at:string,override:Record<string,unknown>={}) {
   vi.useFakeTimers();vi.setSystemTime(new Date(at));
   let claimed=false;const row={id:'row',userId:member.id,announcementId:'notice',announcement:{id:'notice',title:'Synthetic',body:'Synthetic',kind:'ANNOUNCEMENT',meetingAt:null,link:null},attempts:0};
   m.transaction.mockImplementation(async f=>f({...m.tx,announcementEmailAttempt:{count:async()=>0,create:async()=>({})},announcementRecipient:{findFirst:async()=>claimed?null:(claimed=true,row),updateMany:async()=>({count:1})}}));
   m.rootAnnouncement.findUnique.mockResolvedValue({withdrawnAt:null,emailDeliveryDeadline:deadline,meetingAt:null,kind:'ANNOUNCEMENT'});
   m.user.findUnique.mockResolvedValue({...member,...override});
   const send=vi.fn(async()=>{});await drainAnnouncementEmails(send);return send;
 }
 it.each(['2027-01-02T15:30:00Z','2027-01-02T15:30:01Z'])('does not dispatch queued/retry rows at or after cutoff %s',async at=>{const send=await exercise(at);expect(send).not.toHaveBeenCalled();expect(m.rootRecipient.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({status:'SKIPPED'})}));});
 it('sends only a verified subscribed member immediately before the cutoff',async()=>{const send=await exercise('2027-01-02T15:29:59Z');expect(send).toHaveBeenCalledTimes(1);});
 it('does not dispatch if user unsubscribed after queueing',async()=>{const send=await exercise('2027-01-02T15:29:59Z',{announcementSubscribedEmail:null});expect(send).not.toHaveBeenCalled();});
});
