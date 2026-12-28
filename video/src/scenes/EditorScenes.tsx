import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BrowserShowcase } from '../components/BrowserShowcase';
import { BrandIcon } from '../components/BrandMark';
import { SceneTransitions } from '../components/SceneTransitions';
import { M3 } from '../theme';

/**
 * SCENE 03 — INLINE PDF EDITING & ANNOTATIONS
 * First 22% shows drag-and-drop opening (clip-01), remaining 78% shows inline text edit,
 * highlight, rectangle, and arrow annotations (clip-02) with smooth zoom callouts.
 */
export const InlineEditScene: React.FC<{
  durationInFrames: number;
  clip01DurSec: number;
  clip02DurSec: number;
}> = ({ durationInFrames, clip01DurSec, clip02DurSec }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const openPhaseFrames = Math.round(durationInFrames * 0.28);
  const editPhaseFrames = durationInFrames - openPhaseFrames;
  const inOpenPhase = frame < openPhaseFrames;

  const rate01 = Math.max(0.55, (clip01DurSec - 0.08) / (openPhaseFrames / fps));
  const skip02Sec = 1.2;
  const rate02 = Math.max(0.55, (clip02DurSec - skip02Sec - 0.08) / (editPhaseFrames / fps));

  return (
    <SceneTransitions durationInFrames={durationInFrames} variant="dark">
      {inOpenPhase ? (
        <BrowserShowcase
          clipFile="clips/clip-01-landing-open.mp4"
          durationInFrames={openPhaseFrames}
          playbackRate={rate01}
          keyframes={[
            { at: 0.0, scale: 1.0, panX: 0, panY: 0 },
            { at: 0.45, scale: 1.18, panX: 110, panY: -40 },
            { at: 1.0, scale: 1.0, panX: 0, panY: 0 },
          ]}
          badges={[
            {
              fromProgress: 0.05,
              toProgress: 0.98,
              icon: 'bolt',
              titleBn: 'ড্র্যাগ অ্যান্ড ড্রপ ইনস্ট্যান্ট এডিটর',
              tagEn: 'Zero Upload Delay • Instant Render',
            },
          ]}
        />
      ) : (
        <BrowserShowcase
          clipFile="clips/clip-02-inline-edit.mp4"
          durationInFrames={editPhaseFrames}
          playbackRate={rate02}
          startFromFrame={Math.round(skip02Sec * fps)}
          keyframes={[
            { at: 0.0, scale: 1.0, panX: 0, panY: 0 },
            { at: 0.18, scale: 1.28, panX: 40, panY: 115 },
            { at: 0.42, scale: 1.24, panX: -80, panY: 95 },
            { at: 0.68, scale: 1.18, panX: 30, panY: 30 },
            { at: 0.92, scale: 1.0, panX: 0, panY: 0 },
          ]}
          badges={[
            {
              fromProgress: 0.02,
              toProgress: 0.46,
              icon: 'edit',
              titleBn: 'সরাসরি ইনলাইন PDF টেক্সট এডিটিং',
              tagEn: 'Preserves Font Family, Size & Color',
            },
            {
              fromProgress: 0.47,
              toProgress: 0.99,
              icon: 'check',
              titleBn: 'হাইলাইট, শেপ ও ১০০-ধাপ Undo/Redo',
              tagEn: '19 Precision Visual Annotation Tools',
              accent: '#60a5fa',
            },
          ]}
        />
      )}
    </SceneTransitions>
  );
};

/**
 * SCENE 04 — DIGITAL SIGNATURE & OFFICIAL STAMPS
 */
export const SignatureStampScene: React.FC<{
  durationInFrames: number;
  clip03DurSec: number;
}> = ({ durationInFrames, clip03DurSec }) => {
  const { fps } = useVideoConfig();
  const skip03Sec = 1.2;
  const rate03 = Math.max(0.55, (clip03DurSec - skip03Sec - 0.08) / (durationInFrames / fps));

  return (
    <SceneTransitions durationInFrames={durationInFrames} variant="dark">
      <BrowserShowcase
        clipFile="clips/clip-03-signature-stamp.mp4"
        durationInFrames={durationInFrames}
        playbackRate={rate03}
        startFromFrame={Math.round(skip03Sec * fps)}
        keyframes={[
          { at: 0.0, scale: 1.0, panX: 0, panY: 0 },
          { at: 0.25, scale: 1.24, panX: 0, panY: -20 },
          { at: 0.58, scale: 1.26, panX: 70, panY: -95 },
          { at: 0.85, scale: 1.26, panX: -40, panY: -95 },
          { at: 1.0, scale: 1.04, panX: 0, panY: 0 },
        ]}
        badges={[
          {
            fromProgress: 0.03,
            toProgress: 0.60,
            icon: 'signature',
            titleBn: 'ডিজিটাল সিগনেচার ও ব্রাউজার ভল্ট',
            tagEn: 'Draw, Type or Upload • IndexedDB Reuse',
          },
          {
            fromProgress: 0.61,
            toProgress: 0.99,
            icon: 'stamp',
            titleBn: 'এক ক্লিকেই APPROVED অফিশিয়াল স্ট্যাম্প',
            tagEn: 'APPROVED • CONFIDENTIAL • DRAFT • FINAL',
            accent: '#34d399',
          },
        ]}
      />
    </SceneTransitions>
  );
};

/**
 * SCENE 05 — TRUE REDACTION & ACROFORM FILLING
 * Includes an animated technical security badge proving underlying vector text is stripped.
 */
export const RedactionFormsScene: React.FC<{
  durationInFrames: number;
  clip04DurSec: number;
}> = ({ durationInFrames, clip04DurSec }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const skip04Sec = 1.2;
  const rate04 = Math.max(0.55, (clip04DurSec - skip04Sec - 0.08) / (durationInFrames / fps));

  const progress = frame / Math.max(1, durationInFrames - 1);
  const showRedactProof = progress >= 0.36 && progress <= 0.65;
  const proofSpring = spring({
    frame: Math.max(0, frame - Math.round(durationInFrames * 0.36)),
    fps,
    config: { damping: 16, stiffness: 170 },
  });

  return (
    <SceneTransitions durationInFrames={durationInFrames} variant="dark">
      <BrowserShowcase
        clipFile="clips/clip-04-redact-forms.mp4"
        durationInFrames={durationInFrames}
        playbackRate={rate04}
        startFromFrame={Math.round(skip04Sec * fps)}
        keyframes={[
          { at: 0.0, scale: 1.0, panX: 0, panY: 0 },
          { at: 0.24, scale: 1.28, panX: 35, panY: -25 },
          { at: 0.50, scale: 1.15, panX: 0, panY: 0 },
          { at: 0.76, scale: 1.22, panX: 0, panY: -10 },
          { at: 1.0, scale: 1.0, panX: 0, panY: 0 },
        ]}
        badges={[
          {
            fromProgress: 0.03,
            toProgress: 0.54,
            icon: 'redact',
            titleBn: 'True Redaction — মূল টেক্সট চিরতরে মুছে যায়',
            tagEn: '2x Raster Burn • Zero Recoverable Text Layer',
            accent: '#f87171',
          },
          {
            fromProgress: 0.55,
            toProgress: 0.99,
            icon: 'form',
            titleBn: 'ইন্টারঅ্যাক্টিভ AcroForm পূরণ ও ফ্ল্যাটেন',
            tagEn: 'Auto-Detects Text, Checkbox, Radio & Dropdowns',
            accent: '#38bdf8',
          },
        ]}
      />

      {/* Animated True-Redaction Security Proof Card */}
      {showRedactProof && (
        <div
          style={{
            position: 'absolute',
            left: 84,
            bottom: 206,
            transform: `translateY(${interpolate(proofSpring, [0, 1], [24, 0])}px)`,
            opacity: proofSpring,
            background: '#0b1329',
            border: '1.5px solid rgba(248, 113, 113, 0.65)',
            boxShadow: '0 22px 54px rgba(0, 0, 0, 0.65)',
            borderRadius: 18,
            padding: '16px 22px',
            width: 424,
            zIndex: 40,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <BrandIcon name="shield" size={22} color="#f87171" />
            <span
              style={{
                fontFamily: M3.fonts.sans,
                fontSize: 14,
                fontWeight: 800,
                color: '#fca5a5',
                letterSpacing: '0.06em',
              }}
            >
              TRUE REDACTION VERIFIED
            </span>
          </div>
          <div
            style={{
              fontFamily: M3.fonts.mono,
              fontSize: 13,
              color: '#94a3b8',
              textDecoration: 'line-through',
              marginBottom: 4,
            }}
          >
            Account: AC-9948-7721-BD
          </div>
          <div
            style={{
              fontFamily: M3.fonts.bengali,
              fontSize: 17,
              fontWeight: 600,
              color: '#f8fafc',
            }}
          >
            ✓ কপি বা সার্চ করেও গোপন লেখা আর ফিরিয়ে আনা অসম্ভব
          </div>
        </div>
      )}
    </SceneTransitions>
  );
};
