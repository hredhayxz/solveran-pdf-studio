import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { M3 } from '../theme';
import { BrandIcon, BrandMark } from './BrandMark';
import { SceneTransitions } from './SceneTransitions';

/**
 * SCENE 02 — ZERO UPLOAD ARCHITECTURE
 * Visualizes: Your Device -> Your Browser (WebAssembly) -> [X] Cloud Server
 */
export const PrivacyArchitectureScene: React.FC<{ durationInFrames: number }> = ({
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerSpring = spring({ frame, fps, config: { damping: 18, stiffness: 150 } });
  const node1Spring = spring({ frame: Math.max(0, frame - 10), fps, config: { damping: 16, stiffness: 140 } });
  const node2Spring = spring({ frame: Math.max(0, frame - 26), fps, config: { damping: 16, stiffness: 140 } });
  const node3Spring = spring({ frame: Math.max(0, frame - 44), fps, config: { damping: 16, stiffness: 140 } });
  const strikeProgress = interpolate(frame, [62, 92], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const pulseOffset = (frame * 5) % 180;

  return (
    <SceneTransitions durationInFrames={durationInFrames} variant="dark">
      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-start',
          padding: '64px 96px 110px 96px',
        }}
      >
        {/* Section Title */}
        <div
          style={{
            textAlign: 'center',
            opacity: headerSpring,
            transform: `translateY(${interpolate(headerSpring, [0, 1], [20, 0])}px)`,
            marginBottom: 46,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              background: 'rgba(56, 189, 248, 0.14)',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              borderRadius: 999,
              padding: '7px 22px',
              marginBottom: 16,
            }}
          >
            <BrandIcon name="shield" size={20} color="#38bdf8" />
            <span
              style={{
                fontFamily: M3.fonts.sans,
                fontSize: 15,
                fontWeight: 700,
                color: '#7dd3fc',
                letterSpacing: '0.1em',
              }}
            >
              ZERO-UPLOAD CLIENT-SIDE ARCHITECTURE
            </span>
          </div>
          <div
            style={{
              fontFamily: M3.fonts.bengali,
              fontSize: 44,
              fontWeight: 700,
              color: '#ffffff',
              lineHeight: 1.25,
            }}
          >
            সরাসরি আপনার Browser-এই সম্পন্ন হয় সম্পূর্ণ PDF প্রসেসিং
          </div>
        </div>

        {/* 3-Node Horizontal Architecture Diagram */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 26,
            width: '100%',
            marginBottom: 44,
          }}
        >
          {/* NODE 1: YOUR DEVICE */}
          <div
            style={{
              width: 430,
              minHeight: 330,
              borderRadius: 26,
              background: 'rgba(15, 23, 42, 0.88)',
              border: '1.5px solid rgba(96, 165, 250, 0.35)',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.42)',
              padding: '32px 28px',
              opacity: node1Spring,
              transform: `translateY(${interpolate(node1Spring, [0, 1], [30, 0])}px)`,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: 16,
                  background: 'rgba(11, 87, 208, 0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 20,
                }}
              >
                <BrandIcon name="install" size={32} color="#60a5fa" />
              </div>
              <div style={{ fontFamily: M3.fonts.bengali, fontSize: 28, fontWeight: 700, color: '#ffffff' }}>
                ১. আপনার ডিভাইস
              </div>
              <div
                style={{
                  fontFamily: M3.fonts.sans,
                  fontSize: 15,
                  fontWeight: 600,
                  color: '#93c5fd',
                  marginBottom: 14,
                }}
              >
                Your Laptop & Mobile Memory
              </div>
              <div style={{ fontFamily: M3.fonts.bengali, fontSize: 19, color: '#cbd5e1', lineHeight: 1.5 }}>
                ফাইল সিলেক্ট বা ড্রপ করার সাথে সাথে লোকাল RAM-এ ওপেন হয়।
              </div>
            </div>
            <div
              style={{
                background: 'rgba(52, 211, 153, 0.12)',
                border: '1px solid rgba(52, 211, 153, 0.35)',
                borderRadius: 12,
                padding: '9px 14px',
                fontFamily: M3.fonts.mono,
                fontSize: 13.5,
                color: '#6ee7b7',
              }}
            >
              ✓ Files Stay On-Device
            </div>
          </div>

          {/* Connector 1 -> 2 (Active High-Speed Local Stream) */}
          <div style={{ width: 110, position: 'relative', display: 'flex', alignItems: 'center' }}>
            <div
              style={{
                width: '100%',
                height: 6,
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.22)',
                overflow: 'hidden',
                position: 'relative',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: pulseOffset - 50,
                  width: 56,
                  height: 6,
                  borderRadius: 6,
                  background: 'linear-gradient(90deg, transparent, #38bdf8, #ffffff)',
                }}
              />
            </div>
          </div>

          {/* NODE 2: BROWSER + WEBASSEMBLY */}
          <div
            style={{
              width: 490,
              minHeight: 350,
              borderRadius: 28,
              background: 'linear-gradient(160deg, rgba(11, 87, 208, 0.35) 0%, rgba(15, 23, 42, 0.95) 100%)',
              border: '2px solid #38bdf8',
              boxShadow: '0 24px 70px rgba(11, 87, 208, 0.42)',
              padding: '32px 30px',
              opacity: node2Spring,
              transform: `scale(${interpolate(node2Spring, [0, 1], [0.92, 1])})`,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                <BrandMark size={58} glow={false} />
                <span
                  style={{
                    background: '#0b57d0',
                    color: '#ffffff',
                    fontFamily: M3.fonts.mono,
                    fontSize: 13,
                    fontWeight: 700,
                    padding: '6px 14px',
                    borderRadius: 999,
                  }}
                >
                  WebAssembly • 60 FPS
                </span>
              </div>
              <div style={{ fontFamily: M3.fonts.bengali, fontSize: 29, fontWeight: 700, color: '#ffffff' }}>
                ২. আপনার Browser ও WASM
              </div>
              <div
                style={{
                  fontFamily: M3.fonts.sans,
                  fontSize: 15,
                  fontWeight: 600,
                  color: '#7dd3fc',
                  marginBottom: 16,
                }}
              >
                In-Browser Native C++ & JS Engines
              </div>

              {/* Engine Chips */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {[
                  'pdf.js Raster & Text',
                  'pdf-lib Vector Engine',
                  'qpdf AES-256 WASM',
                  'Tesseract Bangla OCR',
                ].map((eng) => (
                  <div
                    key={eng}
                    style={{
                      background: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(168, 199, 250, 0.25)',
                      borderRadius: 10,
                      padding: '8px 12px',
                      fontFamily: M3.fonts.mono,
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: '#e2e8f0',
                    }}
                  >
                    ⚡ {eng}
                  </div>
                ))}
              </div>
            </div>

            <div
              style={{
                marginTop: 16,
                background: 'rgba(56, 189, 248, 0.16)',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                borderRadius: 12,
                padding: '9px 14px',
                fontFamily: M3.fonts.bengali,
                fontSize: 17,
                fontWeight: 600,
                color: '#e0f2fe',
                textAlign: 'center',
              }}
            >
              এডিট, সাইন, এনক্রিপশন ও OCR সবই ব্রাউজারের ভেতরে!
            </div>
          </div>

          {/* Connector 2 -X-> 3 (Severed Cloud Conduit) */}
          <div
            style={{
              width: 110,
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: '100%',
                borderTop: '3px dashed rgba(248, 113, 113, 0.40)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                width: 40,
                height: 40,
                borderRadius: '50%',
                background: '#991b1b',
                border: '2px solid #f87171',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: M3.fonts.sans,
                fontSize: 20,
                fontWeight: 800,
                color: '#ffffff',
                transform: `scale(${strikeProgress})`,
              }}
            >
              ✕
            </div>
          </div>

          {/* NODE 3: EXTERNAL CLOUD SERVER (CROSSED OUT) */}
          <div
            style={{
              width: 410,
              minHeight: 330,
              borderRadius: 26,
              background: 'rgba(30, 20, 28, 0.55)',
              border: '2px dashed rgba(248, 113, 113, 0.45)',
              padding: '32px 28px',
              opacity: node3Spring * 0.88,
              transform: `translateY(${interpolate(node3Spring, [0, 1], [30, 0])}px)`,
              position: 'relative',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: 16,
                  background: 'rgba(239, 68, 68, 0.16)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 20,
                }}
              >
                <BrandIcon name="cloud-off" size={32} color="#f87171" />
              </div>
              <div
                style={{
                  fontFamily: M3.fonts.bengali,
                  fontSize: 28,
                  fontWeight: 700,
                  color: '#fca5a5',
                  textDecoration: strikeProgress > 0.6 ? 'line-through' : 'none',
                }}
              >
                ৩. ক্লাউড সার্ভার
              </div>
              <div
                style={{
                  fontFamily: M3.fonts.sans,
                  fontSize: 15,
                  fontWeight: 600,
                  color: '#f87171',
                  marginBottom: 14,
                }}
              >
                No Backend • No File Storage
              </div>
              <div style={{ fontFamily: M3.fonts.bengali, fontSize: 19, color: '#cbd5e1', lineHeight: 1.5 }}>
                বাহ্যিক কোনো সার্ভারে এক বাইট ডেটাও পাঠানো বা সংরক্ষণ করা হয় না।
              </div>
            </div>

            <div
              style={{
                background: 'rgba(239, 68, 68, 0.18)',
                border: '1px solid rgba(248, 113, 113, 0.45)',
                borderRadius: 12,
                padding: '9px 14px',
                fontFamily: M3.fonts.mono,
                fontSize: 13.5,
                fontWeight: 700,
                color: '#fecaca',
              }}
            >
              0 Bytes Network Upload
            </div>

            {/* Animated Diagonal Red Strike Line */}
            <svg
              viewBox="0 0 410 330"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
            >
              <line
                x1="28"
                y1="302"
                x2={28 + 354 * strikeProgress}
                y2={302 - 274 * strikeProgress}
                stroke="#ef4444"
                strokeWidth="5"
                strokeLinecap="round"
                opacity={0.75}
              />
            </svg>
          </div>
        </div>
      </AbsoluteFill>
    </SceneTransitions>
  );
};
