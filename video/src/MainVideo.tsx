import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { TransitionSeries, linearTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import timelineData from './data/timeline.json';
import clipsData from './data/clips.json';
import { useBengaliFonts } from './fonts';
import { BrandIntro } from './components/BrandIntro';
import { PrivacyArchitectureScene } from './components/PrivacyArchitectureScene';
import { InlineEditScene, RedactionFormsScene, SignatureStampScene } from './scenes/EditorScenes';
import { ToolboxScene } from './scenes/ToolboxScene';
import { BrandOutro } from './components/BrandOutro';
import { BengaliSubtitleBar } from './components/BengaliSubtitleBar';
import { AudioMix } from './components/AudioMix';

export const OUTRO_HOLD_FRAMES = 57; // +1.90s graceful hold on final URL CTA (117.03s + 1.90s = 118.93s <= 120s)
export const TRANSITION_FRAMES = 12; // 12-frame cross-fade centered on inter-scene breath pauses
export const MASTER_TOTAL_FRAMES = timelineData.totalFrames + OUTRO_HOLD_FRAMES;

export const MainVideo: React.FC = () => {
  useBengaliFonts();
  const frame = useCurrentFrame();

  const s = timelineData.scenes;
  const halfT = TRANSITION_FRAMES / 2; // 6 frames

  // Exact compensated TransitionSeries durations so every transition midpoint aligns
  // to 0.000-frame error with timelineData.scenes[k].startFrame!
  const seq0 = s[0].durationInFrames + halfT;
  const seq1 = s[1].durationInFrames + TRANSITION_FRAMES;
  const seq2 = s[2].durationInFrames + TRANSITION_FRAMES;
  const seq3 = s[3].durationInFrames + TRANSITION_FRAMES;
  const seq4 = s[4].durationInFrames + TRANSITION_FRAMES;
  const seq5 = s[5].durationInFrames + TRANSITION_FRAMES;
  const seq6 = s[6].durationInFrames + OUTRO_HOLD_FRAMES + halfT;

  const masterFadeIn = interpolate(frame, [0, 10], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const masterFadeOut = interpolate(
    frame,
    [MASTER_TOTAL_FRAMES - 16, MASTER_TOTAL_FRAMES - 1],
    [1, 0],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );

  return (
    <AbsoluteFill style={{ backgroundColor: '#050c1a' }}>
      <AbsoluteFill style={{ opacity: Math.min(masterFadeIn, masterFadeOut) }}>
        <TransitionSeries>
          {/* SCENE 01: HOOK & BRAND INTRO */}
          <TransitionSeries.Sequence durationInFrames={seq0}>
            <BrandIntro durationInFrames={seq0} />
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={fade()}
            timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
          />

          {/* SCENE 02: ZERO UPLOAD ARCHITECTURE */}
          <TransitionSeries.Sequence durationInFrames={seq1}>
            <PrivacyArchitectureScene durationInFrames={seq1} />
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={fade()}
            timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
          />

          {/* SCENE 03: INLINE PDF EDITING & ANNOTATIONS */}
          <TransitionSeries.Sequence durationInFrames={seq2}>
            <InlineEditScene
              durationInFrames={seq2}
              clip01DurSec={clipsData['clip-01-landing-open'].durationSec}
              clip02DurSec={clipsData['clip-02-inline-edit'].durationSec}
            />
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={fade()}
            timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
          />

          {/* SCENE 04: DIGITAL SIGNATURE & STAMPS */}
          <TransitionSeries.Sequence durationInFrames={seq3}>
            <SignatureStampScene
              durationInFrames={seq3}
              clip03DurSec={clipsData['clip-03-signature-stamp'].durationSec}
            />
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={fade()}
            timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
          />

          {/* SCENE 05: TRUE REDACTION & FORMS */}
          <TransitionSeries.Sequence durationInFrames={seq4}>
            <RedactionFormsScene
              durationInFrames={seq4}
              clip04DurSec={clipsData['clip-04-redact-forms'].durationSec}
            />
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={fade()}
            timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
          />

          {/* SCENE 06: 11-TOOL QUICK TOOLBOX & BENGALI OCR */}
          <TransitionSeries.Sequence durationInFrames={seq5}>
            <ToolboxScene
              durationInFrames={seq5}
              clip05DurSec={clipsData['clip-05-toolbox-security-org'].durationSec}
              clip06DurSec={clipsData['clip-06-toolbox-compress-ocr'].durationSec}
            />
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={fade()}
            timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
          />

          {/* SCENE 07: OFFLINE PWA, DARK MODE & BRAND OUTRO */}
          <TransitionSeries.Sequence durationInFrames={seq6}>
            <BrandOutro
              durationInFrames={seq6}
              clipDurationSec={clipsData['clip-07-darkmode-export'].durationSec}
            />
          </TransitionSeries.Sequence>
        </TransitionSeries>

        {/* Burned-In Synchronized Bengali Subtitles */}
        <BengaliSubtitleBar cues={timelineData.subtitles} />
      </AbsoluteFill>

      {/* Master Audio Mix (48 kHz Voiceover + Voice-Ducked Soundtrack + UI SFX) */}
      <AudioMix
        scenes={timelineData.scenes}
        subtitles={timelineData.subtitles}
        totalFrames={MASTER_TOTAL_FRAMES}
      />
    </AbsoluteFill>
  );
};
