import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { M3 } from '../theme';

export interface SubtitleCue {
  id: string;
  sceneId: string;
  text: string;
  startSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
}

/**
 * High-contrast, broadcast-safe burned-in Bengali subtitle overlay.
 * - Uses Kohinoor Bangla & Kalpurush for crisp Bengali conjunct (যুক্তাক্ষর) rendering
 * - Max 2 lines, generous padding, zero edge clipping, dark translucent glass pill
 */
export const BengaliSubtitleBar: React.FC<{ cues: SubtitleCue[] }> = ({ cues }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const active = cues.find((c) => frame >= c.startFrame && frame <= c.endFrame);
  if (!active) return null;

  const localFrame = frame - active.startFrame;
  const remaining = active.endFrame - frame;

  const enter = spring({
    frame: localFrame,
    fps,
    config: { damping: 20, stiffness: 260, mass: 0.6 },
  });
  const exitOpacity = interpolate(remaining, [0, 5], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const opacity = Math.min(enter, exitOpacity);
  const translateY = interpolate(enter, [0, 1], [10, 0]);

  const lines = active.text.split('\n').slice(0, 2);

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 36,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        pointerEvents: 'none',
        zIndex: 90,
        padding: '0 80px',
      }}
    >
      <div
        style={{
          opacity,
          transform: `translateY(${translateY}px)`,
          background: 'rgba(6, 13, 28, 0.90)',
          border: '1.5px solid rgba(168, 199, 250, 0.30)',
          boxShadow: '0 14px 36px rgba(0, 0, 0, 0.48)',
          backdropFilter: 'blur(12px)',
          borderRadius: 20,
          padding: '13px 34px 15px 34px',
          maxWidth: 1480,
          textAlign: 'center',
        }}
      >
        {lines.map((line, i) => (
          <div
            key={i}
            style={{
              fontFamily: M3.fonts.bengali,
              fontSize: 33,
              fontWeight: 600,
              lineHeight: 1.44,
              color: '#F8FAFD',
              letterSpacing: '0.01em',
              textShadow: '0 2px 8px rgba(0, 0, 0, 0.55)',
              whiteSpace: 'nowrap',
            }}
          >
            {line}
          </div>
        ))}
      </div>
    </div>
  );
};
