# EDGEtube

Search regular YouTube and play audio from inside Cyberpunk 2077. The REDnode overlay includes playback controls, a queue, **Repeat All**, **Repeat One**, **Auto Fade** and a small in-memory thumbnail. **NewTube** is the badge inside the player.

**[EDGEtube 1.0(a) ZIP](dist/EDGEtube-1.0%28a%29.zip)** · [Installation and requirements](source/EDGEtube/EDGEtube/README.md) · [SHA-256](dist/EDGEtube-1.0%28a%29.zip.sha256)

**Embedded audio trial.** Version 1.0(a) plays audio through REDnode’s built-in Chromium engine. If you’re upgrading, back up your existing EDGEtube folders before replacing them.

![EDGEtube with NewTube branding and repeat controls](docs/EDGEtube.png)

## Install

1. Install matching versions of RED4ext, redscript and REDnode. See the [requirements](source/EDGEtube/EDGEtube/README.md#requirements).
2. Download **EDGEtube-1.0(a).zip** from [dist](dist). On GitHub use **Download raw file**. Close the game and extract both folders into the game root alongside `bin`.
3. Start the game, press **F10** and open **EDGEtube** in REDnode’s Mod Manager.

REDnode’s embedded Node.js handles search, audio-only selection, streaming and artwork. The JavaScript client is included. In this trial, the Chromium renderer inside REDnode decodes and plays audio. No mpv, installer, Python, yt-dlp, standalone Node.js, npm or separate browser is required to play. Availability varies by item and region.

EDGEtube automatically pins its window to the HUD. Press **Esc** to return to gameplay with the player visible. Hold **Left Ctrl + Left Shift** and tap **left bracket** (`[`) to roll up the player to a translucent title bar (35% opacity). Press it again to restore the full player at 100% opacity. Press **Left Ctrl + Left Shift + S** to pause or resume the current track, even while rolled up. It leaves a stopped queue alone. The **Auto Fade** button and **LB + RB + D-pad Up** control unfocused opacity separately. Controller buttons also reach the game.

**Cursor on expand.** Expand the rolled-up player with your shortcut during gameplay to bring up REDnode's pointer. Roll it up with the shortcut again to return to gameplay. If you opened the overlay yourself, the shortcut leaves it interactive. Press **Esc** to dismiss the pointer without rolling up the player.

This uses REDnode's normal interactive mode, so other open overlay windows can appear too. Release the shortcut keys after each press. EDGEtube waits up to 1.8 seconds for the modifiers to lift, checks that Cyberpunk is still in front and sends a single F10 or Esc through Windows keyboard input. If the pointer does not appear, use **F10**. The shortcut leaves a globally hidden overlay alone. Closing EDGEtube with **X** stops the mod and its shortcuts.

Click the **keyboard icon beside Auto Fade** in F10 interactive mode to edit either shortcut. Select an action, pick left or right modifiers and a key, then click **Apply**. Changes persist across restarts. **Restore defaults** followed by **Apply** resets both.

[View the shortcut editor](docs/Shortcuts.png)

The packaged Windows x64 Node-API module checks these shortcuts while Cyberpunk is in front. It uses no keyboard hook or separate process. To rebuild it, run `scripts\EDGEtube\build-key.cmd` in an x64 Native Tools Command Prompt with MSVC and the Windows SDK after the npm dependency step below.

## Test and build

The mod ships with the JavaScript bundle already built. These commands are for contributors. Set the REDnode path in a fresh PowerShell window. The first test uses local fixtures. The playback tests use the installed REDnode worker and public NASA and archival speech recordings with playback muted. They run separately from the game.

```powershell
$env:REDNODE_HOME = 'D:\Games\Cyberpunk 2077\red4ext\plugins\REDnode'
$rednode = Join-Path $env:REDNODE_HOME 'host\REDnode-overlay.exe'
$env:ELECTRON_RUN_AS_NODE = '1'
& $rednode scripts/EDGEtube/check_formats.mjs | Out-Host
Remove-Item Env:ELECTRON_RUN_AS_NODE
foreach ($case in 'runtime','output','repeat','recovery','longplay') {
    & .\scripts\EDGEtube\test-embedded.ps1 -Case $case
}
```

The tests run an isolated copy of the installed REDnode executable under build/ with the original SDK and preload. They simulate the game connection. The recovery test reports a premature end and checks that Chromium resumes with the queue intact. The long playback test runs at normal speed for just over three minutes.

The optional panel test `scripts/EDGEtube/check.cjs` also needs `playwright-core` and Chromium. Set `TEST_CHROME` to the executable path. Set `EDGETUBE_READY_ONLY=1` for an offline render. Set `EDGETUBE_HUD_TEST=1` with the REDnode executable to test passive HUD shortcut delivery. This verifies that the native module loads, then simulates the shortcut state in the test worker.

To rebuild the included JavaScript bundle and notices or create a release ZIP, use a development environment with Node.js 24 and npm.

```powershell
npm ci --prefix scripts/EDGEtube --ignore-scripts
npm run --prefix scripts/EDGEtube bundle
node scripts/EDGEtube/package.mjs
```

The packaging script verifies the twelve files and creates a ZIP and SHA-256 checksum in `build/`. Release copies are in `dist/`.

## License

[MIT](LICENSE) · [Bundled library notices](source/EDGEtube/EDGEtube/THIRD-PARTY.txt)
