export const BOOK_READER_LAYOUT_V1 = 1;
export const BOOK_READER_LAYOUT_V2 = 2;
export const CURRENT_BOOK_READER_LAYOUT = BOOK_READER_LAYOUT_V2;
export function isBookReaderLayout(version: number): boolean {
  return version === BOOK_READER_LAYOUT_V1 || version === BOOK_READER_LAYOUT_V2;
}
export const READER_API = "/api/admin/certificates/reader";
export type ReaderDraftArt = {
  recipientFirstName: string; recipientLastName: string; bookTitle: string;
  authorName: string; readingMonth: string; awardDate: string;
};
export type ReaderPrintContent = ReaderDraftArt & {
  code: string; layoutVersion: number; qr: string[];
};
export type ReaderVerification = {
  kind: "BOOK_READER"; code: string; recipientName: string; readingMonth: string; awardDate: string; revokedAt: string | null;
};
