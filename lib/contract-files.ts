// Shared by the browser and the server: which files can become a contract.

export const CONTRACT_FILE_ACCEPT = "application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx";
export const MAX_CONTRACT_FILE_MB = 4;

/** Start of Contract.body for a contract converted from Word; the lines after it say what wasn't copied. */
export const WORD_CONTRACT_PREFIX = "Converted from Word: ";

export function wordContractNotes(body: string): string[] | null {
  return body.startsWith(WORD_CONTRACT_PREFIX) ? body.split("\n").slice(1) : null;
}

/** Photos plus documents: for checklist proof and lease files. */
export const DOCUMENT_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf,.pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const DOCUMENT_HINT = "JPG, PNG, WEBP, PDF or Word, up to 4 MB. Kept private.";
