"""
Blender Python Script: Aerodynamic Buttressed Tower (Hand-Build Simplified Version)
Course: SIT Physics 1 — Sheet A-101 (36 cm tall, 24 × 24 cm footprint)

Usage (headless):
  blender --background --python scripts/blender_build_tower.py

Or open in Blender's Scripting tab and click Run Script.
Exports:
  - export/buttressed_tower_blender_215mm.stl (Z-up, mm, scaled to 215 mm tall)
  - export/buttressed_tower_blender.glb       (meters)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

# Parameters (in cm)
HEIGHT = 36.0
BASE_WIDTH = 24.0
CORE_WIDTH = 9.0
FLARE_HEIGHT = 22.0
FLARE_EXP = 1.85
PAD_SIZE = 5.0
PAD_HEIGHT = 1.1
BRACE_LEVELS = 4

def buttress_r(y):
    venturi_offset = 1.65
    r_core = CORE_WIDTH / 2.0 + venturi_offset
    r_base = BASE_WIDTH / 2.0 - PAD_SIZE * 0.42
    if y <= FLARE_HEIGHT:
        t = max(0.0, min(1.0, 1.0 - y / FLARE_HEIGHT))
        return r_core + (r_base - r_core) * (t ** FLARE_EXP)
    crown_start = HEIGHT - 6.2
    if y > crown_start:
        u = (y - crown_start) / (HEIGHT - crown_start)
        return r_core + 2.4 * (u ** 2.05)
    return r_core

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def add_box(name, size_xyz, loc_xyz, mat=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc_xyz)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size_xyz
    bpy.ops.object.transform_apply(scale=True)
    if mat:
        obj.data.materials.append(mat)
    return obj

def add_strut(name, p1, p2, thick=0.35, mat=None):
    v1 = Vector(p1)
    v2 = Vector(p2)
    diff = v2 - v1
    length = diff.length
    if length < 1e-4:
        return None
    mid = (v1 + v2) * 0.5
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=mid)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (thick, thick, length)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(diff.normalized())
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    return obj

def build_buttress_leg(name, sx, sy, mat=None, steps=22):
    bm = bmesh.new()
    rings = []
    inv_sqrt2 = 1.0 / math.sqrt(2.0)
    rx, ry = sx * inv_sqrt2, sy * inv_sqrt2
    tx, ty = -ry, rx
    profile = [(0.5, -0.35), (0.5, 0.35), (-0.5, 0.35), (-0.5, -0.35)]
    for i in range(steps + 1):
        s = i / steps
        z = PAD_HEIGHT * 0.65 + s * (HEIGHT - PAD_HEIGHT * 0.65)
        r = buttress_r(z)
        cx, cy = sx * r, sy * r
        rad_thick = 2.65 * (1.0 - 0.42 * s)
        tang_w = 2.25 * (1.0 - 0.36 * s)
        ring = []
        for pr, pt in profile:
            vx = cx + rx * pr * rad_thick + tx * pt * tang_w
            vy = cy + ry * pr * rad_thick + ty * pt * tang_w
            ring.append(bm.verts.new((vx, vy, z)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for j in range(4):
            jn = (j + 1) % 4
            bm.faces.new((rings[i][j], rings[i][jn], rings[i+1][jn], rings[i+1][j]))
    bm.faces.new(reversed(rings[0]))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj

def make_mat(name, rgba, rough=0.6, metal=0.0):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    return m

def main():
    clear_scene()
    mat_conc = make_mat("Concrete", (0.90, 0.92, 0.95, 1.0), rough=0.78)
    mat_glass = make_mat("BlueGlass", (0.24, 0.50, 0.72, 1.0), rough=0.14, metal=0.15)
    mat_steel = make_mat("Steel", (0.82, 0.85, 0.89, 1.0), rough=0.35, metal=0.65)

    roof_eave = HEIGHT - 2.3
    # Central core
    add_box("CoreShaft", (CORE_WIDTH, CORE_WIDTH, roof_eave), (0, 0, roof_eave / 2.0), mat_glass)

    # Corner pads & base beams
    pad_c = BASE_WIDTH / 2.0 - PAD_SIZE / 2.0
    for id_, sx, sy in [("NE", 1, 1), ("NW", -1, 1), ("SW", -1, -1), ("SE", 1, -1)]:
        add_box(f"Pad_{id_}", (PAD_SIZE, PAD_SIZE, PAD_HEIGHT), (sx * pad_c, sy * pad_c, PAD_HEIGHT / 2.0), mat_conc)
        build_buttress_leg(f"Buttress_{id_}", sx, sy, mat_conc)

    span = BASE_WIDTH - PAD_SIZE
    add_box("Beam_N", (span, 0.8, 0.72), (0, pad_c, 0.36), mat_conc)
    add_box("Beam_S", (span, 0.8, 0.72), (0, -pad_c, 0.36), mat_conc)
    add_box("Beam_E", (0.8, span, 0.72), (pad_c, 0, 0.36), mat_conc)
    add_box("Beam_W", (0.8, span, 0.72), (-pad_c, 0, 0.36), mat_conc)

    # X-bracing across open Venturi slots (4 faces, 4 tiers)
    y0_all, y1_all = 7.6, roof_eave - 0.5
    hc = CORE_WIDTH / 2.0
    for face_id, axis, sdir in [("Front", "y", -1), ("Back", "y", 1), ("Right", "x", 1), ("Left", "x", -1)]:
        for side in (-1, 1):
            for lv in range(BRACE_LEVELS):
                z0 = y0_all + (lv / BRACE_LEVELS) * (y1_all - y0_all)
                z1 = y0_all + ((lv + 1) / BRACE_LEVELS) * (y1_all - y0_all)
                r0, r1 = buttress_r(z0), buttress_r(z1)
                def pt(lat, z, out):
                    return (lat, sdir * out, z) if axis == "y" else (sdir * out, lat, z)
                add_strut(f"XBrace_{face_id}_{side}_{lv}_A", pt(side * hc, z0, hc), pt(side * r1, z1, hc + 0.3), 0.34, mat_steel)
                add_strut(f"XBrace_{face_id}_{side}_{lv}_B", pt(side * hc, z1, hc), pt(side * r0, z0, hc + 0.3), 0.34, mat_steel)

    os.makedirs("export", exist_ok=True)
    # Export GLB in meters (1 cm = 0.01 m)
    bpy.ops.object.select_all(action='SELECT')
    for obj in bpy.context.selected_objects:
        obj.scale = (0.01, 0.01, 0.01)
    bpy.ops.export_scene.gltf(filepath="export/buttressed_tower_blender.glb", export_format='GLB')

    # Scale to 215 mm tall for STL export (0.215 / 0.36 = 0.5972)
    stl_scale = 215.0 / HEIGHT / 0.01
    for obj in bpy.context.selected_objects:
        obj.scale = (0.01 * stl_scale, 0.01 * stl_scale, 0.01 * stl_scale)
    bpy.ops.wm.stl_export(filepath="export/buttressed_tower_blender_215mm.stl")
    print("Exported Blender STL (215 mm) and GLB.")

if __name__ == "__main__":
    main()
