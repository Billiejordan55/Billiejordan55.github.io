#!/bin/sh
# Puts the shared files beside the web page, ready to publish the web/ folder.
set -e; cd "$(dirname "$0")"
cp src/stardrift.js src/moves.js src/prompts.js src/scenes.js src/feeling.js src/lipsync.js src/looks.js web/; cp src/renderer/body.js src/renderer/look.js src/renderer/skin.js src/renderer/film.js src/renderer/camera.js src/renderer/motion.js src/renderer/lips.js src/renderer/quality.js src/renderer/unpack.js src/renderer/hair.js src/renderer/clips.js src/renderer/acting.js src/renderer/rhythm.js src/renderer/room.js src/renderer/arcades.js src/renderer/calm.js src/renderer/floor.js src/renderer/places.js src/renderer/beach.js src/renderer/cafe.js src/renderer/adventure.js src/renderer/land.js src/renderer/horse.js src/renderer/you.js src/renderer/groove.js src/renderer/record.js src/renderer/dog.js src/renderer/wardrobe.js src/renderer/maker.js web/renderer/
cp CREDITS.txt web/CREDITS.txt
