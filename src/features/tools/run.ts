import { useCallback, useState } from 'react';
import { downloadBytes } from '../../lib/download';
import { toolErrorMessage } from './actions';
import type { ToolOutput } from './actions';

/**
 * Shared run-state for every toolbox panel: one action at a time, a typed
 * error slot, and the download plumbing for whatever the action returns.
 * Panels stay declarative — they only describe options and call `run`.
 */
export function useToolRun() {
  const [outputs, setOutputs] = useState<ToolOutput[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (action: () => Promise<ToolOutput[]>): Promise<void> => {
    setBusy(true);
    setError(null);
    setOutputs([]);
    try {
      setOutputs(await action());
    } catch (thrown) {
      setError(toolErrorMessage(thrown, 'Something went wrong.'));
    } finally {
      setBusy(false);
    }
  }, []);

  const reset = useCallback((): void => {
    setOutputs([]);
    setError(null);
  }, []);

  const save = useCallback((index: number): void => {
    const output = outputs[index];
    if (!output) return;
    downloadBytes(output.bytes, output.name, output.mimeType ?? 'application/pdf');
  }, [outputs]);

  return { outputs, error, busy, run, reset, save };
}
