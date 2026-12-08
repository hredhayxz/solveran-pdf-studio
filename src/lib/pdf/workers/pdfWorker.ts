import { compress, encrypt, unlock } from '../pdfSecurityService';
import {
  addPageNumbers,
  addWatermark,
  mergePdfs,
  splitByRanges,
  splitEveryN,
  splitOddEven,
} from '../pdfPageOpsService';
import type { EncryptOptions, PageNumberOptions, WatermarkOptions } from '../types';

/**
 * PDF Web Worker protocol + entry point.
 *
 * Heavy PDF work (merge/split/compress/encrypt/watermark) runs here so the
 * UI thread stays at 60fps. `handleWorkerRequest` is a pure function so the
 * whole protocol is unit-testable without a real Worker (jsdom/CI), and the
 * `pdfWorker.ts` entry below simply wires it to `postMessage`.
 *
 * Bytes cross the boundary as ArrayBuffer (structured-clone transferable);
 * ops return ArrayBuffers the main thread can transfer to zero-copy.
 */

export type PdfWorkerRequest =
  | { id: number; op: 'merge'; inputs: Array<{ bytes: ArrayBuffer; password?: string }> }
  | { id: number; op: 'split-by-ranges'; bytes: ArrayBuffer; groups: number[][]; baseName: string }
  | { id: number; op: 'split-every-n'; bytes: ArrayBuffer; every: number; baseName: string }
  | { id: number; op: 'split-odd-even'; bytes: ArrayBuffer; baseName: string }
  | { id: number; op: 'compress'; bytes: ArrayBuffer; level: 'low' | 'medium' | 'high' }
  | { id: number; op: 'unlock'; bytes: ArrayBuffer; password: string }
  | { id: number; op: 'encrypt'; bytes: ArrayBuffer; options: EncryptOptions }
  | { id: number; op: 'watermark'; bytes: ArrayBuffer; options: WatermarkOptions }
  | { id: number; op: 'page-numbers'; bytes: ArrayBuffer; options: PageNumberOptions };

export interface PdfWorkerSuccess<T = unknown> {
  id: number;
  ok: true;
  result: T;
}

export interface PdfWorkerFailure {
  id: number;
  ok: false;
  error: { name: string; message: string; code?: string };
}

export type PdfWorkerResponse<T = unknown> = PdfWorkerSuccess<T> | PdfWorkerFailure;

function toErrorPayload(error: unknown): PdfWorkerFailure['error'] {
  if (error instanceof Error) {
    const code = (error as Error & { code?: string }).code;
    return { name: error.name, message: error.message, ...(code ? { code } : {}) };
  }
  return { name: 'Error', message: String(error) };
}

/** Ops this worker actually handles (guards against untyped postMessages). */
const KNOWN_OPS: ReadonlySet<string> = new Set([
  'merge',
  'split-by-ranges',
  'split-every-n',
  'split-odd-even',
  'compress',
  'unlock',
  'encrypt',
  'watermark',
  'page-numbers',
]);

/** Pure dispatcher — no Worker globals touched. */
export async function handleWorkerRequest<T = unknown>(
  request: PdfWorkerRequest,
): Promise<PdfWorkerResponse<T>> {
  if (!KNOWN_OPS.has(request.op)) {
    return {
      id: (request as { id: number }).id ?? -1,
      ok: false,
      error: { name: 'Error', message: `Unknown worker op: "${request.op}"` },
    };
  }
  try {
    let result: unknown;
    switch (request.op) {
      case 'merge': {
        result = await mergePdfs(
          request.inputs.map((input) => ({
            bytes: new Uint8Array(input.bytes),
            ...(input.password !== undefined ? { password: input.password } : {}),
          })),
        );
        break;
      }
      case 'split-by-ranges':
        result = await splitByRanges(new Uint8Array(request.bytes), request.groups, request.baseName);
        break;
      case 'split-every-n':
        result = await splitEveryN(new Uint8Array(request.bytes), request.every, request.baseName);
        break;
      case 'split-odd-even':
        result = await splitOddEven(new Uint8Array(request.bytes), request.baseName);
        break;
      case 'compress':
        result = await compress(new Uint8Array(request.bytes), request.level);
        break;
      case 'unlock':
        result = { bytes: await unlock(new Uint8Array(request.bytes), request.password) };
        break;
      case 'encrypt':
        result = { bytes: await encrypt(new Uint8Array(request.bytes), request.options) };
        break;
      case 'watermark':
        result = { bytes: await addWatermark(new Uint8Array(request.bytes), request.options) };
        break;
      case 'page-numbers':
        result = { bytes: await addPageNumbers(new Uint8Array(request.bytes), request.options) };
        break;
    }
    return { id: request.id, ok: true, result: result as T };
  } catch (error) {
    return { id: request.id, ok: false, error: toErrorPayload(error) };
  }
}

/** Serializable error reconstructed on the main thread. */
export function reviveWorkerError(payload: PdfWorkerFailure['error']): Error {
  const error = new Error(payload.message);
  error.name = payload.name;
  if (payload.code !== undefined) {
    (error as Error & { code?: string }).code = payload.code;
  }
  return error;
}

/* ------------------------------------------------------------------ */
/* Worker entry — wiring only (imported by the bundler as a module     */
/* worker; heavy engines stay in the lazy chunks it imports).          */
/*                                                                     */
/* The `self.name` guard ensures this ONLY activates inside the worker  */
/* spawned by PdfWorkerClient (named 'solveran-pdf-worker') — never on  */
/* the main thread, where tests also import this module.               */
/* ------------------------------------------------------------------ */

type WorkerSelf = {
  name: string;
  onmessage: ((event: MessageEvent<PdfWorkerRequest>) => void) | null;
  postMessage: (message: PdfWorkerResponse) => void;
};

const workerScope =
  typeof self !== 'undefined' ? (self as unknown as WorkerSelf) : undefined;

if (workerScope && workerScope.name === 'solveran-pdf-worker') {
  workerScope.onmessage = async (event: MessageEvent<PdfWorkerRequest>) => {
    const response = await handleWorkerRequest(event.data);
    workerScope.postMessage(response);
  };
}
