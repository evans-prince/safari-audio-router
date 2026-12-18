# Audio Router (Safari extension)

Send each Safari tab's audio to a different output device (Bluetooth speaker,
Echo/Alexa, headphones, Mac speakers…) with a per-tab volume.

- Toolbar popup: choose the output + volume for the current tab
- "All tabs" list: see and change every tab's device/volume in one place
- Playback buttons per tab: ⏪ back 10 s, ⏯ pause/resume, ⏩ forward 10 s, 🔈 mute
- The choice sticks through reloads and navigation until you change it or close the tab
- Works across Safari windows and profiles (each profile's popup lists that profile's tabs)

## How it works
`page.js` runs inside each page, finds every `<audio>`/`<video>` element
(including ones never added to the page) and calls `setSinkId()` to send it to the
chosen device. Device ids are different on every site, so the extension stores the
device *name* and looks up the id on each site.

Safari only reveals output devices to a site after **microphone permission**, so the
first time you use a site you'll get a mic prompt. The mic is opened and closed
immediately; nothing is recorded. To avoid repeat prompts set the site to **Allow** in
Safari ▸ Settings ▸ Websites ▸ Microphone.

## Limits
- Needs Safari 18.4+ (for `setSinkId`).
- Works on normal audio/video players (YouTube, lecture sites, most music sites).
  Sites that play only through Web Audio may not switch.
- Players inside embedded iframes from another site need permission for that
  site too, and may not switch.

## Install the ready-made app (no Xcode needed)
1. Download `Audio-Router.zip` from the latest release on the
   [Releases page](../../releases) and unzip it.
2. Move **Audio Router.app** to your Applications folder.
3. The app isn't notarized by Apple (that needs a paid developer account), so macOS
   blocks it the first time. Either right-click it ▸ **Open** ▸ **Open**, or run:
   ```sh
   xattr -dr com.apple.quarantine "/Applications/Audio Router.app"
   ```
4. Open the app once, then follow the Safari steps below. If Audio Router doesn't
   appear in Safari ▸ Settings ▸ Extensions, turn on Settings ▸ Developer ▸
   **Allow unsigned extensions** (Safari switches this off each time it quits).

## Build it yourself
```sh
cd ~/projects/tools/safari-audio-router
xcrun safari-web-extension-converter extension \
  --project-location . --app-name "Audio Router" \
  --bundle-identifier com.prince.audiorouter \
  --macos-only --swift --no-open --force
open "Audio Router/Audio Router.xcodeproj"
```
In Xcode: click the blue project icon ▸ Signing & Capabilities. For **both** targets
(Audio Router and Audio Router Extension) set Team = your Apple ID (Personal Team is
fine), then press Run (⌘R). If the bundle id is taken, change it on both targets,
keeping the extension's id prefixed by the app's (e.g. `com.you.audiorouter` and
`com.you.audiorouter.Extension`).

In Safari:
0. Make sure the extension is allowed in every profile you use (Settings ▸ Extensions, per profile).
1. Settings ▸ Advanced ▸ tick "Show features for web developers".
2. Settings ▸ Developer ▸ tick "Allow unsigned extensions" (needed again after each Safari restart if the build is unsigned).
3. Settings ▸ Extensions ▸ enable **Audio Router**, then Edit Websites ▸ allow on all websites.
4. Reload any tabs that were already open.

The Xcode project references the `extension/` folder, so after editing files just
press Run again in Xcode.
