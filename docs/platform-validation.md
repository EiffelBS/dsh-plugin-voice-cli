# Platform validation: CI matrix and manual smoke tests

Voice CLI is developed on Windows. Its host code also contains macOS and
Linux branches — native file dialogs, Homebrew program detection, and
POSIX executable handling in the test fixtures — which cannot be exercised
by a Windows workstation. A first manual smoke run on a real Mac was
completed on 2026-12-24 (see the status below); Linux is still unverified.
This page records what is automated, what still needs a human on a real
machine, and what remains unverified until then.

## Status

- **Automated CI: implemented.** Every push to `main`, every pull request,
  and every release tag runs typecheck, the full test suite, and the build
  on `windows-latest`, `ubuntu-latest`, and `macos-latest`
  (`.github/workflows/ci.yml`). The release workflow re-runs the same
  matrix through `workflow_call` and publishes to npm only when all three
  operating systems pass, so a tag cannot ship a POSIX-only regression
  that Windows would never notice.
- **Manual smoke on macOS: done at the overall level (2026-12-24).** The
  maintainer ran Voice CLI on a real Mac and reported that it works well.
  The individual checklist items below were not separately recorded for
  that run, so they stay unticked: dialog behaviour, the Homebrew layout,
  and per-install-method downloads should still be confirmed item by item
  when convenient. **Manual smoke on Linux: not done yet**, and the
  maintainer does not use Linux, so that remains CI-only until someone
  with a Linux desktop runs it.

The CI runners have no desktop, no display server for the native dialogs,
and no microphone. They prove that the code compiles, that the POSIX
branches of the test suite pass (including executable-bit fixtures), and
that the dialog *commands* are built correctly — the builders are unit
tested. They do not prove that a dialog actually opens or that dictation
works end to end on macOS or Linux.

## Homebrew layout (verified against the upstream formula)

The Homebrew formula for audio.cpp (checked against
<https://github.com/0xShug0/homebrew-audio-cpp/blob/main/Formula/audio-cpp.rb>,
audio.cpp v0.9.9) installs a keg, not a portable folder:

| What | Where (`<prefix>` is `/opt/homebrew` or `/usr/local`) |
|---|---|
| Real programs | `<prefix>/Cellar/audio-cpp/<version>/libexec/bin/audiocpp_cli` (and `audiocpp_model_manager`) |
| User command | `<prefix>/bin/audiocpp_cli` — a small exec **wrapper script**, not a symlink; `<prefix>/opt/audio-cpp` is a symlink to the current keg |
| Model catalog | `<prefix>/Cellar/audio-cpp/<version>/libexec/model_specs` |
| Python manager | `<prefix>/Cellar/audio-cpp/<version>/libexec/tools/model_manager_v2.py` |
| Default models folder (upstream tools) | `<prefix>/var/audio-cpp/models` |

Because the `bin` entry is a wrapper and the keg path changes at every
upgrade, the plugin resolves the installation instead of taking the
configured program's folder literally. It follows, in order: the realpath
of the program (symlinks), the exec-wrapper target when the configured
program is such a script, the stable `<prefix>/opt/audio-cpp` link, and
every installed keg under `<prefix>/Cellar/audio-cpp/`. The first
`model_specs`, native manager, or Python manager found along that chain
wins; a portable archive keeps behaving exactly as before because its own
folder is still first. With no models folder configured, a Homebrew
install defaults to `<prefix>/var/audio-cpp/models` so models survive
`brew upgrade`; portable installs keep `models` beside the program.

Practical consequence: keep the program path pointing at
`<prefix>/bin/audiocpp_cli` (what **Detect automatically** and the native
picker find). It survives upgrades. A path copied from inside the Cellar
works too, but points at one versioned keg.

## Manual smoke checklist — macOS

Record the machine, OS version, DSH version, audio.cpp version, and date
for every run (template at the bottom). Use a dedicated DSH instance on
its own `DSH_HOME` and a free port, never a running personal instance.

Prerequisites:

- [ ] macOS on Apple silicon (and, if available, one Intel run)
- [ ] DSH running locally with Voice CLI enabled
- [ ] audio.cpp installed **both** ways across two runs: Homebrew
      (`brew install audio-cpp`) and one release archive

Checks:

- [ ] **Detect automatically** fills the program field with
      `/opt/homebrew/bin/audiocpp_cli` (or `/usr/local/bin/audiocpp_cli`
      on Intel) and shows the audio.cpp version after saving.
- [ ] **Choose program…** opens the native macOS `choose file` dialog,
      starting in the configured folder; picking `audiocpp_cli` fills the
      field. Cancelling (Esc / Cancel) leaves the field unchanged and
      shows no in-app picker.
- [ ] **Browse folder…** on the models field opens the native folder
      dialog on a local desktop and fills the field.
- [ ] With no models folder configured on a Homebrew install, the status
      reads the models from `<prefix>/var/audio-cpp/models` (or reports
      no model yet, with the catalog found — not "catalog missing").
- [ ] A model appears in the list; **Automatic** selects it.
- [ ] **Get a speech model** downloads one package through the native
      `audiocpp_model_manager` with live progress and Cancel working;
      then repeat with the archive install and the Python manager.
- [ ] Dictation end to end: grant microphone permission when macOS asks,
      record the mic button, speak, stop — the transcript lands in the
      draft; undo removes it.
- [ ] The dictation shortcut works with its macOS default binding.
- [ ] In an SSH session (or with the Host headless), **Choose program…**
      falls back to the in-app picker instead of hanging or erroring.
- [ ] `brew upgrade audio-cpp`, restart DSH, and confirm the saved
      settings still reach the program, catalog, and models.

## Manual smoke checklist — Linux

Same recording rules as macOS.

Prerequisites:

- [ ] Ubuntu (GNOME) desktop, and a KDE desktop if available
- [ ] DSH running locally with Voice CLI enabled
- [ ] audio.cpp installed from a release archive (and Linuxbrew, if used)

Checks:

- [ ] **Detect automatically** finds `audiocpp_cli` on the Host `PATH`,
      in `/usr/local/bin`, or in `~/.local/bin`, and shows the version
      after saving.
- [ ] **Choose program…** opens the native dialog: `zenity` on GNOME,
      `kdialog` when `zenity` is absent (remove/rename it to force the
      fallback). Picking the program fills the field; cancelling leaves
      it unchanged.
- [ ] **Browse folder…** on the models field opens the native folder
      dialog and fills the field.
- [ ] A model appears in the list; **Automatic** selects it.
- [ ] **Get a speech model** downloads through the Python
      `tools/model_manager_v2.py` with progress and Cancel working (the
      current Linux archives ship no native manager).
- [ ] Dictation end to end: grant microphone permission, record, stop,
      transcript in the draft, undo works.
- [ ] The dictation shortcut works with its Linux default binding.
- [ ] In an SSH session or without `DISPLAY`/`WAYLAND_DISPLAY`, **Choose
      program…** falls back to the in-app picker.
- [ ] Re-run with `zenity` **and** `kdialog` both missing: the in-app
      picker must appear, with no hang.

## Record a smoke run

Copy this table into the pull request, tag notes, or issue that reports
the run. One row per machine and install method.

| Date | Tester | OS and version | Arch | DSH | audio.cpp | Install | Dialogs | Download | Dictation | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-24 | Maintainer | macOS (version not recorded) | not recorded | current (not recorded) | not recorded | not recorded | not recorded item by item | not recorded item by item | ok (overall report: "works well on Mac") | First real-Mac smoke run; see Status above |
| | | | | | | brew / archive | macOS native, Linux zenity/kdialog, fallback | native / Python / none | ok / failed | |

## Remaining risks (until the checklists are ticked)

- **Native dialogs are only command-tested, never seen.** The
  `osascript` `choose file` prompt and `default location`, and the
  `zenity`/`kdialog` exit-code conventions, are implemented from the
  tools' documented behaviour but have not been observed on a real
  desktop. Dialog language, focus, and Wayland behaviour may differ.
- **macOS microphone and Gatekeeper prompts** (TCC permission for the
  browser or DSH Desktop, quarantine on a downloaded `audiocpp_cli`) are
  outside CI and outside the plugin's control; first-run dictation is
  where they would surface.
- **The Homebrew keg layout was verified from the formula text, not from
  a live `brew install`.** If the formula changes its install prefix, or
  a bottle layout differs from the source build, the opt/Cellar
  resolution in `src/host/install-layout.ts` is the place to re-check.
- **The default Homebrew models folder** (`<prefix>/var/audio-cpp/models`)
  is what the upstream formula points its own tools at; whether a
  `brew install` user expects models there — versus beside the program —
  is a human question the smoke run should answer before it becomes the
  documented default in the README setup steps.
- **Python manager on macOS** depends on a real Python 3; the `python3`
  stub shipped with the Xcode Command Line Tools is not one. The
  settings page reports this as "Python 3 not found", but only a real
  machine confirms the message is reached.
- **CI cost:** `macos-latest` runners bill at a multiple of the Linux
  rate. The matrix is small (three short jobs per push), but if the
  minutes ever matter, dropping the macOS job from pushes to `main`
  while keeping it on tags is the trade-off to make explicitly in
  `ci.yml` — not a silent removal, because the release gate depends on
  this workflow.
