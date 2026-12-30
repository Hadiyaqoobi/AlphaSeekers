import { describe, expect, it, vi } from "vitest";
vi.mock("server-only",()=>({}));
import { createCanvas, loadImage } from "@napi-rs/canvas";
import QRCode from "qrcode";
import { renderStandaloneCertificate } from "@/lib/certificates/standalone-email-render";
function qr(code:string) {
  const modules=QRCode.create("https://example.invalid/en/verify/"+code,{errorCorrectionLevel:"M"}).modules;
  return Array.from({length:modules.size},(_,y)=>Array.from({length:modules.size},(_,x)=>modules.get(y,x)?"1":"0").join(""));
}
function blank(height:number) {
  const canvas=createCanvas(2000,height);
  const ctx=canvas.getContext("2d");ctx.fillStyle="#ffffff";ctx.fillRect(0,0,2000,height);
  return canvas.toBuffer("image/png");
}
describe("flattened email rendering",()=>{
  it("renders a bilingual Appreciation award with new layout and real QR modules without changing v1",async()=>{
    const code="AS-APP-2026-0000-0000-0001";
    const content={code,recipientFirstName:"Synthetic",recipientLastName:"Recipient",reason:"For welcoming new readers.\nبا سپاس از همکاری شما.",awardDate:"2026-12-29",instructorName:null,layoutVersion:2,qr:qr(code)};
    const art=createCanvas(2000,1414),ctx=art.getContext("2d");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,2000,1414);
    // Synthetic solid mark in logo crop, mark in signature region.
    ctx.fillStyle="#ff0000";ctx.fillRect(1700,200,20,20);
    ctx.fillStyle="#0000ff";ctx.fillRect(450,1000,20,20);
    const v2=await renderStandaloneCertificate("appreciation",art.toBuffer("image/png"),content);
    const v1=await renderStandaloneCertificate("appreciation",art.toBuffer("image/png"),{...content,layoutVersion:1});
    const pixels=async(png:Buffer,x:number,y:number)=>{
      const target=createCanvas(2000,1414),g=target.getContext("2d");g.drawImage(await loadImage(png),0,0);
      return Array.from(g.getImageData(x,y,1,1).data);
    };
    expect(await pixels(v1,1705,205)).toEqual([255,0,0,255]);
    expect(await pixels(v2,1705,205)).toEqual([255,255,255,255]);
    expect(await pixels(v2,1635,205)).toEqual([255,0,0,255]);
    expect(await pixels(v1,455,1005)).toEqual([0,0,255,255]);
    expect(await pixels(v2,455,1005)).toEqual([0,0,255,255]);
    expect(v2.readUInt32BE(16)).toBe(2000);expect(v2.readUInt32BE(20)).toBe(1414);
    expect(v1.equals(v2)).toBe(false);
    await expect(renderStandaloneCertificate("appreciation",blank(1414),{...content,layoutVersion:99})).rejects.toThrow();
  });
  it.each([["Synthetic", "Recipient"], ["Elizabeth", "Young"], ["نمونه", "آزمایشی"], ["A".repeat(35), "G".repeat(35)]])(
    "places the v3 name safely just above the line while leaving all other v2 pixels unchanged (%s %s)", async (recipientFirstName, recipientLastName) => {
      const code="AS-APP-2026-0000-0000-0001";
      const content={code,recipientFirstName,recipientLastName,reason:"Synthetic reason",awardDate:"2026-12-29",instructorName:null,layoutVersion:2,qr:qr(code)};
      const art=blank(1414);
      const pixels=async(version:number)=>{
        const canvas=createCanvas(2000,1414), ctx=canvas.getContext("2d");
        ctx.drawImage(await loadImage(await renderStandaloneCertificate("appreciation",art,{...content,layoutVersion:version})),0,0);
        return Buffer.from(ctx.getImageData(0,0,2000,1414).data);
      };
      const v2=await pixels(2), v3=await pixels(3);
      const bottom=(p:Buffer)=>{
        for(let y=649;y>=440;y--) for(let x=300;x<1700;x++) {
          const i=(y*2000+x)*4;
          if(p[i]<180 && p[i+1]<180 && p[i+2]<210) return y;
        }
        return -1;
      };
      expect(bottom(v3)).toBeGreaterThan(bottom(v2));
      expect(bottom(v3)).toBeLessThan(645);
      expect(bottom(v3)).toBeGreaterThan(610);
      expect(v2.subarray(0,440*8000).equals(v3.subarray(0,440*8000))).toBe(true);
      expect(v2.subarray(650*8000).equals(v3.subarray(650*8000))).toBe(true);
    }
  );
  it("renders a Reader certificate with dynamic title author and date, rejecting wrong-size art",async()=>{
    const code="AS-READ-2026-0000-0000-0001";
    const content={code,recipientFirstName:"Synthetic",recipientLastName:"Reader",bookTitle:"A synthetic test title",authorName:"Synthetic author",readingMonth:"2026-12",awardDate:"2026-12-29",layoutVersion:1,qr:qr(code)};
    const png=await renderStandaloneCertificate("reader",blank(1415),content);
    expect(png.readUInt32BE(16)).toBe(2000);expect(png.readUInt32BE(20)).toBe(1415);
    await expect(renderStandaloneCertificate("reader",blank(1414),content)).rejects.toThrow("dimensions");
  });
  it.each([["Synthetic","Reader"],["Elizabeth","Young"],["نمونه","آزمایشی"],["A".repeat(35),"G".repeat(35)]])(
    "moves only the new Reader recipient down 20 pixels, keeping it above the underline (%s %s)", async (recipientFirstName,recipientLastName) => {
      const code="AS-READ-2026-0000-0000-0001";
      const content={code,recipientFirstName,recipientLastName,bookTitle:"A synthetic title",authorName:"Synthetic author",readingMonth:"2026-12",awardDate:"2026-12-30",layoutVersion:1,qr:qr(code)};
      // The real private artwork is deliberately absent from tests.
      const art=blank(1415);
      const pixels=async(version:number)=>{
        const canvas=createCanvas(2000,1415),ctx=canvas.getContext("2d");
        ctx.drawImage(await loadImage(await renderStandaloneCertificate("reader",art,{...content,layoutVersion:version})),0,0);
        return Buffer.from(ctx.getImageData(0,0,2000,1415).data);
      };
      const old=await pixels(1),next=await pixels(2),row=2000*4;
      const bottom=(p:Buffer)=>{
        for(let y=709;y>=500;y--)for(let x=300;x<1700;x++){
          const i=(y*2000+x)*4;
          if(p[i]<245 && p[i+1]<230 && p[i+2]<190)return y;
        }
        return -1;
      };
      expect(bottom(old)).toBeGreaterThan(500);
      expect(bottom(next)-bottom(old)).toBe(20);
      expect(bottom(next)).toBeLessThan(708);
      expect(old.subarray(0,500*row).equals(next.subarray(0,500*row))).toBe(true);
      expect(old.subarray(710*row).equals(next.subarray(710*row))).toBe(true);
      expect((await pixels(1)).equals(old)).toBe(true);
      await expect(renderStandaloneCertificate("reader",art,{...content,layoutVersion:99})).rejects.toThrow("Unsupported certificate version");
    }
  );

});
