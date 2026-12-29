import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { getTranslations } from "next-intl/server";

import { ClassPeriodDates } from "@/components/classes/class-period-dates";
import { TeacherNameEditor } from "@/components/admin/teacher-name-editor";
import { AdminClassActions } from "@/components/admin/admin-class-actions";
import { ClassCertificates } from "@/components/admin/class-certificates";
import { ClassDangerZone } from "@/components/admin/class-danger-zone";
import { RestoreClassButton } from "@/components/admin/restore-class-button";
import { SessionMeetLinkEditor } from "@/components/admin/session-meet-link-editor";
import { formatDateTime } from "@/lib/format-date";
import { displayAnswer } from "@/lib/platform/join-answers";
import { optionLabel, questionLabel, readJoinQuestions } from "@/lib/platform/join-questions";
import { listClassCertificates, suggestCertificateDetails } from "@/lib/platform/certificates";
import { getClassLifecycleExtras, listUpcomingClassSessions } from "@/lib/platform/db-store";
import { getClassById, listClassEnrollments, listPendingEnrollments, getClassAttendanceSummary, listUsersByRole } from "@/lib/platform/store";
import { planAutoSlot } from "@/lib/scheduling/weekly-slot";
import { EnrollmentRequests } from "@/components/admin/enrollment-requests";
import { getAccessControl, can, isSuper } from "@/lib/security/permissions";

type AdminClassDetailPageProps = {
  params: { locale: string; id: string };
};

export default async function AdminClassDetailPage({ params }: AdminClassDetailPageProps) {
  const access = await getAccessControl();

  if (!access) {
    redirect(`/${params.locale}/login`);
  }

  if (!can(access, "classes.view")) {
    redirect(`/${params.locale}/dashboard`);
  }

  // Admins manage archived classes too -- that is where permanent deletion happens.
  const record = await getClassById(params.id, { includeArchived: true });
  if (!record) {
    notFound();
  }

  const { locale } = params;
  const t = await getTranslations({ locale, namespace: "adminClassDetail" });
  const tl = await getTranslations({ locale, namespace: "classLifecycle" });
  const canEdit = can(access, "classes.edit");
  // Fields getClassById does not carry, the NEXT sessions (it is not this page's
  // job to depend on how many sessions that view returns, or in which order), and
  // the teacher list for the edit form's teacher picker.
  const [extras, upcomingSessions, teachers] = await Promise.all([
    getClassLifecycleExtras(record.id),
    listUpcomingClassSessions(record.id, 10),
    canEdit ? listUsersByRole("TEACHER") : Promise.resolve([]),
  ]);
  const archived = (extras?.status ?? record.status) === "ARCHIVED";
  // The class's own sign-up questions and, in the roster below, each student's answers.
  const joinQuestions = readJoinQuestions(extras?.joinQuestions);
  const tq = await getTranslations({ locale, namespace: "joinQuestions" });
  const tqKey = (key: string) => tq(key);
  // Why an AUTO class has no booked session, in the same words as the setup page.
  const schedulePlan =
    extras?.schedulingMode === "AUTO" && !archived
      ? planAutoSlot({ schedulePreference: record.schedulePreference })
      : null;
  const scheduleIssueKey =
    schedulePlan && !schedulePlan.ok
      ? {
          "no-availability": "issueNoAvailability",
          "outside-availability": "issueOutsideAvailability",
          unparseable: "issueUnparseable",
        }[schedulePlan.reason]
      : null;
  const enrolledStudents = await listClassEnrollments(record.id);
  // Course access is decided per class, so requests wait here rather than
  // granting themselves the moment a student clicks Join.
  const enrollmentRequests = await listPendingEnrollments(record.id);
  const [certificates, certificateSuggestion] = await Promise.all([
    listClassCertificates(record.id),
    canEdit ? suggestCertificateDetails(record.id) : Promise.resolve({ length: "", term: "", hours: "" }),
  ]);
  const attendanceSummary = (await getClassAttendanceSummary(record.id)) as {
    totalSessions: number;
    totalStudents: number;
    students: Array<{
      studentId: string;
      studentName: string;
      studentEmail: string;
      sessionsAttended: number;
      totalSessions: number;
      attendanceRate: number;
    }>;
  };

  return (
    <section className="space-y-4 sm:space-y-5">
      <header className="hero-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="badge-pill">{record.subjectCategory}</p>
            <h1 className="mt-2 text-3xl font-black text-ink-main sm:text-4xl">{record.name}</h1>
          </div>
          <Link className="btn-secondary" href={`/${locale}/admin/classes`}>
            {t("backToAdmin")}
          </Link>
        </div>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-ink-main">{record.description}</p>
        <div className="mt-4 grid gap-2 text-sm text-ink-main sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p><span className="font-semibold text-ink-soft">{t("teacher")}:</span> {record.teacherName}</p>
            {canEdit && teachers.some((teacher) => teacher.id === record.teacherId) ? (
              <TeacherNameEditor classId={record.id} teacherId={record.teacherId} teacherName={record.teacherName} locale={locale} />
            ) : null}
          </div>
          <p>
            <span className="font-semibold text-ink-soft">{t("schedule")}:</span> {record.schedulePreference} ({tl("kabulTime")})
          </p>
          <p>
            <span className="font-semibold text-ink-soft">{t("enrolled")}:</span> {record.enrolledCount} / {record.maxStudents}
          </p>
          <p>
            <span className="font-semibold text-ink-soft">{t("duration")}:</span> {record.durationMinutes} {t("minutes")}
          </p>
          <ClassPeriodDates startDate={record.startDate} endDate={record.endDate} locale={locale} />
        </div>
        {archived ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
            <p className="text-sm font-semibold text-amber-900">{tl("archivedBanner")}</p>
            {canEdit ? <RestoreClassButton classId={record.id} /> : null}
          </div>
        ) : null}
        {scheduleIssueKey ? (
          <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            {tl(scheduleIssueKey)}
          </p>
        ) : null}
      </header>

      {/* The edit form now covers teacher, day/time, deadline and the WhatsApp and
          Google Form links (the WhatsApp link had its own editor here before). */}
      <AdminClassActions
        canEdit={canEdit}
        classId={record.id}
        initial={{
          name: record.name,
          courseCategory: record.courseCategory,
          description: record.description,
          teacherId: record.teacherId,
          maxStudents: record.maxStudents,
          durationMinutes: record.durationMinutes,
          schedulePreference: record.schedulePreference,
          startDate: record.startDate,
          endDate: record.endDate,
          registrationDeadline: extras?.registrationDeadline?.toISOString() ?? null,
          whatsappGroupUrl: (record as { whatsappGroupUrl?: string | null }).whatsappGroupUrl ?? null,
          registrationFormUrl: extras?.registrationFormUrl ?? null,
          joinQuestions,
        }}
        locale={locale}
        teachers={teachers.map((teacher) => ({ id: teacher.id, name: teacher.name, email: teacher.email }))}
      />

      <div className="grid gap-px bg-dark-200 rounded-lg overflow-hidden sm:grid-cols-4">
        <article className="bg-dark-100 p-4">
          <p className="text-sm text-ink-soft">{t("stats.enrolled")}</p>
          <p className="mt-1 text-2xl font-bold text-ink-main">{enrolledStudents.length}</p>
        </article>
        <article className="bg-dark-100 p-4">
          <p className="text-sm text-ink-soft">{t("stats.sessions")}</p>
          {/* All-time total (record.sessions lists upcoming sessions only). */}
          <p className="mt-1 text-2xl font-bold text-ink-main">
            {(record as { sessionCount?: number }).sessionCount ?? record.sessions.length}
          </p>
        </article>
        <article className="bg-dark-100 p-4">
          <p className="text-sm text-ink-soft">{t("stats.materials")}</p>
          <p className="mt-1 text-2xl font-bold text-ink-main">{record.materials.length}</p>
        </article>
        <article className="bg-dark-100 p-4">
          <p className="text-sm text-ink-soft">{t("stats.attendanceRate")}</p>
          <p className="mt-1 text-2xl font-bold text-ink-main">
            {attendanceSummary.totalSessions > 0
              ? Math.round(
                  attendanceSummary.students.reduce((sum, s) => sum + s.attendanceRate, 0) /
                    Math.max(1, attendanceSummary.students.length),
                )
              : 0}
            %
          </p>
        </article>
      </div>

      <section className="rounded-2xl border border-white/5 bg-dark-100 p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-black text-ink-main">{t("requests")}</h2>
          <span className="text-sm text-ink-soft">{enrollmentRequests.length} {t("waiting")}</span>
        </div>
        <EnrollmentRequests requests={enrollmentRequests} />
      </section>

      <section className="panel panel-strong p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-black text-ink-main">{t("enrolledStudents")}</h2>
          <span className="text-sm text-ink-soft">{enrolledStudents.length} {t("total")}</span>
        </div>
        {enrolledStudents.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">{t("noStudents")}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-ink-soft">
                  <th className="py-2 font-semibold" scope="col">{t("studentName")}</th>
                  <th className="py-2 font-semibold" scope="col">{t("studentEmail")}</th>
                  <th className="py-2 font-semibold" scope="col">{t("enrolledAt")}</th>
                  <th className="py-2 font-semibold" scope="col">{t("attendanceLabel")}</th>
                  {joinQuestions.map((question) => (
                    <th className="py-2 ps-3 font-semibold" dir="auto" key={question.id} scope="col">
                      {questionLabel(question, tqKey)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {enrolledStudents.map((student) => {
                  const stats = attendanceSummary.students.find((s) => s.studentId === student.studentId);
                  return (
                    <tr className="border-b border-line-soft text-ink-main" key={student.studentId}>
                      <td className="py-2 font-semibold text-ink-main">{student.name}</td>
                      <td className="py-2">{student.email}</td>
                      <td className="py-2">{formatDateTime(student.enrolledAt, locale)}</td>
                      <td className="py-2">
                        {stats ? (
                          <span className={stats.attendanceRate >= 70 ? "text-neon-400" : stats.attendanceRate >= 40 ? "text-amber-300" : "text-red-300"}>
                            {stats.sessionsAttended}/{stats.totalSessions} ({stats.attendanceRate}%)
                          </span>
                        ) : (
                          <span className="text-ink-faint">-</span>
                        )}
                      </td>
                      {joinQuestions.map((question) => (
                        <td className="max-w-[16rem] py-2 ps-3 align-top" dir="auto" key={question.id}>
                          {displayAnswer(question, student.answers[question.id], (q, option) => optionLabel(q, option, tqKey)) || (
                            <span className="text-ink-faint">-</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel panel-strong p-4 sm:p-5">
        <h2 className="text-lg font-black text-ink-main">{t("sessions")}</h2>
        <p className="mt-1 text-xs text-ink-soft">{tl("sessionsHint")}</p>
        <div className="mt-3 space-y-2">
          {upcomingSessions.length === 0 ? <p className="text-sm text-ink-soft">{tl("noUpcoming")}</p> : null}
          {upcomingSessions.map((session) => (
            <div
              className={`rounded-lg border border-line-soft px-3 py-2 ${session.cancelled ? "opacity-50" : ""}`}
              key={session.id}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink-main">
                    {formatDateTime(session.startTime, locale)}
                    {session.cancelled ? (
                      <span className="ml-2 text-xs font-normal text-red-300">{t("cancelled")}</span>
                    ) : null}
                  </p>
                  <p className="text-xs text-ink-soft">
                    {t("meetStatus")}: {session.meetLinkStatus}
                  </p>
                </div>
                {session.meetLink && !session.cancelled ? (
                  <a
                    className="text-xs font-semibold text-neon-400 hover:underline"
                    href={session.meetLink}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {t("openMeet")}
                  </a>
                ) : null}
              </div>
              {canEdit && !session.cancelled && !archived ? (
                <SessionMeetLinkEditor classId={record.id} initialLink={session.meetLink} sessionId={session.id} />
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {record.materials.length > 0 ? (
        <section className="panel panel-strong p-4 sm:p-5">
          <h2 className="text-lg font-black text-ink-main">{t("materials")}</h2>
          <div className="mt-3 space-y-2">
            {record.materials.map((material) => (
              <div className="flex items-center justify-between rounded-lg border border-line-soft px-3 py-2" key={material.id}>
                <div>
                  <p className="text-sm font-medium text-ink-main">{material.title}</p>
                  <p className="text-xs text-ink-soft">{(material.fileSize / 1024 / 1024).toFixed(2)} MB</p>
                </div>
                <a className="btn-secondary text-xs" href={material.fileUrl} rel="noreferrer" target="_blank">
                  {t("download")}
                </a>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <ClassCertificates
        canEdit={canEdit}
        certificates={certificates.map((row) => ({
          code: row.code,
          userId: row.userId,
          kind: row.kind,
          recipientName: row.recipientName,
          issuedAt: row.issuedAt,
          revokedAt: row.revokedAt,
        }))}
        classId={record.id}
        people={[
          {
            userId: record.teacherId,
            name: record.teacherName,
            email: "",
            teacher: true,
            attendance: null,
          },
          ...enrolledStudents.map((student) => {
            const stats = attendanceSummary.students.find((s) => s.studentId === student.studentId);
            return {
              userId: student.studentId,
              name: student.name,
              email: student.email,
              teacher: false,
              attendance: stats ? `${stats.sessionsAttended}/${stats.totalSessions} (${stats.attendanceRate}%)` : null,
            };
          }),
        ]}
        suggested={certificateSuggestion}
      />

      {can(access, "classes.delete") ? (
        <ClassDangerZone
          archived={archived}
          canHardDelete={isSuper(access)}
          classId={record.id}
          className={record.name}
          locale={locale}
        />
      ) : null}
    </section>
  );
}
