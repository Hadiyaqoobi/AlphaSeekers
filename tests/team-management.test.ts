import { describe,expect,it } from "vitest";
import { teamFields,teamId,teamVersion } from "@/lib/platform/team-fields";
import { canManageTeam } from "@/lib/platform/team-access";
import type { AccessControl } from "@/lib/security/permissions";

const data={name:"QA_PERSON_001",nameDari:"ژژژ ۰۰۱",role:"QA_ROLE_001",roleDari:"ژژ ۰۰۱",bio:"QA_BIO_001",bioDari:"ژژژژ ۰۰۱",order:"1"};
const base:AccessControl={userId:"qa-user",email:null,name:null,role:"ADMIN",accessLevel:null,isAdmin:true,isSuper:false,unrestricted:true,deactivated:false,mustChangePassword:false,permissions:new Set()};
describe("Team profile inputs and permission",()=>{
  it("requires an explicit grant or super admin, not the old unrestricted admin",()=>{
    expect(canManageTeam(base)).toBe(false);
    expect(canManageTeam({...base,permissions:new Set(["team.manage"])})).toBe(true);
    expect(canManageTeam({...base,isSuper:true})).toBe(true);
    expect(canManageTeam({...base,isAdmin:false,permissions:new Set(["team.manage"])})).toBe(false);
    expect(canManageTeam({...base,isSuper:true,deactivated:true})).toBe(false);
    expect(canManageTeam({...base,isSuper:true,mustChangePassword:true})).toBe(false);
    expect(canManageTeam(null)).toBe(false);
  });
  it("requires all bilingual fields with safe lengths and no private contact details",()=>{
    expect(teamFields.safeParse(data).success).toBe(true);
    for(const change of [{nameDari:" "},{role:"x".repeat(161)},{bio:"x".repeat(3001)},{bio:"qa@example.invalid"},{bioDari:"+1 000 000 0000"},{name:"QA\u0000PERSON"},{order:"0"},{order:"1001"},{email:"qa@example.invalid"},{photo:"https://example.invalid/photo.png"}]){
      expect(teamFields.safeParse({...data,...change}).success).toBe(false);
    }
    expect(teamFields.safeParse({...data,bio:"QA line one\nQA line two"}).success).toBe(true);
    expect(teamId.safeParse("../../private").success).toBe(false);
    expect(teamVersion.safeParse("-1").success).toBe(false);
  });
});
