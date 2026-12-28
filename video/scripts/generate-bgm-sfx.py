#!/usr/bin/env python3
"""
Synthesizes an original, copyright-safe, warm ambient SaaS soundtrack (48 kHz stereo WAV)
and subtle Material-style UI sound effects (click, whoosh, chime, stamp) so the video has
zero licensing issues and clean frequency separation beneath the Bengali voiceover.
"""

import math
import random
import struct
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "public" / "audio"
AUDIO_DIR.mkdir(parents=True, exist_ok=True)

SR = 48000


def write_stereo_wav(path: Path, samples_lr: list[tuple[float, float]]) -> None:
    buf = bytearray()
    pack = struct.pack
    for l_val, r_val in samples_lr:
        li = max(-32767, min(32767, int(l_val * 32767.0)))
        ri = max(-32767, min(32767, int(r_val * 32767.0)))
        buf.extend(pack("<hh", li, ri))
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(bytes(buf))


def generate_ambient_bgm(duration_sec: float = 125.0) -> None:
    """
    Warm D-major / B-minor modern SaaS ambient instrumental:
      - Deep warm sub foundation (below 110 Hz)
      - Detuned stereo lush chord pad (carved gently in 800 Hz - 3 kHz vocal band)
      - Soft crystalline marimba/glass pulse on 8th-note grid (100 BPM = 0.3s per 8th)
    """
    total_samples = int(duration_sec * SR)

    # 4-chord progression, 4.8s (16 eighth-notes @ 100 BPM) per chord = 19.2s cycle
    chord_len = 4.8
    chords = [
        # Dmaj9: D2 bass, A3, D4, F#4, E5
        {"bass": 73.42, "pad": [220.00, 293.66, 369.99], "arp": [587.33, 659.25, 739.99, 880.00]},
        # Bm11: B1 bass, F#3, B3, D4, E5
        {"bass": 61.74, "pad": [185.00, 246.94, 293.66], "arp": [493.88, 587.33, 659.25, 739.99]},
        # Gmaj9: G1 bass, G3, B3, D4, A4
        {"bass": 49.00, "pad": [196.00, 246.94, 293.66], "arp": [440.00, 493.88, 587.33, 739.99]},
        # Asus4 -> Aadd9: A1 bass, E3, A3, C#4, E5
        {"bass": 55.00, "pad": [164.81, 220.00, 277.18], "arp": [440.00, 554.37, 659.25, 880.00]},
    ]

    step_dur = 0.30  # 100 BPM eighth note
    two_pi = 2.0 * math.pi
    samples: list[tuple[float, float]] = []

    for n in range(total_samples):
        t = n / SR
        chord_idx = int(t / chord_len) % len(chords)
        chord_pos = (t % chord_len) / chord_len
        chord = chords[chord_idx]

        # Smooth chord envelope so transitions cross-breathe without clicks
        chord_env = math.sin(math.pi * min(1.0, chord_pos / 0.12)) if chord_pos < 0.12 else (
            math.sin(math.pi * 0.5 * ((1.0 - chord_pos) / 0.12)) if chord_pos > 0.88 else 1.0
        )

        # 1. Warm sub-bass
        bf = chord["bass"]
        bass = 0.22 * chord_env * (math.sin(two_pi * bf * t) + 0.25 * math.sin(two_pi * bf * 2.0 * t))

        # 2. Stereo detuned warm pad
        pad_l = 0.0
        pad_r = 0.0
        lfo = 0.88 + 0.12 * math.sin(two_pi * 0.22 * t)
        for i, pf in enumerate(chord["pad"]):
            detune = 1.0018 if i % 2 == 0 else 0.9982
            pad_l += math.sin(two_pi * pf * detune * t + i * 0.7)
            pad_r += math.sin(two_pi * (pf / detune) * t + i * 1.3)
            # Subtle 2nd harmonic warmth
            pad_l += 0.18 * math.sin(two_pi * pf * 2.0 * t)
            pad_r += 0.18 * math.sin(two_pi * pf * 2.001 * t)
        pad_l *= 0.085 * chord_env * lfo
        pad_r *= 0.085 * chord_env * lfo

        # 3. Gentle glass-marimba arpeggio pulse
        step_idx = int(t / step_dur)
        step_t = t - step_idx * step_dur
        arp_notes = chord["arp"]
        af = arp_notes[(step_idx * 3 + chord_idx) % len(arp_notes)]
        # Soft attack (6ms) + smooth exponential decay
        arp_attack = min(1.0, step_t / 0.006)
        arp_env = arp_attack * math.exp(-step_t * 9.5)
        # Skip occasional beats for musical breathing
        accent = 0.0 if (step_idx % 8 == 7) else (1.0 if step_idx % 2 == 0 else 0.55)
        arp_sig = 0.085 * accent * arp_env * (
            math.sin(two_pi * af * t) + 0.15 * math.sin(two_pi * af * 2.0 * t) * math.exp(-step_t * 18.0)
        )
        pan = 0.5 + 0.32 * math.sin(step_idx * 1.1)

        # Global fade-in (1.2s) and fade-out (2.5s)
        master_env = min(1.0, t / 1.2) * min(1.0, max(0.0, (duration_sec - t) / 2.5))

        out_l = (bass + pad_l + arp_sig * pan) * master_env
        out_r = (bass + pad_r + arp_sig * (1.0 - pan)) * master_env
        samples.append((out_l, out_r))

    out_path = AUDIO_DIR / "bgm-ambient.wav"
    write_stereo_wav(out_path, samples)
    print(f"Generated original ambient soundtrack -> {out_path} ({duration_sec:.1f}s)")


def generate_sfx() -> None:
    two_pi = 2.0 * math.pi
    rng = random.Random(42)

    # 1. Soft UI Click (45ms tactile tap)
    click_samples = []
    for n in range(int(0.045 * SR)):
        t = n / SR
        freq = 520.0 + 1150.0 * math.exp(-t * 140.0)
        env = min(1.0, t / 0.0015) * math.exp(-t * 95.0)
        val = 0.42 * env * math.sin(two_pi * freq * t)
        click_samples.append((val, val))
    write_stereo_wav(AUDIO_DIR / "sfx-click.wav", click_samples)

    # 2. Smooth Air Whoosh (340ms transition sweep)
    whoosh_samples = []
    lp_l = 0.0
    lp_r = 0.0
    bp_l = 0.0
    bp_r = 0.0
    dur = 0.34
    for n in range(int(dur * SR)):
        t = n / SR
        u = t / dur
        env = math.sin(math.pi * u) ** 1.6
        cutoff = 0.02 + 0.14 * math.sin(math.pi * u)
        nl = rng.uniform(-1.0, 1.0)
        nr = rng.uniform(-1.0, 1.0)
        lp_l += cutoff * (nl - lp_l)
        lp_r += cutoff * (nr - lp_r)
        bp_l += 0.015 * (lp_l - bp_l)
        bp_r += 0.015 * (lp_r - bp_r)
        val_l = 0.34 * env * (lp_l - bp_l) * (0.7 + 0.3 * (1.0 - u))
        val_r = 0.34 * env * (lp_r - bp_r) * (0.7 + 0.3 * u)
        whoosh_samples.append((val_l, val_r))
    write_stereo_wav(AUDIO_DIR / "sfx-whoosh.wav", whoosh_samples)

    # 3. Warm M3 Success Chime (520ms two-note harmonic bell: D5 -> A5)
    chime_samples = []
    for n in range(int(0.55 * SR)):
        t = n / SR
        env1 = min(1.0, t / 0.005) * math.exp(-t * 7.5)
        n1 = 0.22 * env1 * (math.sin(two_pi * 587.33 * t) + 0.2 * math.sin(two_pi * 1174.66 * t))
        n2 = 0.0
        if t >= 0.085:
            t2 = t - 0.085
            env2 = min(1.0, t2 / 0.005) * math.exp(-t2 * 6.0)
            n2 = 0.24 * env2 * (math.sin(two_pi * 880.0 * t2) + 0.18 * math.sin(two_pi * 1760.0 * t2))
        chime_samples.append((n1 + n2 * 0.9, n1 * 0.9 + n2))
    write_stereo_wav(AUDIO_DIR / "sfx-chime.wav", chime_samples)

    # 4. Crisp Stamp / Lock Thud (120ms low-mid punch)
    stamp_samples = []
    for n in range(int(0.12 * SR)):
        t = n / SR
        freq = 110.0 + 260.0 * math.exp(-t * 65.0)
        env = min(1.0, t / 0.002) * math.exp(-t * 36.0)
        noise = rng.uniform(-0.25, 0.25) * math.exp(-t * 90.0)
        val = 0.40 * env * (math.sin(two_pi * freq * t) + noise)
        stamp_samples.append((val, val))
    write_stereo_wav(AUDIO_DIR / "sfx-stamp.wav", stamp_samples)

    print("Generated UI sound effects -> sfx-click.wav, sfx-whoosh.wav, sfx-chime.wav, sfx-stamp.wav")


if __name__ == "__main__":
    generate_ambient_bgm(125.0)
    generate_sfx()
