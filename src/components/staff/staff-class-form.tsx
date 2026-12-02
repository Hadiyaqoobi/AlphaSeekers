"use client";

import { COURSE_CATEGORIES, parseCourseCategory, type CourseCategory } from "@/lib/platform/course-categories";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import { ClassPeriodFields } from "@/components/classes/class-period-fields";
import { DayPicker } from "@/components/classes/day-picker";
import { JoinQuestionsEditor, toPayload, type DraftQuestion } from "@/components/classes/join-questions-editor";
import { useAutosaveForm } from "@/components/forms/use-autosave-form";
import { formatDateTime } from "@/lib/format-date";
import {
    classSpanMinutes,
    slotFitsAvailability,
    slotsFromDaysAndTime,
    type AvailabilityWindow,
} from "@/lib/scheduling/weekly-slot";

/**
 * THE "post a class" form, used on both /staff/classes/create and /admin/classes.
 *
 * There used to be two different forms: the admin one had a free-text schedule
 * that silently became Saturday 5:00 PM when typed any other way, the staff one
 * had "frequency" and "material link" fields that were never sent. Staff are
 * volunteers who found posting a class confusing, so this one keeps to three
 * questions — what, who, when — with everything optional folded away, and ends on
 * a single "Copy link for WhatsApp" button.
 */

type Teacher = {
    id: string;
    name: string;
    email: string;
    /** Saved weekly hours, Kabul minutes. Empty = none saved (the posted time is used). */
    availability?: AvailabilityWindow[];
};

/** 1170 → "7:30 PM" (Kabul wall clock). */
function minuteLabel(minute: number): string {
    const hour24 = Math.floor(minute / 60) % 24;
    const mins = String(minute % 60).padStart(2, "0");
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    return `${hour12}:${mins} ${hour24 < 12 ? "AM" : "PM"}`;
}

/** 1170 → "19:30", the value a time input takes. */
function minuteToInput(minute: number): string {
    return `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

type ClassCreateFormProps = {
    teachers: Teacher[];
    /** Separate drafts per page, so a half-filled form on one is not shown on the other. */
    autosaveKey?: string;
};

type FormState = {
    name: string;
    subjectCategory: string;
    courseCategory: CourseCategory;
    description: string;
    language: string;
    teacherMode: "existing" | "invite";
    teacherId: string;
    newTeacherName: string;
    newTeacherEmail: string;
    /** Ticked days, "Sun" … "Sat"; each is booked as its own session. */
    days: string[];
    time: string;
    durationMinutes: string;
    maxStudents: string;
    startDate: string;
    endDate: string;
    registrationDeadline: string;
    whatsappGroupUrl: string;
    registrationFormUrl: string;
    joinQuestions: DraftQuestion[];
};

type CreatedResult = {
    class: { id: string; name: string };
    sessions: Array<{ startTime: string; endTime: string; meetLink: string | null; meetLinkStatus: string }>;
    registrationUrl: string;
    scheduleIssue?: string | null;
};

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const DAY_VALUES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const CATEGORY_KEYS = [
    "languages",
    "english",
    "stem",
    "artsDesign",
    "professionalSkills",
    "journalism",
    "healthWellbeing",
    "other",
] as const;
const CATEGORY_VALUES = [
    "Languages",
    "English",
    "STEM",
    "Arts & Design",
    "Professional Skills",
    "Journalism",
    "Health & Wellbeing",
    "Other",
];

const ISSUE_KEYS: Record<string, string> = {
    "no-availability": "issueNoAvailability",
    "outside-availability": "issueOutsideAvailability",
    unparseable: "issueUnparseable",
    clash: "issueClash",
    "already-handled": "issueAlreadyHandled",
};

const DEFAULT_FORM: FormState = {
    name: "",
    subjectCategory: "Languages",
    courseCategory: "OTHER_SKILLS",
    description: "",
    language: "Dari",
    teacherMode: "existing",
    teacherId: "",
    newTeacherName: "",
    newTeacherEmail: "",
    days: ["Tue"],
    time: "18:00",
    durationMinutes: "60",
    maxStudents: "50",
    startDate: "",
    endDate: "",
    registrationDeadline: "",
    whatsappGroupUrl: "",
    registrationFormUrl: "",
    joinQuestions: [],
};

const LABEL = "text-xs font-semibold text-ink-soft";
const LEGEND = "text-xs font-bold uppercase tracking-wide text-ink-faint";

export function ClassCreateForm({ teachers, autosaveKey = "class-create" }: ClassCreateFormProps) {
    const t = useTranslations("classLifecycle");
    // Day names, subject names and the invite wording are already translated here.
    const tc = useTranslations("courseCategories");
    const ts = useTranslations("staffForms");
    const tq = useTranslations("joinQuestions");
    const locale = useLocale();
    const router = useRouter();
    const [form, setForm] = useState<FormState>({
        ...DEFAULT_FORM,
        teacherId: teachers[0]?.id ?? "",
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<CreatedResult | null>(null);
    const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

    useAutosaveForm(autosaveKey, form, (payload) => {
        const draft = payload as Partial<FormState>;
        // A saved draft can name a teacher who no longer exists (deleted, or a
        // draft from another database). The list then showed the first teacher
        // while the form still held the missing id, so the teacher's hours did not
        // appear and posting failed. Fall back to the first teacher in the list.
        const teacherKnown = teachers.some((teacher) => teacher.id === draft.teacherId);
        // A draft saved before several days could be ticked holds one `day`.
        const legacyDay = (payload as { day?: unknown }).day;
        const days = Array.isArray(draft.days)
            ? draft.days
            : typeof legacyDay === "string" && legacyDay
              ? [legacyDay]
              : undefined;
        setForm((current) => ({
            ...current,
            ...draft,
            days: days ?? current.days,
            teacherId: teacherKnown ? (draft.teacherId as string) : current.teacherId,
        }));
    });

    // The teacher being assigned (existing teachers only: an invited one has no
    // saved hours yet, so the posted time is used) and whether the time fits.
    const selectedTeacher =
        form.teacherMode === "existing" ? teachers.find((teacher) => teacher.id === form.teacherId) ?? null : null;
    const teacherHours = selectedTeacher?.availability ?? [];
    const chosenSlots = slotsFromDaysAndTime(form.days, form.time);
    const timeFits =
        chosenSlots !== null &&
        chosenSlots.every((slot) =>
            slotFitsAvailability(slot, classSpanMinutes(Number(form.durationMinutes) || 60), teacherHours),
        );

    function update<K extends keyof FormState>(key: K, value: FormState[K]) {
        setForm((current) => ({ ...current, [key]: value }));
    }

    async function submit(event: React.FormEvent) {
        event.preventDefault();
        if (form.days.length === 0) {
            setError(t("pickADay"));
            return;
        }
        setSaving(true);
        setError(null);
        setResult(null);

        const payload: Record<string, unknown> = {
            name: form.name,
            subjectCategory: form.subjectCategory,
            courseCategory: form.courseCategory,
            description: form.description,
            language: form.language,
            // Sent as separate fields; the server builds the stored "Tue, Thu 6:00 PM"
            // and rejects anything it cannot read instead of guessing.
            days: form.days,
            time: form.time,
            durationMinutes: Number(form.durationMinutes),
            // Staff set every date; the teacher only receives the Meet link.
            schedulingMode: "AUTO",
            maxStudents: Number(form.maxStudents),
            ...(form.startDate ? { startDate: form.startDate } : {}),
            ...(form.endDate ? { endDate: form.endDate } : {}),
            ...(form.registrationDeadline ? { registrationDeadline: form.registrationDeadline } : {}),
            ...(form.whatsappGroupUrl.trim() ? { whatsappGroupUrl: form.whatsappGroupUrl.trim() } : {}),
            ...(form.registrationFormUrl.trim() ? { registrationFormUrl: form.registrationFormUrl.trim() } : {}),
            ...(form.joinQuestions.length ? { joinQuestions: toPayload(form.joinQuestions) } : {}),
        };

        // Send ONLY the instructor fields for the chosen mode — empty invite fields
        // would fail the server-side email/min-length checks.
        if (form.teacherMode === "invite") {
            payload.newTeacherName = form.newTeacherName;
            payload.newTeacherEmail = form.newTeacherEmail;
        } else {
            payload.teacherId = form.teacherId;
        }

        try {
            const response = await fetch("/api/staff/classes", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            if (!response.ok) {
                const body = (await response.json().catch(() => ({}))) as { message?: string };
                setError(body.message ?? t("createFailed"));
                return;
            }

            setResult((await response.json()) as CreatedResult);
            // The page around the form (class counts, the class list) is server
            // rendered; refresh it so the new class shows without a reload.
            router.refresh();
            setCopyState("idle");
            setForm({ ...DEFAULT_FORM, teacherId: teachers[0]?.id ?? "" });
        } catch {
            setError(t("createFailed"));
        } finally {
            setSaving(false);
        }
    }

    // ── Success screen ────────────────────────────────────────────────────
    if (result) {
        const firstSession = result.sessions[0] ?? null;
        const meetLink = firstSession?.meetLink ?? null;
        const whatsappText = [
            result.class.name,
            `${t("whatsappJoinLine")} ${result.registrationUrl}`,
            meetLink ? `${t("whatsappMeetLine")} ${meetLink}` : null,
        ]
            .filter(Boolean)
            .join("\n");
        const issueKey = result.scheduleIssue ? ISSUE_KEYS[result.scheduleIssue] : null;

        async function copyForWhatsApp() {
            try {
                await navigator.clipboard.writeText(whatsappText);
                setCopyState("copied");
            } catch {
                setCopyState("failed");
            }
        }

        return (
            <div className="panel panel-strong space-y-4 p-5">
                <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-neon-100 text-neon-600">
                        ✓
                    </span>
                    <h2 className="text-xl font-black text-ink-main">{t("createdTitle")}</h2>
                </div>

                <p className="text-sm text-ink-soft">{t("createdBody")}</p>

                <pre className="whitespace-pre-wrap break-all rounded-lg border border-line bg-dark-100 p-3 text-sm text-ink-main">
                    {whatsappText}
                </pre>

                <button
                    className="btn-primary w-full py-3 text-base"
                    id="class-copy-whatsapp"
                    onClick={copyForWhatsApp}
                    type="button"
                >
                    {copyState === "copied" ? t("copiedForWhatsApp") : t("copyForWhatsApp")}
                </button>
                {copyState === "failed" ? <p className="text-xs text-red-600">{t("copyFailed")}</p> : null}

                {firstSession ? (
                    <p className="text-sm text-ink-main">
                        {t("firstSessionAt", { time: formatDateTime(firstSession.startTime, locale) })}
                    </p>
                ) : null}
                {firstSession && !meetLink ? <p className="text-xs text-ink-soft">{t("meetPending")}</p> : null}
                {issueKey ? (
                    <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                        {t(issueKey)}
                    </p>
                ) : null}

                <div className="flex flex-wrap gap-2">
                    <Link className="btn-secondary" href={`/${locale}/admin/classes/${result.class.id}`}>
                        {t("openClass")}
                    </Link>
                    <button className="btn-secondary" onClick={() => setResult(null)} type="button">
                        {t("createAnother")}
                    </button>
                </div>
            </div>
        );
    }

    // ── Form ──────────────────────────────────────────────────────────────
    return (
        <form className="panel panel-strong space-y-5 p-4" onSubmit={submit}>
            <div>
                <h2 className="text-lg font-black text-ink-main">{t("formTitle")}</h2>
                <p className="mt-1 text-xs text-ink-soft">{t("formSubtitle")}</p>
            </div>

            {/* ── What ── */}
            <fieldset className="space-y-3">
                <legend className={LEGEND}>{t("sectionWhat")}</legend>

                <div className="space-y-1">
                    <label className={LABEL} htmlFor="class-name">{t("nameLabel")}</label>
                    <input
                        className="field"
                        id="class-name"
                        onChange={(event) => update("name", event.target.value)}
                        placeholder={ts("classNamePlaceholder")}
                        required
                        value={form.name}
                    />
                </div>

                <div className="space-y-1">
                    <label className={LABEL} htmlFor="course-category">{tc("label")}</label>
                    <select
                        className="select-field"
                        id="course-category"
                        onChange={(event) => update("courseCategory", parseCourseCategory(event.target.value) ?? "OTHER_SKILLS")}
                        value={form.courseCategory}
                    >
                        {COURSE_CATEGORIES.map((category) => (
                            <option key={category} value={category}>{tc(category)}</option>
                        ))}
                    </select>
                </div>

                <div className="space-y-1">
                    <label className={LABEL} htmlFor="class-category">{t("categoryLabel")}</label>
                    <select
                        className="select-field"
                        id="class-category"
                        onChange={(event) => update("subjectCategory", event.target.value)}
                        value={form.subjectCategory}
                    >
                        {CATEGORY_KEYS.map((key, index) => (
                            <option key={key} value={CATEGORY_VALUES[index]}>
                                {ts(key)}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="space-y-1">
                    <label className={LABEL} htmlFor="class-description">{t("descriptionLabel")}</label>
                    <textarea
                        className="area-field"
                        id="class-description"
                        onChange={(event) => update("description", event.target.value)}
                        required
                        rows={3}
                        value={form.description}
                    />
                </div>

                <div className="space-y-1">
                    <label className={LABEL} htmlFor="class-language">{t("languageLabel")}</label>
                    <input
                        className="field"
                        id="class-language"
                        onChange={(event) => update("language", event.target.value)}
                        required
                        value={form.language}
                    />
                </div>
            </fieldset>

            {/* ── Who teaches ── */}
            <fieldset className="space-y-3">
                <legend className={LEGEND}>{t("sectionWho")}</legend>

                <div className="flex gap-2">
                    <button
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition ${form.teacherMode === "existing" ? "bg-indigo-600 text-white" : "bg-dark-100 text-ink-soft"}`}
                        onClick={() => update("teacherMode", "existing")}
                        type="button"
                    >
                        {ts("existingTeacher")}
                    </button>
                    <button
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition ${form.teacherMode === "invite" ? "bg-indigo-600 text-white" : "bg-dark-100 text-ink-soft"}`}
                        onClick={() => update("teacherMode", "invite")}
                        type="button"
                    >
                        {ts("inviteNew")}
                    </button>
                </div>

                {form.teacherMode === "existing" ? (
                    <div className="space-y-1">
                        <label className={LABEL} htmlFor="class-teacher">{t("teacherLabel")}</label>
                        {/* Name AND email: names are not unique in this roster, so a
                            name-only list gets the wrong teacher assigned. */}
                        <select
                            className="select-field"
                            id="class-teacher"
                            onChange={(event) => update("teacherId", event.target.value)}
                            required
                            value={form.teacherId}
                        >
                            {teachers.map((teacher) => (
                                <option key={teacher.id} value={teacher.id}>
                                    {teacher.name} — {teacher.email}
                                </option>
                            ))}
                        </select>
                        {teachers.length === 0 ? <p className="text-xs text-ink-soft">{t("noTeachers")}</p> : null}
                    </div>
                ) : (
                    <>
                        <input
                            className="field"
                            id="class-new-teacher-name"
                            onChange={(event) => update("newTeacherName", event.target.value)}
                            placeholder={ts("newTeacherNamePlaceholder")}
                            required
                            value={form.newTeacherName}
                        />
                        <input
                            className="field"
                            id="class-new-teacher-email"
                            onChange={(event) => update("newTeacherEmail", event.target.value)}
                            placeholder={ts("newTeacherEmailPlaceholder")}
                            required
                            type="email"
                            value={form.newTeacherEmail}
                        />
                        <p className="text-xs text-ink-soft">{ts("inviteHint")}</p>
                    </>
                )}
            </fieldset>

            {/* ── When ── */}
            <fieldset className="space-y-3">
                <legend className={LEGEND}>{t("sectionWhen")}</legend>

                <DayPicker
                    id="class-days"
                    label={t("dayLabel")}
                    onChange={(days) => update("days", days)}
                    value={form.days}
                />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                        <label className={LABEL} htmlFor="class-time">{t("timeLabel")}</label>
                        <input
                            className="field"
                            id="class-time"
                            onChange={(event) => update("time", event.target.value)}
                            required
                            type="time"
                            value={form.time}
                        />
                    </div>
                    <div className="space-y-1">
                        <label className={LABEL} htmlFor="class-duration">{t("durationLabel")}</label>
                        <input
                            className="field"
                            id="class-duration"
                            max={600}
                            min={30}
                            onChange={(event) => update("durationMinutes", event.target.value)}
                            required
                            step={5}
                            type="number"
                            value={form.durationMinutes}
                        />
                    </div>
                </div>
                <p className="text-xs text-ink-faint">{t("whenHint")}</p>

                {/* The chosen teacher's hours, right where the time is picked. Staff
                    used to find out only after posting ("no session booked"). */}
                {selectedTeacher ? (
                    <div className="space-y-2 rounded-lg border border-line-soft p-3" id="class-teacher-hours">
                        {teacherHours.length === 0 ? (
                            <p className="text-xs text-ink-soft">{t("teacherHoursNone", { name: selectedTeacher.name })}</p>
                        ) : (
                            <>
                                <p className="text-xs font-semibold text-ink-soft">
                                    {t("teacherHoursTitle", { name: selectedTeacher.name })}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    {teacherHours.map((window) => (
                                        <button
                                            className="rounded-full border border-line px-3 py-1 text-xs text-ink-main hover:border-neon-400"
                                            key={`${window.dayOfWeek}-${window.startMinute}`}
                                            onClick={() => {
                                                // Adds the day (keeping any already ticked) and uses its start time.
                                                const day = DAY_VALUES[window.dayOfWeek];
                                                if (!form.days.includes(day)) {
                                                    update("days", DAY_VALUES.filter((d) => d === day || form.days.includes(d)));
                                                }
                                                update("time", minuteToInput(window.startMinute));
                                            }}
                                            title={t("teacherHoursUse")}
                                            type="button"
                                        >
                                            {ts(DAY_KEYS[window.dayOfWeek])} {minuteLabel(window.startMinute)}–{minuteLabel(window.endMinute)}
                                        </button>
                                    ))}
                                </div>
                                {timeFits ? (
                                    <p className="text-xs font-semibold text-neon-400">✓ {t("teacherHoursFits")}</p>
                                ) : (
                                    <p className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">
                                        {t("teacherHoursOutside", { name: selectedTeacher.name })}
                                    </p>
                                )}
                            </>
                        )}
                    </div>
                ) : null}
            </fieldset>

            <ClassPeriodFields
                idPrefix="class-create"
                startDate={form.startDate}
                endDate={form.endDate}
                onStartChange={(value) => update("startDate", value)}
                onEndChange={(value) => update("endDate", value)}
            />

            {/* ── Questions for students: what the team used a Google Form for.
                 Open by default once any are chosen, so they are not forgotten. ── */}
            <details className="rounded-lg border border-line p-3" open={form.joinQuestions.length > 0}>
                <summary className="cursor-pointer text-sm font-semibold text-ink-main">
                    {tq("editor.title")}
                    {form.joinQuestions.length > 0 ? ` (${form.joinQuestions.length})` : ""}
                </summary>
                <div className="mt-3">
                    <JoinQuestionsEditor
                        idPrefix="class-create-q"
                        onChange={(next) => update("joinQuestions", next)}
                        value={form.joinQuestions}
                    />
                </div>
            </details>

            {/* ── More options (collapsed) ── */}
            <details className="rounded-lg border border-line p-3">
                <summary className="cursor-pointer text-sm font-semibold text-ink-main">{t("moreOptions")}</summary>
                <div className="mt-3 space-y-3">
                    <div className="space-y-1">
                        <label className={LABEL} htmlFor="class-max-students">{t("maxStudentsLabel")}</label>
                        <input
                            className="field"
                            id="class-max-students"
                            max={1000}
                            min={1}
                            onChange={(event) => update("maxStudents", event.target.value)}
                            required
                            type="number"
                            value={form.maxStudents}
                        />
                    </div>

                    {/* Blank = the class stays open, which is how every class behaved
                        before this field existed. */}
                    <div className="space-y-1">
                        <label className={LABEL} htmlFor="class-registration-deadline">
                            {ts("registrationDeadlineLabel")}
                        </label>
                        <input
                            className="field"
                            id="class-registration-deadline"
                            onChange={(event) => update("registrationDeadline", event.target.value)}
                            type="date"
                            value={form.registrationDeadline}
                        />
                        <p className="text-xs text-ink-faint">{ts("registrationDeadlineHint")}</p>
                    </div>

                    <div className="space-y-1">
                        <label className={LABEL} htmlFor="class-whatsapp-url">{t("whatsappLabel")}</label>
                        <input
                            className="field"
                            id="class-whatsapp-url"
                            onChange={(event) => update("whatsappGroupUrl", event.target.value)}
                            placeholder="https://chat.whatsapp.com/…"
                            type="url"
                            value={form.whatsappGroupUrl}
                        />
                    </div>

                    <div className="space-y-1">
                        <label className={LABEL} htmlFor="class-form-url">{t("ownFormLabel")}</label>
                        <input
                            className="field"
                            id="class-form-url"
                            onChange={(event) => update("registrationFormUrl", event.target.value)}
                            placeholder="https://forms.gle/…"
                            type="url"
                            value={form.registrationFormUrl}
                        />
                    </div>
                </div>
            </details>

            <button className="btn-primary w-full" disabled={saving} id="class-submit" type="submit">
                {saving ? t("submitting") : t("submit")}
            </button>

            {error ? (
                <p className="text-sm font-medium text-red-600" role="alert">
                    {error}
                </p>
            ) : null}
        </form>
    );
}

/** Same form; the old name is kept for the staff page import. */
export const StaffClassForm = ClassCreateForm;
