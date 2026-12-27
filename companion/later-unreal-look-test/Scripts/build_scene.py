"""Builds three test levels around the finished Mira: close-up, portrait and full length.

    py "<project>/Scripts/build_scene.py"

Set "blueprint" in mira.json to the assembled character first. Running it again replaces the levels.
Unreal's MetaHumans face +Y, so the camera stands on +Y and looks back at her. Lengths are in centimetres.
"""
import json
import math
import os

import unreal

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "mira.json")) as f:
    CFG = json.load(f)

ACTORS = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
LEVELS = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
FOLDER = "/Game/LookTest"

# name: (distance, lens in mm, camera height relative to the eyes, height it aims at relative to the eyes)
SHOTS = {
    "Mira_Close": (75, 85, -2, -4),
    "Mira_Portrait": (170, 85, -4, -14),
    "Mira_Full": (430, 50, -45, -72),
}


def aim(start, target):
    return unreal.MathLibrary.find_look_at_rotation(start, target)


def set_props(thing, **values):
    for name, value in values.items():
        thing.set_editor_property(name, value)


def add_mira():
    blueprint = unreal.load_asset(CFG["blueprint"]) if CFG["blueprint"] else None
    if not blueprint:
        raise RuntimeError("Set blueprint in mira.json to the assembled character, such as /Game/MetaHumans/Mira/BP_Mira")
    mira = ACTORS.spawn_actor_from_object(blueprint, unreal.Vector(0, 0, 0))
    for sync in mira.get_components_by_class(unreal.LODSyncComponent):
        sync.set_editor_property("forced_lod", 0)
    meshes = {c.get_name(): c for c in mira.get_components_by_class(unreal.SkeletalMeshComponent)}
    for part, path in CFG["idle_animations"].items():
        animation = unreal.load_asset(path)
        if not animation or part not in meshes:
            raise RuntimeError(f"Could not play {path} on {part}. Her parts are {', '.join(meshes)}.")
        play = unreal.SingleAnimationPlayData(anim_to_play=animation, saved_looping=True, saved_playing=True, saved_play_rate=1.0)
        set_props(meshes[part], animation_mode=unreal.AnimationMode.ANIMATION_SINGLE_NODE, animation_data=play)
    return mira


def eye_height(mira):
    if CFG["eye_height_cm"]:
        return CFG["eye_height_cm"]
    for mesh in mira.get_components_by_class(unreal.SkeletalMeshComponent):
        if mesh.get_name() == "Face" and mesh.does_socket_exist("FACIAL_L_Eye"):
            return mesh.get_socket_location("FACIAL_L_Eye").z
    raise RuntimeError("Could not find her eyes. Set eye_height_cm in mira.json.")


def add_lamp(label, position, target, size, color, lumens):
    lamp = ACTORS.spawn_actor_from_class(unreal.RectLight, position, aim(position, target))
    lamp.set_actor_label(label)
    light = lamp.get_component_by_class(unreal.RectLightComponent)
    light.set_mobility(unreal.ComponentMobility.MOVABLE)
    set_props(
        light,
        intensity_units=unreal.LightUnits.LUMENS,
        intensity=lumens,
        light_color=unreal.Color(r=color[0], g=color[1], b=color[2], a=255),
        source_width=size[0],
        source_height=size[1],
        attenuation_radius=900.0,
        # Light passing through ears, nostrils and the edges of the hair
        transmission=True,
    )


def add_lights(eye):
    face = unreal.Vector(0, 8, eye - 5)
    add_lamp("Key, soft and cool", unreal.Vector(110, 150, eye + 55), face, (110, 110), (196, 214, 255), 420)
    add_lamp("Fill, dim", unreal.Vector(-170, 140, eye), face, (160, 160), (150, 178, 210), 70)
    add_lamp("Rim, warm", unreal.Vector(-85, -120, eye + 45), face, (35, 90), (255, 176, 104), 900)
    add_lamp("Rim, warm, other side", unreal.Vector(95, -110, eye + 25), face, (25, 80), (255, 190, 130), 420)
    wall = unreal.Vector(120, -330, eye)
    add_lamp("Wall glow", unreal.Vector(220, -170, eye + 60), wall, (60, 160), (120, 150, 165), 260)


def add_room():
    cube = unreal.load_asset("/Engine/BasicShapes/Cube")
    material = unreal.load_asset("/Engine/BasicShapes/BasicShapeMaterial")
    for label, position, scale in (
        ("Floor", (0, 0, -5), (12, 12, 0.1)),
        ("Back wall", (0, -340, 200), (12, 0.1, 5)),
    ):
        block = ACTORS.spawn_actor_from_object(cube, unreal.Vector(*position))
        block.set_actor_label(label)
        block.set_actor_scale3d(unreal.Vector(*scale))
        block.static_mesh_component.set_material(0, material)


def add_camera(shot, eye):
    distance, lens, height, aim_height = shot
    position = unreal.Vector(distance * math.sin(math.radians(8)), distance * math.cos(math.radians(8)), eye + height)
    camera = ACTORS.spawn_actor_from_class(unreal.CineCameraActor, position, aim(position, unreal.Vector(0, 0, eye + aim_height)))
    camera.set_editor_property("auto_activate_for_player", unreal.AutoReceiveInput.PLAYER0)
    lens_component = camera.get_cine_camera_component()
    focus = unreal.CameraFocusSettings(focus_method=unreal.CameraFocusMethod.MANUAL, manual_focus_distance=distance - 9)
    set_props(
        lens_component,
        filmback=unreal.CameraFilmbackSettings(sensor_width=36.0, sensor_height=20.25),
        focus_settings=focus,
        current_focal_length=float(lens),
        current_aperture=4.0,
    )


def add_grade():
    volume = ACTORS.spawn_actor_from_class(unreal.PostProcessVolume, unreal.Vector(0, 0, 0))
    volume.set_editor_property("unbound", True)
    settings = volume.get_editor_property("settings")
    for name, value in {
        "auto_exposure_method": unreal.AutoExposureMethod.AEM_MANUAL,
        "auto_exposure_apply_physical_camera_exposure": False,
        "auto_exposure_bias": CFG["exposure"],
        "bloom_intensity": 0.35,
        "vignette_intensity": 0.45,
        "film_grain_intensity": 0.15,
        "motion_blur_amount": 0.0,
    }.items():
        settings.set_editor_property("override_" + name, True)
        settings.set_editor_property(name, value)
    volume.set_editor_property("settings", settings)


def build(name, shot):
    path = f"{FOLDER}/{name}"
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        # An open level can't be replaced, so empty it instead.
        LEVELS.load_level(path)
        ACTORS.destroy_actors(ACTORS.get_all_level_actors())
    elif not LEVELS.new_level(path):
        raise RuntimeError(f"Could not create {path}")
    mira = add_mira()
    eye = eye_height(mira)
    add_room()
    add_lights(eye)
    add_camera(shot, eye)
    add_grade()
    # The player's own (visible) body starts out of sight, under the floor.
    ACTORS.spawn_actor_from_class(unreal.PlayerStart, unreal.Vector(0, 0, -3000))
    LEVELS.save_current_level()
    unreal.log(f"MIRA built {path}, eyes at {eye:.1f} cm")


for shot_name, shot_values in SHOTS.items():
    build(shot_name, shot_values)
