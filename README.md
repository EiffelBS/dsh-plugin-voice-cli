# dsh-plugin-voice-cli

Local speech-to-text dictation and read-aloud for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH), powered by [audio.cpp](https://github.com/0xShug0/audio.cpp) — with an AI-guided setup that installs audio.cpp for you inside a DSH session.

The plugin adds a microphone button to the chat composer. Record a sentence, stop, and the transcript is inserted into the draft for review. You can also start or stop dictation from a keyboard shortcut, and undo the last transcript with a toolbar icon or another shortcut. Nothing is sent to a model until you press Send, and the audio never leaves your computer. In the other direction, a speaker button beside the microphone — and a **Listen** action on every assistant message — reads the draft or the message aloud with a local audio.cpp text-to-speech voice, again without anything leaving your computer. Setting up takes a minute: install this plugin, open its settings, and let a DSH agent install audio.cpp for you (see below) — or follow the manual route.

![Voice CLI adds a microphone button to the composer and a settings card to the Plugins page](docs/preview.svg)

## Install audio.cpp first

Voice CLI is the bridge between DSH and [audio.cpp](https://github.com/0xShug0/audio.cpp); it does **not** include audio.cpp, `audiocpp_cli`, the model catalog, or any speech model. You need one audio.cpp install on the machine — and the easiest way to get it is to let a DSH agent do it for you; the manual route below is the alternative.

**Easiest: install it with an AI, in a DSH session.** Install this plugin (see [Install](#install) below), open **Plugins → Voice CLI**, and click **Install audio.cpp with a guided session**. A new DSH session opens with step-by-step instructions already written in the message box — from the official audio.cpp release only, adapted to your operating system, verified with `audiocpp_cli --version` at the end. Review the instructions, press Send, and supervise the install like any other agent task; at the end the agent can even save the installed program's path into the plugin settings for you (with your confirmation), so setup is fully done. Nothing runs until you send the message, the plugin itself never runs an installer, and the session should run with full access (`danger-full-access`) so it can install outside the workspace — the instructions tell the agent to check its access level first and stop if it is restricted. The same guided-session offer exists for Python 3 when model downloads need it.

**Or install audio.cpp manually.** Download the archive for your platform, unpack it whole, and point the plugin at the program (the steps below). Prefer this if you want full control over where things land, or if your DSH cannot open a session from the settings page.

**[Download the latest audio.cpp release](https://github.com/0xShug0/audio.cpp/releases/latest)** and choose the official archive for your platform. At the time of writing the latest release is [v0.9.9](https://github.com/0xShug0/audio.cpp/releases/tag/v0.9.9); the direct links below open its packages:

| Platform | Recommended package for v0.9.9 | Direct download |
|---|---|---|
| Windows x64 | CPU portable build; NVIDIA CUDA, Vulkan, and experimental ROCm builds are on the same release page | [audio-v0.9.9-bin-windows-x64-cpu-portable.zip](https://github.com/0xShug0/audio.cpp/releases/download/v0.9.9/audio-v0.9.9-bin-windows-x64-cpu-portable.zip) |
| macOS (Apple silicon) | Metal build | [audio-v0.9.9-bin-macos-arm64-metal.tar.gz](https://github.com/0xShug0/audio.cpp/releases/download/v0.9.9/audio-v0.9.9-bin-macos-arm64-metal.tar.gz) |
| macOS (Intel) | CPU build | [audio-v0.9.9-bin-macos-x64-cpu.tar.gz](https://github.com/0xShug0/audio.cpp/releases/download/v0.9.9/audio-v0.9.9-bin-macos-x64-cpu.tar.gz) |
| Linux x64 (Ubuntu) | CPU portable build; Vulkan builds are on the same release page | [audio-v0.9.9-bin-ubuntu-x64-cpu-portable.tar.gz](https://github.com/0xShug0/audio.cpp/releases/download/v0.9.9/audio-v0.9.9-bin-ubuntu-x64-cpu-portable.tar.gz) |

Those direct links are pinned to v0.9.9. When upstream publishes a newer release, use the **latest release** link above and pick the equivalent archive (`windows-x64`, `macos-arm64` or `macos-x64`, `ubuntu-x64`) from its Assets list; the plugin's setup card shows the same examples with a version placeholder. Pick a **bin** archive: the plugin needs the CLI executable, while **lib** archives are C API libraries for developers. For NVIDIA CUDA on Windows, download both the `bin` archive and the matching `cudart` archive from the same release and extract them into the same folder (for example `audio-v<version>-bin-windows-x64-cuda12.4.zip` with `audio-v<version>-cudart-windows-x64-cuda12.4.zip`; CUDA 13.3 follows the same pairing). On macOS, upstream also provides a Homebrew tap:

```sh
brew tap 0xShug0/audio-cpp
brew trust 0xShug0/audio-cpp
brew install audio-cpp
```

**Unpack the whole archive.** The release contains `audiocpp_cli.exe` on Windows (or `audiocpp_cli` on macOS and Linux), the `model_specs` catalog, and the `tools` folder with `model_manager_v2.py`. The plugin expects `model_specs` beside the program and uses the native `audiocpp_model_manager` program for optional in-app downloads when the release ships it beside the CLI (or in `tools/`), falling back to `tools/model_manager_v2.py` otherwise, so keep those folders in place. Note that the v0.9.9 Windows and Linux archives checked at the time of writing do not include the native program yet, so those installs use the Python manager. Voice CLI was tested with audio.cpp 0.9.7; v0.9.9 is the current upstream release at the time of writing.

**Homebrew installs are resolved inside the keg.** `brew install audio-cpp` does not keep `model_specs` and `tools` beside the `audiocpp_cli` command in `<prefix>/bin`: the real programs live in the keg's `libexec/bin`, the catalog and manager in that same `libexec` folder, and `<prefix>/bin/audiocpp_cli` is a small wrapper that launches them. The plugin follows the wrapper, the `<prefix>/opt/audio-cpp` link, and the installed kegs under `<prefix>/Cellar/audio-cpp/`, so keep the program path pointing at `<prefix>/bin/audiocpp_cli` — that path survives `brew upgrade`, while a path copied from inside the Cellar names one versioned keg. With no models folder configured, a Homebrew install uses `<prefix>/var/audio-cpp/models`, the folder the formula points its own tools at, so downloaded models also survive upgrades. Portable archives are unaffected: their own folder is always checked first.

## Features

- **Dictate by click or by holding a shortcut.** Click the microphone, speak, click Stop — or switch the dictation shortcut to hold-to-talk under **Advanced**: hold it while you speak and release its main key to transcribe (a missed release falls back to the stop button and the maximum length). The transcript lands at the cursor position when you started recording.
- **Replace a selection by dictating.** When text is selected in the draft, the transcript replaces the selection in one undoable edit, so you can dictate over a passage to correct it. The one-step undo still applies.
- **Quick voice options and recent transcriptions.** The gear button beside the microphone opens a small popup that puts the **Speech model**, **Reading voice**, and built-in **Voice** choices right in the composer: a change is saved immediately and applies to the next dictation or reading — no restart, and nothing to download or remove there (that stays in the full settings page, linked at the bottom of the popup, which also keeps every other setting). Below the choices, your last 20 finished transcriptions (this browser only, newest first) can be copied back in a click; clearing needs confirmation. See **Privacy and security** below.
- **Settings save themselves.** The settings page has no Save button: choices apply the moment you pick them, and typed paths save after a short pause or when you leave the field, so nothing is ever left unsaved by accident — the page bottom shows saving/saved state, and a failed save restores the previous value with the error shown.
- **Recording length you choose.** Dictations run two minutes by default. Under **Advanced** in settings you can allow five or ten minutes instead: the composer shows the elapsed and remaining time, warns as the limit approaches, and stops cleanly at the limit — what was recorded is still transcribed.
- **Optional stop on silence.** Under **Advanced**, **Stop recording on silence** transcribes and inserts each stretch of speech as you pause, then ends the dictation by itself after a second stretch of 1, 2, 3, or 5 seconds without speech — so a long dictation with natural pauses flows into the draft on its own. It is off by default, applies to the microphone button and toggle dictation (push-to-talk still stops when you release the key), and pauses inside a sentence shorter than the chosen stretch never cut in. With the option on and a small speech-detection model installed — the settings page offers the download, about 80 KB for the lightest one — leading and trailing silence is also trimmed before each segment's transcription, which makes dictations start a little sooner; if detection ever fails, the segment is transcribed exactly as spoken.
- **Review before sending.** The transcript is plain editable text in the draft. If the draft changed while you were speaking, the plugin offers **Insert** or discard instead of overwriting your text.
- **Keyboard shortcuts, editable in DSH.** Start or stop dictation from the keyboard and undo the last transcript with another shortcut. Both commands appear in DSH's keyboard shortcuts dialog and can be rebound or cleared there. The plugin settings include an **Open keyboard shortcuts** link that opens this dialog directly.
- **One-step undo for the last transcript.** After insertion, an undo icon appears beside the microphone. It undoes that dictation in the draft's own history and puts the caret back in the editor. The offer disappears as soon as you make a newer draft edit, so later text is never undone by mistake.
- **Local recognition through audio.cpp.** Uses the `audiocpp_cli` executable you already have and the speech-recognition models installed in your models folder. No cloud transcription provider is involved.
- **Read aloud, locally.** The speaker button beside the microphone reads the current draft with an installed audio.cpp text-to-speech voice, and every finalized assistant message gains a **Listen** action in its action row that reads that message. Synthesis runs through the same local `audiocpp_cli` (`--task tts`): the text never leaves this machine, there is no cloud text-to-speech service and nothing is billed per character. Reading voices are selected apart from the speech model (**Reading voice** in settings, with an optional built-in **Voice** and **Reading language**), downloaded from the same catalog and manager, and removed the same way. Each reading starts the voice model again, so expect a few seconds before the sound begins. Without a reading voice installed, Listen explains the prerequisite and offers the settings, exactly like dictation without a speech model.
- **Optional automatic read-back.** Under **Advanced**, **Read the transcript aloud after inserting it** (off by default) reads back just the text that was inserted as soon as dictation finishes — after a direct insertion and after clicking **Insert** on a kept transcript, with no extra click and never the whole draft. The reading starts only once the text is safely in the draft, needs an installed reading voice, and stays silent without one or when the voice is busy; a failed reading never changes dictation. Starting a new dictation, or listening elsewhere, stops it.
- **Optional automatic reply reading.** Under **Advanced**, **Read assistant replies aloud automatically** (off by default) reads each assistant reply aloud as soon as it finishes while the page is open — no click, and only the final reply text, never the thinking or tool calls above it. Replies already in the conversation are never read, and neither are older replies you scroll back to: reloading the page or scrolling history never starts a reading. It needs an installed reading voice, never speaks while you are dictating or while another reading is playing, and a new dictation stops it. Without a voice, or when a reply is too long to read, nothing is read and the conversation continues as usual.
- **Optional persistent server mode.** Under **Advanced**, **Persistent server** keeps `audiocpp_server` warm with the selected model between dictations instead of launching `audiocpp_cli` each time (measured about 240 ms vs about 1450 ms per dictation on a 7.4-second clip, audio.cpp 0.9.7, identical text). It is off by default, and any server failure falls back to the one-shot CLI with a 60-second cooldown before retrying. While it is on, **Unload the speech model when idle** can instead free the model's memory after 1, 5, or 30 minutes without dictation (never by default); the next dictation then reloads the model and takes a little longer to start.
- **Model discovery and selection.** Lists installed GGUF speech-recognition models from audio.cpp's own `model_specs`, grouped by family — single-file packages and multi-file packages whose spec declares how their files combine — with an automatic choice that prefers small fast multilingual models.
- **Optional in-app model downloads.** When audio.cpp's native model manager is present beside the program, the settings page can start a model download and show its progress — no Python needed. Installations without the native manager keep working through Python 3 and `tools/model_manager_v2.py`. Downloads use audio.cpp's catalog and package manager, not a copy maintained here.
- **Model sizes, disk-space check, and removal.** Installed models show the space they occupy, measured from their package files on disk, and can be removed from the settings page after confirmation. When the catalog announces a downloadable package's size, the download list shows it beside the model and the free space where models are stored; a download that would not fit is refused before it starts, with both amounts explained.
- **Setup help inside the plugin.** The plugin's description gives a short version of this guide, and its settings card has a **Before you dictate: install audio.cpp** section with direct links for Windows, macOS, and Linux.
- **Guided installation sessions for missing prerequisites.** When Python 3 is missing for downloads, or the audio.cpp program is not configured or not found, the settings page offers **Install Python with a guided session** / **Install audio.cpp with a guided session**. The button opens a new DSH session with step-by-step installation instructions — official sources only (python.org, your OS package manager, the audio.cpp GitHub releases), adapted to your operating system — sitting in the message box unsent: review it, then send to start. Nothing runs until you send, and the session asks your confirmation before any install action; the plugin itself never runs an installer. When the install checks out, the agent also offers to save the installed path into the plugin settings for you (asking you first, and changing only that one path, in plain words — no config files or keys shown to you) — or it simply hands you the path to paste. Run that session with full access: a restricted session cannot install software outside the workspace and would get stuck, so the instructions tell the agent to check its access level first and stop if it is restricted. If your DSH cannot open a session from the settings page, the same instructions are copied for pasting into a new chat instead, and the direct download links stay where they are.
- **One-click diagnostic for bug reports.** At the end of the settings page, **Copy diagnostic** copies a plain-text block built from the status already shown on the page: plugin version, the audio.cpp program path and detected version, available and active backends, whether the model catalog was found, how many models are installed and offered for download, the model in use, the resolved models folder, the model-manager and Python probe results (including the expected manager path when the file itself is missing), and the current setup problem in one line. The exact text is shown in a preview below the button; on a broken install it names precisely which prerequisite is missing.
- **Pick paths instead of copying them.** Both fields have a **Paste path** icon. **Choose program…** opens the operating system's native file dialog on a local desktop; selecting the audio.cpp executable (`audiocpp_cli.exe` on Windows, `audiocpp_cli` on macOS and Linux) fills in its path. On remote or headless hosts where the system dialog cannot open, it falls back to an in-app file chooser. **Browse folder…** on the models field opens DSH's adaptive directory picker (the native folder dialog on a local desktop, or the in-app browser on remote hosts).
- **Automatic program detection.** While the program field is empty, the Host looks for `audiocpp_cli` in its own `PATH` first, then in the usual install folders (`/opt/homebrew/bin`, `/usr/local/bin`, `/home/linuxbrew/.linuxbrew/bin`, and `~/.local/bin` on macOS and Linux). The first candidate that answers `--version` as audio.cpp fills the field — editable as usual, saved automatically like every other setting. **Detect automatically** repeats the search on demand. Windows releases are portable archives that can be unpacked anywhere, so on Windows the search uses `PATH` only. Detection reflects the running Host's environment: on Windows the Host service's `PATH` can differ from your terminal's. On a Homebrew install the detected `<prefix>/bin/audiocpp_cli` is kept as the saved path; the plugin resolves the catalog, the model manager, and the default models folder inside the keg from there.
- **Every DSH interface language.** English, French, German, Spanish, Portuguese, Russian, Japanese, and Simplified Chinese, following the active DSH language. The installation notice, plugin description, settings, error messages, and shortcut labels are localized.

## Requirements

- DeepSeek Harness with the Web GUI. Developed and tested against DSH `0.3.0-rc.4`.
- An installed audio.cpp release with `audiocpp_cli` (tested with audio.cpp `0.9.7`; see [Install audio.cpp first](#install-audiocpp-first)), its `model_specs` folder, and its `tools` folder for downloads.
- Typecheck, tests, and build run on Windows, macOS, and Linux in CI for every release; the manual on-machine smoke checklist (native dialogs, dictation, downloads) is documented in [docs/platform-validation.md](docs/platform-validation.md); macOS was smoke-tested on a real Mac in December 2026, Linux remains CI-only for now.
- At least one installed audio.cpp speech-recognition model in GGUF format. Safetensors packages, non-speech-recognition families, and multi-GGUF packages whose spec does not declare how the runtime combines their files are not listed as compatible.
- For read-aloud only: an installed text-to-speech (TTS) model in GGUF format from a mono-task `tts` family that reads from the text alone (such as Kokoro, Supertonic, Piper, or KittenTTS). Voice-cloning families are not offered as reading voices. Dictation works without one.
- For in-app downloads only: an audio.cpp release that ships the native `audiocpp_model_manager` program needs nothing else. Releases without it (including the v0.9.9 Windows and Linux archives) need Python 3 and `tools/model_manager_v2.py`, both included in audio.cpp's full releases.

The plugin is meant for a DSH Host running on the same computer as the browser. Its Host routes accept loopback requests only. Browsers also require a secure context for microphone access: `http://localhost`, `http://127.0.0.1`, DSH Desktop, or HTTPS.

## Install

From npm (recommended):

```sh
dsh plugin --profile web add dsh-plugin-voice-cli
```

Pinned to a version:

```sh
dsh plugin --profile web add dsh-plugin-voice-cli@0.3.1
```

From a local checkout (build first if you changed sources):

```sh
pnpm install
pnpm run build
dsh plugin --profile web add link:/absolute/path/to/dsh-plugin-voice-cli
```

From GitHub, pinned to a release tag:

```sh
dsh plugin --profile web add github:EiffelBS/dsh-plugin-voice-cli#v0.3.1
```

Use the profile you actually run (`--profile web` for a standalone web server; choose your Desktop profile when installing into DSH Desktop). Restart the DSH instance after adding the bundle, then confirm **Voice CLI** appears under **Plugins**.

To remove it:

```sh
dsh plugin --profile web remove dsh-plugin-voice-cli
```

## Setup

1. Install audio.cpp from the [latest release](#install-audiocpp-first) and unpack the complete archive.
2. Open **Plugins** in the sidebar and select **Voice CLI**.
3. Under **Voice dictation**, set **audio.cpp program** to the full path of `audiocpp_cli` (for example `C:\tools\audio.cpp\audiocpp_cli.exe`). If audio.cpp is already in the Host's `PATH` (or a usual install folder on macOS/Linux), the field is filled for you and saved automatically — just check it. Otherwise click **Detect automatically** to search again, click **Choose program…** and select the executable file in the extracted audio.cpp folder in the system dialog, or click the **Paste path** icon to paste a copied path.
4. Set **Models folder** to the folder containing your installed models. Use its **Browse folder…** button or **Paste path** icon instead of typing if you prefer. If you leave it empty, the plugin uses the `models` folder beside the executable. A shared model store elsewhere is fine — point the field at its `models` folder.
5. Keep **Speech model** on **Automatic**, or pick an installed model. **Automatic** prefers Parakeet-TDT, Qwen3-ASR, CrisperWhisper and other small multilingual models when they are installed.
6. Keep **Compute backend** on **Automatic** to use the fastest device the CLI reports (for example CUDA), or pick a specific backend.
7. Choose a **Language** if the selected model accepts a language hint; otherwise the model detects it automatically.
8. The page saves every change for you as you make it — choices right away, typed paths after a short pause or when you leave the field — and the line at the bottom of the form shows **Saving…** then **Settings saved.** The status line at the top changes to **Ready to dictate from the chat composer** once the setup is complete, and the CLI version is shown beside the path field.
9. Optional, for read-aloud: keep **Reading voice** on **Automatic** or pick an installed reading voice, choose a built-in **Voice** when the model declares several, and a **Reading language** if you want an explicit one. Download a reading voice from **Get a reading voice** at the bottom of the page when none is installed. Dictation works without one.

If you prefer editing the profile configuration directly, the same settings are stored in the plugin's entry under the `voice-cli` row. Changes made through the page are saved in the active profile with DSH's configuration editor.

## Usage

1. Click the microphone button in the composer toolbar, between the model picker and Send.
2. Allow microphone access the first time your browser or desktop app asks.
3. Speak, then click the stop button (or press **Escape** to cancel and discard the recording). The counter shows the time already recorded and the time remaining; recording stops automatically at the maximum length (two minutes unless you raised it under **Advanced** in settings) and transcribes what was recorded. If you turned on **Stop recording on silence** under **Advanced**, each stretch of speech is transcribed and inserted as you pause, and the recording stops by itself after a second stretch without speech — pauses inside a sentence shorter than that stretch are safe, and the maximum length still applies either way.
4. While the local model runs, the toolbar shows **Transcribing…**. The transcript is inserted into the draft and focus returns to the editor when recognition finishes.
5. To revert that dictation, click the undo icon beside the microphone (or press the undo shortcut below). The icon is available only while the dictation is still the latest draft edit.
6. Review and edit the text, then send the message normally.

To listen instead of reading:

1. Click the speaker button beside the microphone. The current draft is synthesized locally with the selected reading voice and read aloud; click the stop button (or press **Escape**) to stop. Starting a dictation or changing session also stops the reading.
2. On any finalized assistant message, the **Listen** action in its row (beside Copy and Branch) reads that message the same way; click it again to stop.
3. The composer shows **Preparing the reading voice…** while the local model loads — expect a few seconds — then **Reading aloud…**. An empty draft, a missing program setup, or a missing reading voice explains what to do in place, with an **Open settings** action where that is the fix. One reading carries at most about 12,000 characters (roughly ten minutes of speech); longer texts ask you to shorten them first.
4. If you turned on **Read the transcript aloud after inserting it** under **Advanced** and a reading voice is installed, each finished dictation is read back automatically right after its text is inserted — only the inserted text, never the whole draft — with the same preparing/playing toolbar and stop button as a manual reading. Without a reading voice the dictation simply finishes silently, exactly as usual.
5. If you turned on **Read assistant replies aloud automatically** under **Advanced**, each assistant reply is read aloud on its own as soon as it finishes — no click needed, and no other reply is ever picked up on the way: reloading the page reads nothing, and scrolling back through older replies starts nothing. While you are dictating or another reading is playing, the reading waits, and starting a new dictation stops an automatic reading in progress. The Listen button on that reply shows the stop symbol while it reads, like any manual reading; clicking it stops the reading.

To change the speech-recognition model or the reading voice without leaving the conversation, click the gear button at the end of the microphone cluster. The popup shows the same choices as the settings page (**Automatic** or any installed model, grouped by family — **Automatic** shows which model is currently in use); picking one saves it at once and refreshes the popup, so the next dictation or reading uses it. The choices are unavailable while a dictation or a reading is running, and if saving fails the popup says so and keeps your previous choice. Your transcription history sits below the choices in the same popup, and **Open full settings** at the bottom opens the plugin page for downloads, removal, and every other setting.

Toolbar behavior:

- **Cancel (×)** discards the current recording, cancels transcription, or dismisses an error.
- If the draft changed during transcription, the transcript is kept aside. Choose **Insert** to place it at the current cursor, or discard it.
- **Undo** appears beside the microphone after a successful insertion. It performs one undo of the dictation in the draft editor, restoring any text the transcript replaced. Typing or making another draft change withdraws the undo icon and shortcut.
- When setup is incomplete, the toolbar explains what is missing and offers **Open settings**, which jumps to the plugin page. Without that navigation control, it shows where to find the plugin in **Plugins**.
- Errors are shown in the composer toolbar in user-facing language; technical details stay in the Host log.

The composer button uses DSH's single `conversation.input.activity` seat, the same seat as DSH's experimental built-in voice input. Do not enable both voice plugins at the same time.

### Keyboard shortcuts

Voice CLI registers two editable commands in DSH's shortcut catalog:

| Action | Windows | macOS |
|---|---|---|
| Start or stop dictation | `Ctrl+Shift+Space` | `⌘⇧Space` |
| Undo last transcription | `Ctrl+Alt+Z` | `⌘⌥Z` |

On Linux Desktop the defaults are `Ctrl+Shift+D` for dictation and `Ctrl+Alt+U` for undo, because DSH reserves Space and the primary-modifier `Z` chord there. Linux Web has no default binding for these commands.

By default the dictation shortcut toggles: one press starts recording, the next stops it. Under **Advanced** in the plugin settings, **How the dictation shortcut works** can switch it to push-to-talk instead: hold the shortcut while you speak and release its main key to transcribe (modifiers may come up first; only the main key ends the recording). A second press while holding does nothing. If a release is missed — for example when the window lost focus — the recording keeps running until you click the stop button or reach the maximum recording length, which applies in both modes. The microphone button and undo behave the same either way.

To change them, open **Plugins → Voice CLI** and select **Open keyboard shortcuts** below **Voice dictation**. The same dialog opens from DSH's **Settings → General** keyboard shortcuts row, or with `Ctrl+/` (`⌘/` on macOS) when no settings or other modal dialog is open. Search for **Voice CLI**, select a command row, and record a new combination; the same dialog can clear a binding or restore its default. The commands work while the DSH window is focused and a Voice CLI composer is visible; they are not operating-system-wide global hotkeys and are ignored while a modal or terminal owns input.

## Privacy and security

- Audio is recorded in the browser and uploaded by same-origin `fetch` to the local DSH Host. It is written to a private temporary file only for the duration of the CLI call and removed afterwards. With **Stop recording on silence** on and a speech-detection model installed, the same file first goes through a short local detection pass (`audiocpp_cli --task vad`) that only locates speech; the detection temp files are removed the same way, and nothing leaves the machine.
- Read-aloud sends the draft or message text by same-origin `fetch` to the same local Host, which passes it to the local `audiocpp_cli --task tts` as a single argument (no shell) and returns the generated WAV; the browser plays it from a local object URL. The text is never sent to a cloud speech service, and the only network use remains the explicit model downloads you start in settings. Texts are capped at 12,000 characters per reading.
- The Host launches `audiocpp_cli` directly with argument arrays — there is no shell. The CLI path must point to an existing file before the plugin will run it.
- When **Persistent server** is on, the Host instead launches `audiocpp_server` beside the program (verified by its `--version` probe first), bound to `127.0.0.1` on a freshly picked free port, and sends each recording there as a local multipart request. Readiness is triple-checked (child alive, `/health`, and `/v1/models` reporting the exact model started) because a second server on an occupied port can linger without serving. The server is started with at most one resident model and the configured idle-unload delay (`--idle-unload-ms`, `0` = never by default): after that long without dictation it drops the model from memory, and the next dictation reloads it lazily in the same server process. Saving any setting, starting a download, removing a model, or unloading the plugin stops the warm server; any failure falls back to the one-shot CLI.
- Automatic detection only runs `--version`, without a shell, on executable files that already exist in the searched folders, and only a candidate that reports an audio.cpp version is ever offered. The settings page saves each change automatically — typed paths after a short pause or when you leave the field, so a half-typed path is never stored — and says so at the bottom of the form; if a save fails, the previous value is restored and the error is shown instead of silently keeping the new one.
- **Copy diagnostic** builds its text locally in the browser from the status the page already fetched — no new probe and no network request. It contains only plugin state and prerequisite paths, versions, and counts: never a transcription or audio. The full text is previewed on the page before you share it (and stays there for manual copying when the browser refuses clipboard access); paths are included by design, so check the preview before pasting it into a report. Nothing is sent anywhere until you paste it yourself.
- The last 20 finished transcriptions are kept in this browser's `localStorage` for the history section of the quick options popup (text and timestamp only, never uploaded anywhere). They survive page reloads on this origin, are shared by every DSH session served from the same origin, and stay until you clear them from that popup or the browser clears site data. Consecutive identical transcriptions only refresh their date.
- The plugin's HTTP routes are restricted to loopback sockets with a loopback Host header, and browser same-origin signals are required. The settings routes are not exposed to remote browsers or LAN clients.
- Transcribe requests are limited to 20 MiB of canonical 16 kHz mono PCM16 WAV (ten minutes at that format is about 18.3 MiB, so the bound covers the longest recording option with headroom) and to the configured maximum recording length: 2, 5, or 10 minutes. Only one dictation runs at a time; a disconnect or **Cancel** terminates the child process.
- Model downloads run only after an explicit click, only for package IDs in the current audio.cpp catalog, and never overwrite an installed model. The plugin does not bundle the audio.cpp binary or model weights.
- Removing an installed model deletes only the files the catalog declares for that exact package, re-resolved and confined inside the models folder on the Host. The page sends only the package ID, never a path.
- The transcript stays in your DSH draft. Sending it to an LLM happens only when you press Send and is governed by your DSH model settings.

## Configuration reference

**Choose program…** first asks the local Host to open the operating system's native file dialog (Windows `OpenFileDialog`, macOS `choose file`, Linux `zenity` or `kdialog`), starting in the configured program's folder or the user's home folder. It is unavailable on SSH/headless sessions; in that case, or if the native helper cannot start, the plugin opens its in-app fallback chooser, which lists subfolders and executable files with drive selection and an editable folder path. **Paste path** reads the clipboard from a click and falls back to a localized keyboard-paste hint if the browser denies clipboard access. **Detect automatically** asks the Host to search its `PATH` and the usual install folders again and fills the field with the first program that passes the `--version` check; if none passes, the field is left unchanged. Path selections save automatically, like everything else on the page.

| Field | Default | Meaning |
|---|---|---|
| `cliPath` | empty | Full path to `audiocpp_cli` (`audiocpp_cli.exe` on Windows). While empty, the settings page offers the first verified program found in the Host's `PATH` or usual install folders and saves it automatically. |
| `modelsRoot` | empty | Folder holding installed audio.cpp packages. Empty uses the `models` folder beside the CLI. |
| `model` | empty | Installed package ID to use. Empty selects a recommended installed model automatically. |
| `backend` | `auto` | Compute backend (`cuda`, `cpu`, `vulkan`, …) or `auto` for the fastest reported device. |
| `language` | `auto` | Language hint passed as `--language` only to models whose spec declares a `language` request option. |
| `pythonPath` | empty | Python 3 executable for in-app downloads, used only when no native model manager is found. Empty probes `python3` and `python` (and `py` on Windows). |
| `modelManagerPath` | empty | Path to the model manager: either the native `audiocpp_model_manager` program or `model_manager_v2.py`. Empty prefers the native program beside the CLI (then in `tools/`), and falls back to `tools/model_manager_v2.py`. |
| `maxDurationSeconds` | `120` | Maximum recording length in seconds: `120` (2 minutes), `300` (5 minutes), or `600` (10 minutes). Recording stops cleanly at this length and transcribes what was recorded; values outside the set fall back to `120`. |
| `persistentServer` | `off` | `on` keeps `audiocpp_server` (beside the CLI or in the install layout) warm with the selected model/backend between dictations, bound to loopback on a free port, and verifies it reports the exact model before use. Any failure falls back to one-shot `audiocpp_cli`. The warm server stops when settings are saved, a download starts, a model is removed, or the plugin unloads. |
| `idleUnloadMs` | `600000` | Idle-unload delay in milliseconds for the persistent server: `0` (never unload), `60000` (1 minute), `300000` (5 minutes), `600000` (10 minutes, the default), or `1800000` (30 minutes). Passed to `audiocpp_server` as `--idle-unload-ms` (with `--max-loaded-models 1`); after that long without dictation the server drops the resident model and the next dictation reloads it. Only applies while `persistentServer` is `on`; values outside the set fall back to `600000`. |
| `dictationMode` | `toggle` | `push-to-talk` makes the dictation shortcut hold-to-talk: holding it records and releasing its main key stops and transcribes (a missed release falls back to the stop button and the maximum recording length). `toggle` (the default) keeps press-to-start, press-to-stop; values outside the set fall back to `toggle`. |
| `silenceStopSeconds` | `0` | Automatic stop on silence in seconds: `0` (off, the default), `1`, `2`, `3`, or `5`. When set, a toggle-mode recording (microphone button or toggle shortcut) transcribes and inserts each stretch of speech as the user pauses and stops after a second consecutive stretch without speech; push-to-talk runs are unaffected. With an audio.cpp speech-detection model installed (PulseVAD, FireRed VAD, or GigaAM VAD from the catalog), leading/trailing silence is also trimmed before transcription of each segment; any detection failure transcribes the segment untrimmed. Values outside the set fall back to `0`. |
| `ttsModel` | empty | Installed reading-voice (TTS) package ID, kept apart from the speech-recognition `model`. Empty selects a recommended installed reading voice automatically (Kokoro first, then Supertonic, Piper, KittenTTS). |
| `ttsVoice` | empty | Built-in voice of the selected reading model (for example a Kokoro voice pack), passed as `--voice-id` only when the selected model's spec declares it. Empty uses the model's own default voice. |
| `ttsLanguage` | `auto` | Reading language code, or `auto` (the default) to let the selected voice/model decide. A code the selected model does not declare is ignored. |
| `autoReadAfterInsert` | `off` | `on` reads back only the just-inserted transcript after a successful insertion (direct dictation, or clicking **Insert** on a kept transcript), in the background, when a reading voice is installed. Off by default; a missing voice or a failed reading never changes dictation. Values outside the set fall back to `off`. |
| `autoReadAssistantReplies` | `off` | `on` reads a finalized assistant reply aloud automatically when its turn finishes while the conversation page is open (final reply text only), when a reading voice is installed. History already on screen, replies reached only by scrolling, and reloads are never read; dictation in progress or another reading makes the automatic reading wait, and a new dictation stops it. Off by default; values outside the set fall back to `off`. |

Settings are volatile: saving them applies immediately without restarting the Host plugin.

## Models and downloads

A package is offered when its family is an ASR family, it declares the GGUF format, and every file it declares is one the model manager can install under its target directory (after the package's `strip_prefix`). Packages carrying several files — including several GGUF files, for mono-task ASR families whose spec `sources` declare every file and tensor the runtime needs — are offered the same way. A multi-GGUF package whose spec does not declare how its files combine, or that needs files outside its own manifest, is left out rather than listed half-supported.

The plugin reads `model_specs/*.json` from the audio.cpp release beside the CLI, or from a `model_specs` folder next to the models folder.

On a Homebrew install there is no `model_specs` beside the command in `<prefix>/bin`; the plugin resolves the keg's `libexec/model_specs` through the exec wrapper, the `<prefix>/opt/audio-cpp` link, or the installed kegs, in that order, and uses the same chain to find `audiocpp_model_manager` and `tools/model_manager_v2.py`. If none of those locations holds a catalog, the settings page reports the catalog as missing and the downloads section explains which prerequisite is absent.

A package counts as installed only when every file it declares is present at its expected path inside the models folder, so the list always reflects the folder on disk — a package missing one companion file is offered for download again instead of failing when dictation starts. Examples: `Qwen3-ASR-0.6B-GGUF/qwen3-asr-0.6b-q8_0.gguf`, and the multi-file `VibeVoice-ASR-BitNet/` folder with its two GGUFs and tokenizer files.

Speech-detection (VAD) families from the same catalog — PulseVAD, FireRed VAD, and GigaAM VAD in current releases — follow the same package rules but are tracked apart from speech-recognition models: they are never offered in the **Speech model** picker. When **Stop recording on silence** is on, the lightest installed one (PulseVAD's 2.1K student first) trims silence around your words before transcription, and the **Advanced** settings offer its download when none is installed yet. The measurement behind this design — real `audiocpp_cli --task vad` runs, output shape, and latency — is recorded in [docs/vad-spike.md](docs/vad-spike.md).

Reading voices follow the same package rules with one extra discipline: only mono-task `tts` families whose packages are single GGUF files and whose spec never requires a reference voice are offered, because a reading voice must work from the text alone. In current catalogs that admits Kokoro (with its built-in voice packs), Supertonic (preset voices M1–M5/F1–F5), Piper (the voice is baked into each model's weights), and KittenTTS; voice-cloning families such as F5-TTS or Chatterbox, and multi-GGUF reading packages, stay unlisted. Built-in voices are read from each spec's declared `voice_id` choices and offered under **Voice**; the model's own default applies when none is chosen. Reading voices are listed under **Installed reading voices**, downloadable under **Get a reading voice**, and removable like speech models — kept apart from the speech-recognition lists in both directions.

In-app downloads call audio.cpp's own manager:

```sh
# Releases shipping the native manager: no Python required
audiocpp_model_manager install --models-root <modelsRoot> --repository-root <release> <packageId>

# Releases without it: Python manager
python tools/model_manager_v2.py --specs-dir <release>/model_specs install --models-root <modelsRoot> --progress <packageId>
```

The progress bar reads both managers' progress lines (`AUDIOCPP_PROGRESS downloaded=… total=…` from the Python manager, plain `downloaded=… total=…` on stderr from the native one). When an install finishes, the new model appears under installed models; saving the settings page with it selected makes it the active model. Model weights keep their own licenses, which are separate from this plugin's MIT license. Some models are large; the plugin shows the download progress and lets you cancel before it finishes — cancelling stops the manager process in both cases. Partially downloaded staging files can be cleaned with the same manager.

Sizes and free space are shown where they are known, never guessed. Each installed model's footprint is measured with `stat` from the package files the catalog declares for it. A downloadable package's size appears only when its spec announces one; current audio.cpp catalogs do not announce sizes, so downloads there show no size, while the free space of the volume holding the models folder is measured on the Host before a download starts. If an announced size exceeds that free space, the download is refused before the manager runs and the settings page explains how much the model needs and how much is free; removing another installed model is the quickest way to make room.

Installed models can be removed from **Installed speech models** on the settings page: the model's files are deleted after confirmation, and the model leaves the installed list. Only the removed package's own files inside the models folder are touched — when two precisions share one folder, the other precision's files stay — and a folder is dropped only once it is empty. A model explicitly chosen under **Speech model** cannot be removed: switch the selection back to **Automatic** and save first, exactly as the page explains on the model's row.

If in-app downloads are unavailable, the settings page explains which prerequisite is missing:
- **Python 3 not found (and no native manager):** install Python 3 — from [python.org](https://www.python.org/downloads/) (on Windows, tick **Add python.exe to PATH** in the installer, or run `winget install Python.Python.3.13`; on macOS, `brew install python` works too; on Linux, use your distribution's Python package, e.g. `sudo apt install python3`) — or use an audio.cpp build that ships `audiocpp_model_manager`. The downloads notice in settings also offers a guided session that walks an agent through these same routes with you. The plugin never installs Python for you; it probes `python3`, `python` (and `py` on Windows) and honors the **Python program** path under **Advanced**.
- **Model manager missing:** use a full audio.cpp release that includes the native manager or `tools/model_manager_v2.py`, or set its path under **Advanced**.
- **Model catalog missing:** check that `model_specs` is present beside the CLI or above the models folder.

## Limitations

- Local Host only; remote browser access is refused by design.
- Completed recordings only. There is no streaming captions, wake word, OS-wide global hotkey, auto-send, or browser-only fallback.
- Undo of the last transcript is a single draft-history step. It is offered only until a newer draft edit or Session change; otherwise use DSH's normal editor undo.
- Multi-GGUF packages are listed only for mono-task ASR families whose spec declares how the runtime combines the files. One current example needs an extra step after download: VibeVoice-ASR-BitNet's upstream GGUFs carry tensor type ids from the VibeASR.cpp fork, so audio.cpp asks for one in-place pass of its `tools/community_models/convert_vibeasr_gguf.py --in-place` (on each GGUF) before the CLI can load them. The download itself installs all four files; until that conversion runs, dictation with this model fails with the CLI's conversion hint.
- Recording stops at the configured maximum length (two minutes by default, up to ten). Very long recordings take proportionally longer to transcribe, and some speech models work less accurately on them or fail; when that happens the error message names the limit instead of a generic failure.
- Read-aloud is one-shot synthesis: each request launches `audiocpp_cli --task tts`, so the first seconds are model loading (measured about 5.6 s cold on CPU for Kokoro Q8_0, including a short sentence). The persistent server mode stays dictation-only — it is pinned to the speech model, so readings do not compete with it for the warm server. One reading is capped at about 12,000 characters; the **Listen** action on an assistant message reads only the final reply text — never the thinking, tool calls, or inline code above it.
- Automatic reply reading is deliberately conservative: it triggers only for a reply whose turn finishes while the conversation is open, so a reply that finishes while you have scrolled away from the bottom, or while the page is reloading, may be missed rather than read late. A reply that finishes during a dictation is read once capture ends, unless another reading is playing.
- DSH updates can change client slot or service contracts. If the plugin does not load after a DSH upgrade, check the Plugins page for errors before enabling version exemptions.

## Troubleshooting

| Symptom | What to check |
|---|---|
| Microphone button opens the setup message | Fill the CLI path and models folder on the plugin page and select or download a model (settings save themselves). |
| `No audio.cpp program was found` | The path must point to an existing `audiocpp_cli` executable, not its folder. |
| `Detect automatically` finds nothing | Detection uses the running Host's `PATH`, which can differ from your terminal's (especially for the Windows Host service). Add the audio.cpp folder to the Host's `PATH` and restart DSH, or set the full path with **Choose program…** instead. |
| Support asks for a setup diagnostic | In settings, at the bottom of the page, click **Copy diagnostic** and paste the text into your report. Check the preview first: it includes local paths (program, models folder, model manager, Python) by design, and nothing else. |
| `The audio.cpp model catalog was not found` | Keep the `model_specs` folder from the audio.cpp release beside the CLI, or put a copy next to the models folder. |
| `The audio.cpp model catalog was not found` (Homebrew) | Point the program at `<prefix>/bin/audiocpp_cli` (for example `/opt/homebrew/bin/audiocpp_cli`) rather than at a file inside the Cellar, then check that `brew list audio-cpp` shows the install: the plugin resolves `libexec/model_specs` inside the current keg from that path. |
| No compatible speech model is listed | Install or download a compatible ASR GGUF model in the configured models folder. |
| Microphone access failed | Allow microphone permission for DSH in the browser or operating system. Use `localhost`, `127.0.0.1`, or HTTPS. |
| Transcription fails or times out | Try another backend (**Automatic** or **CPU**), check free memory, or inspect the DSH Host log. Very large models take longer to load, and transcription time grows with the recording length. |
| Download button is disabled | Check the prerequisite message under **Get a speech model**; the native model manager, or Python plus `model_manager_v2.py`, is needed. |
| Listen says a reading voice is needed | Download one under **Get a reading voice** in the plugin settings (or install a text-only TTS GGUF in the models folder), then listen again. |
| Reading fails or sounds wrong-language | Check **Reading voice**, **Voice**, and **Reading language** in settings: for some models the explicit language must match the selected voice, and switching the language back to Automatic lets the voice decide. |
| A dictation is not read back automatically | The automatic reading needs both prerequisites: **Read the transcript aloud after inserting it** under **Advanced** is on, and a reading voice is installed (**Reading voice** above). Without a voice, dictation finishes silently as usual. |
| An assistant reply was not read automatically | All of these must hold: **Read assistant replies aloud automatically** under **Advanced** is on, a reading voice is installed, and the reply's turn finished while this page was open (reloading or scrolling back to an older reply never starts a reading). A reply finishing during a dictation is read once the dictation ends. |
| Plugins page reports that Voice CLI could not sync | Reload the DSH page once to clear browser-side plugin state; the Host enablement is unchanged. If it repeats, check the DSH Host log and confirm the DSH version matches the plugin's supported engine range. |

## Development

```sh
pnpm install
pnpm run typecheck
pnpm test
pnpm run build
```

- `src/index.ts` is the Host entry: configuration, local routes, CLI probing, model catalog and downloads.
- `src/client/` is the browser half: the composer microphone activity, settings page, WAV capture/resampling, and locale dictionaries.
- `src/host/` holds Node-only modules. `lib/` is committed because installations from Git or a local link do not run a build step.
- Tests use Vitest. Host tests cover config parsing, catalog resolution, WAV validation, the service, and HTTP routes; client tests cover the composer state machine, undo availability, shortcut routing, and settings interactions in jsdom. They do not require audio.cpp or model weights.

CI runs the same typecheck, tests, and build on Windows, macOS, and Linux for every push and pull request, and a release tag only publishes when all three pass (`.github/workflows/ci.yml`, reused as the release gate). The runners have no desktop or microphone, so the native dialogs and a real dictation on macOS and Linux still need the manual smoke checklist in [docs/platform-validation.md](docs/platform-validation.md); until it is ticked on real machines, those paths are covered by the automated tests (including the dialog-command and Homebrew layout tests) plus the risks listed there.

Before reporting a change, verify it on a dedicated DSH instance with its own `DSH_HOME` and a free port — never on a running personal instance. A real end-to-end check uses a fake microphone WAV and audio.cpp with an installed model.

## License

MIT. See [LICENSE](LICENSE).

audio.cpp and the models are separate projects with their own licenses and release cadence. This plugin only invokes the executable and the model manager that you provide.
