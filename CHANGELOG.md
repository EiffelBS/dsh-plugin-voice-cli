# Changelog

What changed in each release, written for the people using the plugin.
Installation and setup guidance lives in [`README.md`](README.md).

## 0.3.3 - 2026-12-26

### Changed

- **The settings page adapts to the narrower Plugins pane.** Recent DSH
  layouts give the plugin detail pane less width, which squeezed the
  path fields and pushed their buttons onto awkward lines. Fields now
  stack label-over-control based on the pane's own width instead of
  the window width, and path inputs hold a readable minimum before
  their buttons wrap.
- **The Preview tab now presents the plugin.** It shows a short
  structured overview in all eight languages — dictate, listen aloud,
  shortcuts and voice options, settings, and requirements, with the
  exact button names — instead of a single illustration. Bundle
  summaries are shorter as a result; the audio.cpp download link
  moved into the overview's requirements section.

## 0.3.2 - 2026-12-25

### Fixed

- **Quick-options popup stays above shell popovers.** Depending on the
  shell layout, the gear popup could still hide underneath the DSH
  session/context popovers or drift off the right edge when the layout
  moved after opening. It is now rendered at the page root above those
  popovers, follows the gear button on layout changes, and corrects
  itself once against its measured box so it always lands fully inside
  the window.

### Changed

- **Guided setup can finish the job.** When a guided installation
  session (for the audio.cpp program or for Python) verifies the
  install, the agent now offers to apply the installed path to the
  plugin settings for you — in plain words, with your confirmation —
  instead of leaving you a path to paste yourself.

## 0.3.1 - 2026-12-25

### Fixed

- **Quick-options popup stays on screen.** The gear popup could slide off
  the right edge, hide underneath the DSH session panel, or grow over the
  whole window height when the transcription history was long, pushing
  its model and voice choices out of view. The popup is now clamped
  inside the viewport on both axes, sits above the session panel, and
  caps its history list with its own scroll so the choices always stay
  visible at the top.

## 0.3.0 - 2026-12-24

### Added

- **Push-to-talk dictation.** Under **Advanced**, **How the dictation
  shortcut works** can switch from toggle (press to start, press again to
  stop) to hold-to-speak: holding the shortcut records, releasing its main
  key stops and transcribes, repeat presses while holding are ignored, and
  a missed release falls back to the stop button and the maximum recording
  length. The microphone button works as before in both modes.
- **Optional stop on silence.** Under **Advanced**, **Stop recording on
  silence** (off by default; 1, 2, 3, or 5 seconds) ends a toggle-mode
  dictation by itself after that long without speech, and with a small
  speech-detection model installed (the settings page offers the download,
  about 80 KB for the lightest one) leading and trailing silence is also
  trimmed before transcription; detection failures transcribe the recording
  untrimmed. Push-to-talk dictation is unchanged.
- **Read aloud, locally.** A speaker button beside the microphone now reads
  the current draft with a local audio.cpp text-to-speech voice, and every
  finalized assistant message gains a **Listen** action in its row that
  reads that message the same way. Synthesis runs through the local
  `audiocpp_cli --task tts` only: the text you listen to never leaves this
  computer, there is no cloud speech service and nothing is billed per
  character. Settings gain a **Reading voice** picker (kept apart from the
  speech model), a built-in **Voice** choice when the model declares
  several, a **Reading language**, an installed reading-voices list with
  removal, and a **Get a reading voice** download section using the same
  model manager as dictation. Only mono-task `tts` families that read from
  the text alone with a single GGUF are offered (Kokoro, Supertonic,
  Piper, KittenTTS in current catalogs; voice-cloning families are not).
  Each reading starts the voice model again, so expect a few seconds
  before sound begins, and one reading is capped at about 12,000
  characters. Without a reading voice installed, **Listen** explains the
  prerequisite and offers the settings. The copyable diagnostic now also
  reports the reading voice in use.
### Added

- **Settings save themselves.** The settings page no longer has a Save
  button: choices (models, voices, languages, modes) apply the moment you
  pick them, and typed paths save after a short pause or when you leave the
  field, so a half-typed path is never stored. The bottom of the form shows
  **Saving…** / **Settings saved.** as things happen; if a save fails, the
  previous value comes back and the error is shown right there — the page
  never pretends an unsaved value is in effect. Changes made while a model
  downloads are kept and saved as soon as the download finishes.
- **Guided installation sessions.** When a prerequisite is missing — Python 3
  for model downloads, or the audio.cpp program itself — the settings page
  now offers to open a new DSH session with step-by-step installation
  instructions ready in the message box, adapted to your operating system
  and using official sources only (python.org, your OS package manager, the
  audio.cpp GitHub releases). Nothing runs until you review the instructions
  and send them, and the session asks your confirmation before installing
  anything; the plugin never runs an installer itself. Where DSH cannot
  open a session from the settings page, the same instructions are copied
  for pasting into a new chat instead.
- **Optional automatic reading of assistant replies.** Under **Advanced**,
  **Read assistant replies aloud automatically** (off by default) reads
  each reply aloud as soon as it finishes while you are on the page — no
  click, final reply text only, never the thinking or tool calls above
  it. Replies already in the conversation and older replies reached by
  scrolling are never read; reloading the page never reads anything
  either. The reading needs an installed reading voice, never speaks while you are
  dictating or while another reading is playing (a new dictation stops
  it), and stays completely silent when it cannot read. The copyable
  diagnostic reports the choice.
- **More resilient local read-aloud synthesis.** Emoji variation selectors
  are stripped before synthesis (some model tokenizers reject them
  outright), a built-in voice the binary rejects is retried once with the
  model's default voice, and long texts that a model refuses in one pass
  (KittenTTS caps its phoneme string) are retried sentence by sentence
  with the audio segments joined back into one reading.

- **Quick voice options in the composer.** The gear button beside the
  microphone now opens a small popup with the **Speech model** and **Reading
  voice** choices at the top — the same installed models and the same
  **Automatic** resolution as the settings page. Changing one saves it
  immediately (these settings are volatile, so the next dictation or reading
  already uses it), refreshes the choices, and reports a failed save inside
  the popup instead of closing it; the choices are unavailable while a
  dictation or a reading is running. The transcription history follows in the
  same popup, unchanged — copy any of the last 20 transcriptions back in a
  click, or clear them after confirmation — and **Open full settings** at the
  bottom opens the plugin page, which keeps downloads, model removal, and
  every other setting.
- **Optional automatic read-back of dictations.** Under **Advanced**,
  **Read the transcript aloud after inserting it** (off by default) now reads
  just the inserted text aloud as soon as dictation finishes — after a direct
  insertion and after clicking **Insert** on a transcript kept aside because
  the draft changed — with no extra click and never the whole draft. The
  reading starts only once the text is safely in the draft, needs an
  installed reading voice, and stays silent if there is none or if the voice
  is busy; a failed reading only announces itself discreetly and never
  blocks dictation, and a new dictation or listening elsewhere stops it. The
  copyable diagnostic reports the choice.
- **Segmented dictation on silence.** With **Stop recording on silence** on,
  a long dictation no longer waits for the end: each stretch of speech is
  transcribed and inserted into the draft as you pause — in spoken order,
  each segment with its own history entry and undo step, and no words lost
  while a segment transcribes in the background — and the recording stops
  by itself only after a second pause with no speech in between. A segment
  that fails to transcribe is retried in its place when the capture ends
  and reported if it still fails; nothing is dropped silently. Push-to-talk
  dictation is unchanged.

## 0.2.0 - 2026-12-24

### Added

- **Multi-file GGUF model packages.** The catalog now lists packages that ship
  several files — for mono-task speech-recognition families whose spec declares
  how the runtime combines them (for example VibeVoice-ASR-BitNet: two GGUFs
  plus tokenizer files) — alongside the single-GGUF packages as before. A
  package counts as installed only when every file it declares is present in
  the models folder, so an incomplete package is offered for download again
  instead of failing when dictation starts. Safetensors packages and packages
  whose spec does not declare how their files combine stay unlisted.
  (VibeVoice-ASR-BitNet also needs audio.cpp's documented one-time in-place
  conversion of its two GGUFs after download; see the README.)
- **Optional persistent audio.cpp server mode.** Settings (**Advanced**) can
  keep `audiocpp_server` warm with the selected model instead of launching
  `audiocpp_cli` for every dictation. Measured on audio.cpp 0.9.7
  (CrisperWhisper Q4_K, CUDA, 7.4 s clip): about 240 ms per dictation once
  warm, versus about 1450 ms one-shot, with identical text. It is off by
  default; any server failure (startup, readiness, request) falls back to
  the one-shot CLI, a 60-second cooldown avoids retrying a broken server on
  every dictation, and saving settings, downloads, model removal, or plugin
  unload stop the warm server. Reproduce the measurement with
  `scripts/audio-server-spike.mjs` (environment-configured, not shipped).
- **Idle unload for the warm server.** While the persistent server mode is
  on, **Advanced** settings now offer **Unload the speech model when idle**:
  after 10 minutes by default, or never, or after 1, 5, or 30 minutes
  without dictation. The choice is passed to `audiocpp_server` as
  `--idle-unload-ms` (with `--max-loaded-models 1`, since the plugin only
  ever loads the one selected model): the server then drops the resident
  model and its memory, and the next dictation reloads it lazily — correct
  text, just a slower start. Saving the new choice stops the warm server,
  so the next dictation starts it with the chosen delay; if a future
  audio.cpp build were to rename the option, startup would fail and
  dictation would fall back to the one-shot CLI as with any server failure.
- **Copyable diagnostic for bug reports.** At the end of the settings page, a
  **Copy diagnostic** button copies a plain-text block built from the status already shown on the page — plugin
  version, audio.cpp path and detected version, available and active backends, catalog presence,
  installed and downloadable model counts, the model in use, the resolved models folder, the
  model-manager and Python probe results, and the current setup problem named in one line — so a
  broken install (a missing program, a missing catalog) is described precisely instead of by
  questions and answers. The exact text appears in a preview you can check before sharing it; it
  includes local paths and nothing else: no transcription, no audio.
- **Replace a selection by dictating, and a recent-transcriptions history.**
  When text is selected in the draft, dictating replaces the selection in
  one undoable edit, exactly like a normal insertion (other insertion
  behaviour is unchanged, including when the editor holds reference chips).
  Finished transcriptions are also kept in a small local history (the last
  20, in this browser only) reachable from the history button beside the
  microphone: copy any entry back in one click, or clear the whole history
  after confirmation. Consecutive duplicates only refresh their date.
- **Adjustable maximum recording length.** Dictations still stop at two
  minutes by default, but **Advanced** settings now offer five and ten
  minutes too. The composer counter shows the elapsed and remaining time,
  warns as the limit approaches, and stops cleanly at the limit, transcribing
  what was recorded. The upload bound rose from 12 to 20 MiB (ten minutes of
  16 kHz mono PCM16 is about 18.3 MiB) and the transcription time budget
  scales with the recording length, so the longer options are not cut off by
  the plugin's own ceilings; when a speech model cannot handle a very long
  recording, the error message names that limit instead of failing generically.
- **Three-operating-system CI and Homebrew install support.** Typecheck,
  tests, and build now run on Windows, macOS, and Linux for every push,
  pull request, and release tag, and a tag only publishes when all three
  pass. Homebrew installs are resolved inside the keg: the plugin follows
  the `<prefix>/bin/audiocpp_cli` wrapper, the `<prefix>/opt/audio-cpp`
  link, and the installed Cellar kegs to find `model_specs`, the model
  managers, and the default models folder at
  `<prefix>/var/audio-cpp/models`, so `brew upgrade` keeps working with
  the same saved program path. Portable archives are unchanged. The
  manual macOS/Linux smoke checklist (native dialogs, dictation,
  downloads) is documented in `docs/platform-validation.md` and remains
  to be ticked on real machines.
- **Model downloads without Python, when audio.cpp ships its native manager.**
  `audiocpp_model_manager` is audio.cpp's package manager written in C++. When
  a release ships it beside the program (or in `tools/`), the settings page
  now prefers it: downloads run end to end with progress and cancellation,
  and no Python interpreter is required. Releases without the native program
  keep using Python 3 and `tools/model_manager_v2.py` exactly as before, and
  the unavailable-download message only mentions Python when neither path is
  usable. The v0.9.9 Windows and Linux archives checked while adding this do
  not include the native program yet, so those installs use the Python path.
- **Automatic audio.cpp program detection.** While the program field is
  empty, the Host searches its `PATH` (and the usual install folders on
  macOS and Linux) and fills the field with the first `audiocpp_cli` that
  passes its `--version` check. **Detect automatically** repeats the search
  on demand. The suggestion stays editable and is applied on save.
- **Model sizes, disk-space check, and model removal.** The settings page now shows how much
  space each installed model occupies, measured from its package files, and — when the catalog
  announces it — how much a download needs beside the free space where models are stored. A
  download whose announced size exceeds the free space is refused before the manager starts,
  with both amounts in plain language instead of failing partway through. Installed models can
  also be removed after confirmation: only that package's own files inside the models folder are
  deleted (a sibling precision sharing the folder keeps its files), and the explicitly selected
  model stays protected until the selection returns to **Automatic**.

## 0.1.1 - 2026-12-23

### Changed

- **First fully automated npm publication.** This version is published by
  the GitHub Actions release workflow through npm trusted publishing, with
  provenance. No functional changes since 0.1.0 — this release validates
  the automated publishing pipeline end to end.

## 0.1.0 - 2026-12-22

### Added

- **Local push-to-talk dictation in the DSH composer.** Click the microphone,
  speak, click Stop, and review the transcript in the draft before sending.
  The audio never leaves your computer.
- **Keyboard shortcuts, editable in DSH.** Start or stop dictation and undo
  the last transcript with shortcuts that can be rebound or cleared in DSH's
  keyboard shortcuts dialog.
- **Model discovery and selection.** Installed single-file GGUF
  speech-recognition models are listed from audio.cpp's own catalog, with
  an automatic choice that prefers small, fast, multilingual models.
- **Optional in-app model downloads.** When Python 3 and audio.cpp's
  `tools/model_manager_v2.py` are present, models can be downloaded from the
  settings page with progress reporting, using audio.cpp's own catalog and
  package manager.
- **Setup help inside the plugin.** The settings card explains which
  audio.cpp release archive to download for Windows, macOS (Apple silicon
  and Intel), and Linux — including the CUDA runtime pairing and why `bin`
  archives, not `lib` archives, are the ones to pick.
- **Path picking instead of copy-paste.** The audio.cpp program is chosen
  with the operating system's native file dialog (with an in-app fallback
  on remote hosts), the models folder with DSH's directory picker, and
  either field can be filled from the clipboard with its paste icon.
- **Every DSH interface language.** English, French, German, Spanish,
  Portuguese, Russian, Japanese, and Simplified Chinese, following the
  active DSH language.

### Notes

- audio.cpp is not included and must be installed separately, along with at
  least one compatible speech model.
- Developed and validated on Windows x64 with DSH `0.3.0-rc.4` and
  audio.cpp `0.9.7`. The macOS and Linux paths, including their native
  file-dialog helpers, are implemented but have not yet been validated on
  real machines of those systems.
