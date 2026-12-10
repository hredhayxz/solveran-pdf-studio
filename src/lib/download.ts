/**
 * Browser download helper — the single place that turns bytes into a saved
 * file. The editor, the converters and the toolbox all funnel through here so
 * object-URL lifetime and MIME handling live in one implementation.
 *
 * Nothing here touches the network: the blob URL is same-document and is
 * revoked on a timer, so a file never outlives the tab that produced it.
 */

/** Trigger a download of `bytes` as `filename`. */
export function downloadBytes(
  bytes: Uint8Array,
  filename: string,
  mimeType = 'application/pdf',
): void {
  const blob = new Blob(
    [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
    { type: mimeType },
  );
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Download plain text (OCR output, extracted notes). */
export function downloadText(text: string, filename: string): void {
  const name = filename.endsWith('.txt') ? filename : `${filename}.txt`;
  downloadBytes(new TextEncoder().encode(text), name, 'text/plain;charset=utf-8');
}

/** Download a ZIP archive produced by `zipFiles` or `exportPagesAsImages`. */
export function downloadZip(bytes: Uint8Array, filename: string): void {
  const name = filename.endsWith('.zip') ? filename : `${filename}.zip`;
  downloadBytes(bytes, name, 'application/zip');
}
