# VAD spike: what the real audio.cpp binaries expose

Evidence gathered before adding the **Stop recording on silence** setting.
Everything below was measured with the shipped release binary, not guessed
from documentation: `audiocpp_cli` from the audio.cpp **v0.9.9** Windows
portable archive (the current upstream release at the time of writing),
with the exact GGUF packages its `model_specs` catalog declares, downloaded
from the catalog's own Hugging Face repositories. Test clips are 16 kHz
mono PCM16 built from the LibriSpeech sample that ships in the audio.cpp
test fixtures (`2086-149220-0033.wav`), cut and padded deterministically:

| Clip | Contents |
|---|---|
| `speech_only.wav` | 3 s of speech |
| `silence_speech_silence.wav` | 1 s silence + same speech + 2 s silence |
| `slow_phrase.wav` | 1 s speech + 1 s silence + 1 s speech + 1 s silence |
| `all_silence.wav` | 3 s of silence |
| `long120.wav` | the silence/speech clip repeated to 120 s |

## Catalog: three installable VAD families, one CLI shape

The v0.9.9 `model_specs` contains three `vad`-task families, all GGUF
packages installable by the model manager (`model_manager_v2.py list`
shows them, and its `installed` check recognises the on-disk layout):

| Family | Packages | Size | Modes |
|---|---|---|---|
| `pulsevad` (default) | `pulsevad_2_1k_f32`, `pulsevad_81k_f32` | 81 KB / 394 KB | offline |
| `firered_vad` | `firered_vad_f32`, `firered_stream_vad_f32` | ≈2.3 MB each | offline (+ streaming for the stream weights) |
| `gigaam_vad` | `gigaam_vad_f32` | ≈5.4 MB | offline |

All three run through the identical one-shot shape, CPU backend:

```sh
audiocpp_cli --task vad --family pulsevad \
  --model models/PulseVAD-GGUF/pulsevad-2.1k-f32.gguf \
  --backend cpu --audio clip.wav --segments-out segments.json
```

Output is a bare JSON array of sample-indexed segments
(`confidence` is 0 for PulseVAD/FireRed and a real score for GigaAM, so
only the bounds are parsed):

```json
[{"start_sample":20800,"end_sample":60800,"confidence":0}]
```

Measured on `silence_speech_silence.wav` (speech actually spans samples
≈20800–60800 at 16 kHz): PulseVAD 2.1K reported exactly that span,
FireRed 20800–63680, GigaAM 21120–60800. On `slow_phrase.wav` PulseVAD
split at the 1 s interior pause into two segments; the shipped trim keeps
interior pauses regardless (it only cuts before the first and after the
last segment), so slow phrases cannot be cut by construction. On
`all_silence.wav` the CLI exits successfully and writes **no segments file
at all** — callers must treat a missing file as "no speech detected", and
the plugin transcribes such recordings untrimmed rather than discarding
them. The upstream `threshold=0.9` request option detected nothing on the
test clip, which is why the plugin ships the upstream default (0.5) and
does not expose the threshold.

An older local audio.cpp build (September, predating the family's
addition to the catalog) rejects `--family pulsevad` with
`unsupported model family hint: pulsevad`: measuring on stale binaries
would have killed the feature on a false negative, hence the release
binary above. The bundled Silero safetensors asset that some ASR families
use internally for chunking is not a catalog package and has no
standalone `--task` entry in the release, so it is not used.

## Latency: well under one second, even one-shot

Process wall time (including engine start) and `--metrics` inference time:

| Run | Inference | Whole process |
|---|---:|---:|
| PulseVAD 2.1K, 6 s clip | ≈10 ms | ≈120 ms |
| PulseVAD 2.1K, 120 s clip | ≈152 ms | ≈268 ms |
| PulseVAD 81K, 6 s clip | ≈14 ms | ≈150 ms |
| FireRed VAD, 6 s clip | ≈17 ms | ≈108 ms |
| GigaAM VAD, 6 s clip | ≈13 ms | ≈113 ms |

The output is therefore exploitable with far less than a second of
latency: a whole-file detection pass costs less than the speech model's
own load time, at any supported recording length.

## Streaming exists upstream, but the plugin transport does not allow it

FireRed's stream weights accept `--mode streaming` with raw PCM on stdin
and print `event=speech_start sample=… probability=…` lines in real time.
PulseVAD refuses streaming outright (`PulseVAD supports offline VAD`).
Using the streaming path would need the browser to stream microphone PCM
to the Host continuously — the plugin's transport is a single WAV upload
after recording stops, and a browser cannot run the GGUF itself. Building
that transport (capture worklet, chunked upload, subprocess piping,
session teardown) is a separate, much larger change.

## Decision recorded in the implementation

- **Stopping** is decided in the browser during recording: a level
  hangover (configurable 1/2/3/5 s, off by default) stops the recording
  once speech has been heard and then silence lasts the chosen stretch.
  It is immediate, needs no transport, and applies to toggle dictation
  only — push-to-talk already stops on key release.
- **Transcription parity was checked end to end** with Moonshine
  streaming-tiny Q8 (60 MB) on the standard clip: untrimmed and trimmed
  (6 s → 3 s) both transcribe as
  `Well, I don't wish to see it any more, observed Phoebe.` — identical
  text. The kept PCM is a byte-identical slice of the original, so this
  holds by construction for any model; the interior-pause clip
  (`slow_phrase.wav`, spliced mid-word by construction) transcribes
  similarly garbled either way, with the interior pause preserved in the
  trimmed audio.
- **Trimming** uses the audio.cpp model where it is strong: after upload,
  one offline detection pass (family preference PulseVAD → FireRed →
  GigaAM, smallest package first) cuts leading/trailing silence with
  250 ms of context padding. The kept PCM is copied byte for byte;
  detection failure or no detected speech transcribes the recording
  untrimmed. The trim applies only while the silence stop is enabled, so
  the default configuration is byte-for-byte the previous behaviour.
