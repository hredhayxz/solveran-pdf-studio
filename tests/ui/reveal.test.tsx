import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AppLazyMotion, Reveal } from '../../src/components/motion/Reveal';

/**
 * The never-gate contract: Reveal must render its children FULLY VISIBLE
 * (no inline opacity/transform hiding) while the animation feature chunk is
 * loading or unavailable. A regression here blanks the dropzone CTA and
 * every landing section whenever the lazy chunk stalls or 404s.
 */
describe('Reveal', () => {
  it('renders children immediately with no gating inline styles', () => {
    render(
      <AppLazyMotion>
        <Reveal>
          <p data-testid="content">always visible</p>
        </Reveal>
      </AppLazyMotion>,
    );
    const content = screen.getByTestId('content');
    expect(content).toBeInTheDocument();

    const wrapper = content.parentElement as HTMLElement;
    expect(wrapper.getAttribute('data-reveal')).toBe('plain');
    expect(wrapper.style.opacity).toBe('');
    expect(wrapper.style.transform).toBe('');
  });

  it('keeps class names on the plain wrapper for layout parity', () => {
    render(
      <AppLazyMotion>
        <Reveal className="max-w-3xl mt-8">
          <p>content</p>
        </Reveal>
      </AppLazyMotion>,
    );
    const wrapper = screen.getByText('content').parentElement as HTMLElement;
    expect(wrapper.className).toContain('max-w-3xl');
    expect(wrapper.className).toContain('mt-8');
  });
});
