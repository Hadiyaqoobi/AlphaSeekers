import { getTranslations } from "next-intl/server";
import { saveCompletedBook, withdrawCompletedBook } from "@/app/[locale]/library/book-actions";
import type { CompletedBookCard } from "@/lib/platform/library-completed-books";

const RESULTS = ["invalidBook", "needConsent", "invalidPhoto", "bookNotFound", "monthExists", "bookSaved", "bookWithdrawn"];

export async function LibraryCompletedBooks({ locale, books, managed, result }: {
  locale: string; books: CompletedBookCard[]; managed: CompletedBookCard[] | null; result?: string;
}) {
  if (!books.length && managed === null) return null;
  const t = await getTranslations({ locale, namespace: "library.completedBooks" });
  const edit = (book?: CompletedBookCard) => (
    <form action={saveCompletedBook.bind(null, locale)} className="space-y-3">
      {book && <input type="hidden" name="id" value={book.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm sm:col-span-2">
          <span>{t("bookTitle")}</span>
          <input className="field w-full" name="bookTitle" dir="auto" required maxLength={200} defaultValue={book?.bookTitle} />
        </label>
        <label className="block space-y-1 text-sm"><span>{t("readingMonth")}</span>
          <input className="field w-full" type="month" name="readingMonth" dir="ltr" required defaultValue={book?.readingMonth} />
        </label>
        <label className="block space-y-1 text-sm"><span>{t("completionDate")}</span>
          <input className="field w-full" type="date" name="completionDate" dir="ltr" required max={new Date().toISOString().slice(0,10)} defaultValue={book?.completionDate.toISOString().slice(0,10)} />
        </label>
        {(["guestFirstName", "guestLastName", "guestProfession"] as const).map(field => (
          <label key={field} className="block space-y-1 text-sm">
            <span>{t(field)}</span>
            <input className="field w-full" name={field} dir="auto" required maxLength={field === "guestProfession" ? 160 : 80} defaultValue={book?.[field]} />
          </label>
        ))}
        <label className="block space-y-1 text-sm"><span>{t("recordingUrl")}</span>
          <input className="field w-full" type="url" name="recordingUrl" dir="ltr" maxLength={1024} defaultValue={book?.recordingUrl ?? ""} />
        </label>
        <label className="block space-y-1 text-sm sm:col-span-2"><span>{t("photo")}</span>
          <input className="field w-full" type="file" name="photo" accept="image/png" />
          <span className="block text-ink-soft">{t("photoHelp")}</span>
        </label>
        {book?.photoContentType && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="removePhoto" value="yes" />{t("removePhoto")}
        </label>}
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirmPublic" value="yes" required className="mt-1" />{t("consent")}
      </label>
      <button className="btn-primary" type="submit">{t(book ? "save" : "publish")}</button>
    </form>
  );
  return (
    <section className="my-8 space-y-4" id="completed-books" aria-labelledby="completed-books-title">
      <header>
        <h2 id="completed-books-title" className="text-2xl font-bold text-ink-main">{t("title")}</h2>
        <p className="text-sm text-ink-soft">{t("description")}</p>
      </header>
      {managed !== null && <div className="panel space-y-3 p-4">
        {result && RESULTS.includes(result) && <p role="status" className="text-sm font-semibold">{t(`result.${result}`)}</p>}
        <details open={Boolean(result)}>
          <summary className="cursor-pointer font-semibold">{t("manage")}</summary>
          <div className="my-4">{edit()}</div>
          {managed.map(book => <details key={book.id} className="border-t border-white/10 py-3">
            <summary className="cursor-pointer font-semibold"><bdi>{book.bookTitle}</bdi> • <bdi>{book.readingMonth}</bdi> ({t(book.publishedAt ? "published" : "withdrawn")})</summary>
            <div className="my-3">{edit(book)}</div>
            {book.publishedAt && <form action={withdrawCompletedBook.bind(null,locale)}>
              <input type="hidden" name="id" value={book.id} />
              <button type="submit" className="btn-secondary">{t("withdraw")}</button>
            </form>}
          </details>)}
        </details>
      </div>}
      <ul className="space-y-4">
        {books.map(book => <li key={book.id} className="panel space-y-3 break-words p-5">
          <h3 className="text-lg font-bold text-ink-main"><bdi>{book.bookTitle}</bdi></h3>
          <p className="text-ink-soft text-sm">{t("readingMonth")}: <bdi>{book.readingMonth}</bdi> · {t("completionDate")}: <time dateTime={book.completionDate.toISOString().slice(0,10)}><bdi>{book.completionDate.toISOString().slice(0,10)}</bdi></time></p>
          <div className="flex flex-wrap items-center gap-3">
            {book.photoContentType && <img src={`/api/library/completed-books/${book.id}/photo`} loading="lazy" className="h-24 w-24 rounded-lg object-cover" alt={`${book.guestFirstName} ${book.guestLastName}`} />}
            <div>
              <p className="font-semibold"><bdi>{book.guestFirstName} {book.guestLastName}</bdi></p>
              <p className="text-sm text-ink-soft"><bdi>{book.guestProfession}</bdi></p>
            </div>
          </div>
          {book.recordingUrl && <a className="btn-secondary" href={book.recordingUrl} target="_blank" rel="noopener noreferrer">{t("watch")}</a>}
        </li>)}
      </ul>
    </section>
  );
}
