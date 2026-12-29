export const APPRECIATION_LAYOUT_V1 = 1;
export const APPRECIATION_LAYOUT_V2 = 2;
export const APPRECIATION_LAYOUT_V3 = 3;
export const APPRECIATION_API = "/api/admin/certificates/appreciation";

export type AppreciationPrintContent = {
  code: string;
  recipientFirstName: string;
  recipientLastName: string;
  reason: string;
  awardDate: string;
  instructorName: string | null;
  layoutVersion: number;
  qr: string[];
};
