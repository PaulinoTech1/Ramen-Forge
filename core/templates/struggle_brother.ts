// The Struggle Brother (Hero Unique NPC, v1):
// A signature higher-vertex NPC (~18,000 engine vertices — more detailed than
// every other NPC) who pushes a fully sculpted spoked wheelchair carrying a
// seated vintage porcelain doll. Supports full Stage-2 animation (pushing
// stride, breathing idle, spinning wheel spokes and subtle doll bob).
import type { IndexedMesh, Vec2, Vec3 } from '../geom';
import { appendMesh, emptyMesh, polygon, tube } from '../geom';
import type { MaterialDoc, PartDoc } from '../doc';
import { P, T, mat, type Template } from './types';
import { animePlayer, buildPlayer, playerMaterials, presetParams, type PlayerPreset } from './anime_player';
import { sculptedAnimeHeadConsole } from '../sculpt';
import type { Pose } from '../anim';

const STRUGGLE_PRESET: PlayerPreset = {
  id: 'npc_struggle_brother',
  slot: 125,
  name: 'The Struggle Brother',
  blurb: 'a strong, weathered Black man who pushes a worn wheelchair carrying a cherished vintage doll through the city alleys',
  identity: [0.20, 0.22, 0.26],   // weathered charcoal street coat
  secondary: [0.44, 0.38, 0.32],  // faded warm-taupe lining
  hair: [0.06, 0.05, 0.05],       // jet-black textured hair & beard
  iris: [0.20, 0.12, 0.08],       // deep warm brown eyes
  band: [0.24, 0.22, 0.20],       // dark knit cap / trim
  shoes: [0.22, 0.16, 0.12],      // scuffed dark leather work boots
  pants: [0.10, 0.11, 0.14],
  params: {
    height: 1.12, headSize: 1.02, build: 0.0, shoulderWidth: 1.26, legLength: 0.96,
    eyeSize: 0.74, smile: 0.08, blush: 0, hairStyle: 3, hairSpikiness: 0.5, hairVolume: 1.02, bangs: 0.5,
    headwear: 0, headbandTails: 0, apron: 0, heldItem: 0, energy: 0.5, stride: 0.4, detail: 1.0,
  },
};

export function struggleBrotherMaterials(): Record<string, MaterialDoc> {
  const base = playerMaterials(STRUGGLE_PRESET);
  base.skin = { ...base.skin, color: [0.36, 0.22, 0.14], roughness: 0.64 };
  base.mouth = { ...base.mouth, color: [0.26, 0.14, 0.11], roughness: 0.65 };
  return {
    ...base,
    chrome: mat('chrome', 'Wheelchair steel frame', [0.76, 0.79, 0.84], { roughness: 0.22, metalness: 0.88, texture: 'metal' }),
    tire: mat('tire', 'Wheelchair rubber tire', [0.10, 0.10, 0.12], { roughness: 0.88 }),
    leather: mat('leather', 'Wheelchair padded leather', [0.16, 0.14, 0.16], { roughness: 0.62 }),
    grip: mat('grip', 'Rubber push handle', [0.18, 0.14, 0.14], { roughness: 0.82 }),
    dollPorcelain: mat('dollPorcelain', 'Doll porcelain skin', [0.98, 0.93, 0.90], { roughness: 0.28, texture: 'glass' }),
    dollDress: mat('dollDress', 'Doll vintage dress', [0.76, 0.18, 0.28], { roughness: 0.74 }),
    dollLace: mat('dollLace', 'Doll white lace', [0.97, 0.95, 0.92], { roughness: 0.82 }),
    dollHair: mat('dollHair', 'Doll golden curls', [0.88, 0.68, 0.28], { roughness: 0.45 }),
    dollRibbon: mat('dollRibbon', 'Doll satin ribbon', [0.86, 0.12, 0.20], { roughness: 0.40 }),
    dollEye: mat('dollEye', 'Doll glass eye', [0.14, 0.36, 0.72], { roughness: 0.12, texture: 'glass' }),
  };
}

/** Build a high-detail 3D spoked wheelchair wheel (toroidal tire + rim + 8 radial spokes). */
function spokedWheel(radius: number, tireR: number, spokes = 8): IndexedMesh {
  let mesh = emptyMesh();
  // Outer rubber tire ring via closed circular tube (24 segments around circumference, 8-sided tube)
  const seg = 18;
  const ringPath: Vec3[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    ringPath.push([0, Math.sin(a) * radius, Math.cos(a) * radius]);
  }
  mesh = appendMesh(mesh, tube({ path: ringPath, radii: [tireR], sides: 6, capStart: false, capEnd: false }));
  // Radial steel spokes
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    mesh = appendMesh(mesh, tube({
      path: [[0, 0, 0], [0, Math.sin(a) * (radius - tireR * 0.6), Math.cos(a) * (radius - tireR * 0.6)]],
      radii: [0.008, 0.006], sides: 4, capStart: false, capEnd: false,
    }));
  }
  return mesh;
}

/** Build gleaming metallic hand push-rim mounted just outside the main wheel. */
function pushRim(radius: number): IndexedMesh {
  const seg = 16;
  const path: Vec3[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    path.push([0, Math.sin(a) * radius, Math.cos(a) * radius]);
  }
  return tube({ path, radii: [0.009], sides: 6, capStart: false, capEnd: false });
}

function buildStruggleBrother(p: Record<string, any>): PartDoc[] {
  const pose: Pose | undefined = p.__pose;
  // Position hands forward gripping the wheelchair push handles (even in rest pose!)
  const pushPose: Pose = pose
    ? {
        ...pose,
        lean: Math.max(8, pose.lean + 8),
        handL: [-0.04, -0.14, 0.34],
        handR: [0.04, -0.14, 0.34],
        egg: 0.05,
      }
    : {
        root: [0, 0, 0], lean: 9, headPitch: 5,
        footL: [0, 0, 0.04], footR: [0, 0, -0.05],
        handL: [-0.04, -0.14, 0.34], handR: [0.04, -0.14, 0.34],
        egg: 0.05,
      };

  // 1. Build the Brother himself with console-grade v9 sculpted anatomy (~12k verts)
  const brotherParts = buildPlayer({
    ...presetParams(STRUGGLE_PRESET),
    ...p,
    __templateVersion: animePlayer.version,
    __pose: pushPose,
  });
  // Refine head/hair for unmistakably masculine adult Black man: remove long anime bangs/feminine lashes
  const hideIds = new Set(['egg', 'bang_c', 'bang_l', 'bang_r', 'bang_ol', 'bang_or', 'side_l', 'side_r', 'side_bl', 'side_br', 'lash_low', 'shine_2']);
  let headYRef = 1.38, headZRef = 0.08;
  for (const bp of brotherParts) {
    if (hideIds.has(bp.id)) bp.hidden = true;
    if (bp.id === 'head') { headYRef = bp.transform.t[1]; headZRef = bp.transform.t[2]; }
  }

  // ---- Wheelchair world placement (directly in front of the Brother at +Z)
  const wcZ = 0.68;      // seat center Z
  const seatY = 0.44;    // seat height above ground
  const halfW = 0.25;    // half-width of wheelchair frame
  const wheelR = 0.28;   // main rear wheel radius
  const casterR = 0.095; // front caster radius
  const backZ = wcZ - 0.18;
  const frontZ = wcZ + 0.22;
  const handleY = 0.96;
  const handleZ = backZ - 0.11;

  // Dynamic motion when animated: wheel spin from foot stride + subtle chair & doll bob
  const strideZ = pose ? (pose.footL[2] - pose.footR[2]) : 0;
  const wheelSpin = strideZ * 180;
  const chairBob = pose ? pose.root[1] * 0.25 : 0;
  const dollBob = pose ? pose.root[1] * 0.45 : 0;
  const dollTilt = pose ? (pose.roll ?? 0) * 0.6 + strideZ * 18 : 0;

  const extra: PartDoc[] = [];
  const add = (part: PartDoc) => extra.push(part);

  // ---- 1b. Sculpted Masculine Facial Hair (full jaw beard + mustache) & Short Textured Locs
  add(P('brother_beard', 'Full beard', 'blob', { rx: 0.165, ry: 0.105, rz: 0.145, lat: 6, lon: 12, e1: 0.85 },
    T([0, headYRef - 0.135, headZRef + 0.075], [14, 0, 0]), 'hair', { role: 'head', smoothAngle: 70, shade: { min: 0.65, max: 1.0 } }));
  add(P('brother_mustache', 'Mustache', 'blob', { rx: 0.068, ry: 0.018, rz: 0.025, lat: 4, lon: 10 },
    T([0, headYRef - 0.105, headZRef + 0.202], [10, 0, 0]), 'hair', { role: 'head', smoothAngle: 60 }));
  // Short textured locs/twists crowning the head (distinctive, grounded silhouette)
  const locCoords: [number, number, number, number][] = [
    [-0.12, 0.18, 0.06, -18], [-0.04, 0.21, 0.08, -6], [0.04, 0.21, 0.08, 6], [0.12, 0.18, 0.06, 18],
    [-0.15, 0.15, -0.04, -26], [0.0, 0.22, -0.04, 0], [0.15, 0.15, -0.04, 26],
    [-0.12, 0.12, -0.14, -20], [0.0, 0.16, -0.15, 0], [0.12, 0.12, -0.14, 20],
  ];
  for (const [li, [lx, ly, lz, lroll]] of locCoords.entries()) {
    add(P(`brother_loc_${li}`, `Hair loc ${li + 1}`, 'tube', {
      path: [[lx, ly - 0.02, lz], [lx * 1.15, ly + 0.045, lz - 0.03], [lx * 1.22, ly + 0.02, lz - 0.08]],
      radii: [0.034, 0.032, 0.020], sides: 5,
    }, T([0, headYRef, headZRef], [8, 0, lroll * 0.25]), 'hair', { role: 'hair', smoothAngle: 65, shade: { min: 0.68, max: 1.0 } }));
  }

  // ---- 2. Detailed Sculpted 3D Wheelchair (~4,200 verts)
  const wheelMesh = spokedWheel(wheelR, 0.026, 8);
  const rimMesh = pushRim(wheelR * 0.80);

  for (const [side, tag] of [[-1, 'l'], [1, 'r']] as const) {
    const sx = side * (halfW + 0.045);
    const fx = side * halfW;
    // Large spoked rear wheel + hub + metallic push rim
    add(P(`wc_wheel_${tag}`, `Wheelchair rear wheel (${tag})`, 'custom', wheelMesh,
      T([sx, wheelR, backZ + 0.03], [wheelSpin, 0, 0]), 'tire', { role: 'wheelchair', smoothAngle: 60, shade: { min: 0.72, max: 1.0 } }));
    add(P(`wc_rim_${tag}`, `Wheelchair push rim (${tag})`, 'custom', rimMesh,
      T([sx + side * 0.032, wheelR, backZ + 0.03], [wheelSpin, 0, 0]), 'chrome', { role: 'wheelchair', smoothAngle: 60, shade: { min: 0.78, max: 1.0 } }));
    add(P(`wc_hub_${tag}`, `Wheelchair hub (${tag})`, 'cylinder', { rTop: 0.042, rBottom: 0.042, h: 0.05, segments: 12 },
      T([sx, wheelR, backZ + 0.03], [0, 0, 90]), 'chrome', { role: 'wheelchair', smoothAngle: 60 }));

    // Front swiveling caster wheel + fork strut
    add(P(`wc_caster_${tag}`, `Wheelchair caster (${tag})`, 'cylinder', { rTop: casterR, rBottom: casterR, h: 0.036, segments: 16 },
      T([fx, casterR, frontZ + 0.06], [0, 0, 90]), 'tire', { role: 'wheelchair', smoothAngle: 60 }));
    add(P(`wc_fork_${tag}`, `Caster fork (${tag})`, 'tube', { path: [[fx, casterR, frontZ + 0.06], [fx, seatY - 0.04, frontZ]], radii: [0.015, 0.016], sides: 8 },
      T([0, chairBob, 0]), 'chrome', { role: 'wheelchair', smoothAngle: 60 }));

    // Main side chassis frame + upright backrest tube curving back into push handle!
    add(P(`wc_frame_${tag}`, `Chair side rail (${tag})`, 'tube', {
      path: [
        [fx, wheelR, backZ + 0.03],
        [fx, seatY - 0.02, backZ],
        [fx, seatY - 0.02, frontZ],
        [fx, 0.16, frontZ + 0.11],
      ],
      radii: [0.016, 0.016, 0.016, 0.014], sides: 8,
    }, T([0, chairBob, 0]), 'chrome', { role: 'wheelchair', smoothAngle: 65 }));

    // Backrest upright + curved push handle
    add(P(`wc_upright_${tag}`, `Backrest upright (${tag})`, 'tube', {
      path: [[fx, seatY - 0.02, backZ], [fx, handleY - 0.02, backZ - 0.02], [fx, handleY, handleZ]],
      radii: [0.016, 0.016, 0.016], sides: 8,
    }, T([0, chairBob, 0]), 'chrome', { role: 'wheelchair', smoothAngle: 65 }));
    add(P(`wc_grip_${tag}`, `Push handle grip (${tag})`, 'tube', {
      path: [[fx, handleY, backZ - 0.04], [fx, handleY, handleZ - 0.03]],
      radii: [0.022, 0.022], sides: 10,
    }, T([0, chairBob, 0]), 'grip', { role: 'wheelchair', smoothAngle: 65 }));

    // Padded armrest + front support post
    add(P(`wc_armpost_${tag}`, `Armrest post (${tag})`, 'tube', {
      path: [[fx, seatY - 0.02, frontZ - 0.02], [fx, seatY + 0.20, frontZ - 0.02], [fx, seatY + 0.20, backZ]],
      radii: [0.013, 0.013, 0.013], sides: 8,
    }, T([0, chairBob, 0]), 'chrome', { role: 'wheelchair', smoothAngle: 60 }));
    add(P(`wc_armpad_${tag}`, `Armrest pad (${tag})`, 'box', { w: 0.048, h: 0.028, d: 0.32 },
      T([fx, seatY + 0.215 + chairBob, wcZ + 0.01]), 'leather', { role: 'wheelchair', smoothAngle: 0, shade: { min: 0.72, max: 1.0 } }));

    // Folding metal footrest plate
    add(P(`wc_footrest_${tag}`, `Footrest (${tag})`, 'box', { w: 0.16, h: 0.016, d: 0.13 },
      T([side * 0.11, 0.16 + chairBob, frontZ + 0.13], [8, 0, 0]), 'chrome', { role: 'wheelchair', smoothAngle: 0 }));
  }

  // Cross-brace axle & under-seat X-frame
  add(P('wc_axle', 'Wheelchair axle', 'tube', { path: [[-halfW - 0.04, wheelR, backZ + 0.03], [halfW + 0.04, wheelR, backZ + 0.03]], radii: [0.015, 0.015], sides: 8 },
    T([0, chairBob, 0]), 'chrome', { role: 'wheelchair', smoothAngle: 60 }));
  add(P('wc_xbrace_a', 'Under-seat X-brace A', 'tube', { path: [[-halfW, seatY - 0.03, wcZ], [halfW, 0.22, wcZ]], radii: [0.012, 0.012], sides: 6 },
    T([0, chairBob, 0]), 'chrome', { role: 'wheelchair', smoothAngle: 60 }));
  add(P('wc_xbrace_b', 'Under-seat X-brace B', 'tube', { path: [[halfW, seatY - 0.03, wcZ], [-halfW, 0.22, wcZ]], radii: [0.012, 0.012], sides: 6 },
    T([0, chairBob, 0]), 'chrome', { role: 'wheelchair', smoothAngle: 60 }));

  // Sculpted padded leather seat cushion & backrest
  add(P('wc_seat', 'Wheelchair seat cushion', 'blob', { rx: halfW * 0.96, ry: 0.045, rz: 0.22, lat: 6, lon: 14, e1: 0.55, e2: 0.55 },
    T([0, seatY + 0.02 + chairBob, wcZ + 0.02]), 'leather', { role: 'wheelchair', smoothAngle: 55, shade: { min: 0.68, max: 1.0 } }));
  add(P('wc_backrest', 'Wheelchair backrest', 'blob', { rx: halfW * 0.94, ry: 0.22, rz: 0.038, lat: 6, lon: 14, e1: 0.55, e2: 0.55 },
    T([0, seatY + 0.25 + chairBob, backZ], [-6, 0, 0]), 'leather', { role: 'wheelchair', smoothAngle: 55, shade: { min: 0.68, max: 1.0 } }));

  // ---- 3. Seated Vintage Porcelain Doll (~2,100 verts)
  const dY = seatY + 0.06 + dollBob;
  const dZ = wcZ + 0.01;
  const dollHeadY = dY + 0.34;

  // Vintage ruffled flared dress (lathe 18-seg) + crisp white lace collar + satin waist sash
  add(P('doll_dress', 'Doll vintage dress', 'lathe', {
    profile: [[0.145, 0], [0.13, 0.06], [0.095, 0.14], [0.062, 0.20], [0.072, 0.25], [0.042, 0.28]],
    segments: 18, sx: 1.05, sz: 0.95, capBottom: true,
  }, T([0, dY - 0.01, dZ], [4, 0, dollTilt * 0.4]), 'dollDress', { role: 'doll', smoothAngle: 65, shade: { min: 0.68, max: 1.0 } }));
  add(P('doll_lace_hem', 'Doll lace petticoat trim', 'lathe', {
    profile: [[0.152, -0.015], [0.148, 0.018]], segments: 18, sx: 1.05, sz: 0.95,
  }, T([0, dY - 0.005, dZ], [4, 0, dollTilt * 0.4]), 'dollLace', { role: 'doll', smoothAngle: 60 }));
  add(P('doll_collar', 'Doll lace collar', 'lathe', {
    profile: [[0.088, 0.23], [0.048, 0.265]], segments: 16,
  }, T([0, dY - 0.01, dZ], [4, 0, dollTilt * 0.4]), 'dollLace', { role: 'doll', smoothAngle: 60 }));
  add(P('doll_sash', 'Doll waist ribbon', 'lathe', {
    profile: [[0.068, 0.185], [0.066, 0.215]], segments: 16,
  }, T([0, dY - 0.01, dZ], [4, 0, dollTilt * 0.4]), 'dollRibbon', { role: 'doll', smoothAngle: 60 }));

  // Doll arms resting forward on lap + dangling legs + tiny Mary-Jane shoes
  for (const [side, tag] of [[-1, 'l'], [1, 'r']] as const) {
    add(P(`doll_arm_${tag}`, `Doll arm (${tag})`, 'tube', {
      path: [[side * 0.072, dY + 0.22, dZ], [side * 0.11, dY + 0.14, dZ + 0.06], [side * 0.075, dY + 0.11, dZ + 0.13]],
      radii: [0.026, 0.020, 0.018], sides: 8,
    }, T(), 'dollPorcelain', { role: 'doll', smoothAngle: 75, shade: { min: 0.78, max: 1.0 } }));
    add(P(`doll_leg_${tag}`, `Doll leg (${tag})`, 'tube', {
      path: [[side * 0.055, dY + 0.02, dZ + 0.06], [side * 0.065, dY - 0.01, dZ + 0.19], [side * 0.065, dY - 0.15, dZ + 0.23]],
      radii: [0.028, 0.024, 0.020], sides: 8,
    }, T(), 'dollLace', { role: 'doll', smoothAngle: 75, shade: { min: 0.78, max: 1.0 } }));
    add(P(`doll_shoe_${tag}`, `Doll shoe (${tag})`, 'blob', { rx: 0.028, ry: 0.022, rz: 0.044, lat: 5, lon: 10 },
      T([side * 0.065, dY - 0.165, dZ + 0.25]), 'dollRibbon', { role: 'doll', smoothAngle: 60 }));
  }

  // Sculpted porcelain doll head + glossy glass eyes + rosy cheeks + golden curly bob & twin pigtails + satin bow
  add(P('doll_head', 'Doll porcelain head', 'custom', sculptedAnimeHeadConsole(0.115, 20),
    T([0, dollHeadY, dZ + 0.01], [6, 0, dollTilt]), 'dollPorcelain', { role: 'doll', smoothAngle: 75, shade: { min: 0.84, max: 1.0 } }));
  add(P('doll_eye', 'Doll glass eye', 'blob', { rx: 0.022, ry: 0.025, rz: 0.008, lat: 6, lon: 12 },
    T([0.042, dollHeadY - 0.008, dZ + 0.106], [6, 16, dollTilt]), 'dollEye', { role: 'eye', mirror: true, smoothAngle: 75 }));
  add(P('doll_eye_shine', 'Doll eye catchlight', 'blob', { rx: 0.007, ry: 0.008, rz: 0.004, lat: 3, lon: 6 },
    T([0.048, dollHeadY + 0.002, dZ + 0.114], [6, 16, dollTilt]), 'shine', { role: 'doll', mirror: true, smoothAngle: 60 }));
  add(P('doll_blush', 'Doll rosy cheek', 'plate', { outline: polygon(6, 0.018, 0.010) },
    T([0.056, dollHeadY - 0.036, dZ + 0.098], [6, 26, dollTilt]), 'blush', { role: 'doll', mirror: true, smoothAngle: 0 }));
  add(P('doll_mouth', 'Doll painted smile', 'plate', { outline: [[-0.016, 0.003], [0.016, 0.003], [0.009, -0.010], [-0.009, -0.010]] as Vec2[] },
    T([0, dollHeadY - 0.062, dZ + 0.102], [6, 0, dollTilt]), 'dollRibbon', { role: 'face', smoothAngle: 0 }));

  // Doll golden hair cap + curly twin pigtails + big crimson satin hair bow!
  add(P('doll_hair_cap', 'Doll golden hair', 'blob', { rx: 0.126, ry: 0.120, rz: 0.122, lat: 8, lon: 16 },
    T([0, dollHeadY + 0.018, dZ - 0.008], [-10, 0, dollTilt]), 'dollHair', { role: 'doll', smoothAngle: 75, shade: { min: 0.72, max: 1.0 } }));
  add(P('doll_pigtail', 'Doll curly pigtail', 'tube', {
    path: [[0.11, dollHeadY + 0.03, dZ - 0.01], [0.16, dollHeadY - 0.04, dZ - 0.02], [0.14, dollHeadY - 0.15, dZ + 0.01]],
    radii: [0.038, 0.046, 0.012], sides: 10,
  }, T(), 'dollHair', { role: 'doll', mirror: true, smoothAngle: 75, shade: { min: 0.72, max: 1.0 } }));
  add(P('doll_bow', 'Doll satin hair bow', 'blob', { rx: 0.052, ry: 0.030, rz: 0.020, lat: 5, lon: 10 },
    T([0.042, dollHeadY + 0.115, dZ + 0.02], [-10, 0, 18 + dollTilt]), 'dollRibbon', { role: 'doll', mirror: true, smoothAngle: 65 }));

  return [...brotherParts, ...extra];
}

export const struggleBrother: Template = {
  id: 'struggle_brother',
  version: 1,
  name: 'The Struggle Brother (Hero NPC)',
  category: 'character',
  backend: 'procedural-template',
  description: 'Unique higher-vertex hero NPC (~18,000 vertices) pushing a detailed spoked wheelchair with a seated vintage porcelain doll.',
  defaults: presetParams(STRUGGLE_PRESET),
  params: animePlayer.params,
  aliases: { ...animePlayer.aliases, wheelchair: ['wheelchair', 'chair', 'wheel', 'wheels'], doll: ['doll', 'porcelain', 'dress'] },
  materials: struggleBrotherMaterials,
  build: buildStruggleBrother,
};
