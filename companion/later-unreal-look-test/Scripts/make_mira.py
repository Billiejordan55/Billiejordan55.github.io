"""Creates Mira as a MetaHuman. Run one stage at a time inside the Unreal editor:

    py "<project>/Scripts/make_mira.py" list | create | cloud | build

list    shows the presets, hair and clothing that are installed
create  copies the preset named in mira.json and varies the face
cloud   asks Epic's service for the face rig and skin textures (opens an Epic sign-in the first time)
build   assembles the version that runs in real time

Skin, eyes, hair and clothes are set in MetaHuman Creator between "create" and "cloud".
"""
import json
import os
import random
import sys

import unreal

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "mira.json")) as f:
    CFG = json.load(f)

ASSETS = unreal.EditorAssetLibrary
CHARACTER = f"{CFG['character_folder']}/{CFG['character_name']}"


def subsystem():
    return unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)


def load_character():
    character = unreal.load_asset(CHARACTER)
    if not character:
        raise RuntimeError(f"{CHARACTER} doesn't exist yet. Run the create stage first.")
    return character


def edit(character, change):
    editor = subsystem()
    if not editor.try_add_object_to_edit(character):
        raise RuntimeError("Close Mira in MetaHuman Creator, then run this again.")
    try:
        change(editor)
    finally:
        editor.remove_object_to_edit(character)
    ASSETS.save_loaded_asset(character)


def list_assets():
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    registry.wait_for_completion()
    for data in registry.get_all_assets():
        kind = str(data.asset_class_path.asset_name)
        if kind in ("MetaHumanCharacter", "MetaHumanWardrobeItem"):
            unreal.log(f"MIRA {kind} {data.package_name}")


def create():
    if ASSETS.does_asset_exist(CHARACTER):
        raise RuntimeError(f"{CHARACTER} already exists. Rename it first to start again.")
    if not CFG["preset"]:
        raise RuntimeError("Set preset in mira.json to one of the characters shown by the list stage.")
    character = ASSETS.duplicate_asset(CFG["preset"], CHARACTER)
    if not character:
        raise RuntimeError(f"Could not copy {CFG['preset']}")
    amount = CFG["face_variation"]

    def vary_face(editor):
        # Blends away from the preset, so that she isn't one of Epic's stock faces.
        rnd = random.Random(CFG["face_seed"])
        coefficients = [c + rnd.gauss(0, amount) for c in editor.get_face_model_coefficients(character)]
        editor.set_face_model_coefficients(character, coefficients)
        editor.commit_face_state(character)

    if amount:
        edit(character, vary_face)
    else:
        ASSETS.save_loaded_asset(character)
    unreal.log(f"MIRA created {CHARACTER}")


def cloud():
    character = load_character()

    def request(editor):
        textures = unreal.MetaHumanCharacterTextureRequestParams()
        textures.set_editor_property("blocking", True)
        textures.set_editor_property("report_progress", False)
        editor.request_texture_sources(character, textures)
        rig = unreal.MetaHumanCharacterAutoRiggingRequestParams()
        rig.set_editor_property("rig_type", unreal.MetaHumanRigType.JOINTS_AND_BLENDSHAPES)
        rig.set_editor_property("blocking", True)
        rig.set_editor_property("report_progress", False)
        editor.request_auto_rigging(character, rig)

    edit(character, request)


def build():
    character = load_character()

    def assemble(editor):
        if not editor.can_build_meta_human(character, True):
            raise RuntimeError("Mira can't be built yet. The reason is in the log above.")
        params = unreal.MetaHumanCharacterEditorBuildParameters()
        params.set_editor_property("pipeline_type", unreal.MetaHumanDefaultPipelineType.OPTIMIZED)
        params.set_editor_property("pipeline_quality", getattr(unreal.MetaHumanQualityLevel, CFG["build_quality"]))
        editor.build_meta_human(character, params)

    edit(character, assemble)
    unreal.log("MIRA build finished")


STAGES = {"list": list_assets, "create": create, "cloud": cloud, "build": build}
if len(sys.argv) != 2 or sys.argv[1] not in STAGES:
    raise SystemExit("Choose one stage: " + ", ".join(STAGES))
STAGES[sys.argv[1]]()
