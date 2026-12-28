import React from 'react';
import { OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { M3 } from '../theme';
import { BrandIcon, BrandMark } from './BrandMark';

export interface CameraKeyframe {
  /** Normalized progress across the clip container (0..1) */
  at: number;
  scale: number;
  /** Offset in pixels at 1920x1080 space */
  panX: number;
  panY: number;
}

export interface CalloutBadge {
  fromProgress: number;
  toProgress: number;
  icon: string;
  titleBn: string;
  tagEn: string;
  accent?: string;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function sampleCamera(keyframes: CameraKeyframe[], progress: number) {
  if (!keyframes.length) return { scale: 1, panX: 0, panY: 0 };
  if (progress <= keyframes[0].at) return keyframes[0];
  const last = keyframes[keyframes.length - 1];
  if (progress >= last.at) return last;

  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (progress >= a.at && progress <= b.at) {
      const span = Math.max(0.0001, b.at - a.at);
      const u = easeInOutCubic((progress - a.at) / span);
      return {
        scale: a.scale + (b.scale - a.scale) * u,
        panX: a.panX + (b.panX - a.panX) * u,
        panY: a.panY + (b.panY - a.panY) * u,
      };
    }
  }
  return last;
}

/**
 * Elevated SaaS browser mockup hosting real 1920x1080 30fps Playwright recordings
 * with smooth spring entry, dynamic zoom-pan camera choreography, and floating M3 callouts.
 */
export const BrowserShowcase: React.FC<{
  clipFile: string;
  durationInFrames: number;
  playbackRate?: number;
  startFromFrame?: number;
  keyframes?: CameraKeyframe[];
  badges?: CalloutBadge[];
  frameWidth?: number;
  frameHeight?: number;
  offsetX?: number;
  offsetY?: number;
}> = ({
  clipFile,
  durationInFrames,
  playbackRate = 1,
  startFromFrame = 0,
  keyframes = [{ at: 0, scale: 1, panX: 0, panY: 0 }],
  badges = [],
  frameWidth = 1560,
  frameHeight = 840,
  offsetX = 0,
  offsetY = -36,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const entrance = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 140, mass: 0.9 },
  });

  const progress = Math.max(0, Math.min(1, frame / Math.max(1, durationInFrames - 1)));
  const cam = sampleCamera(keyframes, progress);

  const viewportH = frameHeight - 48;
  const activeBadge = badges.find((b) => progress >= b.fromProgress && progress <= b.toProgress);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transform: `translate(${offsetX}px, ${offsetY + interpolate(entrance, [0, 1], [32, 0])}px) scale(${interpolate(entrance, [0, 1], [0.95, 1])})`,
        opacity: entrance,
      }}
    >
      <div
        style={{
          width: frameWidth,
          height: frameHeight,
          borderRadius: 24,
          background: '#0f172a',
          border: '1.5px solid rgba(168, 199, 250, 0.28)',
          boxShadow: '0 32px 90px rgba(0, 0, 0, 0.62), 0 0 0 1px rgba(255,255,255,0.05)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
        }}
      >
        {/* Browser Chrome Top Bar */}
        <div
          style={{
            height: 48,
            background: 'linear-gradient(180deg, #162038 0%, #0f172a 100%)',
            borderBottom: '1px solid rgba(168, 199, 250, 0.16)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 20px',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#ff5f57' }} />
            <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#febc2e' }} />
            <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#28c840' }} />
          </div>

          {/* URL Pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              background: 'rgba(255, 255, 255, 0.07)',
              border: '1px solid rgba(168, 199, 250, 0.20)',
              borderRadius: 999,
              padding: '5px 20px',
            }}
          >
            <BrandIcon name="lock" size={15} color="#34d399" />
            <span
              style={{
                fontFamily: M3.fonts.mono,
                fontSize: 14,
                fontWeight: 600,
                color: '#e2e8f0',
                letterSpacing: '0.02em',
              }}
            >
              https://pdf.solveran.com
            </span>
          </div>

          {/* Live Local WASM Status Pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(52, 211, 153, 0.12)',
              border: '1px solid rgba(52, 211, 153, 0.35)',
              borderRadius: 999,
              padding: '4px 14px',
            }}
          >
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#34d399' }} />
            <span
              style={{
                fontFamily: M3.fonts.sans,
                fontSize: 12.5,
                fontWeight: 600,
                color: '#a7f3d0',
              }}
            >
              Local WebAssembly • 0 Uploads
            </span>
          </div>
        </div>

        {/* Recorded 1920x1080 Application Viewport with Dynamic Camera Zoom/Pan */}
        <div
          style={{
            width: frameWidth,
            height: viewportH,
            overflow: 'hidden',
            position: 'relative',
            background: '#ffffff',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              transformOrigin: '50% 50%',
              transform: `translate(${cam.panX}px, ${cam.panY}px) scale(${cam.scale})`,
            }}
          >
            <OffthreadVideo
              src={staticFile(clipFile)}
              playbackRate={playbackRate}
              startFrom={startFromFrame}
              muted
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
          </div>

          {/* Floating Contextual Feature Callout Pill */}
          {activeBadge && (
            <div
              style={{
                position: 'absolute',
                top: 20,
                right: 22,
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                background: 'rgba(6, 15, 34, 0.92)',
                border: `1.5px solid ${activeBadge.accent ?? '#38bdf8'}`,
                boxShadow: '0 16px 40px rgba(0, 0, 0, 0.45)',
                borderRadius: 18,
                padding: '12px 22px',
              }}
            >
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: 'rgba(56, 189, 248, 0.16)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <BrandIcon name={activeBadge.icon} size={24} color={activeBadge.accent ?? '#38bdf8'} />
              </div>
              <div>
                <div
                  style={{
                    fontFamily: M3.fonts.bengali,
                    fontSize: 21,
                    fontWeight: 700,
                    color: '#ffffff',
                    lineHeight: 1.25,
                  }}
                >
                  {activeBadge.titleBn}
                </div>
                <div
                  style={{
                    fontFamily: M3.fonts.sans,
                    fontSize: 13,
                    fontWeight: 600,
                    color: activeBadge.accent ?? '#7dd3fc',
                    letterSpacing: '0.03em',
                    marginTop: 2,
                  }}
                >
                  {activeBadge.tagEn}
                </div>
              </div>
            </div>
          )}

          {/* Subtle Corner Brand Watermark */}
          <div
            style={{
              position: 'absolute',
              bottom: 14,
              left: 18,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(6, 15, 34, 0.78)',
              borderRadius: 999,
              padding: '5px 14px 5px 8px',
              border: '1px solid rgba(168, 199, 250, 0.22)',
            }}
          >
            <BrandMark size={22} glow={false} />
            <span
              style={{
                fontFamily: M3.fonts.sans,
                fontSize: 12.5,
                fontWeight: 600,
                color: '#e2e8f0',
              }}
            >
              Solveran PDF Studio
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
