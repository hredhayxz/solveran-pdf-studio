import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { InstallAppButton } from '../../src/components/InstallAppButton';
import { resetTheme } from '../../src/lib/theme';
import { setSystemPrefersDark } from '../setup';

const INSTALLED_FLAG_KEY = 'solveran-pwa-installed';

function fireBeforeInstallPrompt(outcome: 'accepted' | 'dismissed') {
  const prompt = vi.fn().mockResolvedValue(undefined);
  const userChoice = Promise.resolve({ outcome });
  // cancelable: the hook calls preventDefault() to suppress the infobar.
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt,
    userChoice,
  });
  window.dispatchEvent(event);
  return { prompt, event };
}

describe('InstallAppButton', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setSystemPrefersDark(false);
    resetTheme();
  });

  it('renders a quiet disabled state plus an empty pre-mounted live region', () => {
    render(<InstallAppButton />);
    const button = screen.getByRole('button', { name: /install app/i });
    expect(button).toBeDisabled();
    expect(button.getAttribute('aria-disabled')).toBe('true');
    // The live region exists from mount so later announcements are reliable.
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('suppresses the native mini-infobar via preventDefault', () => {
    render(<InstallAppButton />);
    const { event } = fireBeforeInstallPrompt('accepted');
    expect(event.defaultPrevented).toBe(true);
  });

  it('enables once the browser fires beforeinstallprompt', async () => {
    render(<InstallAppButton />);
    fireBeforeInstallPrompt('accepted');
    await waitFor(() => expect(screen.getByRole('button', { name: /install app/i })).toBeEnabled());
  });

  it('invokes the platform dialog, announces success, and moves focus to the status region', async () => {
    render(<InstallAppButton />);
    const { prompt } = fireBeforeInstallPrompt('accepted');
    const button = await screen.findByRole('button', { name: /install app/i });
    await waitFor(() => expect(button).toBeEnabled());

    fireEvent.click(button);
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    const status = screen.getByRole('status');
    await waitFor(() => expect(status).toHaveTextContent('Installed'));
    expect(screen.queryByRole('button', { name: /install app/i })).not.toBeInTheDocument();
    await waitFor(() => expect(status).toHaveFocus());
    expect(window.localStorage.getItem(INSTALLED_FLAG_KEY)).toBe('1');
  });

  it('returns to the quiet disabled state after a dismissed dialog (event consumed)', async () => {
    render(<InstallAppButton />);
    fireBeforeInstallPrompt('dismissed');
    const button = await screen.findByRole('button', { name: /install app/i });
    await waitFor(() => expect(button).toBeEnabled());

    fireEvent.click(button);
    // prompt() is single-shot per event: after any attempt the browser must
    // fire a fresh event, so the button falls back to its quiet state.
    await waitFor(() => expect(button).toBeDisabled());
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('survives a rejecting platform dialog without an unhandled rejection', async () => {
    render(<InstallAppButton />);
    const prompt = vi.fn().mockRejectedValue(new DOMException('consumed', 'InvalidStateError'));
    window.dispatchEvent(
      Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt,
        userChoice: Promise.resolve({ outcome: 'accepted' as const }),
      }),
    );
    const button = await screen.findByRole('button', { name: /install app/i });
    await waitFor(() => expect(button).toBeEnabled());

    fireEvent.click(button);
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    // Graceful degradation: quiet state, no crash, live region still empty.
    await waitFor(() => expect(button).toBeDisabled());
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('recognizes a previously-installed app from the persisted flag without stealing focus', () => {
    window.localStorage.setItem(INSTALLED_FLAG_KEY, '1');
    render(<InstallAppButton />);
    expect(screen.getByRole('status')).toHaveTextContent('Installed');
    expect(screen.queryByRole('button', { name: /install app/i })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).not.toHaveFocus();
  });

  it('treats an appinstalled event as installed and persists the flag', async () => {
    render(<InstallAppButton />);
    window.dispatchEvent(new Event('appinstalled'));
    expect(await screen.findByRole('status')).toHaveTextContent('Installed');
    expect(window.localStorage.getItem(INSTALLED_FLAG_KEY)).toBe('1');
  });
});
