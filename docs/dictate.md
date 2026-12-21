# Dictate

Dictate is Juan's own client for the Wispr Flow dictation service. It lives in the menu bar, has no window, and uses the Flow subscription. The code is in [nix/modules/macos/dictate](../nix/modules/macos/dictate), and [dictate.nix](../nix/modules/macos/dictate.nix) builds it, signs it and starts it at login. The log is `~/Library/Logs/dictate.log`.

## Use

- Hold Fn, speak, and release.
- To keep recording with free hands, press space while you hold Fn. Press Fn again to stop.
- Escape cancels.
- The text goes to the clipboard. With the Accessibility permission, Dictate also pastes it into the app in front.
- The microphone icon in the menu bar is red while Dictate records. Its menu shows the last problem and copies the last dictation again.
- `~/.local/share/dictate/Dictate.app/Contents/MacOS/dictate transcribe <audio file>` prints the text of a recording, and `dictate status` shows the sign-in.

## Permissions

Dictate asks for both the first time it starts.

- **Microphone:** to record.
- **Accessibility:** to paste the text, to see the space key that locks the recording, and to keep Fn from opening the emoji picker. Without it the text stays on the clipboard.

The grants follow the signing certificate, so they stay across rebuilds.

## Sign-in

On a new Mac, choose **Sign In to Flow…** in the Dictate menu and sign in to your Flow account in the browser. The page shows its sign-in form even when the browser is already signed in to Flow. Dictate keeps its own session in `~/Library/Application Support/Dictate/session.json` and refreshes it by itself. When the session expires for good, the menu offers Sign In to Flow again.

## Sounds

Dictate plays its own sounds when a recording starts, stops and locks. [sounds.py](../nix/modules/macos/dictate/sounds.py) synthesizes them during the build; change the notes there.

## Settings

Dictate takes your name, email, languages, writing styles and cleanup level from your Flow account. It reads them again at each dictation, and a change applies from the next one. `~/.config/dictate/config.json` overrides them. Every key is optional:

```json
{
  "hotkey": "fn",
  "languages": ["en", "de", "pt"],
  "cleanup": "light",
  "styles": { "work": "formal", "email": "formal", "personal": "veryCasual", "other": "formal" },
  "sounds": true
}
```

A new shortcut applies after `launchctl kickstart -k gui/$(id -u)/org.nixos.dictate`. The shortcut is `fn`, or a key with modifiers (`cmd`, `opt`, `ctrl`, `shift`) such as `ctrl+opt+space`.

## What Dictate leaves out

Dictate sends the audio, your languages and styles, and the name of the app in front. Wispr Flow also sends your dictionary, snippets and the text around the cursor, and has command mode, the notetaker and history. Dictate has none of these.

## When Wispr Flow changes the service

The service is private, and Wispr can change it. [Flow.swift](../nix/modules/macos/dictate/Flow.swift) describes the protocol, and [Account.swift](../nix/modules/macos/dictate/Account.swift) the sign-in and the settings. All were read from the Wispr Flow desktop app 1.6.1898. To read a newer app without installing it:

1. `brew fetch --cask wispr-flow` downloads the disk image and prints its path. Open it.
2. `npx @electron/asar extract "/Volumes/Wispr Flow/Wispr Flow.app/Contents/Resources/app.asar" /tmp/wispr-flow` unpacks the code.
3. Search `/tmp/wispr-flow/.webpack/main/index.js` for `TranscribeStream`, `flow_api.v1`, `pollDeviceCode` and `/api/v1/user/preferences`.

The client version in Flow.swift changes together with the protocol.
