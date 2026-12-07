// hands a finished file to the system share sheet where there is one (phones, and desktop browsers that support it),
// so it can go straight to a chat, a mail or another app; anywhere else it is saved as a download

/** Whether this browser can share this kind of file; checked before a Share button is shown. */
export function canShare(blob: Blob, name: string): boolean {
  if (typeof navigator === "undefined" || !navigator.canShare) return false;
  try {
    return navigator.canShare({ files: [new File([blob], name, { type: blob.type || "application/octet-stream" })] });
  } catch {
    return false;
  }
}

/**
 * Opens the share sheet with the file; falls back to a download when sharing is not possible or fails. A person closing
 * the sheet is not a failure, so nothing is downloaded then.
 */
export async function shareFile(blob: Blob, name: string, fallback: () => void): Promise<"shared" | "saved" | "cancelled"> {
  if (!canShare(blob, name)) {
    fallback();
    return "saved";
  }
  try {
    await navigator.share({ files: [new File([blob], name, { type: blob.type || "application/octet-stream" })], title: name });
    return "shared";
  } catch (e) {
    if ((e as Error).name === "AbortError") return "cancelled";
    fallback();
    return "saved";
  }
}
