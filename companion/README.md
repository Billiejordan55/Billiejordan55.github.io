# Companion

A Windows desktop app: a 3D character you chat with by text. She remembers you between sessions and moves when you tell her to.

- `npm install`, then `npm start` to run, `npm test` to test, `npm run dist` to build the Windows zip.
- `src/moves.js`: every joint she can move, the built-in moves, and the plain commands answered without a model call.
- `src/renderer/body.js`: turns joint values into a pose: reaching, balance, walking, face, gaze.
- `src/renderer/camera.js`: the one camera. Drag orbits, scroll or pinch zooms, right-drag or two fingers slide the view, double-click resets. It has no limits, so it can pass through walls and the floor: they are drawn from the inside only. Set `inset` to the pixels that panels cover and she stays centred in the rest.
- `src/brain.js`: chat, plain English to movement, and memory.
- Chat, memories and the encrypted key live in the app's data folder on the PC, not here.

Shortcuts taken for the first version: built-in moves written by hand, no voice in the Windows app, unsigned app.

## Browser version

`web/` is the page published as the Claude artifact "Companion". `sh build-web.sh` copies the shared files (`moves.js`, `prompts.js`, `body.js`, `look.js`, `camera.js`) into it before publishing. `web/mind.js` does chat, movement commands and memory with the viewer's own Claude account and their private storage, so no API key is needed.

Memory has four parts, all in the viewer's private storage: `chat` (every message), `memory` (facts), `past` (a short note per chat, with `covers` saying which messages it stands for) and `ahead` (things she wants to ask about). When someone returns after four hours, one call writes the note and her opening line. In a long chat, the older part gets its note in the background, so replies carry the notes plus the latest messages rather than everything. `web/recall.js` finds older messages on the page itself, by shared words, and adds the few that fit to the prompt. Forgetting a fact marks the messages about it `off`, so they stay readable but she no longer uses them. Forgetting a past chat deletes its messages.

Her personality belongs to the user. On a first visit she asks what they'd like her to be. When they tell her in chat, her reply ends with a hidden `[[be: …]]` or `[[name: …]]` tag, which `web/mind.js` saves to the same place as Settings, along with the version before it for "go back". The Windows app changes personality only in Settings.

`web/voice.js` is her voice (browser version only). claude.ai speaks and listens (the `tts` and `dictation` page capabilities) and never gives the page any sound, so the mouth shapes are timed from the text and the playback position. `body.mouthShape` carries them to the face. `web/talk.js` keeps the conversation going: one press of Talk turns it on, and she listens again after each answer. That uses the browser's own speech recognition (the `speech` capability, Chrome or Edge). Where that is refused, such as in the Claude desktop app, it falls back to `dictation`, which needs a press for each turn.

She fills the window, and `aim()` in `web/app.js` frames her in whatever the current screen leaves clear. The screens (welcome, chat, store, memories, profile) are sections of `web/index.html`, switched by `go()`. `web/shop.js` holds the store. Rooms are real: they repaint the wall and rim light, and are saved with her personality. The welcome page's sign-in buttons, every other store item and the membership are placeholders: no accounts, no payments, nothing collected.

## Her look

`avatar/` builds the character in Blender from the Microsoft Rocketbox avatars plus hair, eyes and a jacket made here: run `textures.py`, then `build.py`, then `pack.py`, then `node glb-to-gltf.mjs`. After that, set `CHARACTER_BYTES` in `web/app.js` to the size of `web/character.json`. `src/renderer/look.js` holds her materials and the lighting. The face uses ARKit shape names plus `viseme_*`.
