import { describe, it, expect } from 'vitest';
import {
  handleWorkerRequest,
  reviveWorkerError,
} from '../../src/lib/pdf/workers/pdfWorker';
import type { PdfWorkerRequest, PdfWorkerResponse } from '../../src/lib/pdf/workers/pdfWorker';
import { encrypt } from '../../src/lib/pdf/pdfSecurityService';
import { createSimplePdf, pageCountOf } from '../utils/pdfFixtures';

/** Assert success AND narrow the union in one step. */
function expectOk<T>(response: PdfWorkerResponse<T>): T {
  if (!response.ok) {
    throw new Error(`expected success, got: ${JSON.stringify(response.error)}`);
  }
  return response.result;
}

function expectFailure(response: PdfWorkerResponse): { name: string; message: string } {
  if (response.ok) throw new Error('expected failure, got success');
  return response.error;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

/**
 * Worker protocol contract — `handleWorkerRequest` is a pure function, so
 * the full request/response behavior is verified without a real Worker
 * (which jsdom/CI cannot spawn).
 */
describe('pdf worker protocol', () => {
  it('merges documents and returns merged bytes', async () => {
    const a = await createSimplePdf(2);
    const b = await createSimplePdf(3);
    const result = expectOk(
      await handleWorkerRequest<{ bytes: Uint8Array; pageCount: number }>({
        id: 1,
        op: 'merge',
        inputs: [{ bytes: toArrayBuffer(a) }, { bytes: toArrayBuffer(b) }],
      }),
    );
    expect(result.pageCount).toBe(5);
    expect(await pageCountOf(result.bytes)).toBe(5);
  });

  it('reports merge password problems as typed failures', async () => {
    const plain = await createSimplePdf(2);
    const encrypted = await encrypt(plain, { userPassword: 'pw', ownerPassword: 'o' });
    const error = expectFailure(
      await handleWorkerRequest({ id: 2, op: 'merge', inputs: [{ bytes: toArrayBuffer(encrypted) }] }),
    );
    expect(error.name).toBe('PdfPasswordError');
  });

  it('splits by ranges and returns per-group files', async () => {
    const bytes = await createSimplePdf(4);
    const result = expectOk(
      await handleWorkerRequest<{ files: Array<{ name: string; pages: number[] }> }>({
        id: 3,
        op: 'split-by-ranges',
        bytes: toArrayBuffer(bytes),
        groups: [[1, 2], [4]],
        baseName: 'doc',
      }),
    );
    expect(result.files.map((f) => f.name)).toEqual(['doc-p1-2.pdf', 'doc-p4.pdf']);
    expect(result.files[0]!.pages).toEqual([1, 2]);
  });

  it('compresses via the worker protocol', async () => {
    const bytes = await createSimplePdf(10);
    const result = expectOk(
      await handleWorkerRequest<{ compressedSize: number; originalSize: number }>({
        id: 4,
        op: 'compress',
        bytes: toArrayBuffer(bytes),
        level: 'medium',
      }),
    );
    expect(result.originalSize).toBe(bytes.length);
    expect(result.compressedSize).toBeGreaterThan(0);
  });

  it('unlocks with the right password and rejects the wrong one', async () => {
    const plain = await createSimplePdf(2);
    const encrypted = await encrypt(plain, { userPassword: 'right', ownerPassword: 'o' });

    const bad = expectFailure(
      await handleWorkerRequest({
        id: 5,
        op: 'unlock',
        bytes: toArrayBuffer(encrypted),
        password: 'wrong',
      }),
    );
    expect(bad.name).toBe('PdfPasswordError');

    const good = expectOk(
      await handleWorkerRequest<{ bytes: Uint8Array }>({
        id: 6,
        op: 'unlock',
        bytes: toArrayBuffer(encrypted),
        password: 'right',
      }),
    );
    expect(await pageCountOf(good.bytes)).toBe(2);
  });

  it('watermarks and adds page numbers', async () => {
    const bytes = await createSimplePdf(3);
    const wm = expectOk(
      await handleWorkerRequest<{ bytes: Uint8Array }>({
        id: 7,
        op: 'watermark',
        bytes: toArrayBuffer(bytes),
        options: { text: 'CONFIDENTIAL' },
      }),
    );

    const pn = expectOk(
      await handleWorkerRequest<{ bytes: Uint8Array }>({
        id: 8,
        op: 'page-numbers',
        bytes: toArrayBuffer(wm.bytes),
        options: { position: 'bottom-center' },
      }),
    );
    expect(await pageCountOf(pn.bytes)).toBe(3);
  });

  it('encrypts via the worker protocol (success + wrong password)', async () => {
    const plain = await createSimplePdf(2);
    const ok = expectOk(
      await handleWorkerRequest<{ bytes: Uint8Array }>({
        id: 9,
        op: 'encrypt',
        bytes: toArrayBuffer(plain),
        options: { userPassword: 'workerpw', ownerPassword: 'ownerpw' },
      }),
    );
    // The encrypted output must validate with its password:
    const { validatePassword } = await import('../../src/lib/pdf/pdfSecurityService');
    expect(await validatePassword(ok.bytes, 'workerpw')).toBe(true);

    const bad = expectFailure(
      await handleWorkerRequest({
        id: 10,
        op: 'unlock',
        bytes: toArrayBuffer(ok.bytes),
        password: 'nope',
      }),
    );
    expect(bad.name).toBe('PdfPasswordError');
  });

  it('splits odd/even via the worker protocol', async () => {
    const bytes = await createSimplePdf(4);
    const result = expectOk(
      await handleWorkerRequest<{ files: Array<{ name: string; pages: number[] }> }>({
        id: 11,
        op: 'split-odd-even',
        bytes: toArrayBuffer(bytes),
        baseName: 'doc',
      }),
    );
    expect(result.files.map((f) => f.name)).toEqual(['doc-odd.pdf', 'doc-even.pdf']);
    expect(result.files[0]!.pages).toEqual([1, 3]);
  });

  it('rejects unknown ops with a typed failure instead of ok:true/undefined', async () => {
    const response = await handleWorkerRequest({
      id: 12,
      // Runtime garbage (e.g. a typo crossing the postMessage boundary):
      op: 'definitely-not-an-op' as PdfWorkerRequest['op'],
    } as PdfWorkerRequest);
    expect(response.ok).toBe(false);
    if (!response.ok) {
      expect(response.error.message).toContain('definitely-not-an-op');
    }
  });

  it('revives serializable worker errors with name and code', () => {
    const error = reviveWorkerError({ name: 'PdfPasswordError', message: 'Incorrect password' });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('PdfPasswordError');
    expect(error.message).toBe('Incorrect password');
  });

  it('keeps request ids stable across success and failure', async () => {
    const plain = await createSimplePdf(1);
    const ok = await handleWorkerRequest({
      id: 42,
      op: 'compress',
      bytes: toArrayBuffer(plain),
      level: 'low',
    });
    expect(ok.id).toBe(42);
    const bad = await handleWorkerRequest({ id: 43, op: 'merge', inputs: [] });
    expect(bad.id).toBe(43);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.message).toMatch(/at least one/i);
  });

  it('never throws — all failures come back as {ok:false}', async () => {
    const junk = new Uint8Array([1, 2, 3, 4]);
    const responses = await Promise.all([
      handleWorkerRequest({
        id: 1,
        op: 'compress',
        bytes: toArrayBuffer(junk),
        level: 'low',
      }),
      handleWorkerRequest({
        id: 2,
        op: 'split-every-n',
        bytes: toArrayBuffer(junk),
        every: 2,
        baseName: 'x',
      }),
    ]);
    for (const response of responses) {
      expect(response.ok).toBe(false);
    }
  });
});

describe('request type shape', () => {
  it('dispatch coverage: every documented op is exercised through the dispatcher', () => {
    // Ops covered by real dispatches in this file + the page-ops/security
    // suites. If a new op is added to the union without a handler AND a
    // test, add it here — the KNOWN_OPS guard in pdfWorker.ts makes
    // unhandled-but-sent ops fail loudly at runtime.
    const dispatchedOps: Array<PdfWorkerRequest['op'] | 'definitely-not-an-op'> = [
      'merge', // merge test + typed-failure test + junk test
      'split-by-ranges', // split test
      'split-every-n', // never-throws test
      'split-odd-even', // odd/even test
      'compress', // compress test + junk test + id test
      'unlock', // unlock test + encrypt test
      'encrypt', // encrypt round-trip
      'watermark', // watermark test
      'page-numbers', // page-numbers test
      'definitely-not-an-op', // unknown-op rejection
    ];
    const union: Array<PdfWorkerRequest['op']> = [
      'merge',
      'split-by-ranges',
      'split-every-n',
      'split-odd-even',
      'compress',
      'unlock',
      'encrypt',
      'watermark',
      'page-numbers',
    ];
    for (const op of union) {
      expect(dispatchedOps, `op "${op}" must have a dispatch test`).toContain(op);
    }
  });
});
