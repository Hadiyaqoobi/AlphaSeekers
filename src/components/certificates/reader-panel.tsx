"use client";

import "@fontsource/great-vibes/400.css";
import { useState } from "react";
import { readerLabels } from "@/lib/certificates/reader-labels";

import {
  BLANK_READER_DRAFT, readerDraft,
} from "@/lib/certificates/reader-fields";
import { paintReader } from "@/lib/certificates/reader-render";
import { READER_API, type ReaderPrintContent } from "@/lib/certificates/reader-types";
import type { ReaderVerification } from "@/lib/certificates/reader-types";

type Draft = Record<keyof typeof BLANK_READER_DRAFT, string>;
const REQUEST_KEY = "alpha-reader-submission-v1";

export function ReaderPanel({ certificates, canEdit, artworkReady, locale }: {
  certificates: ReaderVerification[]; canEdit: boolean; artworkReady: boolean; locale: string;
}) {
  const t = readerLabels(locale);
  const [rows, setRows] = useState(certificates);
  const [draft, setDraft] = useState<Draft>({ ...BLANK_READER_DRAFT });
  const [image, setImage] = useState<{ src: string; code?: string } | null>(null);
  const [previewed, setPreviewed] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [cancelCode, setCancelCode] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  function field(key: keyof Draft, value: string) {
    setDraft((last) => ({ ...last, [key]: value }));
    setImage(null);
    setPreviewed(false);
    setConfirmed(false);
    setNotice("");
  }

  async function run(work: () => Promise<void>) {
    setPending(true);
    setNotice("");
    try { await work(); } catch { setNotice(t("failed")); } finally { setPending(false); }
  }

  async function createImage(data: Parameters<typeof paintReader>[1]) {
    const canvas = document.createElement("canvas");
    await paintReader(canvas, data, t("draftMark"));
    return canvas.toDataURL("image/png");
  }

  async function fetchPrint(code: string): Promise<ReaderPrintContent> {
    const response = await fetch(`${READER_API}/${encodeURIComponent(code)}`, { cache: "no-store" });
    if (!response.ok) throw new Error("No printable award");
    return (await response.json()).content;
  }

  async function preview() {
    const parsed = readerDraft.safeParse(draft);
    if (!parsed.success) { setNotice(t("invalid")); return; }
    await run(async () => {
      setImage(null);
      setPreviewed(false);
      setConfirmed(false);
      try {
        const src = await createImage({ ...parsed.data, awardDate: draft.awardDate });
        setImage({ src });
        setPreviewed(true);
      } catch {
        setNotice(t("previewFailed"));
      }
    });
  }

  async function issue() {
    if (!previewed || !confirmed) return;
    await run(async () => {
      const submissionId = sessionStorage.getItem(REQUEST_KEY) || crypto.randomUUID();
      sessionStorage.setItem(REQUEST_KEY, submissionId);
      const response = await fetch(READER_API, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed: true, submissionId, draft }),
      });
      if (response.status === 409) { setNotice(t("retryConflict")); return; }
      if (!response.ok) throw new Error("Issue failed");
      const { code, emailDeliveryState } = await response.json() as { code: string; emailDeliveryState?: string | null };
      const data = await fetchPrint(code);
      setRows((previous) => previous.some((row) => row.code === code) ? previous : [{
        kind: "BOOK_READER", code, readingMonth: data.readingMonth, recipientName: `${data.recipientFirstName} ${data.recipientLastName}`, awardDate: data.awardDate, revokedAt: null,
      }, ...previous]);
      setConfirmed(false);
      setPreviewed(false);
      setImage({ src: await createImage(data), code });
      setNotice(t("issued") + (emailDeliveryState === "SENT" ? " " + t("emailSent") : emailDeliveryState ? " " + t("emailNotConfirmed") : ""));
    });
  }

  function reset() {
    sessionStorage.removeItem(REQUEST_KEY);
    setDraft({ ...BLANK_READER_DRAFT });
    setConfirmed(false);
    setPreviewed(false);
    setImage(null);
    setNotice("");
  }

  async function open(code: string) {
    await run(async () => setImage({ src: await createImage(await fetchPrint(code)), code }));
  }

  async function download() {
    if (!image?.code) return;
    await run(async () => {
      const hyperlink = document.createElement("a");
      hyperlink.href = await createImage(await fetchPrint(image.code!));
      hyperlink.download = `${image.code}.png`;
      hyperlink.click();
    });
  }

  async function print() {
    if (!image?.code) return;
    const code = image.code;
    await run(async () => {
      const src = await createImage(await fetchPrint(code));
      const printImage = document.createElement("img");
      printImage.src = src;
      printImage.className = "reader-active-print";
      printImage.alt = t("issuedPreview");
      await printImage.decode();
      const style = document.createElement("style");
      style.textContent = `@page { size: A4 landscape; margin: 0; } @media print {
        body > *:not(.reader-active-print) { display: none !important; }
        .reader-active-print { display: block !important; position: absolute; inset: 0; width: 297mm; height: 210mm; object-fit: contain; }
      } .reader-active-print { display: none; }`;
      document.head.append(style);
      document.body.append(printImage);
      const cleanup = () => { printImage.remove(); style.remove(); };
      const timeout = window.setTimeout(cleanup, 120_000);
      window.addEventListener("afterprint", () => { clearTimeout(timeout); cleanup(); }, { once: true });
      try { window.print(); } catch (error) { clearTimeout(timeout); cleanup(); throw error; }
    });
  }

  async function revoke() {
    if (!cancelCode) return;
    const code = cancelCode;
    await run(async () => {
      const response = await fetch(`${READER_API}/${encodeURIComponent(code)}/revoke`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: cancelReason }),
      });
      if (!response.ok) throw new Error("Cancel failed");
      setRows((previous) => previous.map((row) => row.code === code ? { ...row, revokedAt: new Date().toISOString() } : row));
      if (image?.code === code) setImage(null);
      setCancelCode(null);
      setCancelReason("");
      setNotice(t("cancelled"));
    });
  }

  return (
    <div className="min-w-0 space-y-5">
      {canEdit && !artworkReady ? <p role="status" className="panel p-4 text-ink-main">{t("artworkUnavailable")}</p> : null}
      {canEdit && artworkReady ? (
        <section className="panel min-w-0 space-y-4 p-4 sm:p-6">
          <h2 className="text-xl font-bold text-ink-main">{t("formTitle")}</h2>
          <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2" disabled={pending}>
            {(["recipientFirstName", "recipientLastName", "bookTitle", "authorName", "readingMonth", "awardDate"] as const).map((key) => (
              <label className="min-w-0 space-y-1" key={key}>
                <span className="text-sm font-semibold text-ink-main">{t(key)}</span>
                <input
                  className="field w-full" dir={key === "awardDate" || key === "readingMonth" ? "ltr" : "auto"} name={key}
                  type={key === "awardDate" ? "date" : key === "readingMonth" ? "month" : "text"}
                  maxLength={key === "bookTitle" ? 180 : key === "authorName" ? 120 : 80}
                  value={draft[key]} onChange={(event) => field(key, event.target.value)}
                />
              </label>
            ))}
            <label className="min-w-0 space-y-1 sm:col-span-2">
              <span className="text-sm font-semibold text-ink-main">{t("recipientEmail")}</span>
              <input className="field w-full" name="recipientEmail" type="email" dir="ltr" maxLength={254} autoComplete="off"
                value={draft.recipientEmail} onChange={(event) => field("recipientEmail", event.target.value)} />
              <span className="block text-sm text-ink-soft">{t("emailHint")}</span>
            </label>
            <p className="text-sm text-ink-soft sm:col-span-2">{t("privacy")}</p>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button type="button" className="btn-secondary" onClick={preview}>{t("preview")}</button>
              <button type="button" className="btn-secondary" onClick={reset}>{t("reset")}</button>
            </div>
            {previewed ? (
              <div className="space-y-2 sm:col-span-2">
                <label className="flex gap-2 text-sm text-ink-main">
                  <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />{t("confirm")}
                </label>
                <button type="button" className="btn-primary disabled:opacity-50" disabled={!confirmed} onClick={issue}>{t("issue")}</button>
              </div>
            ) : null}
          </fieldset>
        </section>
      ) : null}
      {notice ? <p className="panel p-4 text-sm text-ink-main" role="status">{notice}</p> : null}
      {image ? (
        <section className="panel min-w-0 space-y-3 p-4">
          <h2 className="text-xl font-bold text-ink-main">{t(image.code ? "issuedPreview" : "draftPreview")}</h2>
          {/* Canvas output generated locally from authenticated artwork. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="block h-auto w-full" src={image.src} alt={t(image.code ? "issuedPreview" : "draftPreview")} />
          {image.code ? <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" disabled={pending} onClick={download}>{t("download")}</button>
            <button type="button" className="btn-secondary" disabled={pending} onClick={print}>{t("print")}</button>
          </div> : null}
        </section>
      ) : null}
      <section className="panel space-y-3 p-4 sm:p-6">
        <h2 className="text-xl font-bold text-ink-main">{t("issuedList")}</h2>
        {rows.length ? (
          <ul className="space-y-3">
            {rows.map((row) => (
              <li key={row.code} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                <div className="min-w-0 break-words text-ink-main">
                  <p><bdi>{row.recipientName}</bdi> <bdi>{row.awardDate}</bdi> · <bdi>{row.readingMonth}</bdi></p>
                  <a className="text-sm underline" href={`/${locale}/verify/${row.code}`} dir="ltr">{row.code}</a>
                  {row.revokedAt ? <span className="ms-2 text-sm font-bold text-red-300">{t("cancelled")}</span> : null}
                </div>
                {!row.revokedAt && canEdit ? <div className="flex flex-wrap gap-2">
                  {artworkReady ? <button type="button" className="btn-secondary" disabled={pending} onClick={() => open(row.code)}>{t("open")}</button> : null}
                  <button type="button" className="btn-secondary" disabled={pending} onClick={() => { setCancelCode(row.code); setCancelReason(""); }}>{t("cancelCertificate")}</button>
                </div> : null}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-ink-soft">{t("none")}</p>}
        {cancelCode ? (
          <fieldset className="space-y-2" disabled={pending}>
            <label className="block space-y-1 text-ink-main">
              {t("cancelReason")} <bdi dir="ltr">{cancelCode}</bdi>
              <input className="field w-full" value={cancelReason} maxLength={300} onChange={(event) => setCancelReason(event.target.value)} />
            </label>
            <button type="button" className="btn-primary me-2" onClick={revoke}>{t("confirmCancel")}</button>
            <button type="button" className="btn-secondary" onClick={() => setCancelCode(null)}>{t("keep")}</button>
          </fieldset>
        ) : null}
      </section>
    </div>
  );
}
