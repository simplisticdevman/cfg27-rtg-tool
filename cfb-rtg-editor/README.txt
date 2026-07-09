CFB 27 · Road to Glory — Skill Points Editor
=============================================

WHAT IT DOES
  Automatically finds your Road to Glory player and lets you change your Skill Points.
  Everything else in the save is left exactly as the game wrote it, so the game still
  loads your file normally.

  Only Skill Points can be edited. Ratings / attributes and Legacy Score are protected
  by the game (stored in an encrypted section); changing them makes the save unloadable,
  so this tool deliberately will not touch them.


HOW TO USE
  1. BACK UP your save file first — copy it somewhere safe. (Do this every time.)
  2. Run  CFB27-RTG-SP-Editor.exe
  3. Drag your Road to Glory save into the window (or click "Open save...").
        Your save file looks like   RTG-...-AUTOSAVE   and has NO file extension.
  4. Type the Skill Points you want (0 - 32767) and click "Save as...".
  5. Copy the new "..._edited" file back into your save folder, replacing the original
     (keep your backup!).


IF WINDOWS BLOCKS IT ("Windows protected your PC")
  The app isn't code-signed, so SmartScreen may warn you. It's safe to run:
    - Click "More info"  ->  "Run anyway", OR
    - Right-click CFB27-RTG-SP-Editor.exe -> Properties -> tick "Unblock" -> OK.


GOOD TO KNOW
  - Runs fully offline. No install. Nothing leaves your PC.
  - Keep this whole folder together — the .exe needs the files next to it.
  - If it says the save is "not supported", your game version is newer than this build
    expects; nothing is written and your file is left untouched.
