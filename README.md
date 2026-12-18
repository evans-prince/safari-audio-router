# 🔊 Audio Router for Safari

**Play each Safari tab through a different speaker.**

Music on your Bluetooth speaker, a lecture on your Mac's speakers, a video on your
headphones, all at once, each with its own volume. Free and open source.

## ✨ What it does

- 🎧 **Pick a speaker per tab**: Alexa/Echo, AirPods, Bluetooth speakers, Mac speakers…
- 🎚️ **Volume per tab**: turn one tab down without touching the others
- ⏯️ **Playback buttons**: ⏪ back 10 s · ⏯ pause/resume · ⏩ forward 10 s · 🔇 mute
- 📋 **All your tabs in one place**: see what's playing (♪) and control any tab from the popup
- 📌 **It remembers**: your choice survives reloads until you close the tab
- 🪟 Works across Safari windows and profiles

## 📦 Install (about 2 minutes)

> Requires **macOS with Safari 18.4 or later** on an **Apple silicon** Mac (M1 or newer).

1. **Download** `Audio-Router.zip` from the [latest release](../../releases/latest)
   and double-click it to unzip.
2. **Move** `Audio Router.app` into your **Applications** folder.
3. **Open it.** macOS will say it *"could not verify"* the app. That's because it isn't
   notarized by Apple (notarizing costs $99/year). To open it anyway:
   - Click **Done**.
   - Open **System Settings ▸ Privacy & Security**, scroll down, and click
     **Open Anyway** next to *"Audio Router" was blocked*. Confirm with your password.
4. **Turn it on in Safari:**
   - Safari ▸ Settings ▸ **Extensions** ▸ tick **Audio Router**.
   - Click **Edit Websites…** and set it to **Allow** for all websites.
   - Do this in **each Safari profile** you use.
   - 💡 Don't see Audio Router in the list? Go to Safari ▸ Settings ▸ **Advanced** ▸ tick
     **Show features for web developers**, then Settings ▸ **Developer** ▸ tick
     **Allow unsigned extensions**. (Safari switches this off every time it quits, so
     you may need to tick it again after restarting Safari.)
5. **Reload** any tabs that were already open.

## 🚀 How to use

1. Play something in a tab and click the **Audio Router** icon in Safari's toolbar.
2. The first time on each site, click **Allow device access** and then **Allow** on
   Safari's microphone prompt.
3. Pick a speaker from **Output**. Done! 🎉

### 🎤 Why does it ask for the microphone?

Safari only tells a website which speakers you have *after* you allow microphone access.
Audio Router opens the mic for a split second to read the speaker list and closes it
straight away. **Nothing is ever recorded or sent anywhere.**

Tired of the prompt? Set the site to **Allow** in Safari ▸ Settings ▸ Websites ▸ Microphone.

## ⚠️ Good to know

- Works with normal audio/video players (YouTube, lecture sites, most music sites).
  Sites that play sound only through Web Audio (some games and music apps) may not switch.
- A video embedded from another site (e.g. a YouTube player inside a blog) needs
  permission for that site too, and may not switch.
- Each Safari profile's popup lists only that profile's tabs. That's a Safari rule.

## 🛠️ Build it yourself (for developers)

You'll need Xcode.

```sh
git clone https://github.com/evans-prince/safari-audio-router.git
cd safari-audio-router
open "Audio Router/Audio Router.xcodeproj"
```

In Xcode, click the blue project icon ▸ **Signing & Capabilities**. For **both** targets
(*Audio Router* and *Audio Router Extension*), set **Team** to your Apple ID
(a free Personal Team is fine). If the bundle ID is taken, change it on both targets,
keeping the extension's ID starting with the app's (e.g. `com.you.audiorouter` and
`com.you.audiorouter.Extension`). Then press **▶ Run** and follow step 4 above.

The extension's code lives in [`extension/`](extension):

| File | What it does |
|------|--------------|
| `page.js` | Runs inside each page, finds every `<audio>`/`<video>` and routes it with `setSinkId()` |
| `content.js` | Bridges the page and the extension |
| `background.js` | Remembers each tab's settings and registers `page.js` |
| `popup.html/js/css` | The toolbar popup |

Device IDs differ on every website, so the extension saves the device's **name** and
looks up the matching ID on each site.

## 🤝 Contributing

Found a bug or have an idea? [Open an issue](../../issues). Pull requests are welcome!

## 📄 License

[MIT](LICENSE) © Prince Evans
