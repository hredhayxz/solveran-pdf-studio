import React from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import timelineData from '../data/timeline.json';
import { M3 } from '../theme';
import { BrandIcon, BrandMark } from './BrandMark';
import { SceneTransitions } from './SceneTransitions';

/**
 * SCENE 01 — HOOK & BRAND INTRO
 * Phase 1: Visual hook warning against uploading confidential PDFs to unknown servers.
 * Phase 2: Elastic Solveran PDF Studio brand reveal synced directly to Clause 3 WordBoundary.
 */
export const BrandIntro: React.FC<{ durationInFrames: number }> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const clause3StartSec = timelineData.scenes[0]?.clauses[2]?.localStartSec ?? 7.8;
  const splitFrame = Math.min(
    durationInFrames - 60,
    Math.max(90, Math.round(clause3StartSec * fps) - 4),
  );
  const isPhase2 = frame >= splitFrame;

  // Phase 1 animations
  const hookEnter = spring({ frame, fps, config: { damping: 16, stiffness: 150 } });
  const uploadFlow = (frame * 3.5) % 120;
  const blockSnap = spring({
    frame: Math.max(0, frame - Math.round(splitFrame * 0.58)),
    fps,
    config: { damping: 14, stiffness: 220 },
  });
  const phase1Exit = interpolate(frame, [splitFrame - 12, splitFrame], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Phase 2 animations
  const p2Frame = Math.max(0, frame - splitFrame);
  const logoSpring = spring({
    frame: p2Frame,
    fps,
    config: { damping: 15, stiffness: 160, mass: 0.8 },
  });
  const sigDraw = interpolate(p2Frame, [8, 38], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const previewSpring = spring({
    frame: Math.max(0, p2Frame - 12),
    fps,
    config: { damping: 18, stiffness: 130 },
  });

  return (
    <SceneTransitions durationInFrames={durationInFrames} variant="dark">
      {/* ================= PHASE 1: CONFIDENTIAL UPLOAD RISK HOOK ================= */}
      {!isPhase2 && (
        <AbsoluteFill
          style={{
            opacity: phase1Exit,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            paddingBottom: 80,
          }}
        >
          {/* Warning Pill */}
          <div
            style={{
              transform: `translateY(${interpolate(hookEnter, [0, 1], [-24, 0])}px)`,
              opacity: hookEnter,
              background: 'rgba(239, 68, 68, 0.16)',
              border: '1.5px solid rgba(248, 113, 113, 0.55)',
              borderRadius: 999,
              padding: '10px 28px',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              marginBottom: 34,
            }}
          >
            <BrandIcon name="upload" size={24} color="#f87171" />
            <span
              style={{
                fontFamily: M3.fonts.bengali,
                fontSize: 25,
                fontWeight: 700,
                color: '#fecaca',
              }}
            >
              সতর্কতা: গোপন অফিসিয়াল ফাইল কি অচেনা সার্ভারে আপলোড করছেন?
            </span>
          </div>

          {/* Visual Diagram: Confidential PDF -> Unknown Third-Party Server */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 54,
              transform: `scale(${interpolate(hookEnter, [0, 1], [0.92, 1])})`,
            }}
          >
            {/* Confidential PDF Card */}
            <div
              style={{
                width: 390,
                padding: '32px 30px',
                borderRadius: 24,
                background: 'rgba(15, 23, 42, 0.92)',
                border: '1.5px solid rgba(168, 199, 250, 0.28)',
                boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 14,
                    background: 'rgba(239, 68, 68, 0.18)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <BrandIcon name="lock" size={26} color="#f87171" />
                </div>
                <div>
                  <div
                    style={{
                      fontFamily: M3.fonts.mono,
                      fontSize: 17,
                      fontWeight: 700,
                      color: '#f8fafc',
                    }}
                  >
                    Confidential_Contract.pdf
                  </div>
                  <div style={{ fontFamily: M3.fonts.bengali, fontSize: 16, color: '#94a3b8' }}>
                    অফিসের গোপন চুক্তিপত্র ও ফিন্যান্সিয়াল ডেটা
                  </div>
                </div>
              </div>
              <div style={{ height: 10, borderRadius: 6, background: '#1e293b', marginBottom: 10, width: '92%' }} />
              <div style={{ height: 10, borderRadius: 6, background: '#1e293b', marginBottom: 10, width: '75%' }} />
              <div style={{ height: 10, borderRadius: 6, background: 'rgba(248,113,113,0.35)', width: '60%' }} />
            </div>

            {/* Animated Risky Upload Conduit + Block Stamp */}
            <div
              style={{
                width: 240,
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: 4,
                  background: 'rgba(248, 113, 113, 0.25)',
                  borderRadius: 4,
                  overflow: 'hidden',
                  position: 'relative',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: uploadFlow * 2 - 40,
                    top: 0,
                    width: 64,
                    height: 4,
                    background: '#ef4444',
                  }}
                />
              </div>

              {/* Crimson Interception Shield */}
              <div
                style={{
                  position: 'absolute',
                  transform: `scale(${interpolate(blockSnap, [0, 1], [0, 1])})`,
                  opacity: blockSnap,
                  background: '#991b1b',
                  border: '2px solid #fca5a5',
                  borderRadius: 999,
                  padding: '10px 22px',
                  boxShadow: '0 12px 32px rgba(239, 68, 68, 0.5)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <BrandIcon name="cloud-off" size={22} color="#ffffff" />
                <span
                  style={{
                    fontFamily: M3.fonts.sans,
                    fontSize: 16,
                    fontWeight: 800,
                    color: '#ffffff',
                    letterSpacing: '0.05em',
                  }}
                >
                  STOP UPLOADS
                </span>
              </div>
            </div>

            {/* Unknown Remote Server Box */}
            <div
              style={{
                width: 390,
                padding: '32px 30px',
                borderRadius: 24,
                background: 'rgba(69, 10, 10, 0.48)',
                border: '2px dashed rgba(248, 113, 113, 0.60)',
                boxShadow: '0 0 60px rgba(239, 68, 68, 0.22)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
                <BrandIcon name="upload" size={32} color="#f87171" />
                <div>
                  <div
                    style={{
                      fontFamily: M3.fonts.sans,
                      fontSize: 20,
                      fontWeight: 700,
                      color: '#fecaca',
                    }}
                  >
                    Unknown 3rd-Party Cloud
                  </div>
                  <div style={{ fontFamily: M3.fonts.bengali, fontSize: 17, color: '#fca5a5' }}>
                    গোপনীয়তা ঝুঁকি • ফাইল সাইজ লিমিট
                  </div>
                </div>
              </div>
              <div
                style={{
                  fontFamily: M3.fonts.bengali,
                  fontSize: 17,
                  color: '#fecdd3',
                  background: 'rgba(0,0,0,0.28)',
                  padding: '10px 14px',
                  borderRadius: 12,
                }}
              >
                ✕ অন্যের সার্ভারে ফাইল জমা হওয়ার ভয়
              </div>
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* ================= PHASE 2: SOLVERAN PDF STUDIO BRAND REVEAL ================= */}
      {isPhase2 && (
        <AbsoluteFill
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 96px 76px 96px',
          }}
        >
          {/* Left Column: Brand Identity & Kinetic Bengali Value Prop */}
          <div
            style={{
              width: 720,
              transform: `translateY(${interpolate(logoSpring, [0, 1], [28, 0])}px)`,
              opacity: logoSpring,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginBottom: 26 }}>
              <BrandMark size={94} signatureProgress={sigDraw} />
              <div>
                <div
                  style={{
                    fontFamily: M3.fonts.sans,
                    fontSize: 17,
                    fontWeight: 700,
                    color: '#38bdf8',
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                  }}
                >
                  100% Client-Side PDF Suite
                </div>
                <div
                  style={{
                    fontFamily: M3.fonts.sans,
                    fontSize: 54,
                    fontWeight: 800,
                    color: '#ffffff',
                    letterSpacing: '-0.02em',
                    lineHeight: 1.1,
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
              </div>
            </div>

            <div
              style={{
                fontFamily: M3.fonts.bengali,
                fontSize: 36,
                fontWeight: 700,
                color: '#e2e8f0',
                lineHeight: 1.4,
                marginBottom: 28,
              }}
            >
              আপনার প্রতিটি PDF ফাইল এখন শতভাগ প্রাইভেট, নিরাপদ এবং সম্পূর্ণ আপনার নিয়ন্ত্রণে।
            </div>

            {/* Trust Pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
              {[
                { icon: 'shield', label: 'Zero Uploads' },
                { icon: 'cloud-off', label: '100% Offline PWA' },
                { icon: 'bolt', label: 'pdf.solveran.com' },
              ].map((pill) => (
                <div
                  key={pill.label}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 9,
                    background: 'rgba(11, 87, 208, 0.25)',
                    border: '1px solid rgba(96, 165, 250, 0.45)',
                    borderRadius: 999,
                    padding: '10px 20px',
                  }}
                >
                  <BrandIcon name={pill.icon} size={20} color="#60a5fa" />
                  <span
                    style={{
                      fontFamily: M3.fonts.sans,
                      fontSize: 17,
                      fontWeight: 600,
                      color: '#f8fafc',
                    }}
                  >
                    {pill.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Live Recorded Product Hero Preview */}
          <div
            style={{
              width: 920,
              height: 540,
              borderRadius: 22,
              overflow: 'hidden',
              border: '1.5px solid rgba(168, 199, 250, 0.35)',
              boxShadow: '0 30px 80px rgba(0, 0, 0, 0.60), 0 0 60px rgba(11, 87, 208, 0.32)',
              transform: `perspective(1200px) rotateY(-6deg) translateX(${interpolate(previewSpring, [0, 1], [60, 0])}px)`,
              opacity: previewSpring,
              background: '#0f172a',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                height: 36,
                background: '#162038',
                display: 'flex',
                alignItems: 'center',
                padding: '0 16px',
                gap: 8,
                borderBottom: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#ff5f57' }} />
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#febc2e' }} />
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#28c840' }} />
              <span
                style={{
                  marginLeft: 16,
                  fontFamily: M3.fonts.mono,
                  fontSize: 12.5,
                  color: '#cbd5e1',
                }}
              >
                https://pdf.solveran.com
              </span>
            </div>
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <OffthreadVideo
                src={staticFile('clips/clip-01-landing-open.mp4')}
                muted
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          </div>
        </AbsoluteFill>
      )}
    </SceneTransitions>
  );
};
