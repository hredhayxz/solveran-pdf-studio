import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { M3 } from '../theme';

/**
 * Ambient deep-navy + royal-blue + subtle cyan SaaS canvas backdrop with animated
 * mesh glow. Scene cross-fades are handled seamlessly by TransitionSeries.
 */
export const SceneTransitions: React.FC<{
  durationInFrames: number;
  variant?: 'dark' | 'light-tint';
  children: React.ReactNode;
}> = ({ variant = 'dark', children }) => {
  const frame = useCurrentFrame();

  const enterScale = interpolate(frame, [0, 16], [0.99, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const driftX = Math.sin(frame / 45) * 26;
  const driftY = Math.cos(frame / 55) * 18;
  const isDark = variant === 'dark';

  return (
    <AbsoluteFill
      style={{
        background: isDark
          ? `radial-gradient(circle at 18% 18%, #0d285e 0%, ${M3.dark.bgNavy} 42%, ${M3.dark.bgDeep} 100%)`
          : 'linear-gradient(135deg, #eef4ff 0%, #f8fafd 52%, #e3eeff 100%)',
        overflow: 'hidden',
      }}
    >
      {/* Subtle architectural grid lines */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: isDark
            ? 'linear-gradient(rgba(168, 199, 250, 0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(168, 199, 250, 0.045) 1px, transparent 1px)'
            : 'linear-gradient(rgba(11, 87, 208, 0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(11, 87, 208, 0.05) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
      />

      {/* Ambient cyan/blue glow orb */}
      <div
        style={{
          position: 'absolute',
          width: 680,
          height: 680,
          borderRadius: '50%',
          right: -140 + driftX,
          top: -160 + driftY,
          background: isDark
            ? 'radial-gradient(circle, rgba(56, 189, 248, 0.16) 0%, rgba(11, 87, 208, 0) 70%)'
            : 'radial-gradient(circle, rgba(11, 87, 208, 0.12) 0%, rgba(11, 87, 208, 0) 70%)',
          pointerEvents: 'none',
        }}
      />

      <AbsoluteFill style={{ transform: `scale(${enterScale})` }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};
