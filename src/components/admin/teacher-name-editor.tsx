"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function TeacherNameEditor({ classId, teacherId, teacherName, locale }: {
  classId: string; teacherId: string; teacherName: string; locale: string;
}) {
  const router = useRouter();
  const fa = locale === "fa";
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(teacherName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(false);
    try {
      const response = await fetch(`/api/admin/classes/${encodeURIComponent(classId)}/teacher-name`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ teacherId, name }),
      });
      if (!response.ok) throw new Error("Could not correct teacher name");
      setEditing(false);
      router.refresh();
    } catch {
      setError(true);
    } finally { setBusy(false); }
  }

  if (!editing) return <button type="button" className="btn-secondary mt-2" onClick={() => {
    setName(teacherName); setError(false); setEditing(true);
  }}>{fa ? "اصلاح نام استاد" : "Correct teacher name"}</button>;

  return <form className="mt-2 space-y-2" onSubmit={save}>
    <label className="block text-sm font-semibold" htmlFor="correct-teacher-name">{fa ? "نام استاد" : "Teacher name"}</label>
    <input id="correct-teacher-name" className="field-input w-full" required maxLength={100} value={name}
      onChange={event => setName(event.target.value)} disabled={busy} />
    <p className="text-xs text-ink-soft">{fa ? "نام در حساب استاد و همه کلاس‌های او اصلاح می‌شود. گواهینامه‌های قبلی تغییر نمی‌کنند." : "This corrects the existing account name across all its classes. Previously issued certificates stay unchanged."}</p>
    {error && <p role="alert" className="text-sm text-red-400">{fa ? "اصلاح نام انجام نشد. صفحه را تازه کنید و دوباره تلاش کنید." : "Name could not be corrected. Refresh the page and try again."}</p>}
    <div className="flex gap-2">
      <button className="btn-primary" disabled={busy || !name.trim()} type="submit">{fa ? "ذخیره" : "Save"}</button>
      <button className="btn-secondary" type="button" disabled={busy} onClick={() => setEditing(false)}>{fa ? "لغو" : "Cancel"}</button>
    </div>
  </form>;
}
