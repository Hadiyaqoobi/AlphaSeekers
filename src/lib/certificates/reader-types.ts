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
