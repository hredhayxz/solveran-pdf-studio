import { useState } from 'react';
import { ToolAlert, ToolButton, ToolInput, ToolResults, ToolToggle, FilePicker } from './ui';
import { useToolRun } from './run';
import { runProtect, runUnlock } from './actions';
import type { PickedFile } from './ui';

/**
 * Security tools: remove a password (Unlock) and add AES-256 encryption with
 * owner permissions (Protect). Both run through the qpdf WASM engine on this
 * device — the password is never sent anywhere.
 */

const PDF_ACCEPT = 'application/pdf,.pdf';

export function UnlockPanel() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [password, setPassword] = useState('');
  const { outputs, error, busy, run, reset, save } = useToolRun();
  const file = files[0];

  const handleFiles = (next: PickedFile[]): void => {
    setFiles(next);
    reset();
  };

  return (
    <form
      className="flex flex-col gap-5"
      aria-label="Unlock PDF"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file) return;
        void run(() => runUnlock(file, password));
      }}
    >
      <FilePicker
        files={files}
        onFiles={handleFiles}
        accept={PDF_ACCEPT}
        label="Choose the locked PDF"
      />
      <ToolInput
        label="Open password"
        type="password"
        value={password}
        onChange={setPassword}
        placeholder="The password that opens this file"
        hint="Used once, in memory, to decrypt — never stored or transmitted."
        data-testid="unlock-password"
      />
      {error && <ToolAlert>{error}</ToolAlert>}
      <ToolResults outputs={outputs} onDownload={save} />
      <ToolButton type="submit" disabled={!file || busy} data-testid="unlock-run">
        {busy ? 'Unlocking…' : 'Unlock PDF'}
      </ToolButton>
    </form>
  );
}

export function ProtectPanel() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [userPassword, setUserPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [printing, setPrinting] = useState(true);
  const [copying, setCopying] = useState(true);
  const [modifying, setModifying] = useState(true);
  const { outputs, error, busy, run, reset, save } = useToolRun();
  const file = files[0];
  const hasPassword = userPassword.length > 0 || ownerPassword.length > 0;

  const handleFiles = (next: PickedFile[]): void => {
    setFiles(next);
    reset();
  };

  return (
    <form
      className="flex flex-col gap-5"
      aria-label="Protect PDF"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file) return;
        void run(() =>
          runProtect(file, {
            userPassword,
            ...(ownerPassword ? { ownerPassword } : {}),
            printing,
            copying,
            modifying,
          }),
        );
      }}
    >
      <FilePicker files={files} onFiles={handleFiles} accept={PDF_ACCEPT} label="Choose a PDF to protect" />
      <ToolInput
        label="Open password"
        type="password"
        value={userPassword}
        onChange={setUserPassword}
        placeholder="Required to open the document"
        data-testid="protect-user-password"
      />
      <ToolInput
        label="Owner password (optional)"
        type="password"
        value={ownerPassword}
        onChange={setOwnerPassword}
        placeholder="Defaults to the open password"
        hint="The owner password unlocks the permissions below."
      />
      <fieldset className="flex flex-col gap-3 rounded-lg border border-outline-variant p-4">
        <legend className="px-1 text-xs font-medium uppercase tracking-wide text-on-surface-variant">
          Allowed for readers
        </legend>
        <ToolToggle label="Printing" checked={printing} onChange={setPrinting} />
        <ToolToggle label="Copying text and images" checked={copying} onChange={setCopying} />
        <ToolToggle label="Modifying the document" checked={modifying} onChange={setModifying} />
      </fieldset>
      {error && <ToolAlert>{error}</ToolAlert>}
      <ToolResults outputs={outputs} onDownload={save} />
      <ToolButton type="submit" disabled={!file || !hasPassword || busy} data-testid="protect-run">
        {busy ? 'Encrypting…' : 'Protect PDF (AES-256)'}
      </ToolButton>
    </form>
  );
}
