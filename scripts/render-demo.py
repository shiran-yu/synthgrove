#!/usr/bin/env python3
"""Build the captioned SynthGrove demo locally with FFmpeg/libflite.

This script is deliberately offline: Python's standard library drives FFmpeg,
libflite synthesizes the approved narration, and libass burns the captions.
The only audio bed is the real WAV exported by the app.
"""
from __future__ import annotations

import argparse
import json
import math
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT, FPS = 1440, 900, 24
MAX_SECONDS = 180.0
FINAL_NAME = "synthgrove-demo.mp4"
LIVE_URL = "https://preview-dpso--synthgrove.amplify.app"
BED_VOLUME = 0.08

REQUIRED_ASSETS = (
    "01-studio.png",
    "02-morph.png",
    "03-evolution.png",
    "04-atlas-result.png",
    "05-inspector.png",
    "anonymous-screen-capture.webm",
    "exported-loop.wav",
    "exported-clip.mid",
)


class DemoError(RuntimeError):
    """An expected, user-facing build failure."""


def scene_timeline() -> list[dict[str, Any]]:
    """Return the single source of truth for picture, voice, and caption timing."""
    return [
        {
            "name": "intro",
            "kind": "card",
            "duration": 8.0,
            "title": "THE MISSING-PLUGIN WALL",
            "subtitle": "A flat WAV can be heard. It cannot be edited.",
            "voice": (
                "Your collaborator opens the project and hits the missing plugin wall. "
                "A flat WAV can be heard, but it cannot be edited."
            ),
        },
        {
            "name": "studio",
            "kind": "image",
            "asset": "01-studio.png",
            "duration": 10.0,
            "title": "A REAL BROWSER SYNTHESIZER",
            "badge": "NO LOGIN WALL  •  NO SAMPLE DOWNLOAD",
            "voice": (
                "SynthGrove is a real browser synthesizer. No login wall, no sample download. "
                "Play the keyboard and shape the sound."
            ),
        },
        {
            "name": "morph",
            "kind": "image",
            "asset": "02-morph.png",
            "duration": 8.0,
            "title": "LIVE A/B MORPHING",
            "badge": "BLEND TWO PATCHES  •  FREEZE A NEW FORK",
            "voice": (
                "Switch to Morph B and blend the patches in real time. Freeze the hybrid "
                "as a new fork without leaving the browser."
            ),
        },
        {
            "name": "live",
            "kind": "video",
            "asset": "anonymous-screen-capture.webm",
            "duration": 20.0,
            "title": "REAL INSTRUMENT  •  SEARCH BY EAR",
            "badge": "ON-DEVICE DSP  •  PGVector COSINE SEARCH",
            "voice": (
                "Move the filter and watch the sound respond. A one second probe becomes a "
                "mean centered, thirty two dimensional acoustic vector. The browser computes "
                "it on device; Postgres searches it with P G vector cosine similarity."
            ),
        },
        {
            "name": "evolution",
            "kind": "image",
            "asset": "03-evolution.png",
            "duration": 12.0,
            "title": "PLAY EVOLUTION",
            "badge": "G0 → G2  •  LIVING PATCH TREE",
            "voice": (
                "Play Evolution turns the family tree into a continuous sound sweep. Attack, "
                "release, resonance, drive, and pitch change from parent to child."
            ),
        },
        {
            "name": "atlas",
            "kind": "image",
            "asset": "04-atlas-result.png",
            "duration": 12.0,
            "title": "TYPO-TOLERANT SEARCH BY EAR",
            "badge": "TOP 1  •  Acid Resonant Lead",
            "voice": (
                "Search blends full text, typo tolerant trigram, and vector ranking. Even "
                "rezonant with a Z finds Acid Resonant Lead as the exact top one result. "
                "No cloud audio model, no model bill."
            ),
        },
        {
            "name": "share",
            "kind": "panel",
            "asset": "01-studio.png",
            "duration": 12.0,
            "title": "FORK  •  SHARE  •  KEEP IT EDITABLE",
            "panel_title": "EDITABLE BY DESIGN",
            "panel_lines": (
                "Share the editable patch URL",
                "Invite-only private studios",
                "PostgreSQL row-level security",
            ),
            "voice": (
                "Sign in, fork a patch, and share the editable URL. Private studios use invite "
                "codes and Postgres row level security, so the room stays private and the "
                "sound stays editable."
            ),
        },
        {
            "name": "export",
            "kind": "panel",
            "asset": "05-inspector.png",
            "duration": 12.0,
            "title": "WAV + MIDI  •  $0 BASIC PLAN",
            "panel_title": "EXPORT + FOOTPRINT",
            "panel_lines": (
                "16-bit stereo WAV  •  Loop / 1-Shot",
                "Standard MIDI  •  straight to a DAW",
                "Hosting + Postgres + Auth + Data API",
            ),
            "voice": (
                "Export full effects, sixteen bit stereo WAV loops or one shots, plus Standard "
                "MIDI. Hosting, Postgres, auth, and Data API fit the zero dollar Amplify Basic "
                "plan footprint."
            ),
        },
        {
            "name": "end",
            "kind": "end",
            "duration": 8.0,
            "title": "SynthGrove",
            "subtitle": "Every sound has a family tree.",
            "voice": (
                "SynthGrove. Play it, branch it, and share the idea, not just the audio. "
                "Try the live app."
            ),
        },
    ]


def ass_time(seconds: float) -> str:
    """Format seconds as an ASS timestamp with centisecond precision."""
    if seconds < 0 or not math.isfinite(seconds):
        raise ValueError("ASS time must be finite and non-negative")
    centiseconds = int(round(seconds * 100))
    hours, centiseconds = divmod(centiseconds, 360_000)
    minutes, centiseconds = divmod(centiseconds, 6_000)
    whole_seconds, centiseconds = divmod(centiseconds, 100)
    return f"{hours}:{minutes:02d}:{whole_seconds:02d}.{centiseconds:02d}"


def split_caption(text: str, max_chars: int = 72) -> list[str]:
    """Split narration into short, word-boundary caption cues."""
    if max_chars < 8:
        raise ValueError("max_chars must be at least 8")
    words = text.split()
    if not words:
        return []
    cues: list[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if current and len(candidate) > max_chars:
            cues.append(current)
            current = word
        else:
            current = candidate
    if current:
        cues.append(current)
    return cues


def ass_escape(text: str) -> str:
    """Escape literal text for an ASS dialogue event."""
    return text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}").replace("\n", "\\N")


def validate_midi(path: Path) -> None:
    """Validate the Standard MIDI File container without interpreting competition data."""
    try:
        data = path.read_bytes()
    except OSError as exc:
        raise DemoError(f"Could not read MIDI asset '{path.name}'.") from exc
    if len(data) < 14 or data[:4] != b"MThd":
        raise DemoError(f"Invalid MIDI asset '{path.name}': missing MThd header.")
    header_length = struct.unpack(">I", data[4:8])[0]
    if header_length < 6 or 8 + header_length > len(data):
        raise DemoError(f"Invalid MIDI asset '{path.name}': truncated header.")
    midi_format, track_count, division = struct.unpack(">HHH", data[8:14])
    if midi_format not in (0, 1, 2) or track_count < 1 or division == 0:
        raise DemoError(f"Invalid MIDI asset '{path.name}': unsupported header values.")
    offset = 8 + header_length
    tracks = 0
    while offset + 8 <= len(data):
        chunk_type = data[offset : offset + 4]
        chunk_length = struct.unpack(">I", data[offset + 4 : offset + 8])[0]
        offset += 8
        if offset + chunk_length > len(data):
            raise DemoError(f"Invalid MIDI asset '{path.name}': truncated track.")
        if chunk_type == b"MTrk":
            tracks += 1
        offset += chunk_length
    if tracks < 1:
        raise DemoError(f"Invalid MIDI asset '{path.name}': no track chunk.")


def sanitize_error(text: str, assets: Path | None = None, out: Path | None = None) -> str:
    """Keep diagnostics useful without echoing private absolute paths."""
    replacements = (
        (str(ROOT), "<repo>"),
        (str(Path.home()), "<home>"),
    )
    if assets is not None:
        replacements += ((str(assets), "<assets>"),)
    if out is not None:
        replacements += ((str(out), "<out>"),)
    for old, new in replacements:
        text = text.replace(old, new)
    return text[-1600:].strip()


def run_checked(
    command: list[str],
    *,
    label: str,
    cwd: Path | None = None,
    assets: Path | None = None,
    out: Path | None = None,
    capture: bool = False,
    binary: bool = False,
) -> subprocess.CompletedProcess[Any]:
    env = os.environ.copy()
    env.update(
        {
            "OMP_NUM_THREADS": "2",
            "OPENBLAS_NUM_THREADS": "2",
            "MKL_NUM_THREADS": "2",
            "NUMEXPR_NUM_THREADS": "2",
        }
    )
    try:
        result = subprocess.run(
            command,
            cwd=cwd,
            env=env,
            text=not binary,
            stdout=subprocess.PIPE if capture else None,
            stderr=subprocess.PIPE,
            check=False,
        )
    except FileNotFoundError as exc:
        raise DemoError(f"Required program not found while {label}: {command[0]}") from exc
    except OSError as exc:
        raise DemoError(f"Could not start {label}: {exc.__class__.__name__}") from exc
    if result.returncode != 0:
        stderr = result.stderr or ""
        if isinstance(stderr, bytes):
            stderr = stderr.decode("utf-8", errors="replace")
        detail = sanitize_error(stderr, assets, out)
        suffix = f" {detail}" if detail else ""
        raise DemoError(f"FFmpeg/ffprobe failed while {label} (exit {result.returncode}).{suffix}")
    return result


def ffmpeg_base() -> list[str]:
    return [
        "ffmpeg",
        "-nostdin",
        "-hide_banner",
        "-y",
        "-v",
        "error",
        "-threads",
        "2",
        "-filter_threads",
        "2",
        "-filter_complex_threads",
        "2",
    ]


def limit_cpu_affinity() -> None:
    """Cap this process and its FFmpeg children at two CPUs where supported."""
    if not (hasattr(os, "sched_getaffinity") and hasattr(os, "sched_setaffinity")):
        return
    try:
        allowed = sorted(os.sched_getaffinity(0))
        if len(allowed) > 2:
            os.sched_setaffinity(0, set(allowed[:2]))
    except OSError:
        # Thread limits still apply on platforms that do not expose affinity.
        pass


def preflight_tools() -> None:
    for program in ("ffmpeg", "ffprobe"):
        if shutil.which(program) is None:
            raise DemoError(f"Required program '{program}' was not found on PATH.")
    filters = run_checked(
        ["ffmpeg", "-hide_banner", "-filters"], label="checking FFmpeg filters", capture=True
    ).stdout
    if not re.search(r"\bflite\b", filters) or not re.search(r"\bass\b", filters):
        raise DemoError("FFmpeg must be built with libflite and libass (filters 'flite' and 'ass').")
    encoders = run_checked(
        ["ffmpeg", "-hide_banner", "-encoders"], label="checking FFmpeg encoders", capture=True
    ).stdout
    if not re.search(r"\blibx264\b", encoders) or not re.search(r"\baac\b", encoders):
        raise DemoError("FFmpeg must provide the libx264 and AAC encoders.")


def locate_fonts() -> tuple[Path, Path]:
    """Locate DejaVu fonts without requiring a Python package."""
    names = ("DejaVuSans-Bold.ttf", "DejaVuSansMono.ttf")
    candidates: list[Path] = []
    for root in (
        Path("/usr/share/fonts"),
        Path("/usr/local/share/fonts"),
        Path("/Library/Fonts"),
        Path("/System/Library/Fonts"),
    ):
        if root.is_dir():
            candidates.extend(root.rglob("*.ttf"))
    if shutil.which("fc-match"):
        for family in ("DejaVu Sans:style=Bold", "DejaVu Sans Mono"):
            try:
                result = subprocess.run(
                    ["fc-match", "-f", "%{file}", family],
                    text=True,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL,
                    check=False,
                )
                if result.returncode == 0 and result.stdout.strip():
                    candidates.append(Path(result.stdout.strip()))
            except OSError:
                pass
    found: list[Path] = []
    for name in names:
        match = next((path for path in candidates if path.name.lower() == name.lower() and path.is_file()), None)
        if match is None:
            raise DemoError(f"Missing font '{name}'. Install the DejaVu font family and retry.")
        found.append(match)
    return found[0], found[1]


def probe_media(path: Path, *, label: str) -> dict[str, Any]:
    command = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration,size:stream=duration,index,codec_type,codec_name,width,height,pix_fmt,sample_rate,channels,r_frame_rate",
        "-of",
        "json",
        str(path),
    ]
    result = run_checked(command, label=f"probing {label}", capture=True)
    try:
        probe = json.loads(result.stdout)
    except json.JSONDecodeError as exc:
        raise DemoError(f"Could not parse ffprobe output for {label}.") from exc
    if not probe.get("streams"):
        raise DemoError(f"Asset '{path.name}' has no readable streams.")
    return probe


def first_stream(probe: dict[str, Any], codec_type: str, path: Path) -> dict[str, Any]:
    for stream in probe.get("streams", []):
        if stream.get("codec_type") == codec_type:
            return stream
    raise DemoError(f"Asset '{path.name}' has no readable {codec_type} stream.")


def media_duration(probe: dict[str, Any], path: Path) -> float:
    raw = probe.get("format", {}).get("duration")
    if raw is None:
        raw = next(
            (stream.get("duration") for stream in probe.get("streams", []) if stream.get("duration")),
            None,
        )
    try:
        duration = float(raw)
    except (TypeError, ValueError) as exc:
        raise DemoError(f"Could not determine duration of '{path.name}'.") from exc
    if not math.isfinite(duration) or duration <= 0:
        raise DemoError(f"Asset '{path.name}' has an invalid duration.")
    return duration


def extract_gray_frame(path: Path, at: float | None = None) -> tuple[float, float, float, float]:
    """Return mean, standard deviation, white fraction, and black fraction for a tiny frame."""
    command = ["ffmpeg", "-nostdin", "-hide_banner", "-v", "error", "-threads", "1"]
    if at is not None:
        command += ["-ss", f"{at:.3f}"]
    command += [
        "-i",
        str(path),
        "-frames:v",
        "1",
        "-vf",
        "scale=64:36,format=gray",
        "-f",
        "rawvideo",
        "-",
    ]
    result = run_checked(command, label=f"decoding '{path.name}'", capture=True, binary=True)
    raw = result.stdout
    if not raw:
        raise DemoError(f"Could not decode a frame from '{path.name}'.")
    pixels = list(raw)
    mean = sum(pixels) / len(pixels)
    variance = sum((pixel - mean) ** 2 for pixel in pixels) / len(pixels)
    white = sum(pixel >= 245 for pixel in pixels) / len(pixels)
    black = sum(pixel <= 16 for pixel in pixels) / len(pixels)
    return mean, math.sqrt(variance), white, black


def is_blank_frame(stats: tuple[float, float, float, float]) -> bool:
    mean, deviation, white, black = stats
    return (
        deviation < 5.0
        or (mean >= 232.0 and white >= 0.88)
        or (mean <= 22.0 and black >= 0.92)
    )


def find_capture_start(video: Path, duration: float) -> float:
    """Skip leading white/black loading frames and return the first stable content time."""
    latest = min(12.0, duration - 1.0)
    candidate = 2.5
    previous_content = False
    while candidate <= latest + 0.001:
        try:
            content = not is_blank_frame(extract_gray_frame(video, candidate))
        except DemoError:
            content = False
        if content and previous_content:
            return round(candidate - 0.5 + 0.10, 2)
        previous_content = content
        candidate += 0.5
    raise DemoError(
        f"Video asset '{video.name}' has no stable non-blank content in its first {latest:.1f}s; "
        "recapture without leading white/loading frames."
    )


def validate_assets(assets: Path) -> dict[str, Any]:
    if not assets.is_dir():
        raise DemoError(
            "Missing required assets: --assets directory does not exist. Expected: "
            + ", ".join(REQUIRED_ASSETS)
            + "."
        )
    missing = [name for name in REQUIRED_ASSETS if not (assets / name).is_file() or (assets / name).stat().st_size == 0]
    if missing:
        raise DemoError(
            "Missing required assets in --assets: "
            + ", ".join(missing)
            + ". Run the local capture workflow documented in docs/demo-storyboard.md."
        )

    validated: dict[str, Any] = {}
    for name in REQUIRED_ASSETS:
        path = assets / name
        if name.endswith(".png"):
            probe = probe_media(path, label=f"image '{name}'")
            stream = first_stream(probe, "video", path)
            if int(stream.get("width", 0)) < 320 or int(stream.get("height", 0)) < 180:
                raise DemoError(f"Image asset '{name}' is too small; capture at 1440×900 when possible.")
            if is_blank_frame(extract_gray_frame(path)):
                raise DemoError(f"Image asset '{name}' appears blank or white; recapture it.")
            validated[name] = probe
        elif name.endswith(".webm"):
            probe = probe_media(path, label="screen capture")
            duration = media_duration(probe, path)
            start = find_capture_start(path, duration)
            validated[name] = {"probe": probe, "duration": duration, "start": start}
        elif name.endswith(".wav"):
            probe = probe_media(path, label="exported WAV")
            audio = first_stream(probe, "audio", path)
            duration = media_duration(probe, path)
            if duration < 1.0:
                raise DemoError("WAV asset 'exported-loop.wav' is too short; export at least a one-second loop.")
            if int(audio.get("channels", 0)) != 2 or audio.get("codec_name") != "pcm_s16le":
                raise DemoError("WAV asset 'exported-loop.wav' must be 16-bit stereo PCM.")
            volume = run_checked(
                [
                    "ffmpeg",
                    "-nostdin",
                    "-hide_banner",
                    "-i",
                    str(path),
                    "-af",
                    "volumedetect",
                    "-f",
                    "null",
                    "-",
                ],
                label="checking exported WAV level",
                capture=True,
            ).stderr
            maximum = re.search(r"max_volume:\s*(-?inf|-?\d+(?:\.\d+)?) dB", volume)
            if maximum is None or maximum.group(1) == "-inf" or float(maximum.group(1)) < -60.0:
                raise DemoError("WAV asset 'exported-loop.wav' is silent; export an audible loop.")
            validated[name] = {"probe": probe, "duration": duration}
        elif name.endswith(".mid"):
            validate_midi(path)
            validated[name] = {"bytes": path.stat().st_size}
    return validated


def validate_timeline(validated: dict[str, Any]) -> float:
    scenes = scene_timeline()
    total = sum(scene["duration"] for scene in scenes)
    if not 100.0 <= total <= 120.0:
        raise DemoError(f"Storyboard must total 100–120 seconds, not {total:.1f}s.")
    if total >= MAX_SECONDS:
        raise DemoError(f"Storyboard must be strictly under {MAX_SECONDS:.0f} seconds.")
    live = next(scene for scene in scenes if scene["kind"] == "video")
    capture = validated[live["asset"]]
    needed = capture["start"] + live["duration"] + 0.25
    if capture["duration"] < needed:
        raise DemoError(
            f"Screen capture is too short: {capture['duration']:.2f}s available after skipping leading "
            f"blank frames; {needed:.2f}s required for the {live['duration']:.0f}s live beat."
        )
    return total


def prepare_fonts(workdir: Path) -> None:
    bold, mono = locate_fonts()
    font_dir = workdir / "fonts"
    font_dir.mkdir()
    shutil.copyfile(bold, font_dir / "DejaVuSans-Bold.ttf")
    shutil.copyfile(mono, font_dir / "DejaVuSansMono.ttf")


ASS_HEADER = """[Script Info]
ScriptType: v4.00+
PlayResX: 1440
PlayResY: 900
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Title,DejaVu Sans,28,&H004BA8F0,&H00FFFFFF,&H0007090B,&H7007090B,-1,0,0,0,100,100,0,0,1,0,0,7,42,42,20,1
Style: Badge,DejaVu Sans Mono,19,&H0098A8B5,&H00FFFFFF,&H0007090B,&H7007090B,0,0,0,0,100,100,0,0,3,2,0,7,42,42,88,1
Style: Caption,DejaVu Sans,30,&H00E5F6FF,&H00FFFFFF,&H0007090B,&H7007090B,-1,0,0,0,100,100,0,0,3,2,0,2,90,90,38,1
Style: CardTitle,DejaVu Sans,58,&H00E5F6FF,&H00FFFFFF,&H0007090B,&H7007090B,-1,0,0,0,100,100,0,0,1,0,0,7,130,130,330,1
Style: CardSubtitle,DejaVu Sans,28,&H0098A8B5,&H00FFFFFF,&H0007090B,&H7007090B,0,0,0,0,100,100,0,0,1,0,0,7,130,130,420,1
Style: PanelTitle,DejaVu Sans,25,&H004BA8F0,&H00FFFFFF,&H0007090B,&H7007090B,-1,0,0,0,100,100,0,0,1,0,0,7,160,160,300,1
Style: PanelBody,DejaVu Sans,30,&H00E5F6FF,&H00FFFFFF,&H0007090B,&H7007090B,0,0,0,0,100,100,0,0,1,0,0,7,160,160,365,1
Style: URL,DejaVu Sans Mono,27,&H004BA8F0,&H00FFFFFF,&H0007090B,&H7007090B,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def build_ass(scenes: list[dict[str, Any]], voice_info: list[dict[str, float]], path: Path) -> None:
    events: list[str] = []
    offset = 0.0
    for scene, voice in zip(scenes, voice_info):
        start = offset + 0.08
        end = offset + scene["duration"] - 0.08
        if scene["kind"] in ("image", "video", "panel"):
            events.append(
                f"Dialogue: 1,{ass_time(start)},{ass_time(end)},Title,,0,0,0,,"
                f"{{\\an7\\pos(42,20)}}{ass_escape(scene['title'])}"
            )
        if scene.get("badge"):
            events.append(
                f"Dialogue: 1,{ass_time(start)},{ass_time(end)},Badge,,0,0,0,,"
                f"{{\\an7\\pos(42,92)}}{ass_escape(scene['badge'])}"
            )
        if scene["kind"] == "card":
            events.append(
                f"Dialogue: 1,{ass_time(start)},{ass_time(end)},CardTitle,,0,0,0,,"
                f"{{\\an7\\pos(130,330)}}{ass_escape(scene['title'])}"
            )
            events.append(
                f"Dialogue: 1,{ass_time(start)},{ass_time(end)},CardSubtitle,,0,0,0,,"
                f"{{\\an7\\pos(130,420)}}{ass_escape(scene['subtitle'])}"
            )
        elif scene["kind"] == "panel":
            events.append(
                f"Dialogue: 1,{ass_time(start)},{ass_time(end)},PanelTitle,,0,0,0,,"
                f"{{\\an7\\pos(160,300)}}{ass_escape(scene['panel_title'])}"
            )
            events.append(
                f"Dialogue: 1,{ass_time(start)},{ass_time(end)},PanelBody,,0,0,0,,"
                f"{{\\an7\\pos(160,365)}}{ass_escape(chr(10).join(scene['panel_lines']))}"
            )
        elif scene["kind"] == "end":
            events.append(
                f"Dialogue: 1,{ass_time(start)},{ass_time(end)},CardTitle,,0,0,0,,"
                f"{{\\an5\\pos(720,350)}}{ass_escape(scene['title'])}"
            )
            events.append(
                f"Dialogue: 1,{ass_time(start)},{ass_time(end)},CardSubtitle,,0,0,0,,"
                f"{{\\an5\\pos(720,425)}}{ass_escape(scene['subtitle'])}"
            )
            events.append(
                f"Dialogue: 1,{ass_time(start)},{ass_time(end)},URL,,0,0,0,,"
                f"{{\\an5\\pos(720,510)}}{ass_escape(LIVE_URL)}"
            )

        cues = split_caption(scene["voice"])
        weights = [len(cue.split()) for cue in cues]
        total_weight = sum(weights)
        cursor = offset + 0.18
        usable = min(scene["duration"] - 0.45, voice["spoken_duration"] + 0.12)
        for cue, weight in zip(cues, weights):
            cue_end = cursor + usable * weight / total_weight
            events.append(
                f"Dialogue: 2,{ass_time(cursor)},{ass_time(cue_end)},Caption,,0,0,0,,"
                f"{{\\fad(60,60)}}{ass_escape(cue)}"
            )
            cursor = cue_end
        offset += scene["duration"]
    path.write_text(ASS_HEADER + "\n".join(events) + "\n", encoding="utf-8")


def synthesize_voice(scene: dict[str, Any], index: int, workdir: Path) -> tuple[Path, dict[str, float]]:
    text_path = workdir / f"voice-{index:02d}.txt"
    raw_path = workdir / f"voice-{index:02d}-raw.wav"
    voice_path = workdir / f"voice-{index:02d}.wav"
    text_path.write_text(scene["voice"], encoding="utf-8")
    run_checked(
        ffmpeg_base()
        + [
            "-f",
            "lavfi",
            "-i",
            f"flite=textfile={text_path.name}:voice=slt",
            "-ar",
            "48000",
            "-ac",
            "1",
            str(raw_path),
        ],
        label=f"synthesizing narration for '{scene['name']}'",
        cwd=workdir,
    )
    raw_duration = media_duration(probe_media(raw_path, label=f"'{scene['name']}' narration"), raw_path)
    target = scene["duration"] - 0.55
    tempo = max(1.0, raw_duration / target)
    if tempo > 1.35:
        raise DemoError(
            f"Narration for '{scene['name']}' is too long ({raw_duration:.2f}s for a "
            f"{scene['duration']:.0f}s scene); shorten the script."
        )
    spoken_duration = raw_duration / tempo
    fade_start = max(0.0, scene["duration"] - 0.12)
    audio_filter = (
        f"atempo={tempo:.6f},adelay=180|180,apad,atrim=duration={scene['duration']:.3f},"
        f"afade=t=in:st=0:d=0.06,afade=t=out:st={fade_start:.3f}:d=0.12"
    )
    run_checked(
        ffmpeg_base()
        + [
            "-i",
            str(raw_path),
            "-af",
            audio_filter,
            "-t",
            f"{scene['duration']:.3f}",
            "-ar",
            "48000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(voice_path),
        ],
        label=f"fitting narration for '{scene['name']}'",
        cwd=workdir,
    )
    return voice_path, {"raw_duration": raw_duration, "tempo": tempo, "spoken_duration": spoken_duration}


def base_video_filter() -> str:
    return (
        f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=decrease,"
        f"pad={WIDTH}:{HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=0x0b0907,"
        f"setsar=1,fps={FPS},format=yuv420p"
    )


def render_picture(
    scene: dict[str, Any],
    index: int,
    assets: Path,
    workdir: Path,
    capture_start: float,
) -> Path:
    destination = workdir / f"scene-{index:02d}-{scene['name']}-picture.mp4"
    frames = int(round(scene["duration"] * FPS))
    if scene["kind"] == "video":
        source = assets / scene["asset"]
        video_filter = base_video_filter() + ",drawbox=x=0:y=0:w=iw:h=76:color=0x0b0907@0.92:t=fill"
        command = ffmpeg_base() + [
            "-ss",
            f"{capture_start:.2f}",
            "-i",
            str(source),
            "-vf",
            video_filter,
            "-frames:v",
            str(frames),
            "-an",
        ]
    elif scene["kind"] in ("image", "panel"):
        source = assets / scene["asset"]
        treatment = ",drawbox=x=0:y=0:w=iw:h=76:color=0x0b0907@0.92:t=fill"
        if scene["kind"] == "panel":
            treatment = (
                ",drawbox=x=0:y=0:w=iw:h=ih:color=0x0b0907@0.74:t=fill"
                ",drawbox=x=110:y=250:w=1220:h=390:color=0x161310@0.96:t=fill"
                ",drawbox=x=110:y=250:w=8:h=390:color=0xf0a84b:t=fill"
            )
        command = ffmpeg_base() + [
            "-loop",
            "1",
            "-framerate",
            str(FPS),
            "-i",
            str(source),
            "-vf",
            base_video_filter() + treatment,
            "-frames:v",
            str(frames),
            "-an",
        ]
    else:
        if scene["kind"] == "card":
            video_filter = (
                "drawbox=x=70:y=270:w=1300:h=330:color=0x161310@0.96:t=fill,"
                "drawbox=x=70:y=270:w=8:h=330:color=0xf0a84b:t=fill"
            )
        else:
            video_filter = (
                "drawbox=x=170:y=240:w=1100:h=420:color=0x161310@0.96:t=fill,"
                "drawbox=x=170:y=240:w=8:h=420:color=0xf0a84b:t=fill"
            )
        command = ffmpeg_base() + [
            "-f",
            "lavfi",
            "-i",
            f"color=c=0x0b0907:s={WIDTH}x{HEIGHT}:r={FPS}",
            "-vf",
            video_filter,
            "-frames:v",
            str(frames),
            "-an",
        ]
    command += [
        "-r",
        str(FPS),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-threads",
        "2",
        "-movflags",
        "+faststart",
        str(destination),
    ]
    run_checked(command, label=f"rendering picture for '{scene['name']}'", cwd=workdir)
    rendered_duration = media_duration(probe_media(destination, label=f"'{scene['name']}' picture"), destination)
    if abs(rendered_duration - scene["duration"]) > 0.08:
        raise DemoError(
            f"Rendered picture for '{scene['name']}' is {rendered_duration:.2f}s; "
            f"expected {scene['duration']:.2f}s."
        )
    return destination


def concatenate_pictures(pictures: list[Path], workdir: Path) -> Path:
    concat_path = workdir / "concat.txt"
    concat_path.write_text("".join(f"file '{path.name}'\n" for path in pictures), encoding="utf-8")
    silent = workdir / "silent-master.mp4"
    run_checked(
        ffmpeg_base()
        + ["-f", "concat", "-safe", "0", "-i", concat_path.name, "-c", "copy", "-movflags", "+faststart", str(silent)],
        label="concatenating picture scenes",
        cwd=workdir,
    )
    return silent


def render_master(
    silent: Path,
    voice_paths: list[Path],
    bed: Path,
    total: float,
    workdir: Path,
) -> Path:
    master = workdir / "master.mp4"
    command = ffmpeg_base() + ["-i", str(silent), "-stream_loop", "-1", "-i", str(bed)]
    for voice_path in voice_paths:
        command += ["-i", str(voice_path)]
    filters = ["[0:v]ass=overlay.ass:fontsdir=fonts,format=yuv420p[v]"]
    filters.append(
        f"[1:a]atrim=duration={total:.3f},asetpts=PTS-STARTPTS,volume={BED_VOLUME:.3f},"
        f"afade=t=in:st=0:d=0.5,afade=t=out:st={total - 0.6:.3f}:d=0.6[bed]"
    )
    labels = ["[bed]"]
    for input_index in range(2, 2 + len(voice_paths)):
        label = f"voice{input_index - 2}"
        filters.append(f"[{input_index}:a]aformat=sample_rates=48000:channel_layouts=stereo[{label}]")
        labels.append(f"[{label}]")
    filters.append(
        "".join(labels)
        + f"amix=inputs={len(labels)}:duration=longest:dropout_transition=0:normalize=0,"
        "alimiter=limit=0.95:latency=1,aformat=sample_rates=48000:channel_layouts=stereo[a]"
    )
    command += [
        "-filter_complex",
        ";".join(filters),
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-t",
        f"{total:.3f}",
        "-r",
        str(FPS),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "21",
        "-profile:v",
        "high",
        "-level:v",
        "4.0",
        "-pix_fmt",
        "yuv420p",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-colorspace",
        "bt709",
        "-threads",
        "2",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        "-metadata",
        "title=SynthGrove local demo master",
        "-metadata",
        "comment=Local master pending hosting; synthetic libflite narration.",
        str(master),
    ]
    run_checked(command, label="burning captions and mixing final master", cwd=workdir)
    return master


def validate_master(path: Path, total: float) -> dict[str, Any]:
    probe = probe_media(path, label="final master")
    duration = media_duration(probe, path)
    size = int(probe.get("format", {}).get("size", path.stat().st_size))
    videos = [stream for stream in probe["streams"] if stream.get("codec_type") == "video"]
    audios = [stream for stream in probe["streams"] if stream.get("codec_type") == "audio"]
    if len(videos) != 1 or len(audios) != 1:
        raise DemoError("Final master must contain exactly one video stream and one audio stream.")
    video, audio = videos[0], audios[0]
    if video.get("codec_name") != "h264" or video.get("pix_fmt") != "yuv420p":
        raise DemoError("Final master video must be H.264/yuv420p.")
    if int(video.get("width", 0)) != WIDTH or int(video.get("height", 0)) != HEIGHT:
        raise DemoError("Final master dimensions do not match the storyboard canvas.")
    if video.get("r_frame_rate") != f"{FPS}/1":
        raise DemoError(f"Final master frame rate must be {FPS} fps.")
    if audio.get("codec_name") != "aac" or int(audio.get("channels", 0)) != 2:
        raise DemoError("Final master audio must be stereo AAC.")
    if int(audio.get("sample_rate", 0)) != 48_000:
        raise DemoError("Final master audio must be 48 kHz.")
    if abs(duration - total) > 0.15:
        raise DemoError(f"Final master duration is {duration:.3f}s; expected {total:.3f}s.")
    if duration >= MAX_SECONDS:
        raise DemoError(f"Final master is not strictly under {MAX_SECONDS:.0f} seconds.")
    if size < 100_000:
        raise DemoError("Final master is unexpectedly small.")
    if any(stream.get("codec_type") == "subtitle" for stream in probe["streams"]):
        raise DemoError("Captions must be burned into the picture, not delivered as a subtitle stream.")
    volume = run_checked(
        ["ffmpeg", "-nostdin", "-hide_banner", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"],
        label="checking final master audio level",
        capture=True,
    ).stderr
    maximum = re.search(r"max_volume:\s*(-?inf|-?\d+(?:\.\d+)?) dB", volume)
    if maximum is None or maximum.group(1) == "-inf" or float(maximum.group(1)) < -60.0:
        raise DemoError("Final master audio is silent.")
    offset = 0.0
    for scene in scene_timeline():
        sample_at = offset + min(0.75, scene["duration"] / 2)
        if is_blank_frame(extract_gray_frame(path, sample_at)):
            raise DemoError(f"Final master contains a blank or white frame in '{scene['name']}'.")
        offset += scene["duration"]
    return {
        "master": FINAL_NAME,
        "duration": round(duration, 3),
        "bytes": size,
        "video": f"h264 {WIDTH}x{HEIGHT} {FPS}fps yuv420p",
        "audio": "aac 48000Hz stereo",
        "scenes": len(scene_timeline()),
        "captions": "burned-in with libass",
        "voice": "libflite slt",
        "bed": f"exported-loop.wav at {int(BED_VOLUME * 100)}%",
        "status": "local build complete",
    }


def cli_path(value: str) -> Path:
    path = Path(value).expanduser()
    return path if path.is_absolute() else ROOT / path


def build(assets: Path, out: Path) -> dict[str, Any]:
    limit_cpu_affinity()
    preflight_tools()
    validated = validate_assets(assets)
    scenes = scene_timeline()
    total = validate_timeline(validated)
    try:
        out.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise DemoError("Could not create the --out directory.") from exc
    final = out / FINAL_NAME
    with tempfile.TemporaryDirectory(prefix=".render-demo-", dir=out) as temporary:
        workdir = Path(temporary)
        print("[1/5] Tools, fonts, and local assets validated.", file=sys.stderr, flush=True)
        prepare_fonts(workdir)
        voice_paths: list[Path] = []
        voice_info: list[dict[str, float]] = []
        for index, scene in enumerate(scenes):
            voice_path, info = synthesize_voice(scene, index, workdir)
            voice_paths.append(voice_path)
            voice_info.append(info)
        print("[2/5] Libflite narration fitted to every scene.", file=sys.stderr, flush=True)
        ass_path = workdir / "overlay.ass"
        build_ass(scenes, voice_info, ass_path)
        pictures: list[Path] = []
        capture_start = float(validated["anonymous-screen-capture.webm"]["start"])
        for index, scene in enumerate(scenes):
            pictures.append(render_picture(scene, index, assets, workdir, capture_start))
        print("[3/5] Picture scenes rendered without white fades or loading frames.", file=sys.stderr, flush=True)
        silent = concatenate_pictures(pictures, workdir)
        print("[4/5] Burning captions and mixing the exported WAV bed.", file=sys.stderr, flush=True)
        master = render_master(
            silent,
            voice_paths,
            assets / "exported-loop.wav",
            total,
            workdir,
        )
        summary = validate_master(master, total)
        os.replace(master, final)
        print("[5/5] Final ffprobe validation passed; local master written.", file=sys.stderr, flush=True)
        return summary


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Build the 102-second SynthGrove demo MP4 offline with Python stdlib, FFmpeg, "
            "libflite, and libass. No network, paid TTS, API, or GPU is used."
        )
    )
    parser.add_argument(
        "--assets",
        default="runs/demo",
        help="directory containing the captured demo assets (default: runs/demo, relative to repo root)",
    )
    parser.add_argument(
        "--out",
        default="runs/video",
        help="output directory for synthgrove-demo.mp4 (default: runs/video, relative to repo root)",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    assets = cli_path(args.assets)
    out = cli_path(args.out)
    try:
        summary = build(assets, out)
    except DemoError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("error: render interrupted; no partial master was published.", file=sys.stderr)
        return 130
    except OSError as exc:
        print(f"error: filesystem operation failed ({exc.__class__.__name__}).", file=sys.stderr)
        return 1
    print(json.dumps(summary, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
