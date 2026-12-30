import "server-only";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { join } from "node:path";
import { APPRECIATION_CANVAS, drawAppreciationContent, drawAppreciationBackground } from "./appreciation-render";
import { READER_CANVAS, drawReaderContent } from "./reader-render";
import { APPRECIATION_LAYOUT_V1, APPRECIATION_LAYOUT_V2, APPRECIATION_LAYOUT_V3, type AppreciationPrintContent } from "./appreciation-types";
import { isBookReaderLayout, type ReaderPrintContent } from "./reader-types";

let registered = false;
function ensureFonts() {
  if (registered) return;
  const entries = [
    ["great-vibes", "great-vibes-latin-400-normal.woff2", "Great Vibes"],
    ["noto-serif", "noto-serif-latin-400-normal.woff2", "Noto Serif"],
    ["noto-naskh-arabic", "noto-naskh-arabic-arabic-400-normal.woff2", "Noto Naskh Arabic"],
  ];
  for (const [pkg, file, family] of entries) {
    if (!GlobalFonts.registerFromPath(join(process.cwd(), "node_modules", "@fontsource", pkg, "files", file), family))
      throw new Error("Certificate font unavailable");
  }
  registered = true;
}

/** Flatten the private signed artwork and server-derived issued fields into a
 * PNG. The recipient never receives the reusable blank template. */
export async function renderStandaloneCertificate(kind: "appreciation", art: Buffer, content: AppreciationPrintContent): Promise<Buffer>;
export async function renderStandaloneCertificate(kind: "reader", art: Buffer, content: ReaderPrintContent): Promise<Buffer>;
export async function renderStandaloneCertificate(kind: "appreciation"|"reader", art: Buffer, content: AppreciationPrintContent|ReaderPrintContent) {
  if (kind === "appreciation" && ![APPRECIATION_LAYOUT_V1, APPRECIATION_LAYOUT_V2, APPRECIATION_LAYOUT_V3].includes(content.layoutVersion) ||
      kind === "reader" && !isBookReaderLayout(content.layoutVersion)) throw new Error("Unsupported certificate version");
  ensureFonts();
  const size = kind === "appreciation" ? APPRECIATION_CANVAS : READER_CANVAS;
  const background = await loadImage(art);
  if (background.width !== size.width || background.height !== size.height) throw new Error("Invalid certificate artwork dimensions");
  const canvas = createCanvas(size.width,size.height);
  const ctx = canvas.getContext("2d");
  if (kind === "appreciation") drawAppreciationBackground(ctx as unknown as Parameters<typeof drawAppreciationBackground>[0], background as unknown as CanvasImageSource,content as AppreciationPrintContent);
  else ctx.drawImage(background,0,0);
  // Both canvases implement the common drawing subset. Native canvas has
  // different additional methods/types, so use the shared minimal interface.
  const drawingContext=ctx as unknown as Parameters<typeof drawAppreciationContent>[0];
  if (kind === "appreciation") drawAppreciationContent(drawingContext,content as AppreciationPrintContent,"");
  else drawReaderContent(drawingContext,content as ReaderPrintContent,"");
  return canvas.toBuffer("image/png");
}
