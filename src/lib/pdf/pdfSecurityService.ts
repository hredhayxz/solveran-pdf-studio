import { PDFDocument } from 'pdf-lib';
import { runQpdf } from './qpdfModule';
import type { CompressionLevel, CompressionResult, EncryptOptions } from './types';
import { PdfPasswordError, PdfParseError } from './types';

/**
 * PDF security + compression engine backed by qpdf (AES-256 capable),
 * executing entirely on-device inside a lazy WASM chunk.
 *
 * All operations are pure byte-in/byte-out — no DOM, no network — so they
 * run identically on the main thread, in the PDF Web Worker, and in tests.
 *
 * qpdf exit codes: 0 = success, 2 = error ("invalid password" and friends).
 * This build writes diagnostics straight to fd 2 (bypassing module print
 * handlers), so classification relies on exit codes plus a JS-side
 * encryption probe via pdf-lib instead of parsing stderr.
 */

const INPUT = '/solveran-in.pdf';
const OUTPUT = '/solveran-out.pdf';

/**
 * Inspect whether a document is encrypted.
 *
 * Two pure-JS signals, no WASM boot needed:
 * 1. pdf-lib refuses encrypted files it can detect (EncryptedPDFError).
 * 2. AES-256 files often trip pdf-lib's *parser* before its encryption
 *    check, so we also scan the document trailer / xref-stream dictionary
 *    for the `/Encrypt <n> <r>` reference (last 8 KB — the region the
 *    trailer always lives in).
 */
export async function isEncrypted(bytes: Uint8Array): Promise<boolean> {
  if (bytes.length === 0) throw new PdfParseError('The file is empty');
  try {
    await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
    return false;
  } catch (error) {
    if (error instanceof Error && /encrypt/i.test(`${error.name} ${error.message}`)) {
      return true;
    }
    if (hasEncryptReference(bytes)) return true;
    throw new PdfParseError('Not a valid PDF file');
  }
}

function hasEncryptReference(bytes: Uint8Array): boolean {
  const tailStart = Math.max(0, bytes.length - 8 * 1024);
  let latin = '';
  const CHUNK = 8192;
  for (let i = tailStart; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    latin += String.fromCharCode(...slice);
  }
  return /\/Encrypt\s+\d+\s+\d+\s+R/.test(latin);
}

/**
 * Check whether `password` opens `bytes`. Returns false for unencrypted
 * documents (no password needed) and for wrong passwords.
 */
export async function validatePassword(bytes: Uint8Array, password: string): Promise<boolean> {
  if (!(await isEncrypted(bytes))) return false;
  const result = await runQpdf(['--show-encryption', `--password=${password}`, INPUT], {
    [INPUT]: bytes,
  });
  return result.exit === 0;
}

/**
 * Remove password protection permanently. The decrypted output loads
 * without any password afterwards.
 */
export async function unlock(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  // Classify wrong passwords before decrypting: this qpdf build's error text
  // is unreachable, but the --show-encryption exit code is authoritative.
  if (await isEncrypted(bytes)) {
    const valid = await validatePassword(bytes, password);
    if (!valid) throw new PdfPasswordError();
  }
  const result = await runQpdf(['--decrypt', `--password=${password}`, INPUT, OUTPUT], {
    [INPUT]: bytes,
  });
  if (result.exit !== 0) {
    throw new PdfParseError('Unable to decrypt this PDF');
  }
  return result.readFile(OUTPUT);
}

/** Encrypt with AES-256, an open password, and optional owner permissions. */
export async function encrypt(bytes: Uint8Array, options: EncryptOptions): Promise<Uint8Array> {
  // qpdf supports owner-only encryption (empty user password = viewable
  // without a password, restrictions enforced by the owner password); what
  // is NOT allowed is no password at all.
  if (options.userPassword.length === 0 && (options.ownerPassword ?? '').length === 0) {
    throw new Error('Set an open (user) password, an owner password, or both.');
  }
  const permissions = options.permissions ?? {};
  const args = [
    '--encrypt',
    options.userPassword,
    options.ownerPassword || options.userPassword,
    '256',
    '--print=' + (permissions.printing === false ? 'none' : 'full'),
    '--extract=' + (permissions.copying === false ? 'n' : 'y'),
    '--modify=' + (permissions.modifying === false ? 'none' : 'all'),
    '--',
    INPUT,
    OUTPUT,
  ];
  const result = await runQpdf(args, { [INPUT]: bytes });
  if (result.exit !== 0) {
    throw new PdfParseError('Unable to encrypt this PDF');
  }
  return result.readFile(OUTPUT);
}

/**
 * Compress with a preset, streaming the work through qpdf's object-stream
 * and stream-compression passes.
 *
 *  - low:    recompress Flate streams (safe for any viewer)
 *  - medium: + generate object streams (smaller cross-references)
 *  - high:   + drop unreferenced objects, max flate level, coalesce contents
 */
export async function compress(bytes: Uint8Array, level: CompressionLevel): Promise<CompressionResult> {
  const base = ['--compress-streams=y', '--recompress-flate'];
  if (level === 'medium' || level === 'high') {
    base.push('--object-streams=generate');
  }
  if (level === 'high') {
    base.push('--remove-unreferenced-resources=yes', '--compression-level=9', '--coalesce-contents');
  }
  const result = await runQpdf([...base, INPUT, OUTPUT], { [INPUT]: bytes });
  if (result.exit !== 0) {
    throw new PdfParseError('Unable to compress this PDF');
  }
  const compressed = result.readFile(OUTPUT);
  const originalSize = bytes.length;
  const compressedSize = compressed.length;
  const savingsPercent =
    originalSize === 0
      ? 0
      : Math.max(0, Math.round(((originalSize - compressedSize) / originalSize) * 100));
  return { bytes: compressed, originalSize, compressedSize, savingsPercent };
}
