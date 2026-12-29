import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppreciationStatus } from "@/components/certificates/appreciation-status";
import { normalizeReaderCode } from "@/lib/certificates/reader-verification";
import { findReaderForVerify } from "@/lib/platform/reader-certificates";
import { normalizeAppreciationCode } from "@/lib/certificates/appreciation-verification";
import { findAppreciationForVerify } from "@/lib/platform/appreciation-certificates";
import { CertificateActions } from "@/components/certificates/certificate-actions";
import { CertificateSheet } from "@/components/certificates/certificate-sheet";
import { certificateQrSvg } from "@/lib/certificates/qr";
import { certificateVerifyUrl, findCertificateForVerify } from "@/lib/platform/certificates";

/**
 * Public page a certificate's QR code opens. It answers one question for
 * whoever scanned it (an employer, a school): did AlphaSeekers really issue
 * this? The certificate is English, so the page is too.
 */

export const metadata: Metadata = {
  title: "Verify a certificate | AlphaSeekers",
  robots: { index: false, follow: false },
};

function longDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export default async function VerifyCertificatePage({
  params,
}: {
  params: { locale: string; id: string };
}) {
  // Keep the original verification, artwork and PDF flow unchanged for all old codes.
  if (normalizeAppreciationCode(params.id)) {
    const appreciation = await findAppreciationForVerify(params.id);
    if (!appreciation) notFound();
    return <AppreciationStatus model={appreciation} locale={params.locale} />;
  }

  if (normalizeReaderCode(params.id)) {
    const reader = await findReaderForVerify(params.id);
    if (!reader) notFound();
    return <main className="mx-auto max-w-2xl px-4 py-10">
      <section className="panel p-6 space-y-3">
        <h1 className="text-2xl font-black">Book Reader of the Month</h1>
        <p role="status">{reader.revokedAt ? "Certificate revoked" : "Verified AlphaSeekers certificate"}</p>
        <p>Recipient: {reader.recipientFirstName} {reader.recipientLastName}</p>
        <p>Reading month: {reader.readingMonth}</p>
        <p>Award date: {longDate(reader.awardDate.toISOString())}</p>
        <p>Certificate ID: {reader.code}</p>
      </section>
    </main>;
  }
  const certificate = await findCertificateForVerify(params.id);
  if (!certificate) notFound();

  const revoked = Boolean(certificate.revokedAt);
  const teacher = certificate.kind === "TEACHER_RECOGNITION";
  const details: Array<[string, string]> = certificate.legacyPdf
    ? [
        ["Certificate ID", certificate.code],
        ["Recipient", certificate.recipientName],
        ["Recognition", certificate.legacyRole ?? "Volunteer teacher"],
        ["Class", certificate.className],
        ["Class start", certificate.legacyStart ?? ""],
        ["Issued", longDate(certificate.issuedAt)],
      ]
    : [
        ["Certificate ID", certificate.code],
        ["Awarded to", certificate.recipientName],
        ["Certificate", teacher ? "Recognition for teaching service" : "Completion of a course"],
        ["Class", certificate.className],
        ...(teacher ? [] : ([["Teacher", certificate.teacherName]] as Array<[string, string]>)),
        ...(certificate.detail ? ([[teacher ? "Term" : "Length", certificate.detail]] as Array<[string, string]>) : []),
        ...(certificate.hours ? ([["Teaching hours", certificate.hours]] as Array<[string, string]>) : []),
        ["Issued", longDate(certificate.issuedAt)],
      ];

  const qrSvg = !revoked && !certificate.legacyPdf ? await certificateQrSvg(certificateVerifyUrl(certificate.code)) : "";

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-16">
      {/* The global dark theme overrides bg-white; use an explicit light surface here. */}
      <div
        className={`rounded-2xl border bg-[#ffffff] p-6 text-slate-950 shadow-sm sm:p-8 ${revoked ? "border-red-700" : "border-emerald-700"}`}
      >
        <p className={`mb-3 text-sm font-bold uppercase tracking-widest ${revoked ? "text-red-800" : "text-emerald-800"}`}>
          AlphaSeekers certificate verification
        </p>
        <h1 className="mb-4 text-3xl font-extrabold text-slate-950">
          {revoked ? "This certificate was cancelled" : "Certificate verified"}
        </h1>
        <p className="mb-8 font-semibold leading-relaxed text-slate-800">
          {revoked
            ? `AlphaSeekers cancelled this certificate on ${longDate(certificate.revokedAt as string)}. It is no longer valid.`
            : "This certificate was issued by AlphaSeekers. Match the details below with those printed on the certificate."}
        </p>
        <dl className="grid gap-5 sm:grid-cols-2">
          {details.map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm font-bold text-slate-700">{label}</dt>
              <dd className="break-words font-bold text-slate-950" dir="auto">
                {value}
              </dd>
            </div>
          ))}
        </dl>

        {certificate.legacyPdf ? (
          <a className="mt-10 inline-block font-bold text-emerald-800 underline" href={certificate.legacyPdf}>
            View certificate (PDF)
          </a>
        ) : null}
      </div>

      {!revoked && !certificate.legacyPdf ? (
        <section className="mt-8 space-y-4">
          <CertificateActions content={certificate} qrSvg={qrSvg} />
          <div className={`certificate-print-area mx-auto ${teacher ? "max-w-xl" : ""}`}>
            <CertificateSheet content={certificate} qrSvg={qrSvg} />
          </div>
        </section>
      ) : null}

      <Link className="mt-8 inline-block text-neon-400 underline" href={`/${params.locale}`}>
        AlphaSeekers home
      </Link>
    </main>
  );
}
