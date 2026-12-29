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
  it("renders a Reader certificate with dynamic title author and date, rejecting wrong-size art",async()=>{
    const code="AS-READ-2026-0000-0000-0001";
    const content={code,recipientFirstName:"Synthetic",recipientLastName:"Reader",bookTitle:"A synthetic test title",authorName:"Synthetic author",readingMonth:"2026-12",awardDate:"2026-12-29",layoutVersion:1,qr:qr(code)};
    const png=await renderStandaloneCertificate("reader",blank(1415),content);
    expect(png.readUInt32BE(16)).toBe(2000);expect(png.readUInt32BE(20)).toBe(1415);
    await expect(renderStandaloneCertificate("reader",blank(1414),content)).rejects.toThrow("dimensions");
  });
});
