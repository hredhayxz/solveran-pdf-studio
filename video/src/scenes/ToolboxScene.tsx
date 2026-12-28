import React from 'react';
import { Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import timelineData from '../data/timeline.json';
import { BrowserShowcase } from '../components/BrowserShowcase';
import { FeatureGridBento } from '../components/FeatureGridBento';
import { SceneTransitions } from '../components/SceneTransitions';

/**
 * SCENE 06 — 11-TOOL QUICK TOOLBOX & BENGALI OCR MONTAGE
 * Synchronized tightly to the 4 voiceover clauses:
 *   - Segment A  (0% .. 46.5%): AES-256 Unlock, Protect, Merge & Split (clip-05)
 *   - Segment B1 (46.5% .. 73.2%): Compress PDF (332.5 KB -> 20.0 KB, 94% smaller) + PDF<->Images (clip-06, 0s..8.2s)
 *   - Segment B2 (73.2% .. 100%): Bengali OCR language selection ('Bengali') & 49-word searchable PDF output (clip-06, 8.2s..11.77s)
 */
export const ToolboxScene: React.FC<{
  durationInFrames: number;
  clip05DurSec: number;
  clip06DurSec: number;
}> = ({ durationInFrames, clip05DurSec, clip06DurSec }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const s6 = timelineData.scenes[5];
  const c3StartSec = s6?.clauses[2]?.localStartSec ?? 10.0;
  const c4StartSec = s6?.clauses[3]?.localStartSec ?? 15.8;
  // +6 frames compensation for TransitionSeries lead-in
  const segAEnd = Math.min(
    durationInFrames - 180,
    Math.max(120, Math.round(c3StartSec * fps) + 6),
  );
  const segB1End = Math.min(
    durationInFrames - 90,
    Math.max(segAEnd + 60, Math.round(c4StartSec * fps) + 6),
  );

  const segAFrames = segAEnd;
  const segB1Frames = segB1End - segAEnd;
  const segB2Frames = durationInFrames - segB1End;

  const ocrSplitSec = 8.2; // Exact timestamp in clip-06 where OCR tab is selected
  const rate05 = Math.max(0.6, (clip05DurSec - 0.08) / (segAFrames / fps));
  const rate06Compress = Math.max(0.6, ocrSplitSec / (segB1Frames / fps));
  const rate06Ocr = Math.max(0.45, (clip06DurSec - ocrSplitSec - 0.08) / (segB2Frames / fps));

  return (
    <SceneTransitions durationInFrames={durationInFrames} variant="dark">
      {/* Left Animated Bento Pillar Tracker */}
      <FeatureGridBento durationInFrames={durationInFrames} />

      {/* Segment A: Security (Unlock/Protect) + Organize (Merge/Split) */}
      {frame < segAEnd && (
        <Sequence from={0} durationInFrames={segAFrames} layout="none">
          <BrowserShowcase
            clipFile="clips/clip-05-toolbox-security-org.mp4"
            durationInFrames={segAFrames}
            playbackRate={rate05}
            frameWidth={1310}
            frameHeight={810}
            offsetX={235}
            offsetY={-38}
            keyframes={[
              { at: 0.0, scale: 1.0, panX: 0, panY: 0 },
              { at: 0.25, scale: 1.15, panX: -50, panY: -20 },
              { at: 0.65, scale: 1.14, panX: -40, panY: -15 },
              { at: 1.0, scale: 1.0, panX: 0, panY: 0 },
            ]}
            badges={[
              {
                fromProgress: 0.02,
                toProgress: 0.52,
                icon: 'lock',
                titleBn: 'AES-256 পাসওয়ার্ড লক ও আনলক',
                tagEn: 'Local qpdf WebAssembly Cryptography',
              },
              {
                fromProgress: 0.53,
                toProgress: 0.99,
                icon: 'merge',
                titleBn: 'একাধিক PDF মার্জ ও কাস্টম স্প্লিট',
                tagEn: 'Per-File Passwords • Instant ZIP Split',
                accent: '#60a5fa',
              },
            ]}
          />
        </Sequence>
      )}

      {/* Segment B1: Compress PDF (94% smaller) + PDF <-> Images */}
      {frame >= segAEnd && frame < segB1End && (
        <Sequence from={segAEnd} durationInFrames={segB1Frames} layout="none">
          <BrowserShowcase
            clipFile="clips/clip-06-toolbox-compress-ocr.mp4"
            durationInFrames={segB1Frames}
            playbackRate={rate06Compress}
            startFromFrame={0}
            frameWidth={1310}
            frameHeight={810}
            offsetX={235}
            offsetY={-38}
            keyframes={[
              { at: 0.0, scale: 1.0, panX: 0, panY: 0 },
              { at: 0.30, scale: 1.24, panX: -65, panY: -35 },
              { at: 0.65, scale: 1.08, panX: -20, panY: 0 },
              { at: 1.0, scale: 1.02, panX: 0, panY: 0 },
            ]}
            badges={[
              {
                fromProgress: 0.02,
                toProgress: 0.52,
                icon: 'compress',
                titleBn: '৩৩২.৫ KB → ২০.০ KB (৯৪% সাইজ সাশ্রয়!)',
                tagEn: 'Real Measured qpdf Stream Compression',
                accent: '#34d399',
              },
              {
                fromProgress: 0.53,
                toProgress: 0.99,
                icon: 'convert',
                titleBn: 'PDF ⇄ হাই-রেজোলিউশন ইমেজ কনভার্টার',
                tagEn: 'PNG / JPEG / WebP • Up to 216 DPI',
              },
            ]}
          />
        </Sequence>
      )}

      {/* Segment B2: Client-Side Bengali OCR */}
      {frame >= segB1End && (
        <Sequence from={segB1End} durationInFrames={segB2Frames} layout="none">
          <BrowserShowcase
            clipFile="clips/clip-06-toolbox-compress-ocr.mp4"
            durationInFrames={segB2Frames}
            playbackRate={rate06Ocr}
            startFromFrame={Math.round(ocrSplitSec * fps)}
            frameWidth={1310}
            frameHeight={810}
            offsetX={235}
            offsetY={-38}
            keyframes={[
              { at: 0.0, scale: 1.04, panX: 0, panY: 0 },
              { at: 0.35, scale: 1.24, panX: -65, panY: 15 },
              { at: 0.80, scale: 1.26, panX: -65, panY: -45 },
              { at: 1.0, scale: 1.08, panX: -20, panY: -15 },
            ]}
            badges={[
              {
                fromProgress: 0.0,
                toProgress: 1.0,
                icon: 'ocr',
                titleBn: 'বাংলা ভাষা সাপোর্টসহ ক্লায়েন্ট-সাইড OCR',
                tagEn: 'Bengali Selected -> 49 Words Searchable PDF',
                accent: '#38bdf8',
              },
            ]}
          />
        </Sequence>
      )}
    </SceneTransitions>
  );
};
