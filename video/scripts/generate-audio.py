#!/usr/bin/env python3
"""
Generates warm, human-sounding Bangladeshi Bengali MALE voiceover (bn-BD-PradeepNeural)
by synthesizing each scene as ONE continuous conversational paragraph (preserving natural
inter-sentence breath, prosody, and Dhaka spoken cadence), aligning 2-line subtitles via
exact WordBoundary events, and applying a studio condenser-mic EQ & dynamics chain.

Outputs:
  - video/public/audio/scene-01.wav .. scene-07.wav (48 kHz, 16-bit PCM stereo WAV)
  - video/src/data/narration-script.json
  - video/src/data/timeline.json (frame-accurate @ 30 FPS)
  - video/out/solveran-pdf-studio-bangla-explainer.srt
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
RAW_CACHE_DIR = AUDIO_DIR / "clauses"
DATA_DIR = ROOT / "src" / "data"
OUT_DIR = ROOT / "out"

AUDIO_DIR.mkdir(parents=True, exist_ok=True)
RAW_CACHE_DIR.mkdir(parents=True, exist_ok=True)
DATA_DIR.mkdir(parents=True, exist_ok=True)
OUT_DIR.mkdir(parents=True, exist_ok=True)

FPS = 30
SAMPLE_RATE = 48000

PRIMARY_VOICE = "bn-BD-PradeepNeural"
VOICE_RATE = "+15%"
VOICE_PITCH = "-1Hz"

# Authentic, conversational Bangladeshi spoken Bangla (smart Dhaka tech-creator tone,
# avoiding stiff bookish AI-translated phrases).
SCENES = [
    {
        "id": "scene-01",
        "title": "Hook & Brand Intro",
        "lead_in": 0.22,
        "tail_out": 0.36,
        "clauses": [
            {
                "id": "s01-c01",
                "subtitle": "অফিসের জরুরি ডকুমেন্ট বা পার্সোনাল PDF এডিট করার সময়,\nআমরা অনেকেই ফাইলটা অচেনা সাইটে আপলোড করে দেই।",
                "tts": "অফিসের জরুরি ডকুমেন্ট বা পার্সোনাল পিডিএফ এডিট করার সময়, আমরা অনেকেই ফাইলটা অচেনা সাইটে আপলোড করে দেই।",
            },
            {
                "id": "s01-c02",
                "subtitle": "কিন্তু ভেবে দেখেছেন কি —\nআপনার প্রাইভেট ফাইলটা আসলেই নিরাপদ থাকছে তো?",
                "tts": "কিন্তু ভেবে দেখেছেন কি, আপনার প্রাইভেট ফাইলটা আসলেই নিরাপদ থাকছে তো?",
            },
            {
                "id": "s01-c03",
                "subtitle": "এই সমস্যারই স্মার্ট সমাধান নিয়ে এসেছে\nSolveran PDF Studio — ১০০% প্রাইভেট ও নিরাপদ।",
                "tts": "এই সমস্যারই স্মার্ট সমাধান নিয়ে এসেছে Solveran পিডিএফ স্টুডিও, একশো ভাগ প্রাইভেট ও নিরাপদ।",
            },
        ],
    },
    {
        "id": "scene-02",
        "title": "Zero Upload Architecture",
        "lead_in": 0.20,
        "tail_out": 0.34,
        "clauses": [
            {
                "id": "s02-c01",
                "subtitle": "এটার সবচেয়ে বড় বিশেষত্ব হলো —\nএখানে কোনো ক্লাউড আপলোড বা ব্যাকএন্ড সার্ভারই নেই।",
                "tts": "এটার সবচেয়ে বড় বিশেষত্ব হলো, এখানে কোনো ক্লাউড আপলোড বা ব্যাকএন্ড সার্ভারই নেই।",
            },
            {
                "id": "s02-c02",
                "subtitle": "আধুনিক WebAssembly প্রযুক্তিতে আপনার পুরো PDF প্রসেস হয়\nসরাসরি আপনার নিজের Browser-এর ভেতরেই।",
                "tts": "আধুনিক ওয়েব অ্যাসেম্বলি প্রযুক্তিতে আপনার পুরো পিডিএফ প্রসেস হয় সরাসরি আপনার নিজের ব্রাউজারের ভেতরেই।",
            },
            {
                "id": "s02-c03",
                "subtitle": "মানে ফাইল আপনার ডিভাইস থেকে কোথাও যাচ্ছে না —\nশতভাগ প্রাইভেসি গ্যারান্টেড।",
                "tts": "মানে ফাইল আপনার ডিভাইস থেকে কোথাও যাচ্ছে না, শতভাগ প্রাইভেসি গ্যারান্টেড।",
            },
        ],
    },
    {
        "id": "scene-03",
        "title": "Inline PDF Editing & Annotations",
        "lead_in": 0.20,
        "tail_out": 0.34,
        "clauses": [
            {
                "id": "s03-c01",
                "subtitle": "হোমপেজে যেকোনো PDF ড্রপ করলেই\nসাথে সাথে খুলে যাবে ফুল ভিজ্যুয়াল এডিটর।",
                "tts": "হোমপেজে যেকোনো পিডিএফ ড্রপ করলেই সাথে সাথে খুলে যাবে ফুল ভিজ্যুয়াল এডিটর।",
            },
            {
                "id": "s03-c02",
                "subtitle": "পেজের যেকোনো লেখার ওপর ক্লিক করে ফন্ট আর কালার ঠিক রেখেই\nসরাসরি টেক্সট চেঞ্জ করতে পারবেন।",
                "tts": "পেজের যেকোনো লেখার ওপর ক্লিক করে ফন্ট আর কালার ঠিক রেখেই সরাসরি টেক্সট চেঞ্জ করতে পারবেন।",
            },
            {
                "id": "s03-c03",
                "subtitle": "দরকারি লাইন হাইলাইট করা, বক্স বা তীরচিহ্ন আঁকা,\nকিংবা ছবি বসানো — সবই করা যায় খুব স্মুথলি।",
                "tts": "দরকারি লাইন হাইলাইট করা, বক্স বা তীরচিহ্ন আঁকা, কিংবা ছবি বসানো, সবই করা যায় খুব স্মুথলি।",
            },
            {
                "id": "s03-c04",
                "subtitle": "আর ভুল হলে আনলিমিটেড Undo ও Redo তো থাকছেই।",
                "tts": "আর ভুল হলে আনলিমিটেড আনডু ও রিডু তো থাকছেই।",
            },
        ],
    },
    {
        "id": "scene-04",
        "title": "Digital Signature & Official Stamps",
        "lead_in": 0.20,
        "tail_out": 0.34,
        "clauses": [
            {
                "id": "s04-c01",
                "subtitle": "ডকুমেন্টে সাইন করা লাগবে? মাউস বা টাচ দিয়ে একবার\nনিজের ডিজিটাল সিগনেচার এঁকে সেভ করে রাখুন।",
                "tts": "ডকুমেন্টে সাইন করা লাগবে? মাউস বা টাচ দিয়ে একবার নিজের ডিজিটাল সিগনেচার এঁকে সেভ করে রাখুন।",
            },
            {
                "id": "s04-c02",
                "subtitle": "এটা আপনার Browser-এই সেভ থাকবে —\nপরেরবার এক ক্লিকেই যেকোনো ফাইলে বসাতে পারবেন।",
                "tts": "এটা আপনার ব্রাউজারেই সেভ থাকবে, পরেরবার এক ক্লিকেই যেকোনো ফাইলে বসাতে পারবেন।",
            },
            {
                "id": "s04-c03",
                "subtitle": "সাথে এক ক্লিকেই বসিয়ে দিতে পারবেন\nAPPROVED বা CONFIDENTIAL অফিশিয়াল স্ট্যাম্প।",
                "tts": "সাথে এক ক্লিকেই বসিয়ে দিতে পারবেন অ্যাপ্রুভড বা কনফিডেনশিয়াল অফিশিয়াল স্ট্যাম্প।",
            },
        ],
    },
    {
        "id": "scene-05",
        "title": "True Redaction & AcroForm Filling",
        "lead_in": 0.20,
        "tail_out": 0.34,
        "clauses": [
            {
                "id": "s05-c01",
                "subtitle": "ফাইলের কোনো গোপন তথ্য পুরোপুরি মুছে ফেলতে চাইলে\nরয়েছে True Redaction সুবিধা।",
                "tts": "ফাইলের কোনো গোপন তথ্য পুরোপুরি মুছে ফেলতে চাইলে রয়েছে ট্রু রিডাকশন সুবিধা।",
            },
            {
                "id": "s05-c02",
                "subtitle": "এটা শুধু ওপরে কালো বক্স আঁকে না — এক্সপোর্ট করার সময়\nভেতরের আসল লেখাটাও চিরতরে মুছে দেয়।",
                "tts": "এটা শুধু ওপরে কালো বক্স আঁকে না, এক্সপোর্ট করার সময় ভেতরের আসল লেখাটাও চিরতরে মুছে দেয়।",
            },
            {
                "id": "s05-c03",
                "subtitle": "পাশাপাশি যেকোনো ইন্টারঅ্যাক্টিভ PDF ফর্মও\nএখানে বসেই পূরণ আর ফ্ল্যাটেন করে নিতে পারবেন।",
                "tts": "পাশাপাশি যেকোনো ইন্টারঅ্যাক্টিভ পিডিএফ ফর্মও এখানে বসেই পূরণ আর ফ্ল্যাটেন করে নিতে পারবেন।",
            },
        ],
    },
    {
        "id": "scene-06",
        "title": "11-Tool Quick Toolbox & Bengali OCR",
        "lead_in": 0.20,
        "tail_out": 0.34,
        "clauses": [
            {
                "id": "s06-c01",
                "subtitle": "শুধু এডিটর না, কুইক টুলবক্সে পাবেন\nপ্রতিদিনের দরকারি ১১টা আলাদা PDF টুল।",
                "tts": "শুধু এডিটর না, কুইক টুলবক্সে পাবেন প্রতিদিনের দরকারি এগারোটা আলাদা পিডিএফ টুল।",
            },
            {
                "id": "s06-c02",
                "subtitle": "AES-256 Password দিয়ে ফাইল লক বা আনলক,\nআর একাধিক PDF একসাথে Merge বা Split হবে মুহূর্তেই।",
                "tts": "এ ই এস টু ফিফটি সিক্স পাসওয়ার্ড দিয়ে ফাইল লক বা আনলক, আর একাধিক পিডিএফ একসাথে মার্জ বা স্প্লিট হবে মুহূর্তেই।",
            },
            {
                "id": "s06-c03",
                "subtitle": "বড় ফাইল Compress করে সাইজ ছোট করার পাশাপাশি\nPDF থেকে ছবি কিংবা ছবি থেকে PDF বানান সহজেই।",
                "tts": "বড় ফাইল কমপ্রেস করে সাইজ ছোট করার পাশাপাশি পিডিএফ থেকে ছবি কিংবা ছবি থেকে পিডিএফ বানান সহজেই।",
            },
            {
                "id": "s06-c04",
                "subtitle": "এমনকি বাংলা সাপোর্টসহ ক্লায়েন্ট-সাইড OCR দিয়ে\nস্ক্যান করা ফাইলকেও বানিয়ে ফেলুন সার্চেবল PDF।",
                "tts": "এমনকি বাংলা সাপোর্টসহ ক্লায়েন্ট সাইড ওসিআর দিয়ে স্ক্যান করা ফাইলকেও বানিয়ে ফেলুন সার্চেবল পিডিএফ।",
            },
        ],
    },
    {
        "id": "scene-07",
        "title": "Offline PWA, Dark Mode & Outro CTA",
        "lead_in": 0.20,
        "tail_out": 0.55,
        "clauses": [
            {
                "id": "s07-c01",
                "subtitle": "রাতের বেলা কাজের সুবিধার জন্য আছে প্রিমিয়াম Dark Mode,\nআর কাজ শেষে এক ক্লিকেই ফাইল এক্সপোর্ট।",
                "tts": "রাতের বেলা কাজের সুবিধার জন্য আছে প্রিমিয়াম ডার্ক মোড, আর কাজ শেষে এক ক্লিকেই ফাইল এক্সপোর্ট।",
            },
            {
                "id": "s07-c02",
                "subtitle": "Offline PWA হিসেবে ইনস্টল করে নিলে\nইন্টারনেট ছাড়াও যেকোনো সময় কাজ করবে।",
                "tts": "অফলাইন পি ডব্লিউ এ হিসেবে ইনস্টল করে নিলে ইন্টারনেট ছাড়াও যেকোনো সময় কাজ করবে।",
            },
            {
                "id": "s07-c03",
                "subtitle": "সম্পূর্ণ ফ্রি, কোনো সাইন-আপের ঝামেলা নেই —\nআজই ট্রাই করুন pdf.solveran.com",
                "tts": "সম্পূর্ণ ফ্রি, কোনো সাইন আপের ঝামেলা নেই। আজই ট্রাই করুন পিডিএফ ডট Solveran ডট কম।",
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


async def synth_scene_paragraph(
    paragraph_text: str, voice: str, rate: str, pitch: str
) -> tuple[Path, list[dict]]:
    digest = hashlib.sha256(
        f"v2|{voice}|{rate}|{pitch}|{paragraph_text}".encode("utf-8")
    ).hexdigest()[:14]
    cached_mp3 = RAW_CACHE_DIR / f"scene_para_{digest}.mp3"
    cached_json = RAW_CACHE_DIR / f"scene_para_{digest}.json"

    if cached_mp3.exists() and cached_mp3.stat().st_size > 1000 and cached_json.exists():
        words = json.loads(cached_json.read_text(encoding="utf-8"))
        return cached_mp3, words

    last_err = None
    for attempt in range(1, 7):
        try:
            await asyncio.sleep(0.6 * attempt)
            comm = edge_tts.Communicate(
                paragraph_text,
                voice=voice,
                rate=rate,
                pitch=pitch,
                boundary="WordBoundary",
            )
            audio_buf = bytearray()
            words: list[dict] = []
            async for chunk in comm.stream():
                if chunk["type"] == "audio":
                    audio_buf.extend(chunk["data"])
                elif chunk["type"] == "WordBoundary":
                    words.append(
                        {
                            "offsetSec": chunk["offset"] / 1e7,
                            "durationSec": chunk["duration"] / 1e7,
                            "text": chunk["text"],
                        }
                    )
            if len(audio_buf) > 1000:
                cached_mp3.write_bytes(bytes(audio_buf))
                cached_json.write_text(
                    json.dumps(words, ensure_ascii=False, indent=2), encoding="utf-8"
                )
                return cached_mp3, words
        except Exception as exc:
            last_err = exc
            print(f"    [retry {attempt}/6] edge-tts transient close: {exc}", file=sys.stderr)
            await asyncio.sleep(1.8 * attempt)

    raise RuntimeError(f"Failed to synthesize paragraph after 6 attempts: {last_err}")


def process_studio_vocal_wav(mp3_in: Path, wav_out: Path, lead_in: float, tail_out: float) -> float:
    """
    Applies a studio condenser-mic vocal warmth & de-harshing chain without chopping
    natural word decay, adding smooth lead-in and tail-out room silence.
    """
    delay_ms = max(0, int(round(lead_in * 1000)))
    af_chain = (
        # Gentle trim of only dead leading encoder padding (> -52dB), preserving natural breath
        "silenceremove=start_periods=1:start_duration=0.01:start_threshold=-52dB,"
        "areverse,silenceremove=start_periods=1:start_duration=0.01:start_threshold=-52dB,areverse,"
        # Studio condenser EQ: clean sub-75Hz, warm 175Hz male chest resonance,
        # tame 3.6kHz & 6.8kHz neural vocoder metallic buzz, gentle 10.5kHz air
        "highpass=f=75,"
        "equalizer=f=175:t=q:w=1.1:g=2.4,"
        "equalizer=f=3600:t=q:w=1.6:g=-2.3,"
        "equalizer=f=6800:t=q:w=1.5:g=-1.3,"
        "equalizer=f=10500:t=q:w=0.9:g=1.1,"
        # Smooth optical-style broadcast vocal compression
        "acompressor=threshold=-20dB:ratio=2.1:attack=18:release=190:makeup=1.45,"
        "afade=t=in:st=0:d=0.02,"
        f"adelay={delay_ms}|{delay_ms},"
        f"apad=pad_dur={tail_out:.3f}"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(mp3_in),
            "-af",
            af_chain,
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


def align_clauses_to_words(
    clauses: list[dict], words: list[dict], lead_in: float, speech_dur: float
) -> list[dict]:
    """
    Maps each clause's character span in the joined scene paragraph to the exact
    WordBoundary timestamps emitted by edge-tts.
    """
    joined = ""
    spans: list[tuple[int, int]] = []
    for i, c in enumerate(clauses):
        if i > 0:
            joined += " "
        start_c = len(joined)
        joined += c["tts"]
        spans.append((start_c, len(joined)))

    first_raw_offset = words[0]["offsetSec"] if words else 0.0

    # Map every WordBoundary event to its exact character position in `joined`
    cursor = 0
    mapped_words = []
    for w in words:
        token = w["text"]
        pos = joined.find(token, cursor)
        if pos == -1:
            pos = cursor
        else:
            cursor = pos + len(token)
        rel_start = max(0.0, w["offsetSec"] - first_raw_offset)
        rel_end = rel_start + w["durationSec"]
        mapped_words.append((pos, rel_start, rel_end))

    results = []
    total_chars = max(1, len(joined))
    for idx, c in enumerate(clauses):
        c_start_char, c_end_char = spans[idx]
        in_span = [mw for mw in mapped_words if c_start_char <= mw[0] < c_end_char]
        if in_span:
            local_start = lead_in + in_span[0][1]
            local_end = lead_in + min(speech_dur, in_span[-1][2])
        else:
            # Proportional fallback if boundary list were ever partial
            local_start = lead_in + speech_dur * (c_start_char / total_chars)
            local_end = lead_in + speech_dur * (c_end_char / total_chars)

        results.append(
            {
                "id": c["id"],
                "subtitle": c["subtitle"],
                "tts": c["tts"],
                "localStartSec": round(local_start, 4),
                "localEndSec": round(max(local_start + 0.4, local_end), 4),
                "durationSec": round(max(0.4, local_end - local_start), 4),
            }
        )
    return results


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
    timeline_scenes = []
    all_subtitles = []
    global_frame_cursor = 0

    for idx, scene in enumerate(SCENES):
        scene_id = scene["id"]
        paragraph_tts = " ".join(c["tts"] for c in scene["clauses"])
        mp3_path, words = await synth_scene_paragraph(
            paragraph_tts, PRIMARY_VOICE, rate, VOICE_PITCH
        )

        scene_wav = AUDIO_DIR / f"{scene_id}.wav"
        measured_scene_sec = process_studio_vocal_wav(
            mp3_path, scene_wav, scene["lead_in"], scene["tail_out"]
        )
        speech_only_sec = max(
            0.5, measured_scene_sec - scene["lead_in"] - scene["tail_out"]
        )

        scene_clauses_meta = align_clauses_to_words(
            scene["clauses"], words, scene["lead_in"], speech_only_sec
        )

        scene_frames = int(math.ceil(measured_scene_sec * FPS))
        exact_scene_sec = scene_frames / FPS
        scene_start_frame = global_frame_cursor
        scene_start_sec = scene_start_frame / FPS

        for c_idx, c_meta in enumerate(scene_clauses_meta):
            abs_start = scene_start_sec + c_meta["localStartSec"]
            # Let subtitle linger smoothly up to 0.14s into the natural breath pause without overlapping next clause
            next_start = (
                scene_start_sec + scene_clauses_meta[c_idx + 1]["localStartSec"] - 0.04
                if c_idx + 1 < len(scene_clauses_meta)
                else scene_start_sec + exact_scene_sec - 0.08
            )
            abs_end = min(scene_start_sec + c_meta["localEndSec"] + 0.14, next_start)
            abs_end = max(abs_start + 0.35, abs_end)

            all_subtitles.append(
                {
                    "id": c_meta["id"],
                    "sceneId": scene_id,
                    "text": c_meta["subtitle"],
                    "startSec": round(abs_start, 3),
                    "endSec": round(abs_end, 3),
                    "startFrame": int(round(abs_start * FPS)),
                    "endFrame": int(round(abs_end * FPS)),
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
        "voiceUsed": PRIMARY_VOICE,
        "voiceRate": rate,
        "voicePitch": VOICE_PITCH,
        "totalFrames": total_frames,
        "totalDurationSec": round(total_sec, 4),
        "scenes": timeline_scenes,
        "subtitles": all_subtitles,
    }
    return PRIMARY_VOICE, payload


async def main() -> None:
    print(f"Generating natural Bangladeshi MALE voiceover ({PRIMARY_VOICE})...")
    voice, payload = await generate_all(VOICE_RATE)
    total_sec = payload["totalDurationSec"]
    print(f"Initial pass total duration: {total_sec:.2f}s using {voice} (rate={VOICE_RATE})")

    # Keep total video duration (narration + 1.9s outro hold) strictly <= 120.0s
    if total_sec > 118.0:
        adjusted_rate = "+18%"
        print(f"Duration {total_sec:.2f}s > 118.0s; regenerating cleanly at rate {adjusted_rate}...")
        voice, payload = await generate_all(adjusted_rate)

    print(
        f"Final verified male narration timeline: {payload['totalDurationSec']:.2f}s "
        f"({payload['totalFrames']} frames @ {FPS} FPS) | Voice: {voice}"
    )

    (DATA_DIR / "timeline.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (DATA_DIR / "narration-script.json").write_text(
        json.dumps(SCENES, ensure_ascii=False, indent=2), encoding="utf-8"
    )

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
