import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { PrivacySection } from '../../src/components/landing/PrivacySection';

/**
 * Contract tests for the privacy section's trust story: the exact heading
 * copy, the accessible diagram semantics, the struck-through cloud node,
 * the proof bullets, and the real (jsdom-disabled) install affordance.
 * Animation is enhancement only, so nothing here asserts m.* attributes.
 */

describe('PrivacySection', () => {
  let consoleErrorSpy: MockInstance;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('renders section#privacy with the eyebrow chip and exactly one h2 carrying the exact copy', () => {
    const { container } = render(<PrivacySection />);
    expect(container.querySelector('section#privacy')).not.toBeNull();
    expect(screen.getByText('Privacy by architecture')).toBeInTheDocument();
    const h2s = screen.getAllByRole('heading', { level: 2 });
    expect(h2s).toHaveLength(1);
    expect(h2s[0]).toHaveTextContent('Your files never leave your device');
  });

  it('states the sub copy verbatim: a static app with no backend to trust', () => {
    render(<PrivacySection />);
    expect(
      screen.getByText(
        'Solveran PDF Studio is a static app that ships a PDF engine to your browser — there is no backend to trust and nothing to intercept.',
      ),
    ).toBeInTheDocument();
  });

  it('exposes the architecture diagram as a labelled role=img figure with arrow connectors', () => {
    render(<PrivacySection />);
    const diagram = screen.getByRole('img', {
      name: 'Diagram: your device and browser process the PDF; the cloud is not involved',
    });
    expect(diagram).toBeInTheDocument();
    // Two decorative arrow connectors between the three nodes (hidden on mobile).
    const arrows = within(diagram).getAllByText('→');
    expect(arrows).toHaveLength(2);
    for (const arrow of arrows) {
      expect(arrow).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('renders the three diagram node headings and strikes through the cloud node', () => {
    render(<PrivacySection />);
    const device = screen.getByRole('heading', { level: 3, name: 'Your device' });
    const browser = screen.getByRole('heading', { level: 3, name: 'Your browser' });
    const cloud = screen.getByRole('heading', { level: 3, name: 'The cloud' });
    expect(device).toBeInTheDocument();
    expect(browser).toBeInTheDocument();
    expect(cloud).toBeInTheDocument();
    // The cloud never activates — the strike-through is part of the claim.
    expect(cloud.classList.contains('line-through')).toBe(true);
    expect(cloud.classList.contains('decoration-2')).toBe(true);
    expect(device.classList.contains('line-through')).toBe(false);
    expect(browser.classList.contains('line-through')).toBe(false);
  });

  it('presents the three proof bullets with their exact copy', () => {
    render(<PrivacySection />);
    expect(
      screen.getByText('Zero server — the whole app is static files on a CDN'),
    ).toBeInTheDocument();
    expect(screen.getByText('Zero analytics, cookies or tracking')).toBeInTheDocument();
    expect(
      screen.getByText('Zero network use once installed — full offline PWA'),
    ).toBeInTheDocument();
  });

  it('renders the install row with its heading and the real install affordance (disabled in jsdom)', () => {
    render(<PrivacySection />);
    expect(screen.getByRole('heading', { level: 3, name: 'Install the offline app' })).toBeInTheDocument();
    expect(
      screen.getByText('One click from your browser — then every tool works in Airplane Mode.'),
    ).toBeInTheDocument();
    // InstallAppButton manages the beforeinstallprompt lifecycle itself; with no
    // prompt event in jsdom it renders its quiet disabled state — expected.
    const installButton = screen.getByRole('button', { name: /install app/i });
    expect(installButton).toBeDisabled();
    expect(installButton.getAttribute('aria-disabled')).toBe('true');
  });

  it('shows the browser-menu install fallback tip as a footnote', () => {
    render(<PrivacySection />);
    expect(screen.getByText(/browser-menu/)).toBeInTheDocument();
    expect(screen.getByText(/'Install app' \/ 'Add to Home Screen' works too\./)).toBeInTheDocument();
  });

  it('renders the whole section without logging any React errors', () => {
    render(<PrivacySection />);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });
});
