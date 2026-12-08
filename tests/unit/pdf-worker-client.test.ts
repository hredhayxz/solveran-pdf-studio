import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PdfWorkerClient } from '../../src/lib/pdf/workers/pdfWorkerClient';
import type { PdfWorkerRequest, PdfWorkerResponse } from '../../src/lib/pdf/workers/pdfWorker';

/**
 * Client mechanics (id mapping, error revival, dead-worker replacement,
 * termination) verified with an injected fake worker and a MOCKED protocol
 * handler — the real handler boots the qpdf WASM in-process, which
 * installs global node handlers unsuitable for the vitest pool. Engine
 * behavior through the protocol is covered by pdf-worker-protocol.test.ts.
 */

vi.mock('../../src/lib/pdf/workers/pdfWorker', () => {
  let handlerImpl: (request: PdfWorkerRequest) => Promise<PdfWorkerResponse> = async (req) => ({
    id: req.id,
    ok: true,
    result: { echoed: req.op },
  });
  return {
    handleWorkerRequest: (request: PdfWorkerRequest) => handlerImpl(request),
    __setHandler: (impl: (request: PdfWorkerRequest) => Promise<PdfWorkerResponse>) => {
      handlerImpl = impl;
    },
    reviveWorkerError: (payload: { name: string; message: string; code?: string }) => {
      const error = new Error(payload.message);
      error.name = payload.name;
      return error;
    },
  };
});

import { handleWorkerRequest } from '../../src/lib/pdf/workers/pdfWorker';

const handlerModule = (await import('../../src/lib/pdf/workers/pdfWorker')) as unknown as {
  handleWorkerRequest: (request: PdfWorkerRequest) => Promise<PdfWorkerResponse>;
  __setHandler: (impl: (request: PdfWorkerRequest) => Promise<PdfWorkerResponse>) => void;
};

interface FakeWorker {
  onmessage: ((event: { data: PdfWorkerResponse }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  postMessage(message: PdfWorkerRequest): void;
  terminate(): void;
  terminated: boolean;
  delivered: PdfWorkerRequest[];
}

function createFakeWorker(kind: 'working' | 'broken'): FakeWorker & Worker {
  const worker: FakeWorker = {
    onmessage: null,
    onerror: null,
    delivered: [],
    terminated: false,
    postMessage(message: PdfWorkerRequest) {
      worker.delivered.push(message);
      if (kind === 'broken') {
        queueMicrotask(() => worker.onerror?.({ message: 'simulated worker crash' }));
        return;
      }
      void handleWorkerRequest(message).then((response) => {
        queueMicrotask(() => worker.onmessage?.({ data: response }));
      });
    },
    terminate() {
      worker.terminated = true;
    },
  };
  return worker as FakeWorker & Worker;
}

describe('PdfWorkerClient (injected fake worker)', () => {
  beforeEach(() => {
    handlerModule.__setHandler(async (req) => ({
      id: req.id,
      ok: true,
      result: { echoed: req.op, id: req.id },
    }));
  });

  it('maps ids correctly across interleaved requests', async () => {
    const client = new PdfWorkerClient(() => createFakeWorker('working') as unknown as Worker);
    const [a, b] = await Promise.all([
      client.run<{ echoed: string }>({ op: 'compress', bytes: new ArrayBuffer(8), level: 'low' }),
      client.run<{ echoed: string }>({ op: 'merge', inputs: [] }),
    ]);
    expect(a.echoed).toBe('compress');
    expect(b.echoed).toBe('merge');
    client.terminate();
  });

  it('revives serialized worker errors with name and code', async () => {
    handlerModule.__setHandler(async (req) => ({
      id: req.id,
      ok: false,
      error: { name: 'PdfPasswordError', message: 'Incorrect password', code: 'PDF_PASSWORD_ERROR' },
    }));
    const client = new PdfWorkerClient(() => createFakeWorker('working') as unknown as Worker);
    const error = await client
      .run({ op: 'unlock', bytes: new ArrayBuffer(8), password: 'x' })
      .then(
        () => {
          throw new Error('should have rejected');
        },
        (e: Error) => e,
      );
    expect(error.name).toBe('PdfPasswordError');
    expect(error.message).toBe('Incorrect password');
    expect((error as Error & { code?: string }).code).toBe('PDF_PASSWORD_ERROR');
    client.terminate();
  });

  it('replaces a dead worker so subsequent calls succeed', async () => {
    let spawns = 0;
    const client = new PdfWorkerClient(() => {
      spawns += 1;
      return createFakeWorker(spawns === 1 ? 'broken' : 'working') as unknown as Worker;
    });

    // First call: the broken worker crashes at the worker level.
    await expect(
      client.run({ op: 'compress', bytes: new ArrayBuffer(8), level: 'low' }),
    ).rejects.toThrow('simulated worker crash');

    // Second call must spawn a FRESH worker and succeed.
    const result = await client.run<{ echoed: string }>({
      op: 'compress',
      bytes: new ArrayBuffer(8),
      level: 'low',
    });
    expect(result.echoed).toBe('compress');
    expect(spawns).toBe(2);
    client.terminate();
  });

  it('terminate() rejects in-flight work and kills the underlying worker', async () => {
    // Handler that never responds until terminated:
    handlerModule.__setHandler(
      () => new Promise<PdfWorkerResponse>(() => undefined),
    );
    const fake = createFakeWorker('working');
    const client = new PdfWorkerClient(() => fake as unknown as Worker);

    const inFlight = client.run({ op: 'compress', bytes: new ArrayBuffer(8), level: 'high' });
    client.terminate();
    await expect(inFlight).rejects.toThrow('terminated');
    expect(fake.terminated).toBe(true);
    expect(client.isBusy()).toBe(false);
  });

  it('spawns the worker lazily on first use and cleans up pending on sync post failure', async () => {
    let spawns = 0;
    const fake = createFakeWorker('working');
    // Distinct object — mutating `fake` itself would poison spawn #2.
    const throwingFake: FakeWorker & Worker = {
      ...fake,
      postMessage() {
        throw new Error('post refused');
      },
    } as FakeWorker & Worker;
    const client = new PdfWorkerClient(() => {
      spawns += 1;
      return (spawns === 1 ? throwingFake : fake) as unknown as Worker;
    });

    await expect(
      client.run({ op: 'compress', bytes: new ArrayBuffer(8), level: 'low' }),
    ).rejects.toThrow('post refused');
    expect(client.isBusy()).toBe(false); // no pending leak

    // Next call gets a fresh worker and works.
    const result = await client.run<{ echoed: string }>({
      op: 'compress',
      bytes: new ArrayBuffer(8),
      level: 'low',
    });
    expect(result.echoed).toBe('compress');
    expect(spawns).toBe(2);
    client.terminate();
  });
});
