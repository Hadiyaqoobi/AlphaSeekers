import { beforeAll,afterAll,describe,expect,it,vi } from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/lib/team-data",()=>({teamMembers:Array.from({length:4},(_,i)=>({
  id:`qa-existing-${i+1}`,name:`QA_PERSON_${i+1}`,nameDari:`ژژژ ${i+1}`,
  role:"QA_ROLE",roleDari:"ژژ",photo:i===0?"/team/qa-photo.png":null,
  bio:"QA_BIO",bioDari:"ژژژژ",order:i+1,
}))}));
import { prisma } from "@/lib/prisma";
import { listTeamRoster,saveTeamMember,removeTeamMember,readTeamPhoto } from "@/lib/platform/team-roster";
import { sanitiseBookPhoto } from "@/lib/platform/library-book-photo";

const enabled=process.env.RUN_DB_TESTS==="1"&&process.env.ALLOW_SYNTHETIC_TEAM_TESTS==="1"&&/^(postgresql|postgres):\/\/[^/]*@(?:127\.0\.0\.1|localhost):[0-9]+\//.test(process.env.DATABASE_URL??"");
const actorId="qa-team-actor";
const fields={name:"QA_PERSON_NEW",nameDari:"ژژژژ",role:"QA_ROLE",roleDari:"ژژ",bio:"QA_BIO",bioDari:"ژژژ",order:5};
describe.skipIf(!enabled)("Team roster real synthetic PostgreSQL",()=>{
  // Isolated disposable local DB only; never use production.
  beforeAll(async()=>{
    await prisma.teamRosterMember.deleteMany();
    await prisma.teamRosterState.update({where:{id:"public-team"},data:{initialized:false}});
    await prisma.user.create({data:{id:actorId,name:"QA_ACTOR",email:"qa-team-actor@example.invalid",role:"ADMIN",accessLevel:"ADMIN",permissions:["team.manage"],approvedAt:new Date()}});
  });
  afterAll(async()=>{
    await prisma.teamRosterMember.deleteMany();
    await prisma.teamRosterState.update({where:{id:"public-team"},data:{initialized:false}});
    await prisma.auditLog.deleteMany({where:{actorId}});
    await prisma.user.deleteMany({where:{id:actorId}});
  });
  it("preserves four static entries and initializes once atomically, with versioned edits and safe photo removal",async()=>{
    expect((await listTeamRoster()).map(m=>m.id)).toEqual(["qa-existing-1","qa-existing-2","qa-existing-3","qa-existing-4"]);
    expect(await prisma.teamRosterMember.count()).toBe(0);
    await prisma.user.update({where:{id:actorId},data:{permissions:[]}});
    expect(await removeTeamMember("qa-existing-1",0,actorId)).toBe("forbidden");
    expect(await prisma.teamRosterMember.count()).toBe(0);
    await prisma.user.update({where:{id:actorId},data:{permissions:["team.manage"]}});
    // Edit the pre-existing static roster directly; existing photo must be retained.
    expect(await saveTeamMember({id:"qa-existing-1",version:0,create:false,fields:{...fields,order:1},photo:{kind:"keep"},actorId})).toBe("saved");
    expect(await prisma.teamRosterMember.count()).toBe(4);
    expect((await listTeamRoster())[0]).toMatchObject({id:"qa-existing-1",version:1,photo:"/api/team/photo/qa-existing-1?v=1"});
    expect(await saveTeamMember({id:"qa-existing-1",version:0,create:false,fields,photo:{kind:"keep"},actorId})).toBe("conflict");
    // Actual PNG decoder and re-encoder; synthetic 2 x 2 pixel image.
    const {PNG}=require("pngjs");
    const p=new PNG({width:2,height:2});p.data.fill(255);
    const bytes=sanitiseBookPhoto(PNG.sync.write(p),"image/png");
    if(!bytes)throw Error("Synthetic PNG invalid");
    const create={id:"qa-new",version:0,create:true,fields,photo:{kind:"replace" as const,bytes},actorId};
    expect(await saveTeamMember(create)).toBe("saved");
    expect(await saveTeamMember(create)).toBe("conflict");
    expect((await listTeamRoster()).find(m=>m.id==="qa-new")?.photo).toBe("/api/team/photo/qa-new?v=0");
    expect(await readTeamPhoto("qa-new",0)).toMatchObject({photo:bytes});
    expect(await readTeamPhoto("qa-new",1)).toBeNull();
    expect(await removeTeamMember("qa-new",0,actorId)).toBe("removed");
    expect(await readTeamPhoto("qa-new",0)).toBeNull();
    // Delete all remaining members, including the final one; no static fallback.
    for(const m of await listTeamRoster())expect(await removeTeamMember(m.id,m.version,actorId)).toBe("removed");
    expect(await listTeamRoster()).toEqual([]);
    expect((await prisma.teamRosterState.findUniqueOrThrow({where:{id:"public-team"}})).initialized).toBe(true);
    expect(await prisma.auditLog.count({where:{actorId,action:"team.remove"}})).toBe(5);
    expect((await prisma.auditLog.findMany({where:{actorId}})).every(a=>a.details===null&&a.actorEmail===null)).toBe(true);
  });
});
