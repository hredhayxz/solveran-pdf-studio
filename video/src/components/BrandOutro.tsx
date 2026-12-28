import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import timelineData from '../data/timeline.json';
import { M3 } from '../theme';
import { BrandIcon, BrandMark } from './BrandMark';
import { BrowserShowcase } from './BrowserShowcase';
import { SceneTransitions } from './SceneTransitions';

/**
 * SCENE 07 — OFFLINE PWA, DARK MODE & BRAND OUTRO
 * First ~56%: Real 1080p recording toggling Light -> Dark Mode, Offline PWA & Instant Export.
 * Final ~44%: Premium animated Brand Outro card featuring https://pdf.solveran.com/
 *             and "100% Free | Offline PWA | Zero Uploads".
 */
export const BrandOutro: React.FC<{
  durationInFrames: number;
  clipDurationSec: number;
}> = ({ durationInFrames, clipDurationSec }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const c3StartSec = timelineData.scenes[6]?.clauses[2]?.localStartSec ?? 9.2;
  const outroSplit = Math.min(
    durationInFrames - 90,
    Math.max(120, Math.round(c3StartSec * fps) + 6),
  );
  const showOutroCard = frame >= outroSplit;
  const demoDurationSec = outroSplit / fps;
  const playbackRate = Math.max(0.6, (clipDurationSec - 0.08) / Math.max(1, demoDurationSec));

  const outroFrame = Math.max(0, frame - outroSplit);
  const cardSpring = spring({
    frame: outroFrame,
    fps,
    config: { damping: 16, stiffness: 150, mass: 0.85 },
  });
  const sigProgress = interpolate(outroFrame, [6, 36], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const urlSpring = spring({
    frame: Math.max(0, outroFrame - 12),
    fps,
    config: { damping: 15, stiffness: 180 },
  });

  return (
    <SceneTransitions durationInFrames={durationInFrames} variant="dark">
      {!showOutroCard ? (
        <BrowserShowcase
          clipFile="clips/clip-07-darkmode-export.mp4"
          durationInFrames={outroSplit}
          playbackRate={playbackRate}
          keyframes={[
            { at: 0.0, scale: 1.0, panX: 0, panY: 0 },
            { at: 0.25, scale: 1.18, panX: -220, panY: 160 },
            { at: 0.55, scale: 1.02, panX: 0, panY: 0 },
            { at: 0.85, scale: 1.16, panX: -210, panY: 170 },
            { at: 1.0, scale: 1.0, panX: 0, panY: 0 },
          ]}
          badges={[
            {
              fromProgress: 0.04,
              toProgress: 0.48,
              icon: 'bolt',
              titleBn: 'প্রিমিয়াম Dark Mode ও Offline PWA',
              tagEn: 'Material Design 3 • Works Without Internet',
            },
            {
              fromProgress: 0.52,
              toProgress: 0.98,
              icon: 'check',
              titleBn: 'তাৎক্ষণিক লোকাল PDF এক্সপোর্ট',
              tagEn: 'Instant Browser Download • Zero Queue',
              accent: '#34d399',
            },
          ]}
        />
      ) : (
        <AbsoluteFill
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            paddingBottom: 74,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              transform: `translateY(${interpolate(cardSpring, [0, 1], [28, 0])}px) scale(${interpolate(cardSpring, [0, 1], [0.94, 1])})`,
              opacity: cardSpring,
            }}
          >
            <BrandMark size={116} signatureProgress={sigProgress} />

            <div
              style={{
                fontFamily: M3.fonts.sans,
                fontSize: 64,
                fontWeight: 800,
                color: '#ffffff',
                letterSpacing: '-0.02em',
                marginTop: 24,
                marginBottom: 8,
              }}
            >
              Solveran{' '}
              <span
                style={{
                  background: 'linear-gradient(90deg, #60a5fa 0%, #38bdf8 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
              >
                PDF Studio
              </span>
            </div>

            <div
              style={{
                fontFamily: M3.fonts.bengali,
                fontSize: 30,
                fontWeight: 600,
                color: '#cbd5e1',
                marginBottom: 32,
              }}
            >
              আপনার প্রতিটি PDF কাজ — কোনো আপলোড বা সাইন-আপ ছাড়াই
            </div>

            {/* Prominent Glowing Website URL CTA */}
            <div
              style={{
                transform: `scale(${interpolate(urlSpring, [0, 1], [0.88, 1])})`,
                opacity: urlSpring,
                background: 'linear-gradient(90deg, #0b57d0 0%, #2563eb 50%, #0284c7 100%)',
                border: '2px solid #7dd3fc',
                boxShadow: '0 22px 64px rgba(11, 87, 208, 0.58)',
                borderRadius: 999,
                padding: '18px 52px',
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                marginBottom: 32,
              }}
            >
              <BrandIcon name="lock" size={28} color="#ffffff" />
              <span
                style={{
                  fontFamily: M3.fonts.mono,
                  fontSize: 36,
                  fontWeight: 800,
                  color: '#ffffff',
                  letterSpacing: '0.01em',
                }}
              >
                https://pdf.solveran.com/
              </span>
            </div>

            {/* Required Verified Trust Pillars */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 24,
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(168, 199, 250, 0.28)',
                borderRadius: 999,
                padding: '12px 34px',
              }}
            >
              <span style={{ fontFamily: M3.fonts.sans, fontSize: 21, fontWeight: 700, color: '#34d399' }}>
                100% Free
              </span>
              <span style={{ color: 'rgba(168, 199, 250, 0.35)', fontSize: 20 }}>|</span>
              <span style={{ fontFamily: M3.fonts.sans, fontSize: 21, fontWeight: 700, color: '#7dd3fc' }}>
                Offline PWA
              </span>
              <span style={{ color: 'rgba(168, 199, 250, 0.35)', fontSize: 20 }}>|</span>
              <span style={{ fontFamily: M3.fonts.sans, fontSize: 21, fontWeight: 700, color: '#ffffff' }}>
                Zero Uploads
              </span>
            </div>
          </div>
        </AbsoluteFill>
      )}
    </SceneTransitions>
  );
};
