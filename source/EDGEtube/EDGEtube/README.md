# EDGEtube 1.0(a) for Cyberpunk 2077

**Windows PC · REDnode overlay · YouTube audio**

Search YouTube, play audio and manage a queue from inside the game. **NewTube** is the source badge. Look for **EDGEtube** in REDnode’s Mod Manager.

## Quick install

1. Close the game. Install the frameworks and Windows prerequisites below.
2. Find the folder that contains `bin\x64\Cyberpunk2077.exe`. This is the **game root**.
3. Open the ZIP. Copy both **red4ext** and **EDGEtube** directly into the game root. Merge folders and keep the existing RED4ext files.
4. Launch Cyberpunk normally. Press **F10** until the overlay accepts input. If the player is closed, open **REDNODE → Mod Manager → EDGEtube** and enable it. Search for a title or artist and press Enter. Click a result to play.

## Requirements

The ZIP includes the JavaScript client, the mod, this guide and library notices. REDnode supplies Node.js and Chromium audio. No mpv, installer, Python, yt-dlp, standalone Node.js, npm, browser session or YouTube Music account is required. Install the frameworks separately if needed.

| Component | Required installation and tested versions |
|---|---|
| Cyberpunk 2077 | 64-bit Windows PC with working audio output. The original player was tested on game **2.51**. Version 1.0(a) is an embedded audio trial. Match the framework builds to the game. |
| [Microsoft Visual C++ x64 runtime](https://aka.ms/vs/17/release/vc_redist.x64.exe) | RED4ext requires the Visual C++ 2022 redistributable. See the [RED4ext installation guide](https://docs.red4ext.com/getting-started/installing-red4ext). |
| [RED4ext](https://github.com/WopsS/RED4ext/releases) | **1.32.0 or newer** for game 2.51. Tested with **1.32.1**. Extract the matching build into the game root. Check for `red4ext\RED4ext.dll`. |
| [redscript](https://github.com/jac3km4/redscript/releases) | Install a game-compatible release for REDnode's scripts. Check for `engine\tools\scc.exe` and successful compilation in `r6\logs\redscript_rCURRENT.log`. |
| [REDnode](https://github.com/Edgemodders/REDnode/releases) | **0.98.1 or newer**. Tested with **0.98.1**. Install the full package including the host and scripts. Check [game compatibility](https://github.com/Edgemodders/REDnode) before updating. The REDnode builds for game 2.31 and 2.5 fall below EDGEtube's minimum. |
| Audio | Use the full REDnode runtime with Chromium HLS and AAC playback. Tested in REDnode 0.98.1 with Electron 44.7.0 and Chromium 152. |
| Network | Allow REDnode to reach YouTube, Google video delivery hosts and `i.ytimg.com`. Allow local loopback between the REDnode worker and its embedded player. No port forwarding is needed. |
| JavaScript client | YouTube.js (`youtubei.js` 18.3.0) is included in `youtube.mjs`. It runs inside REDnode. The tested host provides Node.js 24.21.0. |

EDGEtube has no direct dependency on REDmod, Cyber Engine Tweaks, Codeware, ArchiveXL, TweakXL, REDbridge, a browser extension, an API key or a YouTube Music account. No other project files or save changes are required.

### Expected folder layout

```text
Cyberpunk 2077\
  bin\x64\Cyberpunk2077.exe                existing game
  EDGEtube\
    README.md
    THIRD-PARTY.txt
  red4ext\plugins\REDnode\apps\edgetube\
    rednode-app.json
    index.html
    style.css
    app.js
    shortcuts.mjs
    service.mjs
    stream.mjs
    youtube.mjs
    audio.mjs
    hud-key.node
```

Use manual extraction into the game root. An extra folder named after the ZIP prevents REDnode from finding the app. Placing the ZIP in `archive\pc\mod`, `r6\scripts` or `mods` will not install it.

## In-game controls

| Control | Behavior |
|---|---|
| F10 / Esc | F10 cycles overlay modes. Esc returns control to the game. Leave the app enabled for playback. |
| Title bar | Drag to move. EDGEtube pins itself to the HUD on open. Use the pin to unpin it for this session. The title-bar key icon belongs to REDnode. Use the keyboard beside Auto Fade to edit the two player shortcuts. Closing the app ends playback and clears the session queue. |
| Left Ctrl + Left Shift + S | Pause the current track or resume it from the same position, including when rolled up. Has no effect when stopped, loading or empty. |
| Left Ctrl + Left Shift + `[` | Roll the player up to a 35% opacity title bar. Press again to expand the player at 100% opacity. |
| Auto Fade | Click **Auto Fade** next to the NewTube badge or hold **LB + RB** and tap **D-pad Up**. The button turns cyan when enabled. |
| Search | Enter a title, artist or channel. Press Enter or click the magnifier. Up to 20 results appear. Active and upcoming live streams are omitted. |
| Title / + | Click a title to play it or **+** to add it to the queue without interrupting playback. Each item can appear once in the queue. |
| Queue / × | Filter the queue, select a track, or remove a waiting item. Filtering changes the view only. |
| Previous / Play / Next | Switch tracks, pause or resume. Drag the playback slider to seek. |
| Speaker / volume | Mute, restore sound or set EDGEtube volume. The player uses Windows audio independently of the game's radio slider. |
| **Repeat All** | After the last track, play the first. Previous and Next also wrap in a multi-track queue. A one-item queue repeats that item. |
| **Repeat One** | Restart the current track at its end. Pick a different track to repeat that one instead. Manual track changes still work. |
| **Stop** | Cancel loading or playback, even when repeat is enabled. The queue and repeat mode remain available until the app closes. |

Both repeat buttons start off. The active one turns cyan. Selecting the other switches modes. Press the highlighted button again to turn repeat off. With repeat off, playback stops after the last item.

### Roll up and fade during gameplay

**Cursor on expand.** Expand the rolled-up player with your shortcut during gameplay to bring up REDnode's pointer. Roll it up with the shortcut again to return to gameplay. If you opened the overlay yourself, the shortcut leaves it interactive. Press **Esc** to dismiss the pointer without rolling up the player.

This uses REDnode's normal interactive mode, so other open overlay windows can appear too. Release the shortcut keys after each press. EDGEtube waits up to 1.8 seconds for the modifiers to lift, checks that Cyberpunk is still in front and sends a single F10 or Esc through Windows keyboard input. If the pointer does not appear, use **F10**. The shortcut leaves a globally hidden overlay alone. Closing EDGEtube with **X** stops the mod and its shortcuts.

### Change the keyboard shortcuts

1. Use **F10** to enter interactive mode. If the player is rolled up, expand it with the title-bar arrow.
2. Click the **keyboard icon beside Auto Fade**. Choose **Roll up / expand** or **Pause / resume**.
3. Click one or more modifiers, then click a key. **L** means left and **R** means right. Click a highlighted modifier to remove it. Each shortcut needs a different combination. F2 is available as an optional key.
4. Select the other action to change it too. **Apply** saves both immediately while playback continues. **Cancel** discards edits. **Restore defaults** followed by **Apply** returns to left bracket and S with Left Ctrl and Left Shift.

REDnode stores your choices in `shortcuts.json` in EDGEtube's package data directory, outside the mod installation. If the file is unreadable, the player uses the defaults. If a chosen combination also triggers a game action, choose another one.

By default, hold **Left Ctrl + Left Shift** and tap **left bracket** (`[`) to roll up or expand the pinned panel during gameplay. The bracket uses the Windows key code for the US left bracket key. Release the key between presses. The bundled Windows x64 module `hud-key.node` checks these shortcuts only while Cyberpunk 2077 is the foreground application. It runs in the REDnode worker, registers no system-wide hotkey, and saves no input history. The game may also respond to the buttons you press. The keyboard shortcut uses the actual title-bar state. It enables fading when rolling up and turns fading off when expanding. The full player stays opaque even after returning to gameplay. Use the roll-up arrow in the title bar if you want to change its size manually. The X closes the app and stops the shortcut.

EDGEtube pins itself to the HUD when it opens. Press **Esc** to return to gameplay with EDGEtube still visible while unpinned windows disappear. The global hide command in REDnode hides every window, including pinned ones.

**Auto Fade** controls opacity only. Enable it and return to gameplay. The whole panel fades to **35% opacity** when it loses focus. Press **F10** to reach interactive mode and click the player for full opacity. Toggle Auto Fade off to keep the player fully opaque.

Auto Fade starts off. EDGEtube remembers the setting locally when storage is available. Fading leaves playback, volume, repeat and the queue unchanged. REDnode still passes controller buttons to the game, so the controller combo can trigger other actions bound to those buttons.

## Artwork, audio and privacy

EDGEtube requests one small static JPEG for the playing track and displays it in memory. It saves no thumbnail files. A new play or loop renews the artwork request. Track changes and Stop clear old pixels and invalidate late responses. Pause keeps the current artwork. Missing artwork leaves the record graphic visible.

REDnode prefers the original audio-only HLS playlist. It checks the audio segments and retries temporary network failures. If only a direct audio stream is available, EDGEtube checks beyond the first megabyte for longer files before playback. If playback stalls or ends early, EDGEtube can reopen the stream at its last reported position up to twice. Stop and manual track changes cancel recovery. A single audio element in REDnode's Chromium renderer plays the audio. No video element or external player is used. The moving bars indicate playback, not measured loudness. Use material you have permission to stream.

Search terms and the selected item go to YouTube. The player does not read browser cookies or account credentials. The queue stays in memory. REDnode supplies audio segments or byte ranges to Chromium over a temporary listener on a random loopback port on this PC. Each track has a private, randomly generated path. It closes with playback.

## Check your installation

Search for a public recording you can play. Choose a recording longer than three minutes. Confirm that the timer advances past two minutes without stopping, audio is audible and the thumbnail replaces the record. Add a second item. Enable Repeat All and seek near the end of the last track. The first track should play next. Enable Repeat One and seek near the end again. The same track should restart. Press Stop to clear the artwork.

| Symptom | What to check |
|---|---|
| Keyboard shortcut does not respond | Check for `hud-key.node` next to `service.mjs` and `HUD shortcuts ready` in `red4ext\logs\rednode-mods.log`. Confirm Cyberpunk is in front. |
| F10 does nothing | Check game/framework versions, `red4ext\logs\red4ext-*.log`, the redscript log and `red4ext\logs\rednode-overlay.log`. |
| EDGEtube missing | Check the manifest path shown above. Enable EDGEtube in Mod Manager and restart the game if needed. |
| Search works but audio fails | Check player volume and mute, the Windows mixer for REDnode and the output device. Search `red4ext\logs\rednode-mods.log` for `[edgetube]`. |
| HTTP 403 or sign-in required | Access was denied. Private, age-restricted and region-limited items may be unavailable. Check another public recording. |
| HTTP 429 | YouTube rate-limited requests. Wait before retrying. |
| Vinyl graphic instead of a thumbnail | Check access to `i.ytimg.com`. An artwork failure leaves audio running. |

## Upgrade and removal

Close the game. Back up the two EDGEtube folders outside the game. Replace `red4ext\plugins\REDnode\apps\edgetube` and the game-root `EDGEtube` folder with the folders from this ZIP. Keep the shared REDnode files and other apps in place. Version 1.0(a) has no setup step. Older copies of `Setup.cmd`, `Setup.ps1` and `stream.py` are obsolete.

To roll back this trial, close the game and restore both folders from your backup. Keep your previous mpv files if you plan to roll back. The trial leaves those files alone.

To uninstall, close the game and remove only `red4ext\plugins\REDnode\apps\edgetube` and the game-root `EDGEtube` folder. Keep shared frameworks and any mpv installation used elsewhere.
