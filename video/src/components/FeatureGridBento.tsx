import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import timelineData from '../data/timeline.json';
import { M3 } from '../theme';
import { BrandIcon } from './BrandMark';

export interface BentoItem {
  id: string;
  icon: string;
  titleBn: string;
  toolsEn: string;
  highlightTag: string;
  activeFrom: number;
  activeTo: number;
}

const BENTO_PILLARS: BentoItem[] = [
  {
    id: 'security',
    icon: 'lock',
    titleBn: 'AES-256 সিকিউরিটি',
    toolsEn: 'Unlock PDF • Protect PDF',
    highlightTag: '256-bit Encryption',
    activeFrom: 0.0,
    activeTo: 0.27,
  },
  {
    id: 'organize',
    icon: 'merge',
    titleBn: 'মার্জ, স্প্লিট ও এক্সট্রাক্ট',
    toolsEn: 'Merge • Split • Extract • Numbers',
    highlightTag: 'Multi-File ZIP & PDF',
    activeFrom: 0.27,
    activeTo: 0.50,
  },
  {
    id: 'compress',
    icon: 'compress',
    titleBn: 'স্মার্ট PDF কমপ্রেশন',
    toolsEn: 'Low • Medium • High Presets',
    highlightTag: 'Up to 85%+ Size Saved',
    activeFrom: 0.50,
    activeTo: 0.74,
  },
  {
    id: 'ocr-convert',
    icon: 'ocr',
    titleBn: 'কনভার্টার ও বাংলা OCR',
    toolsEn: 'PDF ⇄ Images • Watermark • বাংলা OCR',
    highlightTag: 'Bengali + 8 Langs',
    activeFrom: 0.73,
    activeTo: 1.01,
  },
];

/**
 * Animated Material 3 Bento Sidebar synced to the Scene 06 11-Tool Quick Toolbox montage.
 */
export const FeatureGridBento: React.FC<{ durationInFrames: number }> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = frame / Math.max(1, durationInFrames - 1);

  const s6 = timelineData.scenes[5];
  const totalSec = durationInFrames / fps;
  const p2 = ((s6?.clauses[1]?.localStartSec ?? 4.0) + 2.8) / totalSec;
  const p3 = ((s6?.clauses[2]?.localStartSec ?? 10.0) + 0.2) / totalSec;
  const p4 = ((s6?.clauses[3]?.localStartSec ?? 15.8) + 0.2) / totalSec;

  const pillars: BentoItem[] = [
    { ...BENTO_PILLARS[0], activeFrom: 0.0, activeTo: p2 },
    { ...BENTO_PILLARS[1], activeFrom: p2, activeTo: p3 },
    { ...BENTO_PILLARS[2], activeFrom: p3, activeTo: p4 },
    { ...BENTO_PILLARS[3], activeFrom: p4, activeTo: 1.01 },
  ];

  return (
    <div
      style={{
        position: 'absolute',
        left: 52,
        top: 56,
        width: 440,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        zIndex: 30,
      }}
    >
      <div style={{ marginBottom: 4 }}>
        <div
          style={{
            fontFamily: M3.fonts.sans,
            fontSize: 13.5,
            fontWeight: 700,
            color: '#38bdf8',
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
          }}
        >
          11-Tool Quick Toolbox
        </div>
        <div
          style={{
            fontFamily: M3.fonts.bengali,
            fontSize: 32,
            fontWeight: 700,
            color: '#ffffff',
            lineHeight: 1.25,
          }}
        >
          ১১টি শক্তিশালী কুইক টুল
        </div>
      </div>

      {pillars.map((item, idx) => {
        const cardSpring = spring({
          frame: Math.max(0, frame - idx * 6),
          fps,
          config: { damping: 18, stiffness: 160 },
        });
        const isActive = progress >= item.activeFrom && progress < item.activeTo;

        return (
          <div
            key={item.id}
            style={{
              opacity: cardSpring,
              transform: `translateX(${interpolate(cardSpring, [0, 1], [-28, 0])}px) scale(${isActive ? 1.03 : 0.985})`,
              background: isActive
                ? 'linear-gradient(135deg, rgba(11, 87, 208, 0.48) 0%, rgba(15, 23, 42, 0.95) 100%)'
                : 'rgba(15, 23, 42, 0.80)',
              border: isActive
                ? '2px solid #38bdf8'
                : '1px solid rgba(168, 199, 250, 0.20)',
              boxShadow: isActive ? '0 18px 44px rgba(11, 87, 208, 0.40)' : 'none',
              borderRadius: 20,
              padding: '18px 20px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 16,
            }}
          >
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: 13,
                background: isActive ? '#0b57d0' : 'rgba(168, 199, 250, 0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <BrandIcon name={item.icon} size={24} color={isActive ? '#ffffff' : '#93c5fd'} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span
                  style={{
                    fontFamily: M3.fonts.bengali,
                    fontSize: 21,
                    fontWeight: 700,
                    color: '#ffffff',
                  }}
                >
                  {item.titleBn}
                </span>
                <span
                  style={{
                    fontFamily: M3.fonts.mono,
                    fontSize: 11,
                    fontWeight: 700,
                    color: isActive ? '#041e49' : '#93c5fd',
                    background: isActive ? '#7dd3fc' : 'rgba(56, 189, 248, 0.14)',
                    padding: '3px 10px',
                    borderRadius: 999,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {item.highlightTag}
                </span>
              </div>
              <div
                style={{
                  fontFamily: M3.fonts.sans,
                  fontSize: 13.5,
                  fontWeight: 500,
                  color: '#cbd5e1',
                  marginTop: 4,
                }}
              >
                {item.toolsEn}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
