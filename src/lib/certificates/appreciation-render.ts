import { APPRECIATION_API, APPRECIATION_LAYOUT_V1, APPRECIATION_LAYOUT_V2, APPRECIATION_LAYOUT_V3, type AppreciationPrintContent } from "./appreciation-types";

export const APPRECIATION_CANVAS = { width: 2000, height: 1414, qrCenter: 1015, qrTop: 973, qrBox: 184 } as const;
const COLOR = "#25215c";
const FONT = '"Noto Serif", Georgia, "Noto Naskh Arabic", Tahoma, serif';
const SIGNATURE_FONT = '"Great Vibes", Georgia, "Noto Naskh Arabic", Tahoma, serif';

type DraftArt = Pick<AppreciationPrintContent, "recipientFirstName" | "recipientLastName" | "reason" | "awardDate" | "instructorName">;
// The fixed artwork is English; printed labels stay identical across UI locales.

function direction(value: string): CanvasDirection {
  for (const char of value) {
    if (/\p{Letter}/u.test(char)) return /\p{Script=Arabic}|\p{Script=Hebrew}/u.test(char) ? "rtl" : "ltr";
  }
  return "ltr";
}

export function appreciationLineBreaks(value: string, fits: (text: string) => boolean) {
  return value.split("\n").flatMap((paragraph) => {
    let current = "";
    const lines: string[] = [];
    const append = (line: string) => { if (line) lines.push(line); };
    for (const word of paragraph.trim().split(/\s+/u)) {
      const combined = current ? `${current} ${word}` : word;
      if (fits(combined)) { current = combined; continue; }
      append(current);
      current = "";
      const glyphs = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(word);
      for (const { segment } of glyphs) {
        if (current && !fits(current + segment)) { append(current); current = ""; }
        current += segment;
      }
    }
    append(current);
    return lines.length ? lines : [""];
  });
}

function lookupBackground() {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Appreciation template unavailable"));
    image.src = `${APPRECIATION_API}/artwork`;
  });
}

export async function paintAppreciation(
  canvas: HTMLCanvasElement,
  input: DraftArt | AppreciationPrintContent,
  draftMark: string,
) {
  if ("code" in input && ![APPRECIATION_LAYOUT_V1, APPRECIATION_LAYOUT_V2, APPRECIATION_LAYOUT_V3].includes(input.layoutVersion)) throw new Error("Unsupported Appreciation artwork");
  const { width, height, qrCenter, qrTop, qrBox } = APPRECIATION_CANVAS;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  const [background] = await Promise.all([
    lookupBackground(),
    document.fonts.load(`32px ${FONT}`, input.reason),
    document.fonts.load(`90px ${SIGNATURE_FONT}`, `${input.recipientFirstName} ${input.recipientLastName}`),
  ]);
  if (background.naturalWidth !== width || background.naturalHeight !== height) throw new Error("Unexpected artwork size");
  drawAppreciationBackground(ctx, background, input);
  drawAppreciationContent(ctx, input, draftMark);
}

/** Move the logo for the new issue layout only. The immutable approved source
 * is drawn at 1:1; the verified logo crop is copied left by 70 pixels without
 * resampling. All pixels outside the original/destination crop stay unchanged. */
export function drawAppreciationBackground(ctx: Pick<CanvasRenderingContext2D, "drawImage"|"fillStyle"|"fillRect">, art: CanvasImageSource, input: DraftArt | AppreciationPrintContent) {
  ctx.drawImage(art, 0, 0);
  if (!("code" in input) || [APPRECIATION_LAYOUT_V2, APPRECIATION_LAYOUT_V3].includes(input.layoutVersion)) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(1560,165,270,245);
    ctx.drawImage(art,1560,165,270,245,1490,165,270,245);
  }
}

export function drawAppreciationContent(ctx: Pick<CanvasRenderingContext2D, "fillStyle"|"textAlign"|"textBaseline"|"font"|"direction"|"measureText"|"fillText"|"fillRect">, input: DraftArt | AppreciationPrintContent, draftMark: string) {
  const { qrCenter, qrTop, qrBox } = APPRECIATION_CANVAS;
  const modern = !("code" in input) || [APPRECIATION_LAYOUT_V2, APPRECIATION_LAYOUT_V3].includes(input.layoutVersion);
  if (modern) {
    // Verified blank asset has a two-pixel gold line at y705–706 on pure white.
    // Only the new layout moves it; existing v1 artwork is untouched.
    ctx.fillStyle = "#ffffff"; ctx.fillRect(350,704,1300,4);
    ctx.fillStyle = "#edce7b"; ctx.fillRect(353,650,1294,1);
    ctx.fillStyle = "#e9c156"; ctx.fillRect(353,651,1294,1);
  }
  ctx.fillStyle = COLOR;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const line = (value: string, size: number, x: number, y: number, available: number, family = FONT, nameBottom?: number) => {
    ctx.font = `${size}px ${family}`;
    ctx.direction = direction(value);
    while (size > 21 && ctx.measureText(value).width > available) {
      size -= 1;
      ctx.font = `${size}px ${family}`;
    }
    if (ctx.measureText(value).width > available) throw new Error("A certificate field does not fit");
    // New layout only: position the visible baseline relative to the underline,
    // after horizontal fitting. Descenders and shaped Dari glyphs keep a gap.
    if (nameBottom !== undefined) {
      const descent = ctx.measureText(value).actualBoundingBoxDescent;
      y = Math.min(610, nameBottom - (Number.isFinite(descent) ? Math.max(0, descent) : 60));
    }
    ctx.fillText(value, x, y);
  };
  const recipient = `${input.recipientFirstName} ${input.recipientLastName}`;
  const alignName = !("code" in input) || input.layoutVersion === APPRECIATION_LAYOUT_V3;
  line(recipient, 103, 1000, modern ? 565 : 596, 1370,
    direction(recipient) === "rtl" ? FONT : SIGNATURE_FONT, alignName ? 638 : undefined);

  let fit = false;
  for (let size = 42; size >= 21; size -= 1) {
    ctx.font = `${size}px ${FONT}`;
    const lines = appreciationLineBreaks(input.reason, (value) => ctx.measureText(value).width <= 1380);
    const step = Math.ceil(size * 1.22);
    if (lines.length * step > 199) continue;
    const y = (modern ? 779 : 820) - ((lines.length - 1) * step) / 2;
    for (const [i, value] of lines.entries()) line(value, size, 1000, y + i * step, 1380);
    fit = true;
    break;
  }
  if (!fit) throw new Error("Reason does not fit this certificate. Shorten the wording or use fewer paragraphs.");

  line(`Award date: ${input.awardDate}`, 31, input.instructorName ? 649 : 1015, modern ? 927 : 947, 590);
  if (input.instructorName) line(`Instructor: ${input.instructorName}`, 31, 1350, modern ? 927 : 947, 660);

  if ("code" in input) {
    const size = input.qr.length;
    if (!size || input.qr.some((row) => row.length !== size)) throw new Error("Verification QR unavailable");
    // 4-module quiet zone; integer module widths preserve sharp print/PNG edges.
    const module = Math.floor(qrBox / (size + 8));
    if (module < 3) throw new Error("Verification QR is too dense for this artwork");
    const edge = module * (size + 8);
    const left = Math.round(qrCenter - edge / 2);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(left, qrTop, edge, edge);
    ctx.fillStyle = "#000000";
    input.qr.forEach((row, y) => [...row].forEach((cell, x) => {
      if (cell === "1") ctx.fillRect(left + (x + 4) * module, qrTop + (y + 4) * module, module, module);
    }));
    ctx.fillStyle = COLOR;
    line(input.code, 23, qrCenter, qrTop + edge + 20, 420);
  } else {
    line(draftMark, 30, qrCenter, 1070, 420);
  }
}
