# Companion look test

Shows one MetaHuman, styled as Mira, on a GTX 1080 and measures how she runs. Needs Unreal Engine 5.8 with the
**MetaHuman Creator Core Data** option. The scripts were written without Unreal at hand, so expect to fix small things on the first run.

**Pass:** 30 frames a second at 1080p, under 7 GB of graphics memory, and Jordan likes how it looks.

## Steps

1. `Scripts/check_pc.ps1` reports the card, memory, disk space and Unreal install. Read-only.
2. Copy this folder to the PC and open `CompanionLookTest.uproject`. The first start compiles shaders and can take a long time.
3. In the editor's console, `py "<project>/Scripts/make_mira.py" list`. Choose a preset, fill in `Scripts/mira.json`, then run `create`.
4. Style her in MetaHuman Creator (below), save and close it, then run `cloud` and `build`. `cloud` needs Jordan to sign in to Epic.
5. Put the assembled blueprint in `mira.json` and check that the idle animations in it exist, then run `Scripts/build_scene.py`.
6. Close the editor and run `Scripts/measure.ps1`. Pictures and `results.csv` land in `Saved/LookTest`.

Epic's own examples for each call are in `Engine/Plugins/MetaHuman/MetaHumanCharacter/Content/Python/examples/`. They win over these scripts where the two differ.

## Mira

- Early 20s and clearly adult, with an original face. Start from a preset, change it, and don't match any real person. The film still Jordan shared is for style and mood only.
- Hazel eyes. Natural skin with visible pores, faint freckles and little makeup.
- Dark brown hair, loosely tied up, with a wispy fringe and loose strands. Use the closest hair in the wardrobe.
- High-collared gold, black and red brocade jacket. The wardrobe has one garment, the default one, so this test uses that in a dark colour. The jacket has to be made separately.
- Dim, cool light with a warm rim (`Scripts/build_scene.py`).

## On a PC with 16 GB of memory

Epic recommends 32 GB for making MetaHumans, so work in the lightest way first.

- Close browsers and everything else, and let Windows manage the page file. Keep at least 30 GB free on its drive.
- Run each stage of `make_mira.py` in a freshly started editor, and close MetaHuman Creator before `build`.
- Request 2K skin textures rather than 4K or 8K. Build at `MEDIUM` first, and try `HIGH` only after that works.
- If `build` still runs out of memory, build and package her on a rented PC, then run the packaged app here.

## If it's too slow

Change one thing at a time and measure again: hair cards instead of strands, `build_quality` to `LOW`, fewer shadow-casting lamps,
then `r.ScreenPercentage` 75. If graphics memory is the limit, lower `r.Streaming.PoolSize`.
