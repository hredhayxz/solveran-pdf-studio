import React from 'react';
import { Audio, Sequence, interpolate, staticFile } from 'remotion';
import type { SubtitleCue } from './BengaliSubtitleBar';

export interface SceneTimelineEntry {
  index: number;
  id: string;
  title: string;
  audioFile: string;
  measuredAudioSec: number;
  durationInFrames: number;
  startFrame: number;
  endFrame: number;
}

/**
 * Master broadcast audio mix:
 * 1. Exact per-scene 48 kHz Bengali voiceover WAVs (zero stretching, zero cuts)
 * 2. Original 48 kHz ambient SaaS soundtrack with voice-aware ducking + smooth tail fade
 * 3. Subtle, frame-accurate UI click, whoosh, stamp, and confirmation chime SFX
 */
export const AudioMix: React.FC<{
  scenes: SceneTimelineEntry[];
  subtitles: SubtitleCue[];
  totalFrames: number;
}> = ({ scenes, subtitles, totalFrames }) => {
  // Subtle transition whooshes at each scene boundary
  const transitionFrames = scenes.slice(1).map((s) => Math.max(0, s.startFrame - 4));

  // Key UI click accents inside recorded scenes (Scenes 03..07)
  const clickOffsets = [
    scenes[2]?.startFrame + 48,
    scenes[2]?.startFrame + 190,
    scenes[2]?.startFrame + 340,
    scenes[3]?.startFrame + 52,
    scenes[3]?.startFrame + 215,
    scenes[4]?.startFrame + 54,
    scenes[4]?.startFrame + 220,
    scenes[5]?.startFrame + 60,
    scenes[5]?.startFrame + 230,
    scenes[5]?.startFrame + 420,
    scenes[6]?.startFrame + 45,
  ].filter((f): f is number => typeof f === 'number' && f < totalFrames - 15);

  // Stamp / Redact tactile thuds (Scene 04 stamp + Scene 05 redaction)
  const stampOffsets = [
    scenes[3] ? scenes[3].startFrame + Math.round(scenes[3].durationInFrames * 0.72) : -1,
    scenes[4] ? scenes[4].startFrame + Math.round(scenes[4].durationInFrames * 0.36) : -1,
  ].filter((f) => f > 0 && f < totalFrames - 15);

  // Positive confirmation chimes (Brand reveal, Compress 94% result, Bengali OCR complete, Outro CTA)
  const chimeOffsets = [
    scenes[0] ? scenes[0].startFrame + Math.round(scenes[0].durationInFrames * 0.52) : -1,
    scenes[5] ? scenes[5].startFrame + Math.round(scenes[5].durationInFrames * 0.58) : -1,
    scenes[5] ? scenes[5].startFrame + Math.round(scenes[5].durationInFrames * 0.90) : -1,
    scenes[6] ? scenes[6].startFrame + Math.round(scenes[6].durationInFrames * 0.56) : -1,
  ].filter((f) => f > 0 && f < totalFrames - 20);

  return (
    <>
      {/* 1. Voice-aware ducked ambient music bed */}
      <Audio
        src={staticFile('audio/bgm-ambient.wav')}
        volume={(f) => {
          const isSpeaking = subtitles.some((c) => f >= c.startFrame - 4 && f <= c.endFrame + 4);
          const baseVol = isSpeaking ? 0.105 : 0.21;
          const fadeIn = interpolate(f, [0, 24], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          const fadeOut = interpolate(f, [totalFrames - 54, totalFrames - 2], [1, 0], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          return baseVol * fadeIn * fadeOut;
        }}
      />

      {/* 2. Per-scene 48 kHz Bengali Voiceover WAVs */}
      {scenes.map((scene) => (
        <Sequence
          key={scene.id}
          from={scene.startFrame}
          durationInFrames={scene.durationInFrames}
          name={`VO-${scene.id}`}
        >
          <Audio src={staticFile(scene.audioFile)} volume={1.0} />
        </Sequence>
      ))}

      {/* 3. Scene transition air whooshes */}
      {transitionFrames.map((fromFrame, idx) => (
        <Sequence key={`whoosh-${idx}`} from={fromFrame} durationInFrames={16}>
          <Audio src={staticFile('audio/sfx-whoosh.wav')} volume={0.20} />
        </Sequence>
      ))}

      {/* 4. Subtle UI tactile clicks */}
      {clickOffsets.map((fromFrame, idx) => (
        <Sequence key={`click-${idx}`} from={fromFrame} durationInFrames={8}>
          <Audio src={staticFile('audio/sfx-click.wav')} volume={0.16} />
        </Sequence>
      ))}

      {/* 5. Stamp & redaction accents */}
      {stampOffsets.map((fromFrame, idx) => (
        <Sequence key={`stamp-${idx}`} from={fromFrame} durationInFrames={12}>
          <Audio src={staticFile('audio/sfx-stamp.wav')} volume={0.20} />
        </Sequence>
      ))}

      {/* 6. Warm M3 milestone chimes */}
      {chimeOffsets.map((fromFrame, idx) => (
        <Sequence key={`chime-${idx}`} from={fromFrame} durationInFrames={22}>
          <Audio src={staticFile('audio/sfx-chime.wav')} volume={0.22} />
        </Sequence>
      ))}
    </>
  );
};
