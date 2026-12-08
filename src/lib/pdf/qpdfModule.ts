/**
 * Loader/wrapper around @jspawn/qpdf-wasm (the qpdf CLI compiled to WASM).
 *
 * Environment strategy (verified empirically against the shipped build):
 * - The module factory supports `noInitialRun` and an `instantiateWasm`
 *   hook — we inject the WASM binary ourselves so it never fetches a
 *   filesystem path (Node) or a wrong URL (bundler).
 * - Node / Vitest: read the .wasm from node_modules on disk.
 * - Browser: Vite emits the .wasm as an asset via the `?url` import inside
 *   the lazy `pdf-crypto` chunk, fetched at first use.
 *
 * qpdf ops run on a fresh module instance per call for FS isolation; the
 * ~200 ms boot cost is negligible inside a worker next to the actual PDF
 * work, and per-run isolation keeps stdout/stderr capture clean.
 */

export interface QpdfModule {
  FS: {
    writeFile(path: string, data: Uint8Array): void;
    readFile(path: string): Uint8Array;
    readFile(path: string, opts: { encoding: 'utf8' }): string;
    unlink(path: string): void;
  };
  callMain(args: string[]): number;
}

export interface QpdfRunResult {
  exit: number;
  stdout: string[];
  stderr: string[];
  readFile(path: string): Uint8Array;
}

let cachedWasmBinary: ArrayBuffer | null = null;

function isNode(): boolean {
  return (
    typeof process !== 'undefined' &&
    typeof process.versions !== 'undefined' &&
    !!process.versions.node
  );
}

async function loadWasmBinary(): Promise<ArrayBuffer> {
  if (cachedWasmBinary) return cachedWasmBinary;
  if (isNode()) {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const wasmPath = resolve(
      process.cwd(),
      'node_modules/@jspawn/qpdf-wasm/qpdf.wasm',
    );
    const buffer = readFileSync(wasmPath);
    const arrayBuffer = buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    ) as ArrayBuffer;
    cachedWasmBinary = arrayBuffer;
    return arrayBuffer;
  }
  const mod = await import('@jspawn/qpdf-wasm/qpdf.wasm?url');
  const response = await fetch(mod.default);
  const buffer = await response.arrayBuffer();
  cachedWasmBinary = buffer;
  return buffer;
}

async function importQpdfInit(): Promise<(opts: Record<string, unknown>) => Promise<QpdfModule>> {
  const mod = await import('@jspawn/qpdf-wasm/qpdf.mjs');
  return mod.default as (opts: Record<string, unknown>) => Promise<QpdfModule>;
}

export async function bootQpdf(): Promise<QpdfModule> {
  const init = await importQpdfInit();
  const wasmBinary = await loadWasmBinary();
  const stdout: string[] = [];
  const stderr: string[] = [];
  const module = (await init({
    noInitialRun: true,
    print: (line: string) => stdout.push(line),
    printErr: (line: string) => stderr.push(line),
    instantiateWasm: (
      imports: Record<string, unknown>,
      success: (instance: WebAssembly.Instance) => void,
    ) =>
      WebAssembly.instantiate(wasmBinary, imports as WebAssembly.Imports).then((result) => {
        success(result.instance);
      }),
  })) as QpdfModule;
  // Stash the captured streams on the instance for runQpdf to collect.
  (module as QpdfModule & { __streams?: { stdout: string[]; stderr: string[] } }).__streams = {
    stdout,
    stderr,
  };
  return module;
}

/**
 * Run one qpdf CLI invocation on a fresh module instance.
 * `inputFiles` are written to MEMFS before execution; exit code, captured
 * stdout/stderr, and a typed file reader are returned.
 */
export async function runQpdf(
  args: string[],
  inputFiles: Record<string, Uint8Array> = {},
): Promise<QpdfRunResult> {
  const module = await bootQpdf();
  const streams =
    (module as QpdfModule & { __streams?: { stdout: string[]; stderr: string[] } }).__streams ?? {
      stdout: [],
      stderr: [],
    };
  for (const [path, bytes] of Object.entries(inputFiles)) {
    module.FS.writeFile(path, bytes);
  }
  let exit: number;
  try {
    exit = module.callMain(args);
  } catch {
    // Old emscripten glue may throw ExitStatus; treat as generic failure.
    exit = -1;
  }
  return {
    exit,
    stdout: streams.stdout,
    stderr: streams.stderr,
    readFile: (path: string) => module.FS.readFile(path),
  };
}
