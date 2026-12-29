import "server-only";
import { prisma } from "@/lib/prisma";
import { readFile, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { Prisma, type UserRole } from "@prisma/client";
import { buildAccessControl } from "@/lib/security/permissions";
import { canManageTeam } from "./team-access";
import { teamMembers, type TeamMember } from "@/lib/team-data";
import type { TeamFields } from "./team-fields";

const STATE = "public-team";
const photoUrl = (id:string,version:number) => `/api/team/photo/${id}?v=${version}`;
export const MAX_TEAM_MEMBERS = 50;
export type ManagedTeamMember = TeamMember & { version: number };
const SELECT = {
  id: true, name: true, nameDari: true, role: true, roleDari: true, bio: true, bioDari: true,
  legacyPhotoPath: true, order: true, version: true,
} as const;
// Do not pull photo bytes into the public roster query.
async function roster(tx: Prisma.TransactionClient): Promise<ManagedTeamMember[]> {
  const state = await tx.teamRosterState.findUniqueOrThrow({ where: { id: STATE } });
  if (!state.initialized) return teamMembers.map(m => ({ ...m, photo: m.photo ? photoUrl(m.id,0) : null, version: 0 })).sort((a,b) => a.order-b.order);
  const members = await tx.teamRosterMember.findMany({ orderBy: [{order:"asc"},{id:"asc"}], select: SELECT });
  const uploaded = await tx.teamRosterMember.findMany({ where: { photo: { not: null } }, select: { id:true } });
  const photos = new Set(uploaded.map(m => m.id));
  return members.map(({legacyPhotoPath,...m}) => ({
    ...m, photo: photos.has(m.id) || legacyPhotoPath ? photoUrl(m.id,m.version) : null,
  }));
}
export async function listTeamRoster(): Promise<ManagedTeamMember[]> {
  // Snapshot consistency matters for first initialization and photo changes.
  return prisma.$transaction(roster, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

async function liveActorAllowed(tx: Prisma.TransactionClient, actorId:string):Promise<boolean>{
  // Lock the live actor row until the mutation commits so a concurrent
  // permission revoke or deactivation cannot race a stale request guard.
  const [row]=await tx.$queryRaw<Array<{id:string;email:string;name:string;role:UserRole;accessLevel:string|null;permissions:unknown;deactivatedAt:Date|null;mustChangePassword:boolean}>>`
    SELECT "id","email","name","role"::text AS "role","accessLevel","permissions","deactivatedAt","mustChangePassword"
    FROM "User" WHERE "id"=${actorId} FOR UPDATE`;
  return Boolean(row&&canManageTeam(buildAccessControl(row)));
}
async function lockAndInitialize(tx: Prisma.TransactionClient) {
  const result = await tx.$queryRaw<Array<{ initialized: boolean }>>`SELECT "initialized" FROM "TeamRosterState" WHERE "id" = ${STATE} FOR UPDATE`;
  if (result.length !== 1) throw new Error("Team roster state unavailable");
  if (!result[0].initialized) {
    await tx.teamRosterMember.createMany({ data: teamMembers.map(({photo,...m}) => ({ ...m, legacyPhotoPath:photo })) });
    await tx.teamRosterState.update({ where:{id:STATE}, data:{initialized:true} });
  }
}
export type TeamPhotoUpdate = { kind:"keep" } | {kind:"remove"} | {kind:"replace"; bytes:Uint8Array<ArrayBuffer>};
export type TeamMutationResult = "saved" | "removed" | "conflict" | "limit" | "forbidden";
export async function saveTeamMember(input: {
  id:string; version:number; create:boolean; fields:TeamFields; photo:TeamPhotoUpdate; actorId:string;
}):Promise<TeamMutationResult> {
  return prisma.$transaction(async tx => {
    if(!await liveActorAllowed(tx,input.actorId))return "forbidden";
    await lockAndInitialize(tx);
    const photo = input.photo.kind === "replace" ? {photo:input.photo.bytes,legacyPhotoPath:null} :
      input.photo.kind === "remove" ? {photo:null,legacyPhotoPath:null} : {};
    if (input.create) {
      if (await tx.teamRosterMember.findUnique({where:{id:input.id},select:{id:true}})) return "conflict";
      if (await tx.teamRosterMember.count() >= MAX_TEAM_MEMBERS) return "limit";
      await tx.teamRosterMember.create({data:{id:input.id,...input.fields,...photo}});
    } else {
      const result=await tx.teamRosterMember.updateMany({where:{id:input.id,version:input.version},data:{
        ...input.fields,...photo,version:{increment:1},
      }});
      if(!result.count)return "conflict";
    }
    // Audit the action and target only, never duplicate names, bios or photos in logs.
    await tx.auditLog.create({data:{actorId:input.actorId,action:input.create?"team.create":"team.edit",targetType:"TeamRosterMember",targetId:input.id}});
    return "saved";
  });
}
export async function removeTeamMember(id:string,version:number,actorId:string):Promise<TeamMutationResult> {
  return prisma.$transaction(async tx=>{
    if(!await liveActorAllowed(tx,actorId))return "forbidden";
    await lockAndInitialize(tx);
    const result=await tx.teamRosterMember.deleteMany({where:{id,version}});
    if(!result.count)return "conflict";
    await tx.auditLog.create({data:{actorId,action:"team.remove",targetType:"TeamRosterMember",targetId:id}});
    return "removed";
  });
}
export async function readTeamPhoto(id:string,version:number):Promise<{photo:Uint8Array<ArrayBuffer>;contentType:string}|null> {
  const picture=await prisma.$transaction(async tx=>{
    const state=await tx.teamRosterState.findUniqueOrThrow({where:{id:STATE}});
    if(!state.initialized)return {photo:null,legacyPhotoPath:teamMembers.find(m=>m.id===id)?.photo??null,version:0};
    return tx.teamRosterMember.findUnique({where:{id},select:{photo:true,legacyPhotoPath:true,version:true}});
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  if(!picture||picture.version!==version)return null;
  if(picture.photo)return {photo:new Uint8Array(picture.photo),contentType:"image/png"};
  // Only baseline profiles can reference the exact existing nonpublic root
  // copy; never accept a filesystem path from editor input or a stale row.
  const baseline=teamMembers.find(m=>m.id===id)?.photo;
  if(!baseline||picture?.legacyPhotoPath!==baseline)return null;
  const file=basename(baseline);
  if(baseline!==`/team/${file}`||!/^[A-Za-z0-9_.-]+\.(?:jpg|jpeg|png)$/i.test(file))return null;
  try {
    const path=join(process.cwd(),"team",file),info=await stat(path);
    if(!info.isFile()||info.size<=0||info.size>4*1024*1024)return null;
    const data=await readFile(path);
    if(data.byteLength>4*1024*1024)return null;
    return {photo:new Uint8Array(data),contentType:/\.png$/i.test(file)?"image/png":"image/jpeg"};
  } catch {return null;}
}
