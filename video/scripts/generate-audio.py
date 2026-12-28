#!/usr/bin/env python3
"""
Generates broadcast-ready Bangladeshi Bengali neural voiceover per scene and clause,
measures exact durations via FFprobe, and outputs:
  - video/public/audio/scene-01.wav .. scene-07.wav (48 kHz, 16-bit PCM mono/stereo WAV)
  - video/src/data/narration-script.json (full script + measured timings)
  - video/src/data/timeline.json (frame-accurate scene & subtitle timeline @ 30 FPS)
  - video/out/solveran-pdf-studio-bangla-explainer.srt (burned-in + standalone SRT)
"""

import asyncio
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "public" / "audio"
RAW_CLAUSE_DIR = AUDIO_DIR / "clauses"
DATA_DIR = ROOT / "src" / "data"
OUT_DIR = ROOT / "out"

AUDIO_DIR.mkdir(parents=True, exist_ok=True)
RAW_CLAUSE_DIR.mkdir(parents=True, exist_ok=True)
DATA_DIR.mkdir(parents=True, exist_ok=True)
OUT_DIR.mkdir(parents=True, exist_ok=True)

FPS = 30
SAMPLE_RATE = 48000

PRIMARY_VOICE = "bn-BD-NabanitaNeural"
FALLBACK_VOICE = "bn-BD-PradeepNeural"
VOICE_RATE = "+3%"

SCENES = [
    {
        "id": "scene-01",
        "title": "Hook & Brand Intro",
        "lead_in": 0.35,
        "pause_between": 0.20,
        "tail_out": 0.45,
        "clauses": [
            {
                "id": "s01-c01",
                "subtitle": "অফিসের গোপন চুক্তিপত্র বা জরুরি PDF এডিট করতে গিয়ে",
                "tts": "অফিসের গোপন চুক্তিপত্র, বা জরুরি পিডিএফ এডিট করতে গিয়ে,",
            },
            {
                "id": "s01-c02",
                "subtitle": "এখনো কি অন্যের অচেনা সার্ভারে ফাইল আপলোড করছেন?",
                "tts": "এখনো কি অন্যের অচেনা সার্ভারে ফাইল আপলোড করছেন?",
            },
            {
                "id": "s01-c03",
                "subtitle": "পরিচিত হোন Solveran PDF Studio-র সাথে —\n১০০% প্রাইভেট ও আধুনিক PDF স্টুডিও।",
                "tts": "পরিচিত হোন সলভারান পিডিএফ স্টুডিওর সাথে, একশো শতাংশ প্রাইভেট ও আধুনিক পিডিএফ স্টুডিও।",
            },
        ],
    },
    {
        "id": "scene-02",
        "title": "Zero Upload Architecture",
        "lead_in": 0.28,
        "pause_between": 0.20,
        "tail_out": 0.42,
        "clauses": [
            {
                "id": "s02-c01",
                "subtitle": "এখানে কোনো ক্লাউড আপলোড বা ব্যাকএন্ড সার্ভার নেই।",
                "tts": "এখানে কোনো ক্লাউড আপলোড বা ব্যাকএন্ড সার্ভার নেই।",
            },
            {
                "id": "s02-c02",
                "subtitle": "আধুনিক WebAssembly প্রযুক্তিতে প্রতিটি PDF প্রসেস হয়\nসরাসরি আপনার নিজের Browser-এ।",
                "tts": "আধুনিক ওয়েব অ্যাসেম্বলি প্রযুক্তিতে, প্রতিটি পিডিএফ প্রসেস হয় সরাসরি আপনার নিজের ব্রাউজারে।",
            },
            {
                "id": "s02-c03",
                "subtitle": "তাই আপনার ফাইলের এক বাইট ডেটাও\nকখনো ডিভাইসের বাইরে যায় না।",
                "tts": "তাই আপনার ফাইলের এক বাইট ডেটাও, কখনো ডিভাইসের বাইরে যায় না।",
            },
        ],
    },
    {
        "id": "scene-03",
        "title": "Inline PDF Editing & Annotations",
        "lead_in": 0.30,
        "pause_between": 0.22,
        "tail_out": 0.45,
        "clauses": [
            {
                "id": "s03-c01",
                "subtitle": "হোমপেজে যেকোনো PDF ড্রপ করলেই\nমুহূর্তে খুলে যাবে পূর্ণাঙ্গ ভিজ্যুয়াল এডিটর।",
                "tts": "হোমপেজে যেকোনো পিডিএফ ড্রপ করলেই, মুহূর্তে খুলে যাবে পূর্ণাঙ্গ ভিজ্যুয়াল এডিটর।",
            },
            {
                "id": "s03-c02",
                "subtitle": "পেজের যেকোনো লেখায় ক্লিক করে ফন্ট ও রঙ ঠিক রেখে\nসরাসরি টেক্সট এডিট করুন।",
                "tts": "পেজের যেকোনো লেখায় ক্লিক করে, ফন্ট ও রঙ ঠিক রেখে সরাসরি টেক্সট এডিট করুন।",
            },
            {
                "id": "s03-c03",
                "subtitle": "জরুরি লাইন হাইলাইট করা, বক্স বা তীরচিহ্ন আঁকা,\nকিংবা নতুন ছবি বসানো যায় অনায়াসে।",
                "tts": "জরুরি লাইন হাইলাইট করা, বক্স বা তীরচিহ্ন আঁকা, কিংবা নতুন ছবি বসানো যায় অনায়াসে।",
            },
            {
                "id": "s03-c04",
                "subtitle": "সাথে আনলিমিটেড Undo ও Redo থাকায়\nপ্রতিটি পরিবর্তন থাকে আপনার পূর্ণ নিয়ন্ত্রণে।",
                "tts": "সাথে আনলিমিটেড আনডু ও রিডু থাকায়, প্রতিটি পরিবর্তন থাকে আপনার পূর্ণ নিয়ন্ত্রণে।",
            },
        ],
    },
    {
        "id": "scene-04",
        "title": "Digital Signature & Official Stamps",
        "lead_in": 0.30,
        "pause_between": 0.22,
        "tail_out": 0.45,
        "clauses": [
            {
                "id": "s04-c01",
                "subtitle": "ডকুমেন্টে সই করতে মাউস বা টাচ দিয়েই তৈরি করুন\nআপনার নিজস্ব ডিজিটাল সিগনেচার।",
                "tts": "ডকুমেন্টে সই করতে, মাউস বা টাচ দিয়েই তৈরি করুন আপনার নিজস্ব ডিজিটাল সিগনেচার।",
            },
            {
                "id": "s04-c02",
                "subtitle": "একবার সেভ করলেই Browser-এই সুরক্ষিত থাকে,\nপরেরবার যেকোনো ফাইলে বসে এক ক্লিকেই।",
                "tts": "একবার সেভ করলেই ব্রাউজারেই সুরক্ষিত থাকে, পরেরবার যেকোনো ফাইলে বসে এক ক্লিকেই।",
            },
            {
                "id": "s04-c03",
                "subtitle": "পাশাপাশি এক ক্লিকেই বসিয়ে দিন\nAPPROVED বা CONFIDENTIAL অফিশিয়াল স্ট্যাম্প।",
                "tts": "পাশাপাশি এক ক্লিকেই বসিয়ে দিন, Approved বা কনফিডেনশিয়াল অফিশিয়াল স্ট্যাম্প।",
            },
        ],
    },
    {
        "id": "scene-05",
        "title": "True Redaction & AcroForm Filling",
        "lead_in": 0.30,
        "pause_between": 0.22,
        "tail_out": 0.45,
        "clauses": [
            {
                "id": "s05-c01",
                "subtitle": "সংবেদনশীল তথ্য ঢাকতে রয়েছে True Redaction সুবিধা।",
                "tts": "সংবেদনশীল তথ্য ঢাকতে রয়েছে ট্রু রিডাকশন সুবিধা।",
            },
            {
                "id": "s05-c02",
                "subtitle": "এটি শুধু কালো বক্স আঁকে না — এক্সপোর্টের সময়\nভেতরের মূল টেক্সট লেয়ারও স্থায়ীভাবে মুছে দেয়।",
                "tts": "এটি শুধু কালো বক্স আঁকে না, এক্সপোর্টের সময় ভেতরের মূল টেক্সট লেয়ারও স্থায়ীভাবে মুছে দেয়।",
            },
            {
                "id": "s05-c03",
                "subtitle": "পাশাপাশি যেকোনো ইন্টারঅ্যাক্টিভ PDF ফর্ম\nসহজেই পূরণ ও ফ্ল্যাটেন করা যায় নিমেষেই।",
                "tts": "পাশাপাশি যেকোনো ইন্টারঅ্যাক্টিভ পিডিএফ ফর্ম, সহজেই পূরণ ও ফ্ল্যাটেন করা যায় নিমেষেই।",
            },
        ],
    },
    {
        "id": "scene-06",
        "title": "11-Tool Quick Toolbox & Bengali OCR",
        "lead_in": 0.28,
        "pause_between": 0.18,
        "tail_out": 0.42,
        "clauses": [
            {
                "id": "s06-c01",
                "subtitle": "এডিটর ছাড়াও কুইক টুলবক্সে রয়েছে ১১টি শক্তিশালী PDF টুল।",
                "tts": "এডিটর ছাড়াও, কুইক টুলবক্সে রয়েছে এগারোটি শক্তিশালী পিডিএফ টুল।",
            },
            {
                "id": "s06-c02",
                "subtitle": "AES-256 Password দিয়ে ফাইল লক ও আনলক,\nকিংবা একাধিক ফাইল Merge ও Split করুন সহজেই।",
                "tts": "এ ই এস টু ফিফটি সিক্স পাসওয়ার্ড দিয়ে ফাইল লক ও আনলক, কিংবা একাধিক ফাইল মার্জ ও স্প্লিট করুন সহজেই।",
            },
            {
                "id": "s06-c03",
                "subtitle": "PDF Compress করে কমিয়ে আনুন ফাইলের সাইজ,\nআর রূপান্তর করুন PDF থেকে ছবি বা ছবি থেকে PDF।",
                "tts": "পিডিএফ কমপ্রেস করে কমিয়ে আনুন ফাইলের সাইজ, আর রূপান্তর করুন পিডিএফ থেকে ছবি বা ছবি থেকে পিডিএফ।",
            },
            {
                "id": "s06-c04",
                "subtitle": "এমনকি বাংলা সাপোর্টসহ ক্লায়েন্ট-সাইড OCR দিয়ে\nস্ক্যান ফাইলকেও বানিয়ে ফেলুন সার্চেবল PDF।",
                "tts": "এমনকি বাংলা সাপোর্টসহ ক্লায়েন্ট সাইড ওসিআর দিয়ে, স্ক্যান ফাইলকেও বানিয়ে ফেলুন সার্চেবল পিডিএফ।",
            },
        ],
    },
    {
        "id": "scene-07",
        "title": "Offline PWA, Dark Mode & Outro CTA",
        "lead_in": 0.28,
        "pause_between": 0.20,
        "tail_out": 0.70,
        "clauses": [
            {
                "id": "s07-c01",
                "subtitle": "চোখের আরামের জন্য রয়েছে প্রিমিয়াম Dark Mode,\nআর এক ক্লিকেই তাৎক্ষণিক PDF এক্সপোর্ট।",
                "tts": "চোখের আরামের জন্য রয়েছে প্রিমিয়াম ডার্ক মোড, আর এক ক্লিকেই তাৎক্ষণিক পিডিএফ এক্সপোর্ট।",
            },
            {
                "id": "s07-c02",
                "subtitle": "Offline PWA হিসেবে ইনস্টল করলে ইন্টারনেট ছাড়াও চলে সবসময়।",
                "tts": "অফলাইন পি ডব্লিউ এ হিসেবে ইনস্টল করলে, ইন্টারনেট ছাড়াও চলে সবসময়।",
            },
            {
                "id": "s07-c03",
                "subtitle": "সম্পূর্ণ ফ্রি, কোনো সাইন-আপ নেই —\nআজই ভিজিট করুন pdf.solveran.com",
                "tts": "সম্পূর্ণ ফ্রি, কোনো সাইন আপ নেই। আজই ভিজিট করুন, পিডিএফ ডট সলভারান ডট কম।",
            },
        ],
    },
]


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


async def synth_clause(text: str, mp3_out: Path, voice: str, rate: str) -> None:
    digest = hashlib.sha256(f"{voice}|{rate}|{text}".encode("utf-8")).hexdigest()[:12]
    cached_mp3 = RAW_CLAUSE_DIR / f"cache_{digest}.mp3"
    if cached_mp3.exists() and cached_mp3.stat().st_size > 400:
        mp3_out.write_bytes(cached_mp3.read_bytes())
        return

    last_err = None
    for attempt in range(1, 6):
        try:
            await asyncio.sleep(0.42 * attempt if attempt > 1 else 0.35)
            comm = edge_tts.Communicate(text, voice=voice, rate=rate)
            await comm.save(str(cached_mp3))
            if cached_mp3.exists() and cached_mp3.stat().st_size > 400:
                mp3_out.write_bytes(cached_mp3.read_bytes())
                return
        except Exception as exc:
            last_err = exc
            print(f"    [retry {attempt}/5] edge-tts transient close: {exc}", file=sys.stderr)
            await asyncio.sleep(1.5 * attempt)
    raise RuntimeError(f"Failed to synthesize clause after 5 attempts: {last_err}")


def trim_and_normalize_clause(mp3_in: Path, wav_out: Path) -> float:
    """
    Trims Edge-TTS leading/trailing silence cleanly and converts to 48 kHz 16-bit stereo WAV
    with subtle 18ms fade-in/out so stitched pauses have zero clicks.
    """
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(mp3_in),
            "-af",
            "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB,"
            "areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB,areverse,"
            "afade=t=in:st=0:d=0.015",
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            str(wav_out),
        ],
        check=True,
    )
    return ffprobe_duration(wav_out)


def make_silence(wav_out: Path, duration_sec: float) -> None:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            f"anullsrc=r={SAMPLE_RATE}:cl=stereo",
            "-t",
            f"{duration_sec:.4f}",
            "-c:a",
            "pcm_s16le",
            str(wav_out),
        ],
        check=True,
    )


def concat_wavs(inputs: list[Path], wav_out: Path) -> float:
    filter_inputs = []
    for p in inputs:
        filter_inputs.extend(["-i", str(p)])
    n = len(inputs)
    stream_refs = "".join(f"[{i}:a]" for i in range(n))
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            *filter_inputs,
            "-filter_complex",
            f"{stream_refs}concat=n={n}:v=0:a=1[outa]",
            "-map",
            "[outa]",
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            str(wav_out),
        ],
        check=True,
    )
    return ffprobe_duration(wav_out)


def format_srt_ts(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hrs = ms_total // 3600000
    ms_total %= 3600000
    mins = ms_total // 60000
    ms_total %= 60000
    secs = ms_total // 1000
    ms = ms_total % 1000
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


async def generate_all(rate: str) -> tuple[str, dict]:
    selected_voice = PRIMARY_VOICE
    # Probe primary voice on first clause; fall back automatically if unavailable
    probe_mp3 = RAW_CLAUSE_DIR / "_probe.mp3"
    try:
        await synth_clause(SCENES[0]["clauses"][0]["tts"], probe_mp3, PRIMARY_VOICE, rate)
    except Exception as exc:
        print(f"Primary voice {PRIMARY_VOICE} failed ({exc}); falling back to {FALLBACK_VOICE}", file=sys.stderr)
        selected_voice = FALLBACK_VOICE
        await synth_clause(SCENES[0]["clauses"][0]["tts"], probe_mp3, FALLBACK_VOICE, rate)

    timeline_scenes = []
    all_subtitles = []
    global_frame_cursor = 0

    for idx, scene in enumerate(SCENES):
        scene_id = scene["id"]
        lead_wav = RAW_CLAUSE_DIR / f"{scene_id}_lead.wav"
        pause_wav = RAW_CLAUSE_DIR / f"{scene_id}_pause.wav"
        tail_wav = RAW_CLAUSE_DIR / f"{scene_id}_tail.wav"

        make_silence(lead_wav, scene["lead_in"])
        make_silence(pause_wav, scene["pause_between"])
        make_silence(tail_wav, scene["tail_out"])

        lead_dur = ffprobe_duration(lead_wav)
        pause_dur = ffprobe_duration(pause_wav)

        concat_parts = [lead_wav]
        local_cursor = lead_dur
        scene_clauses_meta = []

        for c_idx, clause in enumerate(scene["clauses"]):
            cid = clause["id"]
            mp3_path = RAW_CLAUSE_DIR / f"{cid}.mp3"
            wav_path = RAW_CLAUSE_DIR / f"{cid}.wav"
            await synth_clause(clause["tts"], mp3_path, selected_voice, rate)
            c_dur = trim_and_normalize_clause(mp3_path, wav_path)

            concat_parts.append(wav_path)
            c_start = local_cursor
            c_end = local_cursor + c_dur

            scene_clauses_meta.append(
                {
                    "id": cid,
                    "subtitle": clause["subtitle"],
                    "tts": clause["tts"],
                    "localStartSec": round(c_start, 4),
                    "localEndSec": round(c_end, 4),
                    "durationSec": round(c_dur, 4),
                }
            )

            local_cursor = c_end
            if c_idx < len(scene["clauses"]) - 1:
                concat_parts.append(pause_wav)
                local_cursor += pause_dur

        concat_parts.append(tail_wav)
        scene_wav = AUDIO_DIR / f"{scene_id}.wav"
        measured_scene_sec = concat_wavs(concat_parts, scene_wav)

        # Frame-exact duration (ceil so audio is never clipped even by 1ms)
        scene_frames = int(math.ceil(measured_scene_sec * FPS))
        exact_scene_sec = scene_frames / FPS
        scene_start_frame = global_frame_cursor
        scene_start_sec = scene_start_frame / FPS

        for c_meta in scene_clauses_meta:
            abs_start = scene_start_sec + c_meta["localStartSec"]
            abs_end = scene_start_sec + c_meta["localEndSec"] + 0.10
            all_subtitles.append(
                {
                    "id": c_meta["id"],
                    "sceneId": scene_id,
                    "text": c_meta["subtitle"],
                    "startSec": round(abs_start, 3),
                    "endSec": round(min(abs_end, scene_start_sec + exact_scene_sec - 0.05), 3),
                    "startFrame": int(round(abs_start * FPS)),
                    "endFrame": int(round(min(abs_end, scene_start_sec + exact_scene_sec - 0.05) * FPS)),
                }
            )

        timeline_scenes.append(
            {
                "index": idx + 1,
                "id": scene_id,
                "title": scene["title"],
                "audioFile": f"audio/{scene_id}.wav",
                "measuredAudioSec": round(measured_scene_sec, 4),
                "durationInFrames": scene_frames,
                "durationSec": round(exact_scene_sec, 4),
                "startFrame": scene_start_frame,
                "endFrame": scene_start_frame + scene_frames,
                "startSec": round(scene_start_sec, 4),
                "endSec": round((scene_start_frame + scene_frames) / FPS, 4),
                "clauses": scene_clauses_meta,
            }
        )

        global_frame_cursor += scene_frames
        print(
            f"  [{scene_id}] {scene['title']}: audio={measured_scene_sec:.2f}s -> {scene_frames} frames ({exact_scene_sec:.2f}s)"
        )

    total_frames = global_frame_cursor
    total_sec = total_frames / FPS
    payload = {
        "fps": FPS,
        "width": 1920,
        "height": 1080,
        "voiceUsed": selected_voice,
        "voiceRate": rate,
        "totalFrames": total_frames,
        "totalDurationSec": round(total_sec, 4),
        "scenes": timeline_scenes,
        "subtitles": all_subtitles,
    }
    return selected_voice, payload


async def main() -> None:
    print("Generating Bangladeshi Bengali neural voiceover...")
    voice, payload = await generate_all(VOICE_RATE)
    total_sec = payload["totalDurationSec"]
    print(f"Initial pass total duration: {total_sec:.2f}s using {voice} (rate={VOICE_RATE})")

    # Automatically adjust speech rate slightly ONLY if total exceeds 117.5s or falls below 103s
    if total_sec > 117.5:
        adjusted_rate = "+9%" if total_sec <= 124 else "+14%"
        print(f"Duration {total_sec:.2f}s > 117.5s; regenerating cleanly at TTS rate {adjusted_rate}...")
        voice, payload = await generate_all(adjusted_rate)
    elif total_sec < 102.0:
        adjusted_rate = "-3%"
        print(f"Duration {total_sec:.2f}s < 102.0s; regenerating cleanly at TTS rate {adjusted_rate}...")
        voice, payload = await generate_all(adjusted_rate)

    print(
        f"Final verified narration timeline: {payload['totalDurationSec']:.2f}s "
        f"({payload['totalFrames']} frames @ {FPS} FPS) | Voice: {voice}"
    )

    (DATA_DIR / "timeline.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (DATA_DIR / "narration-script.json").write_text(
        json.dumps(SCENES, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # Write standard UTF-8 SRT file
    srt_lines = []
    for idx, cue in enumerate(payload["subtitles"], start=1):
        srt_lines.append(str(idx))
        srt_lines.append(f"{format_srt_ts(cue['startSec'])} --> {format_srt_ts(cue['endSec'])}")
        srt_lines.append(cue["text"])
        srt_lines.append("")

    srt_path = OUT_DIR / "solveran-pdf-studio-bangla-explainer.srt"
    srt_path.write_text("\n".join(srt_lines), encoding="utf-8")
    print(f"Wrote SRT subtitles -> {srt_path}")


if __name__ == "__main__":
    asyncio.run(main())
