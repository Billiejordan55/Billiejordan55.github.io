# Companion

Mira, a 3D companion you talk with. She lives in two places that share her body, movement, chat and memory code: a browser page, and the Windows desktop.

## Windows app

She stands on the desktop as a hologram, in a window with no frame and a see-through background. Clicks go through everything except her. Drag moves her, right-drag turns her, scroll resizes her, a click opens the chat, right-click (or the icon by the clock) opens the menu, and Alt+Shift+M hides or shows her.

- `npm install`, `sh get-models.sh` (voice and hearing, about 240 MB), then `npm start` to run, `npm test` to test, `npm run dist` to build the Windows installer (on Linux this needs `wine` with its 32-bit part).
- `src/main.js`: the window, menus, encrypted key, and files. It reads the pointer's position and nothing else about the screen. `src/place.js` holds the sums for the window's place and size.
- `src/page/desktop.js`: the page inside the window. It decides whether the pointer is on her from the picture's own transparency. `pace.js` draws her 30 times a second while nothing happens and 60 otherwise. `holo.js` is the ring, the seat and the lens; the hologram effect is in `src/renderer/film.js` under `CLEAR`.
- `src/page/local.js` stands in for claude.ai, so `web/mind.js` runs unchanged with the user's API key (`src/claude.js`) and files on the PC (`src/store.js`).
- `src/speech.js` speaks (Supertonic) and listens (Moonshine) on the PC, in a process of its own that closes after five unused minutes. `src/page/sound.js` gives both the shape `web/voice.js` and `web/talk.js` expect.
- Her look comes from `web/character.json` and `web/motions.json`. After a change there, rebuild. Raise the number in `web/look.json` with it. "Get her newest look" in the menu compares that number and fetches both from the public page into the data folder, and a copy that won't load is dropped. That works as long as material names and the skeleton stay the same; new materials need a new build.
- `sh private-look.sh <folder>` builds the app with a look that isn't in this repository: the folder holds only the files that differ, and they go over a copy in `build-private/`. `src/page/extras.js` is where such a look adds parts and light of its own, and `"own": true` in its `web/look.json` turns off fetching a look from the public page.
- Chats, memories and the encrypted key are in `%APPDATA%\companion`, not here.
- The app is unsigned, so Windows warns on first start. Anyone sharing it must pass on the voice model's licence, see CREDITS.txt.

Shared code: `src/moves.js` has every joint, the built-in moves and the plain commands. `src/renderer/body.js` turns joint values into a pose. `src/renderer/camera.js` is the browser's camera: drag orbits, scroll or pinch zooms, right-drag or two fingers slide the view, double-click resets. It has no limits, so it can pass through walls and the floor: see `gone()` in `room.js`. Set `inset` to the pixels that panels cover and she stays centred in the rest.

## Browser version

Movement: gestures, emotes, idling, talking, walking and sitting play recordings of real people (`web/motions.json`). `src/scenes.js` says which recording and face go with what, `src/renderer/acting.js` chooses between them, `src/renderer/clips.js` plays and blends them, and `src/renderer/body.js` adds looking, reaching, planted feet, face and described moves on top. To change the set, edit `motion/clips.txt` and run `motion/convert.py` (its first lines explain how). Acrobatics, jumps and salsa come from Carnegie Mellon's motion capture database by way of `motion/cmu.py`; those names start with `c_`. Without `motions.json` she falls back to computed moves.

`web/` is the page published as the Claude artifact "Companion". `sh build-web.sh` copies the shared files (`moves.js`, `prompts.js`, `body.js`, `look.js`, `camera.js`, `room.js` and the rest of `src/renderer`) into it before publishing. `web/mind.js` does chat, movement commands and memory with the viewer's own Claude account and their private storage, so no API key is needed.

Memory has four parts, all in the viewer's private storage: `chat` (every message), `memory` (facts), `past` (a short note per chat, with `covers` saying which messages it stands for) and `ahead` (things she wants to ask about). When someone returns after four hours, one call writes the note and her opening line. In a long chat, the older part gets its note in the background, so replies carry the notes plus the latest messages rather than everything. `web/recall.js` finds older messages on the page itself, by shared words, and adds the few that fit to the prompt. Forgetting a fact marks the messages about it `off`, so they stay readable but she no longer uses them. Forgetting a past chat deletes its messages.

A fact with a `day` ("MM-DD") comes round every year. She is told about it from a week ahead to three days after, and `marked` holds the last one she raised, so it comes up once a year. Something in `ahead` is offered only from two days before its date, one per visit, and `asked` stops it coming up twice. She marks both herself with a hidden `[[done: id]]`. The Memories page can edit every item.

Her personality belongs to the user. On a first visit she asks what they'd like her to be. When they tell her in chat, her reply ends with a hidden `[[be: …]]` or `[[name: …]]` tag, which `web/mind.js` saves to the same place as Settings, along with the version before it for "go back".

She replies in the language of the user's latest message, or keeps to one when told ("let's speak Spanish"). Each reply starts with a hidden `[[in: es]]` tag, which sets the language for her voice and the microphone (`web/language.js`). Buttons and menus are English only.

When the user opens the page after four hours or more, she greets them first, to suit their own clock and in her chosen personality (`welcomeBack` in `web/mind.js`). A greeting they never answered is replaced by the next one. "Speaks first" on the Memories page turns this off.

`web/manner.js` lets her pick up a little of how the user writes: emoji, message length, casual or tidy typing and favourite words. It is worked out on the page from their last 40 messages, with no extra Claude call and nothing extra saved. Her chosen personality always comes first. Emoji are shown but not spoken (`speakable` in `web/voice.js`).

`web/voice.js` is her voice. In the browser, claude.ai speaks and listens (the `tts` and `dictation` page capabilities) and never gives the page any sound, so the mouth is timed from the text and the playback position. `body.mouthShape` carries it to the face (see Her lips). `web/talk.js` keeps the conversation going: one press of Talk turns it on, and she listens again after each answer. That uses the browser's own speech recognition (the `speech` capability, Chrome or Edge). Where that is refused, such as in the Claude desktop app, it falls back to `dictation`, which needs a press for each turn.

Calls are Talk with the microphone left open while she speaks. `web/echo.js` drops her own words when the microphone picks them up, so only the viewer can interrupt her. The page can't filter the sound itself, so headphones work best. `web/delivery.js` sets the speed of each line and the pause before it. Calls need the browser's recognition, so Chrome or Edge.

She fills the window, and `aim()` in `web/app.js` frames her in whatever the current screen leaves clear. The screens (welcome, chat, store, memories, profile) are sections of `web/index.html`, switched by `go()`. `web/shop.js` holds the store. Everything in it works and is bought with play coins. The welcome page's sign-in buttons are still placeholders. There are no accounts and no payments, and nothing is collected.

The store's parts:
- `web/goods.js` lists every item, with its price, the camera spot that shows it and what Mira is told about it. To add an item, add a line here, something to show for it, and a picture in `web/shop/<id>.webp`.
- `web/wallet.js` holds the coins and what is owned and in use, saved in the user's own `wallet` document. `spend()` and `earn()` are for anything else that uses coins. Everyone starts with 1,000, gets 200 for a daily check-in (every seventh pays 300 more, and missed days cost nothing), 10 a message for up to 10 messages a day, and can add 500 free at any time. Returning an item gives back its price.
- `web/renderer/props.js` builds the pieces, accessories, jacket colours and effects. `Stage.show(ids)` shows exactly those. None of them adds a light to the scene.
- `MOODS` in `src/renderer/room.js` holds the lights sold as rooms.

`web/photo.js` is photo mode, opened from the Photo button. It hides everything outside `#stage`, holds her in a pose, and draws the framed part of the view again at 2400 pixels when the shutter is pressed. Its styles are settings on `Film` (`finish()` in `film.js`). Photos show only the 3D scene, and are saved to the user's device through the `downloads` capability, or as a normal download outside claude.ai. To add a pose, add a line to `POSES`; expressions come from `EXPRESSIONS` by themselves.

## Settings, shortcuts, tutorial and reset

- `web/settings.js` lists every setting. Graphics stay in the browser, because they belong to the device. The rest follows the user, in their own `settings` document. To add one, add a line there and a `settings.watch()` in `web/wiring.js`; a setting nothing works behind isn't shown. `web/options.js` is the screen. It is called `options` because claude.ai keeps `#settings` for itself.
- `web/keys.js` holds the shortcuts, which users can change. They rest while someone types, in a dialog, or with Ctrl, Alt or Command held.
- `web/tour.js` runs the tutorial, on a first visit or from Help and about. Its steps are in `web/wiring.js`.
- `web/vault.js` does backup, reset and undo. `PARTS` is the one list of what the page stores: a new list under `lists/` or a new browser storage key must be added there, while a single document beside `wallet` is found by itself. An erase first writes a copy to `lists/trash`, and goes no further if that fails. If it fails part way it puts everything back. Nothing else can write until the page reloads, and the copy can be undone for seven days.
- Mira can open these screens with a hidden `[[open: …]]` tag, but only the user can erase anything, by typing a word and confirming again.
- claude.ai's voice has no volume, so there is no slider for it.

## Blackjack

Mira sits at a table and deals, for the same play money as the store (`web/wallet.js`), never real money. `web/blackjack.js` holds the rules, `web/renderer/cards.js` draws the table, cards and chips, and `web/table.js` runs the game: buttons, spoken or typed moves (`heard()`), her hands, and what her chat is told about the hand. The code shuffles, deals and scores; her chat replies never decide a card. A bet is taken when cards are dealt and paid before the hand is acted out, and an unfinished hand is kept in the browser. `PLACE` in `cards.js` says where the table and the player's stool stand. She is moved only through `Body` (its reach joints), so another character with the same body class can deal too.

## The user's own character

The user can have a body and walk round the apartment, with Mira as someone else in the room. `src/renderer/you.js` holds all of it: `You` (keys, clicks, sitting, emotes, what Mira does about it, and `describe()`, which tells the chat where they both are), `Walker` (walking for either of them) and a `Body` with its own seat and a run. `src/renderer/floor.js` knows where people fit and finds ways round the furniture; `setFloor()` swaps it for another place. `FollowCamera.watch()` moves the camera between them. Zoomed right in, the same camera sees through their eyes (`within`). The choice is saved as `you` in the person document: man, woman or none. Until they choose, it is the man.

To rebuild the two characters: `python avatar/you.py <Rocketbox checkout> web/you man`, then `python motion/you.py read …` and `write …` (its first lines explain how), and the same for `woman`. `motion/you.txt` lists their recordings.

`web/music.js` plays the music she and the user listen to together, holds the panel for choosing it, answers plain requests ("play some jazz") at once, and tells her what is playing. She changes it with a hidden `[[music: …]]` tag. It gets quieter while she speaks or Talk is listening. `src/renderer/groove.js` adds a small sway in time with it, and `body.music` holds the beat for dances. The tracks are ours: `music/make.py` writes `web/music/*.mp3` and `web/tracks.js`, with a line for each section saying what can be heard. That is all she knows of the sound, so keep it true when you change the notes. Tracks are fetched only when played.

## Phones

`src/renderer/quality.js` picks a graphics level from the device: computers get `full`, phones and tablets `phone` or `low` (add `?level=phone` to try one on a computer). Phones download smaller copies of the characters and recordings (`*-phone.json`), made by `avatar/pack-phone.py` and opened by `src/renderer/unpack.js`. Run that script again whenever `character.json`, `motions.json` or a file in `web/you/` changes, and set `CHARACTER_BYTES` in `web/app.js`; `test/phone.test.js` fails if a copy is out of date. `web/phone.css` holds the upright and sideways layouts, `web/touch.js` the walking stick and the room for the on-screen keyboard, and `web/phonevoice.js` the phone's own voice, offered only where hers isn't and off until asked for.

## Her look

`avatar/` builds the character in Blender from the Microsoft Rocketbox avatars plus hair, eyes and a jacket made here: run `textures.py`, `face.py` (the close-up face pictures), `build.py`, then `pack.py`, then `node glb-to-gltf.mjs`. After that, set `CHARACTER_BYTES` in `web/app.js` to the size of `web/character.json`. `src/renderer/look.js` holds the lighting, `skin.js` how light behaves on her skin, eyes and hair, and `film.js` the camera finish. The face uses ARKit shape names plus `viseme_*`.

## Her wardrobe

The jacket is part of her model. Every other outfit is fetched when she first puts it on, and swapped for the last one in a single frame, so she is never seen changing. `web/goods.js` has each outfit's name, price and what people call it, `web/clothes.js` handles requests in chat and what she is told about her clothes, and `src/renderer/wardrobe.js` has the colours and the cloth material. What she wears is saved in the wallet, in the slot `outfit`. An outfit marked `reward` can't be bought: `wallet.grant(id)` gives it.

- A new colour of something that exists needs only an entry in `OUTFITS` (wardrobe.js), one in `goods.js`, and a picture at `web/shop/<id>.webp`.
- A new shape is cut in `wardrobe/pieces.py`, then `python wardrobe/build.py <Rocketbox checkout> web/character.json web/wardrobe <name>`. It needs Blender from pip (`bpy`), numpy, scipy and pillow. It stops with an error if skin that should always be covered would show.
- The clothes are cut to her body, joints and neck. After changing any of these, run build.py again with no names. They hide the meshes named `brocade`, `buttons`, `trousers` and `hands`, and hang on the skeleton of the one named `skin`, so keep those names.
- **Travelling clothes** (`traveller`) go on by themselves in Hollowmere and come off on leaving, unless something else is chosen there: `packFor()` and `outfitNow()` in `web/clothes.js`. Nothing is saved.
- The user's own characters get the same cut over what they already wear: `python wardrobe/build.py <Rocketbox checkout> web/you/man.json web/wardrobe`, and again with `woman.json`. Their clothes underneath are hidden by the `covers` list in the file. Run it again if man.json or woman.json changes. Colours are in `YOURS` in wardrobe.js.

## Her lips

`src/lipsync.js` turns words into speech sounds, gives each a length, and says where the mouth is at any moment, in millimetres (`mouthAt`). Neighbouring sounds share the mouth, lips round early for "oo", and always meet on m, b and p. English comes from `web/words.txt` (28,000 common words from the CMU Pronouncing Dictionary, leaving out those the spelling rules get right), other languages from spelling rules. `src/renderer/lips.js` measures how far each of the face's shapes moves the lips when she loads, and works out the weights from that, so a reshaped or new face with ARKit shape names needs no new numbers; for other names pass `names`.

Timing depends on the voice. claude.ai's voice gives no audio, so sound lengths are averages measured from recorded speech, corrected by the pace she turns out to have. A voice that gives its own timing can use `timed()`, and one that gives only its audio can use `fitToSound(track(text), samples, rate)`: set the result as the line's track. Against a speech aligner on 78 recorded lines, fitted sounds were typically 10 to 20 ms off, and estimated ones about 100 ms on short lines and 180 ms on long ones.

## Her apartment

Everything in it is made here, with no outside models or pictures. `room/city.py` renders the city as two panoramas, and `room/build.py` models the apartment in Blender, bakes its lighting, and writes `web/room/` (add `--draft` for a quick look, `--look` for pictures without baking, `--only=kitchen,games` for some of the rooms). The rooms take about 20 minutes in all:

    pip install bpy numpy pillow opencv-python-headless
    python room/city.py /tmp/room && python room/build.py /tmp/room web/room

`src/renderer/room.js` draws it. The light on the room is already in its pictures, so only she and the floor use live lights. The rain, the view through the wet glass and the reflections are worked out in shaders. The sides of the room dissolve as the camera passes them, and the city goes all the way round outside. `ROOM` holds the size of the living room and `SEAT` the sofa: keep both in step with `build.py`.

### The rooms

There are five: the living room, a kitchen, a bedroom, a balcony and a games room, joined by open doorways. The user walks anywhere, and the Do list, or asking her ("let's go to the balcony"), takes them both. She can suggest it herself with a hidden `[[room: ...]]` tag.

- `room/rooms.py` models the four newer rooms, and each is baked into its own files. The living room loads first and the others follow one at a time. Phones shrink their pictures.
- `ROOMS` in `room.js` holds the size of each. A wall between the camera and whoever it follows dissolves (`openSides`), and clicks and store objects follow the same answer (`goneAt`).
- `floor.js` holds the furniture, the walls between the rooms, the doorways and the seats. The route finder goes through the doorways by itself.
- `web/rooms.js`: where each of them stands in a room, what she knows about it, and which requests count as asking to go. `web/touchables-rooms.js`: what can be clicked there.
- `arcades.js` draws the two arcade screens. The blue one, Night Maze, only plays itself.
- Star Drift, the red arcade machine: `src/stardrift.js` is the game and how Mira plays it, `web/arcadegame.js` the turns; `arcades.js` draws it on the machine’s screen.
- Darts: `web/darts.js` has the scoring and what Mira aims at, `web/dartsgame.js` the turns and the throwing, `web/renderer/dartboard.js` the face of the board and the darts.
- Pool: `web/pool.js` has the balls, the rules and how Mira picks a shot (`npm test` plays whole games); `web/poolgame.js` is the evening itself, with the turns, the aiming and what she says; `web/renderer/pool-table.js` draws the balls, cues and aiming line. The table’s size is in `room/rooms.py` and has to match `pool.js`.
- Outings, films, books and cards happen in the living room, and they go back there first.

To add a room: model it in `rooms.py`, add its box to `ROOMS`, its furniture and walls to `floor.js`, a spot to `SPOTS`, and what can be clicked. `test/rooms.test.js` checks that everything can be reached.

### Things to do there

`web/activities.js` holds what she and the user can do together: make a drink, cook, look at the city, read, water the plants, watch a film, draw, stretch, and play rock paper scissors. Each starts from the Do button, a click on its object, or a request in chat (`asked()`), and each is one async function that waits on the 3D clock and can be stopped at any point. While one is going on, `describe()` tells her what is happening, so she can talk about it; she can start one herself with a hidden `[[do: ...]]` tag. Finishing one sends a `companion:did` event, which achievements use.

`web/renderer/hands.js` puts her hands and eyes where the work is, `things.js` makes the objects, and `pictures.js` has the drawings and the three short silent films, all made here. The reading texts are in the public domain. If you move furniture, check the places to stand in `ACTIVITIES`; the tests check them against the floor plan with everything from the store out.

### Clicking anything

Everything in the apartment, on the beach and at the café can be clicked or tapped, and so can Mira, Ruby and the user's own character. Mira looks at it, turns if it is behind her, makes a small move and says a line. Clicking a seat also sits the user down, the record player plays or stops the music, and what belongs to an activity starts it.

- `web/touchables.js`: the list for each place: where a thing is (boxes in metres), the moves, and lines for when there is no line from the model. To make something new clickable, add an entry here.
- `web/renderer/reach.js`: finds what is under the pointer. Each place is one large mesh, so its triangles are shared out over the boxes once, the first time someone points at something. Clicks therefore follow the real shapes, and the floor between them still means walking. It also draws the soft glow under the mouse. On a touch screen the glow is a short flash, and a tap within 10 pixels of something small counts as on it.
- `web/react.js`: what she does about it. `mind.notice()` asks the quick model for a line of her own at most every 9 seconds, and the ready lines cover the rest. These lines are not saved in the chat, but she knows the last few when the user answers.
- Boxes have to follow the scenery: `test/touchables.test.js` fails when a box no longer has anything in it.

## Achievements

`web/achievements.js` holds the list, what counts towards each, and its reward: play coins, or something from `goods.js`. Any part of the page reports what was done with `dispatchEvent(new CustomEvent('companion:did', { detail: { what, id } }))`. To add one, add a line to `ACHIEVEMENTS`. A reward that isn't in `goods.js` yet is remembered and handed over once it is. They are only for trying things: never for hours, days in a row or spending.

## Going out

"Go out" on the page, or asking her in chat, takes the two of you to a beach at sunset or a rooftop café at dusk. Everything there is made here, with no outside models or pictures.

    python places/sky.py /tmp/places && python places/beach.py /tmp/places web/beach && python places/cafe.py /tmp/places web/cafe

`places/` paints the skies, models each place in Blender and bakes its light (add `--draft` for a quick look). `src/renderer/places.js` fetches a place when someone goes there, puts the apartment and its light away, and frees the memory on leaving. `beach.js` and `cafe.js` draw them: the sea, the wind, the fire and the candles are worked out in shaders. In both, her seat stands where the sofa stands at home, so sitting works the same way. At the café, the bar melts away when the camera looks in from behind it, so the camera stays free. `web/outings.js` holds the requests that are acted on at once and what she is told about where she is; she can take you somewhere herself with a hidden `[[go: beach]]` tag. Other parts of the page can use `place.id` and `onPlace(fn)`.

## The adventure world

"Hollowmere" under "Go out", or asking for it, is a small open world of 300 by 300 metres: a village with a tavern to walk into, a stream with a bridge, a lake, woods, hills and a ruined watchtower. The two of them can ride there, sit by the tavern fire and take quests from the notice board.

- `src/renderer/land.js` is the map: heights, roads, buildings, trees, seats and what blocks the way. Everything else reads it. `floor.js` measures a place this wide in 30 cm squares and lifts people onto the ground (`groundAt`); bodies are still posed on a flat floor at 0, and `Body.lift()` moves them afterwards.
- `adventure/village.py` builds the buildings in Blender and bakes their light (about 3 minutes, `--quick` for a look), `textures.py` packs the surfaces and the sky, `leaves.py` paints the leaves, and `horse.py` fits out the horse. `src/renderer/adventure.js` draws it all: ground, grass, trees, water, fire and the tavern walls that melt away for the camera.
- `src/renderer/horse.js` moves the horses: walk, trot and canter are worked out from when each hoof leaves the ground. `seat()` puts a person in the saddle. `web/riding.js` gets them on and off, steers, and keeps her horse beside the user's.
- `web/quests.js` holds the quests and what stands in the world for them. Progress is kept in the user's `adventure` document. Coins are play coins, once for each quest.
- `web/adventure.js` ties it to the page. E does what is nearest: the quest, a horse, the notice board, then sitting down. Riding, the tavern and the board are activities with `place: 'adventure'` in `web/activities.js`.

## Ruby

Ruby is Mira's dog, in the browser version. `dog/convert.py` reshapes the dog from dm_control (Apache 2.0) and paints her coat from noise, then writes `web/dog/`; its first lines say how to run it. `src/renderer/dog.js` holds everything else: her fur, how she stands and walks, what she does when left alone (`decide`), and Mira petting her (`Petting`). In `web/app.js`, `tellDog('here')` gives her an instruction (the names are in `Dog.do`), and `tellDog('pet')` has Mira pet her. `askOfDog` picks out messages meant for her, and Mira can use tags such as `[[ruby: here]]`. She walks with `floor.js`, so a new piece of furniture there keeps her out of it; `setBlock` adds one for a while. She isn't in the Windows app yet.
