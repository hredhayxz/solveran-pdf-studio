import type {
  PdfWorkerRequest,
  PdfWorkerResponse,
} from './pdfWorker';
import type { CompressionLevel, CompressionResult, EncryptOptions, MergeResult, PageNumberOptions, SplitResult, WatermarkOptions } from '../types';

/**
 * Main-thread client for the PDF worker: lazy-spawns the module worker on
 * first use, maps request ids to promises, and transfers ArrayBuffers
 * zero-copy. All heavy ops go through here so the UI never blocks.
 */

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/** Omit that distributes over unions (Omit alone collapses union keys). */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

function collectTransfers(request: PdfWorkerRequest): ArrayBuffer[] {
  const transfers: ArrayBuffer[] = [];
  const add = (bytes: ArrayBuffer | undefined): void => {
    if (bytes) transfers.push(bytes);
  };
  switch (request.op) {
    case 'merge':
      for (const input of request.inputs) add(input.bytes);
      break;
    case 'split-by-ranges':
    case 'split-every-n':
    case 'split-odd-even':
    case 'compress':
    case 'unlock':
    case 'encrypt':
    case 'watermark':
    case 'page-numbers':
      add(request.bytes);
      break;
  }
  return transfers;
}

export class PdfWorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private workerFactory: () => Worker;

  constructor(workerFactory?: () => Worker) {
    this.workerFactory =
      workerFactory ??
      (() =>
        new Worker(new URL('./pdfWorker.ts', import.meta.url), {
          type: 'module',
          name: 'solveran-pdf-worker',
        }));
  }

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = this.workerFactory();
      this.worker.onmessage = (event: MessageEvent<PdfWorkerResponse>) => {
        const response = event.data;
        const pending = this.pending.get(response.id);
        if (!pending) return;
        this.pending.delete(response.id);
        if (response.ok) pending.resolve(response.result);
        else {
          const error = new Error(response.error.message);
          error.name = response.error.name;
          if (response.error.code !== undefined) {
            (error as Error & { code?: string }).code = response.error.code;
          }
          pending.reject(error);
        }
      };
      this.worker.onerror = (event) => {
        // Worker-level failure (script load error etc.): fail everything and
        // DROP the dead worker so the next run() spawns a fresh one —
        // otherwise every later call posts into a corpse and hangs forever.
        const error = new Error(event.message || 'PDF worker failed');
        for (const pending of this.pending.values()) pending.reject(error);
        this.pending.clear();
        this.worker = null;
      };
    }
    return this.worker;
  }

  /** Injected-spawn testing hook. */
  setWorkerFactory(factory: () => Worker): void {
    this.workerFactory = factory;
  }

  run<T>(request: DistributiveOmit<PdfWorkerRequest, 'id'>): Promise<T> {
    const worker = this.ensureWorker();
    const id = this.nextId++;
    const withId = { ...request, id } as PdfWorkerRequest;
    const transfers = collectTransfers(withId);
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      try {
        worker.postMessage(withId, transfers);
      } catch (error) {
        // Synchronous spawn/post failure: drop the pending entry (no leak)
        // and the dead worker so the next call starts fresh.
        this.pending.delete(id);
        this.worker = null;
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  isBusy(): boolean {
    return this.pending.size > 0;
  }

  terminate(): void {
    this.worker?.terminate();
    this.worker = null;
    const error = new Error('PDF worker terminated');
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }

  /* Typed convenience wrappers ------------------------------------ */

  mergePdfs(inputs: Array<{ bytes: Uint8Array; password?: string }>): Promise<MergeResult> {
    return this.run<MergeResult>({
      op: 'merge',
      inputs: inputs.map((input) => ({
        bytes: input.bytes.buffer.slice(
          input.bytes.byteOffset,
          input.bytes.byteOffset + input.bytes.byteLength,
        ) as ArrayBuffer,
        ...(input.password !== undefined ? { password: input.password } : {}),
      })),
    });
  }

  splitByRanges(bytes: Uint8Array, groups: number[][], baseName: string): Promise<SplitResult> {
    return this.run<SplitResult>({ op: 'split-by-ranges', bytes: toArrayBuffer(bytes), groups, baseName });
  }

  splitEveryN(bytes: Uint8Array, every: number, baseName: string): Promise<SplitResult> {
    return this.run<SplitResult>({ op: 'split-every-n', bytes: toArrayBuffer(bytes), every, baseName });
  }

  splitOddEven(bytes: Uint8Array, baseName: string): Promise<SplitResult> {
    return this.run<SplitResult>({ op: 'split-odd-even', bytes: toArrayBuffer(bytes), baseName });
  }

  compress(bytes: Uint8Array, level: CompressionLevel): Promise<CompressionResult> {
    return this.run<CompressionResult>({ op: 'compress', bytes: toArrayBuffer(bytes), level });
  }

  unlock(bytes: Uint8Array, password: string): Promise<{ bytes: Uint8Array }> {
    return this.run<{ bytes: Uint8Array }>({ op: 'unlock', bytes: toArrayBuffer(bytes), password });
  }

  encrypt(bytes: Uint8Array, options: EncryptOptions): Promise<{ bytes: Uint8Array }> {
    return this.run<{ bytes: Uint8Array }>({ op: 'encrypt', bytes: toArrayBuffer(bytes), options });
  }

  addWatermark(bytes: Uint8Array, options: WatermarkOptions): Promise<{ bytes: Uint8Array }> {
    return this.run<{ bytes: Uint8Array }>({ op: 'watermark', bytes: toArrayBuffer(bytes), options });
  }

  addPageNumbers(bytes: Uint8Array, options: PageNumberOptions): Promise<{ bytes: Uint8Array }> {
    return this.run<{ bytes: Uint8Array }>({ op: 'page-numbers', bytes: toArrayBuffer(bytes), options });
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

let singleton: PdfWorkerClient | null = null;

export function getPdfWorkerClient(): PdfWorkerClient {
  if (!singleton) singleton = new PdfWorkerClient();
  return singleton;
}
