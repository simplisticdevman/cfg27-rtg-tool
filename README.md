# CFB 27 · Road to Glory — Skill Points Editor

A tiny, no-install Windows tool that edits the **Skill Points** in your EA Sports College
Football **Road to Glory** save. It auto-detects your player — you just set the number and save.

## Download

Grab the latest **`CFB27-RTG-SkillPoints-Editor-win-x64.zip`** from the
[**Releases**](../../releases) page, extract it, and run `CFB27-RTG-SP-Editor.exe`.

## Usage

1. **Back up your save first.**
2. Run the exe and drag your Road to Glory save in — it's named like `RTG-…-AUTOSAVE` (no file extension).
3. Set your Skill Points (0–32,767) and click **Save as…**.
4. Copy the new `…_edited` file back into your save folder.

Windows may show a SmartScreen warning (the app isn't code-signed): **More info → Run anyway**.

## What it can and can't edit

- ✅ **Skill Points** — fully supported.
- ❌ **Ratings / attributes / Legacy Score** — these live in an encrypted, game-verified part of
  the save; changing them makes it unloadable, so the tool deliberately leaves them alone.

The editor re-packs your save exactly the way the game does (byte-for-byte identical apart from the
Skill Points value) and refuses to write if it detects an unsupported save version — so it won't
corrupt your file. Keep a backup anyway.

## Building it yourself

Windows + Node 18+. From `cfb-rtg-editor/`:

```
npm install
npm run pack
```

Output lands in `cfb-rtg-editor/build/CFB27-RTG-SP-Editor-win32-x64/`.

`cfb_deflate.exe` (built from `cfb_deflate.c`) is the compressor that reproduces the game's exact
save compression. It's committed prebuilt on purpose: it must match the game's zlib byte-for-byte,
and only a specific toolchain produces those exact bytes — so CI bundles the verified binary rather
than recompiling it.

Every push to `main` triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which
packages the app and publishes a new GitHub Release with the zip attached.

## License

[MIT](LICENSE)
