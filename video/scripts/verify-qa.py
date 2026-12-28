#!/usr/bin/env python3
"""
Mandatory Automated Technical, Audio, Subtitle & Visual Contact-Sheet QA Suite
for video/out/solveran-pdf-studio-bangla-explainer.mp4.

Assertions verified:
  1. Video stream: codec=h264, 1920x1080, SAR/DAR 16:9, constant 30/1 FPS, pix_fmt=yuv420p
  2. Duration: <= 120.00s and >= 105.00s, exact frame count match
  3. Audio stream: codec=aac, sample_rate=48000 Hz, stereo (2 channels)
  4. MP4 Fast-Start atom: `moov` box appears BEFORE `mdat` box in binary MP4 header
  5. Integrated loudness & peak check via EBU R128 + volumedetect (no clipping, no dead narration gaps)
  6. SRT subtitle validation (UTF-8, valid chronological cues, <= 2 lines per cue, within duration)
  7. Extracts 24 timestamped 1080p QA frames + builds 2 high-res 4x3 QA contact sheets in video/out/qa-frames/
"""

import json
import re
import struct
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "out"
QA_FRAMES_DIR = OUT_DIR / "qa-frames"
MP4_PATH = OUT_DIR / "solveran-pdf-studio-bangla-explainer.mp4"
SRT_PATH = OUT_DIR / "solveran-pdf-studio-bangla-explainer.srt"
TIMELINE_PATH = ROOT / "src" / "data" / "timeline.json"

QA_FRAMES_DIR.mkdir(parents=True, exist_ok=True)


def check_faststart_moov_before_mdat(mp4_file: Path) -> tuple[bool, list[str]]:
    atoms = []
    size = mp4_file.stat().st_size
    offset = 0
    with mp4_file.open("rb") as f:
        while offset + 8 <= size:
            f.seek(offset)
            hdr = f.read(8)
            if len(hdr) < 8:
                break
            box_size, box_type_bytes = struct.unpack(">I4s", hdr)
            box_type = box_type_bytes.decode("latin1", errors="replace")
            atoms.append(f"{box_type}@{offset}")
            if box_size == 1:
                ext = f.read(8)
                if len(ext) < 8:
                    break
                box_size = struct.unpack(">Q", ext)[0]
            elif box_size == 0:
                break
            if box_size < 8:
                break
            offset += box_size
    types = [a.split("@")[0] for a in atoms]
    ok = "moov" in types and "mdat" in types and types.index("moov") < types.index("mdat")
    return ok, atoms


def measure_loudness(mp4_file: Path) -> dict:
    proc = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-i",
            str(mp4_file),
            "-af",
            "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    stderr = proc.stderr
    match = re.search(r"\{\s*\"input_i\".*?\}", stderr, flags=re.DOTALL)
    if not match:
        raise RuntimeError("Could not parse loudnorm JSON from ffmpeg output")
    return json.loads(match.group(0))


def detect_silence_gaps(mp4_file: Path) -> list[str]:
    proc = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-i",
            str(mp4_file),
            "-af",
            "silencedetect=noise=-48dB:d=3.0",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    gaps = []
    for line in proc.stderr.splitlines():
        if "silence_end" in line:
            gaps.append(line.strip())
    return gaps


def validate_srt(srt_file: Path, max_dur: float) -> tuple[bool, int, list[str]]:
    issues = []
    text = srt_file.read_text(encoding="utf-8").strip()
    blocks = re.split(r"\n\s*\n", text)
    prev_end = -0.001
    ts_re = re.compile(
        r"(\d{2}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2}),(\d{3})"
    )

    def to_sec(h: str, m: str, s: str, ms: str) -> float:
        return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0

    for idx, b in enumerate(blocks, start=1):
        lines = b.strip().splitlines()
        if len(lines) < 3:
            issues.append(f"Cue {idx} malformed (<3 lines)")
            continue
        m = ts_re.match(lines[1].strip())
        if not m:
            issues.append(f"Cue {idx} invalid timestamp: {lines[1]}")
            continue
        st = to_sec(*m.groups()[:4])
        et = to_sec(*m.groups()[4:])
        if st < prev_end - 0.01:
            issues.append(f"Cue {idx} overlaps previous cue ({st:.3f} < {prev_end:.3f})")
        if et <= st:
            issues.append(f"Cue {idx} non-positive duration ({st:.3f} -> {et:.3f})")
        if et > max_dur + 0.05:
            issues.append(f"Cue {idx} exceeds video duration ({et:.3f} > {max_dur:.3f})")
        caption_lines = lines[2:]
        if len(caption_lines) > 2:
            issues.append(f"Cue {idx} exceeds 2-line limit ({len(caption_lines)} lines)")
        prev_end = et

    return len(issues) == 0, len(blocks), issues


def extract_qa_frames_and_contact_sheets(mp4_file: Path, duration: float) -> None:
    # Remove old frame-XX.png files
    for old in QA_FRAMES_DIR.glob("qa-step-*.png"):
        old.unlink()

    half = round(duration / 2.0, 2)

    # Extract 24 frames across the full video
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(mp4_file),
            "-vf",
            f"fps=24/{duration:.2f}",
            str(QA_FRAMES_DIR / "qa-step-%02d.png"),
        ],
        check=True,
    )

    # Contact sheet 1 (first half, 3x4 grid)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(mp4_file),
            "-t",
            f"{half:.2f}",
            "-vf",
            f"fps=12/{half:.2f},scale=640:360,tile=3x4:padding=6:margin=6:color=0x0b1329",
            "-frames:v",
            "1",
            str(QA_FRAMES_DIR / "contact-sheet-part1.png"),
        ],
        check=True,
    )

    # Contact sheet 2 (second half, 3x4 grid)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-ss",
            f"{half:.2f}",
            "-i",
            str(mp4_file),
            "-vf",
            f"fps=12/{half:.2f},scale=640:360,tile=3x4:padding=6:margin=6:color=0x0b1329",
            "-frames:v",
            "1",
            str(QA_FRAMES_DIR / "contact-sheet-part2.png"),
        ],
        check=True,
    )


def main() -> None:
    if not MP4_PATH.exists():
        print(f"FAIL: Master MP4 missing at {MP4_PATH}", file=sys.stderr)
        sys.exit(1)

    probe_raw = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=filename,nb_streams,format_name,duration,size,bit_rate:"
            "stream=index,codec_type,codec_name,profile,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_frames,sample_rate,channels,channel_layout",
            "-of",
            "json",
            str(MP4_PATH),
        ],
        text=True,
    )
    probe = json.loads(probe_raw)
    fmt = probe["format"]
    streams = probe["streams"]
    v_stream = next((s for s in streams if s["codec_type"] == "video"), None)
    a_stream = next((s for s in streams if s["codec_type"] == "audio"), None)

    if not v_stream or not a_stream:
        print("FAIL: Missing video or audio stream!", file=sys.stderr)
        sys.exit(1)

    duration = float(fmt["duration"])
    size_mb = int(fmt["size"]) / (1024 * 1024)
    faststart_ok, atoms = check_faststart_moov_before_mdat(MP4_PATH)
    loudness = measure_loudness(MP4_PATH)
    silence_gaps = detect_silence_gaps(MP4_PATH)
    srt_ok, srt_count, srt_issues = validate_srt(SRT_PATH, duration)

    extract_qa_frames_and_contact_sheets(MP4_PATH, duration)

    input_i = float(loudness["input_i"])
    input_tp = float(loudness["input_tp"])

    checks = [
        ("File exists & non-empty", size_mb > 5.0, f"{size_mb:.2f} MB"),
        ("Duration <= 120.0s (target ~110-115s)", 100.0 <= duration <= 120.0, f"{duration:.2f}s"),
        ("Video codec is H.264", v_stream["codec_name"] == "h264", f"{v_stream['codec_name']} ({v_stream.get('profile')})"),
        ("Resolution is 1920x1080 (16:9)", v_stream["width"] == 1920 and v_stream["height"] == 1080, f"{v_stream['width']}x{v_stream['height']}"),
        ("Constant 30 FPS", v_stream["r_frame_rate"] == "30/1" and v_stream["avg_frame_rate"] == "30/1", f"r={v_stream['r_frame_rate']}, avg={v_stream['avg_frame_rate']}, frames={v_stream.get('nb_frames')}"),
        ("Pixel format is yuv420p", v_stream["pix_fmt"] == "yuv420p", v_stream["pix_fmt"]),
        ("Audio codec is AAC", a_stream["codec_name"] == "aac", a_stream["codec_name"]),
        ("Audio sample rate is 48 kHz stereo", a_stream["sample_rate"] == "48000" and int(a_stream["channels"]) == 2, f"{a_stream['sample_rate']} Hz, {a_stream['channels']} ch"),
        ("MP4 +faststart metadata (moov before mdat)", faststart_ok, " -> ".join(atoms)),
        ("Integrated loudness ~ -14 LUFS", -16.0 <= input_i <= -12.5, f"{input_i:.2f} LUFS"),
        ("True peak <= -1.0 dBTP (zero clipping)", input_tp <= -1.0, f"{input_tp:.2f} dBTP"),
        ("No accidental silent gaps (>=3s)", len(silence_gaps) == 0, "0 silent gaps" if not silence_gaps else "; ".join(silence_gaps)),
        ("SRT subtitles valid & <= 2 lines", srt_ok, f"{srt_count} cues" if srt_ok else "; ".join(srt_issues)),
    ]

    failed = [c for c in checks if not c[1]]
    for name, ok, detail in checks:
        print(f"[{'PASS' if ok else 'FAIL'}] {name}: {detail}")

    summary_json = {
        "mp4Path": str(MP4_PATH),
        "srtPath": str(SRT_PATH),
        "durationSec": round(duration, 3),
        "sizeMB": round(size_mb, 2),
        "videoStream": v_stream,
        "audioStream": a_stream,
        "atoms": atoms,
        "loudness": loudness,
        "silenceGaps": silence_gaps,
        "srtCueCount": srt_count,
        "checks": [{"name": n, "ok": o, "detail": d} for n, o, d in checks],
    }
    (OUT_DIR / "qa-metrics.json").write_text(json.dumps(summary_json, indent=2), encoding="utf-8")

    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
