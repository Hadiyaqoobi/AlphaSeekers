import { appreciationLineBreaks } from "./appreciation-render";
import { READER_API, BOOK_READER_LAYOUT_V1, CURRENT_BOOK_READER_LAYOUT, isBookReaderLayout, type ReaderDraftArt, type ReaderPrintContent } from "./reader-types";

export const READER_CANVAS = { width: 2000, height: 1415, qrCenter: 1000, qrTop: 971, qrBox: 180 };
const FONT = '"Noto Serif", Georgia, "Noto Naskh Arabic", Tahoma, serif';
const NAME_FONT = '"Great Vibes", Georgia, "Noto Naskh Arabic", Tahoma, serif';
const COLOR = "#493f30";
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export function readerBody(input: Pick<ReaderDraftArt,"bookTitle"|"authorName"|"readingMonth">) {
  const match = /^([1-9]\d{3})-(0[1-9]|1[0-2])$/.exec(input.readingMonth);
  if (!match) throw new Error("Invalid reading month");
  const month = MONTHS[Number(match[2])-1];
  return `For reading the book ${input.bookTitle} by ${input.authorName} during ${month}, ${match[1]}, and being recognized as the Best Book Reader of the Month!\nCongratulations from AlphaSeekers Organization!`;
}
function direction(value: string): CanvasDirection {
  for (const char of value) if (/\p{Letter}/u.test(char)) return /\p{Script=Arabic}|\p{Script=Hebrew}/u.test(char) ? "rtl" : "ltr";
  return "ltr";
}
function background(version: number) {
  return new Promise<HTMLImageElement>((resolve,reject) => {
    const img = new Image();
    img.onload=()=>resolve(img);
    img.onerror=()=>reject(new Error("Book Reader artwork unavailable"));
    img.src=`${READER_API}/artwork?version=${version}`;
  });
}
export async function paintReader(canvas: HTMLCanvasElement, input: ReaderDraftArt | ReaderPrintContent, draftMark: string) {
  const version = "code" in input ? input.layoutVersion : CURRENT_BOOK_READER_LAYOUT;
  if (!isBookReaderLayout(version)) throw new Error("Unknown Reader artwork version");
  const {width,height,qrCenter,qrTop,qrBox}=READER_CANVAS;
  canvas.width=width; canvas.height=height;
  const ctx=canvas.getContext("2d");
  if(!ctx) throw new Error("Canvas unavailable");
  const recipient=`${input.recipientFirstName} ${input.recipientLastName}`;
  const body=readerBody(input);
  const [art] = await Promise.all([background(version),document.fonts.load(`32px ${FONT}`,body),
    document.fonts.load(`90px ${NAME_FONT}`,recipient)]);
  if(art.naturalWidth!==width || art.naturalHeight!==height) throw new Error("Unexpected reader artwork size");
  ctx.drawImage(art,0,0);
  drawReaderContent(ctx,input,draftMark);
}
export function drawReaderContent(ctx: Pick<CanvasRenderingContext2D, "fillStyle"|"textAlign"|"textBaseline"|"font"|"direction"|"measureText"|"fillText"|"fillRect">, input: ReaderDraftArt | ReaderPrintContent, draftMark: string) {
  const {qrCenter,qrTop,qrBox}=READER_CANVAS;
  const version = "code" in input ? input.layoutVersion : CURRENT_BOOK_READER_LAYOUT;
  if (!isBookReaderLayout(version)) throw new Error("Unknown Reader artwork version");
  const recipient=`${input.recipientFirstName} ${input.recipientLastName}`;
  const body=readerBody(input);
  ctx.textAlign="center"; ctx.textBaseline="middle";
  const line=(value:string,size:number,x:number,y:number,max:number,font=FONT,min=19)=>{
    ctx.font=`${size}px ${font}`;ctx.direction=direction(value);
    while(size>min && ctx.measureText(value).width>max){size--;ctx.font=`${size}px ${font}`;}
    if(ctx.measureText(value).width>max) throw new Error("Certificate field does not fit");
    ctx.fillText(value,x,y);
  };
  ctx.fillStyle="#D6AF56";
  line(recipient,106,1000,version === BOOK_READER_LAYOUT_V1 ? 617 : 637,1370,direction(recipient)==="rtl"?FONT:NAME_FONT);
  ctx.fillStyle=COLOR;
  let fitted=false;
  for(let size=38;size>=20;size--){
    ctx.font=`${size}px ${FONT}`;
    const lines=appreciationLineBreaks(body,v=>ctx.measureText(v).width<=1450);
    const step=Math.ceil(size*1.16);
    if(lines.length*step>162)continue;
    const y=818-(lines.length-1)*step/2;
    for(const [i,value] of lines.entries()) line(value,size,1000,y+i*step,1450);
    fitted=true;break;
  }
  if(!fitted)throw new Error("Book details do not fit certificate");
  line(`Award date: ${input.awardDate}`,28,1000,927,500);
  if("code" in input){
    const n=input.qr.length;
    if(!n || input.qr.some(r=>r.length!==n || !/^[01]+$/.test(r)))throw new Error("Invalid verification QR");
    const module=Math.floor(qrBox/(n+8));
    if(module<3)throw new Error("QR too dense");
    const edge=module*(n+8),left=Math.round(qrCenter-edge/2);
    ctx.fillStyle="#ffffff";ctx.fillRect(left,qrTop,edge,edge);ctx.fillStyle="#000";
    input.qr.forEach((row,y)=>[...row].forEach((c,x)=>{if(c==="1")ctx.fillRect(left+(x+4)*module,qrTop+(y+4)*module,module,module);}));
    ctx.fillStyle=COLOR;line(input.code,20,qrCenter,qrTop+edge+18,302);
  } else line(draftMark,24,qrCenter,1070,302);
}
