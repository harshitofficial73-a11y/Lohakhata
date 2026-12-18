/**
 * Shrinks a camera photo in the browser before it is sent with an entry.
 * Phone photos are often 3 to 10 MB, and a hosted server rejects request bodies much larger than
 * about 4 MB, which made the save fail and the page jump back to the dashboard. A 1600 px JPEG is
 * still clear enough to read an invoice or a weighbridge slip.
 */
const MAX_SIDE = 1600;
const QUALITY = 0.82;

export async function shrinkPhoto(file: File): Promise<File> {
  // Do not rely on file.type: Android camera photos often arrive with an empty type. The browser
  // decides whether it can decode the file; if it cannot, the file is sent unchanged.
  if (file.size === 0) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob || blob.size >= file.size) return file;
    const name = (file.name || "photo").replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    // If the browser cannot decode the image (for example some HEIC files), send it unchanged.
    return file;
  }
}
