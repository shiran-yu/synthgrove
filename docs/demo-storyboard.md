# SynthGrove demo storyboard

This document describes the reproducible local master built by `scripts/render-demo.py`. The output is a **local build complete**; building it does not upload or publish anything.

## Build

From the repository root:

```bash
python3 scripts/render-demo.py --help
python3 scripts/render-demo.py --assets runs/demo --out runs/video
```

Both options are optional. `runs/demo` and `runs/video` are the defaults, and relative paths are resolved from the repository root. The final file is `runs/video/synthgrove-demo.mp4`.

Prerequisites:

- Python 3 (standard library only).
- FFmpeg and ffprobe with `libflite`, `libass`, `libx264`, and AAC support.
- DejaVu Sans Bold and DejaVu Sans Mono fonts.

A quick filter check is:

```bash
ffmpeg -hide_banner -filters | grep -E 'flite|ass'
```

The builder is offline. It makes no network calls, uses no paid TTS or API, and uses no GPU. FFmpeg jobs are capped at two threads; on Linux the builder also pins itself and its children to at most two allowed CPUs.

## Local assets

Place these files in `runs/demo` (or in the directory passed to `--assets`):

| File | Purpose | Validation |
|---|---|---|
| `01-studio.png` | Real studio screenshot; also the background for the sharing beat | Must decode and contain non-blank picture content |
| `02-morph.png` | Real A/B morph state | Must decode and contain non-blank picture content |
| `03-evolution.png` | Real patch tree with Play Evolution | Must decode and contain non-blank picture content |
| `04-atlas-result.png` | Real Atlas result for `rezonant` | Must decode and contain non-blank picture content |
| `05-inspector.png` | Real Amplify inspector/export context | Must decode and contain non-blank picture content |
| `anonymous-screen-capture.webm` | Moving instrument footage | Must have stable non-blank content and enough duration after leading loading frames are skipped |
| `exported-loop.wav` | Quiet music bed under the narration | Must be audible, 16-bit stereo PCM, and at least one second long |
| `exported-clip.mid` | Evidence of the Standard MIDI export path | Must have a valid Standard MIDI File header and track chunk |

The existing local capture workflow creates the anonymous capture set. Its authenticated fork/studio beats are intentionally omitted; the sharing scene therefore uses the real studio still under a clearly designed information panel rather than inventing account UI.

## Storyboard — 102 seconds

The timeline is fixed in `scene_timeline()` so picture, narration, and captions stay in sync. All cuts are hard cuts from opaque/dark frames; there are no white fades or loading frames.

| Time | Duration | Beat | Picture | Narration and verified app fact |
|---|---:|---|---|---|
| 0:00–0:08 | 8s | The missing-plugin wall | Dark title card | A collaborator cannot open the same editable plugin sound; a flat WAV can be heard but not edited. |
| 0:08–0:18 | 10s | Real browser synthesizer | `01-studio.png` | Zero-login instant play, keyboard playing, oscillator shaping, and no sample download. |
| 0:18–0:26 | 8s | Live A/B morphing | `02-morph.png` | Blend two patches in real time and freeze the hybrid as a new fork. |
| 0:26–0:46 | 20s | Real instrument and search by ear | Trimmed `anonymous-screen-capture.webm` | The browser renders a one-second acoustic probe into a mean-centered 32-dimensional vector; on-device DSP computes it and PostgreSQL `pgvector` cosine similarity searches it. |
| 0:46–0:58 | 12s | Play Evolution | `03-evolution.png` | The living `ltree` family tree becomes a continuous G0→G2 sound sweep; parameter deltas remain visible. |
| 0:58–1:10 | 12s | Exact Atlas result | `04-atlas-result.png` | Hybrid full-text, trigram, and vector ranking returns **`Acid Resonant Lead` as top 1 for `rezonant`**. |
| 1:10–1:22 | 12s | Editable sharing and private studios | Designed panel over `01-studio.png` | Fork and share an editable patch URL; invite-only private studios are enforced by PostgreSQL row-level security. |
| 1:22–1:34 | 12s | WAV/MIDI export and $0 footprint | Designed panel over `05-inspector.png` | Full-effects 16-bit stereo WAV loops/one-shots and Standard MIDI export; Hosting, Postgres, auth, and Data API fit the Amplify Basic-plan allowance while DSP stays client-side. |
| 1:34–1:42 | 8s | Live URL | Dark end card | “Every sound has a family tree.” End on `https://preview-dpso--synthgrove.amplify.app`. |

The total is **102 seconds**, inside the 100–120 second target and strictly below the 180-second ceiling.

## Rendering pipeline

1. **Preflight:** check FFmpeg filters/encoders and fonts; require every asset; probe media; decode stills; validate the MIDI container; verify the WAV format and level.
2. **Safe capture trim:** sample the opening of the WebM, skip leading white/black or near-static loading frames, require two consecutive content samples, then require enough remaining footage for the 20-second live beat.
3. **Narration:** synthesize each scene locally with `flite=...:voice=slt`; probe the raw duration; apply quality-limited `atempo` only when needed; pad with silence to the exact scene length.
4. **Pictures:** render each still/card from frame zero, scale with aspect-preserving padding, and encode H.264/yuv420p at 1440×900 and 24 fps. The moving beat is trimmed from the validated content start.
5. **Captions:** generate ASS cues from the same narration text, weighted by spoken-word share; burn them with libass. Captions are not a separate subtitle stream.
6. **Mix:** loop the real `exported-loop.wav` at 8% volume, mix the fitted narration, limit peaks, and encode stereo AAC at 48 kHz.
7. **Publish locally:** ffprobe the temporary master for codecs, dimensions, frame rate, stream count, duration, size, and audible output; only then atomically replace `synthgrove-demo.mp4`.

The final stdout is a small JSON summary containing the master filename, ffprobe duration, byte size, stream formats, scene count, and `local build complete` status. It contains no account identifiers, private endpoints, credentials, or raw competition data.

## Robustness rules

- Missing or empty assets fail before rendering and name every missing file.
- Corrupt stills, blank/white stills, silent WAVs, malformed MIDI, and undecodable video fail clearly.
- A short capture fails before any scene render rather than freezing or extending the final frame.
- The script never fades from white; cards are generated as opaque dark frames and stills are decoded from their first frame.
- The final validator samples every scene and rejects blank or white frames before publishing.
- A failed build leaves any previous master untouched because the new MP4 is validated in a temporary directory before replacement.
- The final duration must match the 102-second timeline within 0.15 seconds and must remain strictly under 180 seconds.

## Verification

```bash
python3 -m py_compile scripts/render-demo.py
python3 scripts/render-demo.py --help
ffmpeg -hide_banner -filters | grep -q flite
test -s docs/demo-storyboard.md
npm run build
```

To inspect a built master:

```bash
ffprobe -v error -show_entries format=duration,size:stream=codec_name,codec_type,width,height,pix_fmt,sample_rate,channels \
  -of json runs/video/synthgrove-demo.mp4
```

## Editing the storyboard

Change `scene_timeline()` and this document together. Keep the scene total between 100 and 120 seconds, keep every scene long enough for its libflite narration, and preserve the exact `rezonant` → `Acid Resonant Lead` top-1 beat. The script derives captions from the narration strings, so the approved synthetic voice and burned captions cannot drift independently.
