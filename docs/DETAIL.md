# Voice CLI

Speak instead of typing: Voice CLI transcribes your microphone into the chat
draft with local audio.cpp models, and can read the draft or finished
assistant replies aloud with a local text-to-speech voice.

## Dictate

- Click **Dictate with Voice CLI** (the microphone in the composer toolbar),
  speak, then click again — or use the shortcut — to stop. The transcript is
  inserted at your cursor, ready to review: nothing is sent until you press
  **Send**, and the recording never leaves your computer.
- Cancel discards a dictation in progress; if a transcript landed in the
  wrong place, the undo button takes back the last insertion.
- The optional silence stop ends a toggle-mode dictation after a pause and
  transcribes each spoken segment in order while you keep recording.

## Listen aloud

- **Listen to the draft** reads what you typed (or just dictated) with the
  selected reading voice. Each finished assistant reply also gets its own
  **Listen** button beside its actions.
- Two opt-in settings read aloud automatically: **Read the transcript aloud
  after inserting it** and **Read assistant replies aloud automatically**.
  Only the just-finished text is ever read — never thinking, tool calls, or
  older replies you scroll back to — and a new dictation always stops any
  reading in progress.

## Shortcuts and voice options

- **Voice CLI: start or stop dictation** and **Voice CLI: undo last
  transcription** are editable in DSH's Keyboard shortcuts dialog. The
  dictation shortcut can work as a toggle or as push-to-talk: hold it while
  you speak, release to transcribe.
- The **Voice options** button beside the microphone switches the
  recognition model, reading voice, and history without leaving the composer.

## Settings

Open **Plugins → Voice CLI**: point it at the audio.cpp program and your
models folder (**Detect automatically** finds the program for you), pick the
recognition and reading models, download models from the built-in catalog,
and set the dictation mode, silence stop, recording length, and read-aloud
scope. If audio.cpp is missing, a guided install can walk a fresh DSH
session through setting it up for you.

## Requirements

- audio.cpp is not included: download the latest release for Windows,
  macOS, or Linux from https://github.com/0xShug0/audio.cpp/releases/latest,
  unzip the whole archive, and keep its folders beside the program.
- Single-file GGUF speech models only, stored in your models folder.
- A microphone and browser permission to use it. Everything runs locally:
  models, transcription, and speech synthesis never leave this machine.
