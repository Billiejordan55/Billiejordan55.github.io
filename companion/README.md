# Companion

Mira, a 3D companion you talk with. She lives in two places that share her body, movement, chat and memory code: a browser page, and the Windows desktop.

## Windows app

She stands on the desktop as a hologram, in a window with no frame and a see-through background. Clicks go through everything except her. Drag moves her, right-drag turns her, scroll resizes her, a click opens the chat, right-click (or the icon by the clock) opens the menu, and Alt+Shift+M hides or shows her.

- `npm install`, `sh get-models.sh` (voice and hearing, about 240 MB), then `npm start` to run, `npm test` to test, `npm run dist` to build the Windows zip.
- `src/main.js`: the window, menus, encrypted key, and files. It reads the pointer's position and nothing else about the screen. `src/place.js` holds the sums for the window's place and size.
- `src/page/desktop.js`: the page inside the window. It decides whether the pointer is on her from the picture's own transparency. `pace.js` draws her 30 times a second while nothing happens and 60 otherwise. `holo.js` is the ring, the seat and the lens; the hologram effect is in `src/renderer/film.js` under `CLEAR`.
- `src/page/local.js` stands in for claude.ai, so `web/mind.js` runs unchanged with the user's API key (`src/claude.js`) and files on the PC (`src/store.js`).
- `src/speech.js` speaks (Supertonic) and listens (Moonshine) on the PC, in a process of its own that closes after five unused minutes. `src/page/sound.js` gives both the shape `web/voice.js` and `web/talk.js` expect.
- Her look comes from `web/character.json` and `web/motions.json`. After a change there, rebuild. "Get her newest look" in the menu fetches both from the public page into the data folder, and a copy that won't load is dropped. That works as long as material names and the skeleton stay the same; new materials need a new build.
- Chats, memories and the encrypted key are in `%APPDATA%\companion`, not here.
- The app is unsigned, so Windows warns on first start. Anyone sharing it must pass on the voice model's licence, see CREDITS.txt.

Shared code: `src/moves.js` has every joint, the built-in moves and the plain commands. `src/renderer/body.js` turns joint values into a pose. `src/renderer/camera.js` is the browser's camera: drag orbits, scroll or pinch zooms, right-drag or two fingers slide the view, double-click resets. It has no limits, so it can pass through walls and the floor: see `gone()` in `room.js`. Set `inset` to the pixels that panels cover and she stays centred in the rest.

## Browser version

Movement: gestures, emotes, idling, talking, walking and sitting play recordings of real people (`web/motions.json`). `src/scenes.js` says which recording and face go with what, `src/renderer/acting.js` chooses between them, `src/renderer/clips.js` plays and blends them, and `src/renderer/body.js` adds looking, reaching, planted feet, face and described moves on top. To change the set, edit `motion/clips.txt` and run `motion/convert.py` (its first lines explain how). Without `motions.json` she falls back to computed moves.

`web/` is the page published as the Claude artifact "Companion". `sh build-web.sh` copies the shared files (`moves.js`, `prompts.js`, `body.js`, `look.js`, `camera.js`, `room.js` and the rest of `src/renderer`) into it before publishing. `web/mind.js` does chat, movement commands and memory with the viewer's own Claude account and their private storage, so no API key is needed.

Memory has four parts, all in the viewer's private storage: `chat` (every message), `memory` (facts), `past` (a short note per chat, with `covers` saying which messages it stands for) and `ahead` (things she wants to ask about). When someone returns after four hours, one call writes the note and her opening line. In a long chat, the older part gets its note in the background, so replies carry the notes plus the latest messages rather than everything. `web/recall.js` finds older messages on the page itself, by shared words, and adds the few that fit to the prompt. Forgetting a fact marks the messages about it `off`, so they stay readable but she no longer uses them. Forgetting a past chat deletes its messages.

Her personality belongs to the user. On a first visit she asks what they'd like her to be. When they tell her in chat, her reply ends with a hidden `[[be: …]]` or `[[name: …]]` tag, which `web/mind.js` saves to the same place as Settings, along with the version before it for "go back".

`web/voice.js` is her voice. In the browser, claude.ai speaks and listens (the `tts` and `dictation` page capabilities) and never gives the page any sound, so the mouth shapes are timed from the text and the playback position. `body.mouthShape` carries them to the face. `web/talk.js` keeps the conversation going: one press of Talk turns it on, and she listens again after each answer. That uses the browser's own speech recognition (the `speech` capability, Chrome or Edge). Where that is refused, such as in the Claude desktop app, it falls back to `dictation`, which needs a press for each turn.

She fills the window, and `aim()` in `web/app.js` frames her in whatever the current screen leaves clear. The screens (welcome, chat, store, memories, profile) are sections of `web/index.html`, switched by `go()`. `web/shop.js` holds the store. Rooms are real: each gives her apartment another mood (`MOODS` in `src/renderer/room.js`) and is saved with her personality. The welcome page's sign-in buttons, every other store item and the membership are placeholders: no accounts, no payments, nothing collected.

## Her look

`avatar/` builds the character in Blender from the Microsoft Rocketbox avatars plus hair, eyes and a jacket made here: run `textures.py`, `face.py` (the close-up face pictures), `build.py`, then `pack.py`, then `node glb-to-gltf.mjs`. After that, set `CHARACTER_BYTES` in `web/app.js` to the size of `web/character.json`. `src/renderer/look.js` holds the lighting, `skin.js` how light behaves on her skin, eyes and hair, and `film.js` the camera finish. The face uses ARKit shape names plus `viseme_*`.

## Her apartment

Everything in it is made here, with no outside models or pictures. `room/city.py` renders the city as two panoramas, and `room/build.py` models the apartment in Blender, bakes its lighting, and writes `web/room/` (add `--draft` for a quick look). Each takes several minutes:

    pip install bpy numpy pillow opencv-python-headless
    python room/city.py /tmp/room && python room/build.py /tmp/room web/room

`src/renderer/room.js` draws it. The light on the room is already in its pictures, so only she and the floor use live lights. The rain, the view through the wet glass and the reflections are worked out in shaders. The sides of the room dissolve as the camera passes them, and the city goes all the way round outside. `ROOM` holds the size of the room and `SEAT` the sofa: keep both in step with `build.py`.
