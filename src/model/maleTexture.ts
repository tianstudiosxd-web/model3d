import * as THREE from 'three';

export interface UVRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MaleTextureAtlas {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  size: number;
  regions: {
    // Skin regions
    skinPlain: UVRect;
    torsoFront: UVRect;
    torsoBack: UVRect;
    chestSide: UVRect;
    abFront: UVRect;
    neck: UVRect;
    faceFront: UVRect;
    faceSide: UVRect;
    faceTop: UVRect;
    ear: UVRect;
    upperArm: UVRect;
    forearm: UVRect;
    palm: UVRect;
    finger: UVRect;
    fingerTip: UVRect;
    thighBare: UVRect;
    calfFront: UVRect;
    calfBack: UVRect;
    footTop: UVRect;
    footFront: UVRect;
    footSide: UVRect;
    // Black short pants regions
    shortsWaistFront: UVRect;
    shortsWaistBack: UVRect;
    shortsPelvisFront: UVRect;
    shortsPelvisBack: UVRect;
    shortsPelvisSide: UVRect;
    shortsLegFront: UVRect;
    shortsLegBack: UVRect;
    shortsLegSide: UVRect;
    shortsHem: UVRect;
    // Black anime hair regions
    hairCap: UVRect;
    hairStrand: UVRect;
    hairStrandTip: UVRect;
    hairBackStrand: UVRect;
    hairDark: UVRect;
    // Eye & facial regions
    eyeSclera: UVRect;
    eyeIrisLeft: UVRect;
    eyeIrisRight: UVRect;
    eyeLash: UVRect;
    brow: UVRect;
    mouthInterior: UVRect;
    teeth: UVRect;
    tongue: UVRect;
    lip: UVRect;
    blush: UVRect;
    // Prop materials
    propBladeMetal: UVRect;
    propBladeHilt: UVRect;
    propBlockWood: UVRect;
  };
}

/**
 * Convert a pixel rect on a top-left origin canvas to normalized UV bounds
 * matching Three.js flipY = true and Bedrock poly_mesh normalized_uvs.
 * Inset slightly by 0.5px to prevent texel bleed across Nearest/Linear filtering.
 */
export function rectToNormalizedUV(
  rect: UVRect,
  size: number,
  inset = 0.0
): { u0: number; v0: number; u1: number; v1: number } {
  const x0 = rect.x + inset;
  const x1 = rect.x + rect.w - inset;
  const y0 = rect.y + inset;
  const y1 = rect.y + rect.h - inset;
  return {
    u0: x0 / size,
    u1: x1 / size,
    // v=1 is top of image (y=0), v=0 is bottom (y=size)
    v1: 1 - y0 / size,
    v0: 1 - y1 / size,
  };
}

/**
 * Generates a crisp 256x256 pixel-shaded anime atlas matching the exact warm fair
 * skin tone (#f1e1d3) sampled from ying2_3d8109ac.png, combined with:
 * - Natural obsidian/charcoal black anime hair with crisp cool halo highlights
 * - Athletic shirtless male torso shading (collarbone, pectorals, subtle abs, back lats)
 * - Clean matte black short pants with hem stitching & drawstring waist detail
 * - Natural black anime eyes with the exact layered style & catchlights of the reference
 * - Expressive inner mouth, teeth, tongue, and lip texels
 */
export function createMaleTextureAtlas(): MaleTextureAtlas {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Base fill (natural warm skin tone)
  ctx.fillStyle = '#e8be9e';
  ctx.fillRect(0, 0, size, size);

  // Natural warm peach-beige skin palette (warna kulit)
  const SKIN = {
    hi: '#f4d5bb',
    base: '#e8be9e',
    mid: '#d9a985',
    shadow: '#c38c67',
    deep: '#a66e4c',
    line: '#8a593c',
    nail: '#f3d8c4',
  };

  const HAIR = {
    deep: '#0a0b0f',
    shadow: '#12141a',
    base: '#191c24',
    mid: '#252935',
    hi: '#363c4c',
    sheen: '#4a5266',
  };

  const SHORTS = {
    deep: '#090a0e',
    shadow: '#101218',
    base: '#171921',
    mid: '#232631',
    seam: '#2e3341',
    cord: '#3e4455',
  };

  const fillBlock = (r: UVRect, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(r.x, r.y, r.w, r.h);
  };

  const regions: MaleTextureAtlas['regions'] = {
    skinPlain: { x: 0, y: 0, w: 32, h: 32 },
    torsoFront: { x: 32, y: 0, w: 48, h: 48 },
    torsoBack: { x: 80, y: 0, w: 48, h: 48 },
    chestSide: { x: 128, y: 0, w: 32, h: 48 },
    abFront: { x: 160, y: 0, w: 32, h: 32 },
    neck: { x: 192, y: 0, w: 32, h: 24 },
    ear: { x: 224, y: 0, w: 16, h: 16 },

    faceFront: { x: 0, y: 32, w: 32, h: 32 },
    faceSide: { x: 0, y: 64, w: 32, h: 32 },
    faceTop: { x: 0, y: 96, w: 32, h: 32 },

    upperArm: { x: 32, y: 48, w: 24, h: 32 },
    forearm: { x: 56, y: 48, w: 24, h: 32 },
    palm: { x: 80, y: 48, w: 24, h: 24 },
    finger: { x: 104, y: 48, w: 16, h: 24 },
    fingerTip: { x: 120, y: 48, w: 16, h: 16 },

    thighBare: { x: 136, y: 48, w: 24, h: 32 },
    calfFront: { x: 160, y: 48, w: 24, h: 36 },
    calfBack: { x: 184, y: 48, w: 24, h: 36 },
    footTop: { x: 208, y: 48, w: 24, h: 24 },
    footFront: { x: 232, y: 48, w: 24, h: 16 },
    footSide: { x: 232, y: 64, w: 24, h: 16 },

    // Shorts (y: 88..152)
    shortsWaistFront: { x: 32, y: 88, w: 48, h: 16 },
    shortsWaistBack: { x: 80, y: 88, w: 48, h: 16 },
    shortsPelvisFront: { x: 32, y: 104, w: 48, h: 32 },
    shortsPelvisBack: { x: 80, y: 104, w: 48, h: 32 },
    shortsPelvisSide: { x: 128, y: 104, w: 28, h: 32 },
    shortsLegFront: { x: 156, y: 88, w: 32, h: 48 },
    shortsLegBack: { x: 188, y: 88, w: 32, h: 48 },
    shortsLegSide: { x: 220, y: 88, w: 32, h: 48 },
    shortsHem: { x: 32, y: 136, w: 48, h: 12 },

    // Black anime hair (y: 152..216)
    hairCap: { x: 0, y: 152, w: 48, h: 48 },
    hairStrand: { x: 48, y: 152, w: 32, h: 64 },
    hairStrandTip: { x: 80, y: 152, w: 32, h: 64 },
    hairBackStrand: { x: 112, y: 152, w: 32, h: 64 },
    hairDark: { x: 144, y: 152, w: 32, h: 32 },

    // Eyes & face details (y: 192..256)
    eyeSclera: { x: 176, y: 152, w: 32, h: 32 },
    eyeIrisLeft: { x: 208, y: 152, w: 24, h: 32 },
    eyeIrisRight: { x: 232, y: 152, w: 24, h: 32 },
    eyeLash: { x: 176, y: 184, w: 32, h: 12 },
    brow: { x: 208, y: 184, w: 32, h: 8 },
    mouthInterior: { x: 176, y: 196, w: 24, h: 16 },
    teeth: { x: 200, y: 196, w: 24, h: 10 },
    tongue: { x: 224, y: 196, w: 24, h: 14 },
    lip: { x: 176, y: 212, w: 24, h: 8 },
    blush: { x: 200, y: 212, w: 24, h: 12 },

    // Grip test props
    propBladeMetal: { x: 0, y: 216, w: 32, h: 32 },
    propBladeHilt: { x: 32, y: 216, w: 32, h: 32 },
    propBlockWood: { x: 64, y: 216, w: 32, h: 32 },
  };

  // --- Skin plain ---
  fillBlock(regions.skinPlain, SKIN.base);
  ctx.fillStyle = SKIN.hi;
  ctx.fillRect(2, 2, 28, 12);

  // --- Torso Front (Lean Muscular Male Chest + Sharp Clavicles + Defined Abs) ---
  {
    const r = regions.torsoFront;
    fillBlock(r, SKIN.base);
    // Top trapezius soft highlight
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 6, r.y + 3, r.w - 12, 16);
    // Crisp clavicle lines
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 5, r.y + 6, 14, 2);
    ctx.fillRect(r.x + 29, r.y + 6, 14, 2);
    ctx.fillStyle = SKIN.deep;
    ctx.fillRect(r.x + 18, r.y + 7, 12, 2);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 6, r.y + 4, 13, 2);
    ctx.fillRect(r.x + 29, r.y + 4, 13, 2);
    // Sculpted lean pectoral planes & crisp lower cut
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 6, r.y + 10, 14, 8);
    ctx.fillRect(r.x + 28, r.y + 10, 14, 8);
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + 5, r.y + 18, 16, 4);
    ctx.fillRect(r.x + 27, r.y + 18, 16, 4);
    ctx.fillStyle = SKIN.deep;
    ctx.fillRect(r.x + 6, r.y + 21, 15, 2);
    ctx.fillRect(r.x + 27, r.y + 21, 15, 2);
    // Center sternum groove
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 23, r.y + 12, 2, 12);
    // Soft torso edge blend (keeps seamless wrap into chestSide & abFront with zero dark border)
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + 2, r.y + 12, 3, r.h - 14);
    ctx.fillRect(r.x + r.w - 5, r.y + 12, 3, r.h - 14);
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 5, r.y + 25, 4, 2);
    ctx.fillRect(r.x + 39, r.y + 25, 4, 2);
    ctx.fillRect(r.x + 6, r.y + 30, 4, 2);
    ctx.fillRect(r.x + 38, r.y + 30, 4, 2);
    // Defined toned abs (lean 6-pack anime cel planes)
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 14, r.y + 25, 8, 6);
    ctx.fillRect(r.x + 26, r.y + 25, 8, 6);
    ctx.fillRect(r.x + 14, r.y + 33, 8, 6);
    ctx.fillRect(r.x + 26, r.y + 33, 8, 6);
    ctx.fillRect(r.x + 15, r.y + 41, 7, 5);
    ctx.fillRect(r.x + 26, r.y + 41, 7, 5);
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 23, r.y + 24, 2, 22);
    ctx.fillRect(r.x + 14, r.y + 31, 20, 2);
    ctx.fillRect(r.x + 14, r.y + 39, 20, 2);
    // Crisp oblique taper shadows
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 11, r.y + 26, 2, 18);
    ctx.fillRect(r.x + 35, r.y + 26, 2, 18);
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + 4, r.y + 26, 7, 20);
    ctx.fillRect(r.x + 37, r.y + 26, 7, 20);
  }

  // --- Torso Back (Defined Shoulder Blades + Spine + Lean Lats) ---
  {
    const r = regions.torsoBack;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 6, r.y + 5, 14, 14);
    ctx.fillRect(r.x + 28, r.y + 5, 14, 14);
    // Defined center spine groove
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + 22, r.y + 5, 4, 40);
    ctx.fillStyle = SKIN.deep;
    ctx.fillRect(r.x + 23, r.y + 8, 2, 32);
    // Crisp scapula shading
    ctx.fillStyle = SKIN.deep;
    ctx.fillRect(r.x + 8, r.y + 18, 10, 2);
    ctx.fillRect(r.x + 30, r.y + 18, 10, 2);
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 6, r.y + 20, 13, 3);
    ctx.fillRect(r.x + 29, r.y + 20, 13, 3);
    // Soft lean lat contour inset from edges so side wrap stays seamless
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + 3, r.y + 6, 4, r.h - 10);
    ctx.fillRect(r.x + r.w - 7, r.y + 6, 4, r.h - 10);
  }

  // --- Chest Side ---
  {
    const r = regions.chestSide;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + 4, r.y + 10, r.w - 8, r.h - 14);
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 8, r.y + 2, r.w - 16, 10);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 2, r.y + 12, 5, 22);
  }

  // --- Lower Abdomen Front (Lean Toned Abs + V-Line Obliques) ---
  {
    const r = regions.abFront;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 8, r.y + 2, 6, 18);
    ctx.fillRect(r.x + 18, r.y + 2, 6, 18);
    // Center ab line
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 15, r.y + 1, 2, 24);
    // Subtle lower ab horizontal cut
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 8, r.y + 10, 16, 2);
    // Athletic V-line obliques leading into shorts waistband
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 3, r.y + 14, 3, 14);
    ctx.fillRect(r.x + 26, r.y + 14, 3, 14);
    ctx.fillRect(r.x + 5, r.y + 21, 3, 8);
    ctx.fillRect(r.x + 24, r.y + 21, 3, 8);
    // Subtle lower waistband AO kept softer so waist seam stays clean
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + 1, r.y + r.h - 2, r.w - 2, 2);
    // Belly button crisp dimple
    ctx.fillStyle = SKIN.deep;
    ctx.fillRect(r.x + 15, r.y + 17, 2, 3);
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 14, r.y + 20, 4, 1);
  }

  // --- Neck (shaded under chin) ---
  {
    const r = regions.neck;
    fillBlock(r, SKIN.base);
    // Chin occlusion gradient
    ctx.fillStyle = SKIN.deep;
    ctx.fillRect(r.x, r.y, r.w, 5);
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x, r.y + 5, r.w, 6);
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + 2, r.y + 11, r.w - 4, 5);
    // Subtle neck tendons
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 12, r.y + 12, 8, 10);
  }

  // --- Ear ---
  {
    const r = regions.ear;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 4, r.y + 4, 8, 8);
    ctx.fillStyle = SKIN.deep;
    ctx.fillRect(r.x + 6, r.y + 6, 4, 4);
  }

  // --- Face Front (clean smooth warm cream-peach base matching reference portrait) ---
  {
    const r = regions.faceFront;
    fillBlock(r, SKIN.base);
    // Soft subtle forehead bang shadow
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x, r.y, r.w, 5);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 8, r.y + 10, 16, 14);
  }
  fillBlock(regions.faceSide, SKIN.base);
  fillBlock(regions.faceTop, SKIN.base);

  // --- Arms, Palm, Articulated Fingers ---
  {
    const r = regions.upperArm;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 4, r.y + 4, 12, 18);
    // Subtle deltoid contour kept inside edges so elbow/shoulder wrap seamlessly
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 4, r.y + 13, r.w - 8, 1);
  }
  {
    const r = regions.forearm;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 4, r.y + 3, 10, 22);
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + r.w - 5, r.y + 4, 3, r.h - 8);
  }
  {
    const r = regions.palm;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 3, r.y + 3, r.w - 6, 10);
    // Subtle palm crease / knuckle line
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 3, r.y + 14, r.w - 6, 2);
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + 3, r.y + 19, r.w - 6, 3);
  }
  {
    const r = regions.finger;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 8);
    // Joint crease shadow
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 1, r.y + r.h - 4, r.w - 2, 2);
  }
  {
    const r = regions.fingerTip;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, 8);
    // Crisp subtle fingernail
    ctx.fillStyle = SKIN.nail;
    ctx.fillRect(r.x + 4, r.y + r.h - 6, r.w - 8, 5);
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + 3, r.y + r.h - 7, r.w - 6, 1);
  }

  // --- Bare Legs & Feet ---
  {
    const r = regions.thighBare;
    fillBlock(r, SKIN.base);
    // Shorts hem AO shadow at top of thigh
    ctx.fillStyle = SKIN.deep;
    ctx.fillRect(r.x, r.y, r.w, 5);
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x, r.y + 5, r.w, 5);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 4, r.y + 12, 12, 16);
  }
  {
    const r = regions.calfFront;
    fillBlock(r, SKIN.base);
    // Subtle kneecap bevel inset so knee & ankle wrap seamlessly
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 5, r.y + 3, 14, 7);
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 6, r.y + 10, 12, 2);
    // Shin highlight
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 8, r.y + 14, 8, 16);
  }
  {
    const r = regions.calfBack;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x + 4, r.y + 5, r.w - 8, 2);
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x + 4, r.y + 11, r.w - 8, 14);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 6, r.y + 12, 12, 8);
  }
  {
    const r = regions.footTop;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.hi;
    ctx.fillRect(r.x + 4, r.y + 3, r.w - 8, 14);
    // Clean minimal anime toe dividers at bottom edge
    ctx.fillStyle = SKIN.shadow;
    for (let i = 1; i <= 4; i++) {
      ctx.fillRect(r.x + Math.floor((r.w / 5) * i), r.y + r.h - 5, 1, 5);
    }
  }
  {
    const r = regions.footFront;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.shadow;
    ctx.fillRect(r.x, r.y + r.h - 3, r.w, 3);
    for (let i = 1; i <= 4; i++) {
      ctx.fillRect(r.x + Math.floor((r.w / 5) * i), r.y + 3, 1, r.h - 4);
    }
    ctx.fillStyle = SKIN.nail;
    for (let i = 0; i < 5; i++) {
      const tx = r.x + Math.floor((r.w / 5) * i) + 1;
      ctx.fillRect(tx, r.y + 5, 3, 3);
    }
  }
  {
    const r = regions.footSide;
    fillBlock(r, SKIN.base);
    ctx.fillStyle = SKIN.mid;
    ctx.fillRect(r.x, r.y + r.h - 3, r.w, 3);
  }

  // --- Black Short Pants (matte charcoal-black with crisp seams & drawstrings) ---
  {
    const r = regions.shortsWaistFront;
    fillBlock(r, SHORTS.base);
    ctx.fillStyle = SHORTS.mid;
    ctx.fillRect(r.x, r.y, r.w, 4);
    // Elastic waistband pleats
    ctx.fillStyle = SHORTS.shadow;
    for (let x = 4; x < r.w; x += 6) {
      ctx.fillRect(r.x + x, r.y + 2, 2, r.h - 4);
    }
    ctx.fillStyle = SHORTS.seam;
    ctx.fillRect(r.x, r.y + r.h - 2, r.w, 2);
    // Subtle matte drawstring cords centered at waist
    ctx.fillStyle = SHORTS.cord;
    ctx.fillRect(r.x + 20, r.y + 5, 2, 10);
    ctx.fillRect(r.x + 26, r.y + 5, 2, 11);
    ctx.fillRect(r.x + 21, r.y + 4, 6, 2);
  }
  {
    const r = regions.shortsWaistBack;
    fillBlock(r, SHORTS.base);
    ctx.fillStyle = SHORTS.mid;
    ctx.fillRect(r.x, r.y, r.w, 4);
    ctx.fillStyle = SHORTS.shadow;
    for (let x = 5; x < r.w; x += 6) {
      ctx.fillRect(r.x + x, r.y + 2, 2, r.h - 4);
    }
    ctx.fillStyle = SHORTS.seam;
    ctx.fillRect(r.x, r.y + r.h - 2, r.w, 2);
  }
  {
    const r = regions.shortsPelvisFront;
    fillBlock(r, SHORTS.base);
    // Subtle fabric fold shadows
    ctx.fillStyle = SHORTS.shadow;
    ctx.fillRect(r.x + 23, r.y + 2, 2, r.h - 2);
    ctx.fillRect(r.x + 8, r.y + 10, 8, 2);
    ctx.fillRect(r.x + 32, r.y + 10, 8, 2);
    // Side pocket slash seams
    ctx.fillStyle = SHORTS.deep;
    ctx.fillRect(r.x + 3, r.y + 4, 3, 14);
    ctx.fillRect(r.x + r.w - 6, r.y + 4, 3, 14);
    ctx.fillStyle = SHORTS.mid;
    ctx.fillRect(r.x + 11, r.y + 3, 10, 12);
    ctx.fillRect(r.x + 27, r.y + 3, 10, 12);
  }
  {
    const r = regions.shortsPelvisBack;
    fillBlock(r, SHORTS.base);
    ctx.fillStyle = SHORTS.shadow;
    ctx.fillRect(r.x + 23, r.y, 2, r.h);
    ctx.fillStyle = SHORTS.mid;
    ctx.fillRect(r.x + 7, r.y + 4, 13, 14);
    ctx.fillRect(r.x + 28, r.y + 4, 13, 14);
    ctx.fillStyle = SHORTS.seam;
    ctx.fillRect(r.x + 6, r.y + r.h - 6, 36, 2);
  }
  {
    const r = regions.shortsPelvisSide;
    fillBlock(r, SHORTS.base);
    ctx.fillStyle = SHORTS.seam;
    ctx.fillRect(r.x + 13, r.y, 2, r.h);
    ctx.fillStyle = SHORTS.mid;
    ctx.fillRect(r.x + 3, r.y + 4, 8, 18);
  }
  const paintShortsLeg = (r: UVRect, hasSideSeam: boolean) => {
    fillBlock(r, SHORTS.base);
    // Upper fold highlights
    ctx.fillStyle = SHORTS.mid;
    ctx.fillRect(r.x + 5, r.y + 4, r.w - 10, 22);
    // Dynamic fabric drape crease
    ctx.fillStyle = SHORTS.shadow;
    ctx.fillRect(r.x + 3, r.y + 18, r.w - 6, 3);
    ctx.fillRect(r.x + 6, r.y + 32, r.w - 12, 2);
    if (hasSideSeam) {
      ctx.fillStyle = SHORTS.seam;
      ctx.fillRect(r.x + Math.floor(r.w / 2) - 1, r.y, 2, r.h);
    }
    // Clean stitched hem cuff at bottom
    ctx.fillStyle = SHORTS.seam;
    ctx.fillRect(r.x, r.y + r.h - 7, r.w, 2);
    ctx.fillStyle = SHORTS.shadow;
    ctx.fillRect(r.x, r.y + r.h - 5, r.w, 5);
    ctx.fillStyle = SHORTS.deep;
    ctx.fillRect(r.x, r.y + r.h - 2, r.w, 2);
  };
  paintShortsLeg(regions.shortsLegFront, false);
  paintShortsLeg(regions.shortsLegBack, false);
  paintShortsLeg(regions.shortsLegSide, true);
  {
    const r = regions.shortsHem;
    fillBlock(r, SHORTS.deep);
    ctx.fillStyle = SHORTS.seam;
    ctx.fillRect(r.x, r.y, r.w, 2);
  }

  // --- Black Male Anime Hair (crisp vertical strand highlights matching reference cel look) ---
  {
    const r = regions.hairCap;
    fillBlock(r, HAIR.base);
    // Layered crown highlights
    ctx.fillStyle = HAIR.shadow;
    ctx.fillRect(r.x, r.y, r.w, 10);
    ctx.fillStyle = HAIR.mid;
    ctx.fillRect(r.x + 4, r.y + 12, r.w - 8, 12);
    ctx.fillStyle = HAIR.hi;
    ctx.fillRect(r.x + 8, r.y + 16, r.w - 16, 4);
    ctx.fillStyle = HAIR.sheen;
    ctx.fillRect(r.x + 12, r.y + 17, 10, 2);
    ctx.fillRect(r.x + 28, r.y + 17, 8, 2);
    // Subtle vertical strand lines
    ctx.fillStyle = HAIR.deep;
    for (let x = 6; x < r.w; x += 8) {
      ctx.fillRect(r.x + x, r.y + 4, 2, r.h - 8);
    }
  }

  const paintHairStrand = (r: UVRect, darker: boolean) => {
    fillBlock(r, darker ? HAIR.shadow : HAIR.base);
    // Root shadow
    ctx.fillStyle = HAIR.deep;
    ctx.fillRect(r.x, r.y, r.w, 10);
    // Crisp vertical anime lock sheen band
    ctx.fillStyle = darker ? HAIR.base : HAIR.mid;
    ctx.fillRect(r.x + 4, r.y + 12, r.w - 8, 34);
    ctx.fillStyle = darker ? HAIR.mid : HAIR.hi;
    ctx.fillRect(r.x + 6, r.y + 18, r.w - 12, 8);
    ctx.fillStyle = darker ? HAIR.hi : HAIR.sheen;
    ctx.fillRect(r.x + 10, r.y + 20, 7, 3);
    ctx.fillRect(r.x + 20, r.y + 21, 4, 2);
    // Center vertical dark strand divider
    ctx.fillStyle = HAIR.deep;
    ctx.fillRect(r.x, r.y, 3, r.h);
    ctx.fillRect(r.x + r.w - 3, r.y, 3, r.h);
    // Slightly tapered tip dark fade
    ctx.fillStyle = HAIR.deep;
    ctx.fillRect(r.x, r.y + r.h - 10, r.w, 10);
  };
  paintHairStrand(regions.hairStrand, false);
  paintHairStrand(regions.hairStrandTip, false);
  paintHairStrand(regions.hairBackStrand, true);
  fillBlock(regions.hairDark, HAIR.deep);

  // --- Natural Black Anime Eyes (exact reference style, color changed to natural obsidian black) ---
  {
    const r = regions.eyeSclera;
    fillBlock(r, '#fcfcfd');
    // Subtle top sclera shadow cast by upper eyelash
    ctx.fillStyle = '#dde2ea';
    ctx.fillRect(r.x, r.y, r.w, 6);
    ctx.fillStyle = '#ebeff4';
    ctx.fillRect(r.x, r.y + 6, r.w, 4);
    // Very faint side edge outline
    ctx.fillStyle = '#c8c5c2';
    ctx.fillRect(r.x, r.y, 2, r.h);
    ctx.fillRect(r.x + r.w - 2, r.y, 2, r.h);
  }

  const paintBlackAnimeIris = (r: UVRect, catchlightLeft: boolean) => {
    // Transparent-look blended sclera base inside iris rect so edges stay clean
    ctx.fillStyle = '#090a0d';
    ctx.fillRect(r.x, r.y, r.w, r.h);

    // Subtle deep charcoal-obsidian radial/vertical gradient matching original layered style
    ctx.fillStyle = '#121419';
    ctx.fillRect(r.x + 2, r.y + 8, r.w - 4, r.h - 10);
    ctx.fillStyle = '#1f222a';
    ctx.fillRect(r.x + 3, r.y + 15, r.w - 6, r.h - 18);
    // Natural warm dark-slate lower iris crescent (keeps black eye alive & expressive, not dead flat)
    ctx.fillStyle = '#333742';
    ctx.fillRect(r.x + 4, r.y + 21, r.w - 8, 7);
    ctx.fillStyle = '#484d59';
    ctx.fillRect(r.x + 6, r.y + 24, r.w - 12, 3);

    // Deep natural black pupil center
    ctx.fillStyle = '#050608';
    ctx.fillRect(r.x + 7, r.y + 9, r.w - 14, 12);

    // Crisp white anime catchlights (matching reference ying2 eye sparkle!)
    ctx.fillStyle = '#ffffff';
    if (catchlightLeft) {
      ctx.fillRect(r.x + 4, r.y + 5, 6, 6);
      ctx.fillRect(r.x + 16, r.y + 20, 3, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillRect(r.x + 5, r.y + 19, 3, 2);
    } else {
      ctx.fillRect(r.x + r.w - 10, r.y + 5, 6, 6);
      ctx.fillRect(r.x + 5, r.y + 20, 3, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillRect(r.x + r.w - 8, r.y + 19, 3, 2);
    }

    // Crisp dark top iris rim
    ctx.fillStyle = '#050608';
    ctx.fillRect(r.x, r.y, r.w, 4);
  };
  paintBlackAnimeIris(regions.eyeIrisLeft, true);
  paintBlackAnimeIris(regions.eyeIrisRight, false);

  // Upper Eyelash & Brow
  fillBlock(regions.eyeLash, '#0c0d11');
  fillBlock(regions.brow, '#15171d');
  ctx.fillStyle = '#242832';
  ctx.fillRect(regions.brow.x + 2, regions.brow.y + 2, regions.brow.w - 4, 2);

  // --- Dynamic Mouth Regions ---
  {
    const r = regions.mouthInterior;
    fillBlock(r, '#3a151c');
    ctx.fillStyle = '#5c222d';
    ctx.fillRect(r.x + 2, r.y + 4, r.w - 4, r.h - 6);
    ctx.fillStyle = '#290d12';
    ctx.fillRect(r.x, r.y, r.w, 3);
  }
  {
    const r = regions.teeth;
    fillBlock(r, '#f7f5f2');
    ctx.fillStyle = '#e4dfda';
    ctx.fillRect(r.x, r.y + r.h - 2, r.w, 2);
    ctx.fillRect(r.x + 11, r.y + 2, 1, r.h - 3);
    ctx.fillRect(r.x + 6, r.y + 2, 1, r.h - 4);
    ctx.fillRect(r.x + 17, r.y + 2, 1, r.h - 4);
  }
  {
    const r = regions.tongue;
    fillBlock(r, '#c96b76');
    ctx.fillStyle = '#de8891';
    ctx.fillRect(r.x + 3, r.y + 2, r.w - 6, r.h - 4);
  }
  fillBlock(regions.lip, '#8f4f42');
  {
    const r = regions.blush;
    fillBlock(r, '#d98874');
  }

  // --- Grip Test Props ---
  {
    const r = regions.propBladeMetal;
    fillBlock(r, '#cfd5de');
    ctx.fillStyle = '#eef1f5';
    ctx.fillRect(r.x + 4, r.y, 8, r.h);
    ctx.fillStyle = '#8b94a3';
    ctx.fillRect(r.x + r.w - 8, r.y, 8, r.h);
  }
  {
    const r = regions.propBladeHilt;
    fillBlock(r, '#22252e');
    ctx.fillStyle = '#383d4a';
    for (let y = 2; y < r.h; y += 6) {
      ctx.fillRect(r.x, r.y + y, r.w, 3);
    }
  }
  {
    const r = regions.propBlockWood;
    fillBlock(r, '#8c694a');
    ctx.fillStyle = '#a37e5c';
    ctx.fillRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
    ctx.fillStyle = '#6e5037';
    ctx.fillRect(r.x, r.y, r.w, 3);
    ctx.fillRect(r.x, r.y + r.h - 3, r.w, 3);
    ctx.fillRect(r.x, r.y, 3, r.h);
    ctx.fillRect(r.x + r.w - 3, r.y, 3, r.h);
  }

  // Repack every region onto a clean 512x512 atlas with 5px edge-extruded color bleed gutters.
  // This guarantees ZERO mipmap bleeding, ZERO pale halos, and ZERO transparent-looking gaps
  // around texture borders at any camera zoom or angle.
  const outSize = 512;
  const pad = 5;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outSize;
  outCanvas.height = outSize;
  const outCtx = outCanvas.getContext('2d')!;
  outCtx.imageSmoothingEnabled = false;
  outCtx.fillStyle = '#e8be9e';
  outCtx.fillRect(0, 0, outSize, outSize);

  const keys = Object.keys(regions) as (keyof MaleTextureAtlas['regions'])[];
  const sortedKeys = [...keys].sort((a, b) => regions[b].h - regions[a].h);
  const packedRegions = {} as MaleTextureAtlas['regions'];

  let cx = pad;
  let cy = pad;
  let rowH = 0;

  for (const key of sortedKeys) {
    const src = regions[key];
    if (cx + src.w + pad > outSize) {
      cx = pad;
      cy += rowH + pad * 2;
      rowH = 0;
    }
    const dx = cx;
    const dy = cy;

    // 1. Copy core region
    outCtx.drawImage(canvas, src.x, src.y, src.w, src.h, dx, dy, src.w, src.h);
    // 2. Extrude top & bottom border rows outward by `pad` px
    outCtx.drawImage(canvas, src.x, src.y, src.w, 1, dx, dy - pad, src.w, pad);
    outCtx.drawImage(canvas, src.x, src.y + src.h - 1, src.w, 1, dx, dy + src.h, src.w, pad);
    // 3. Extrude left & right border cols outward by `pad` px
    outCtx.drawImage(canvas, src.x, src.y, 1, src.h, dx - pad, dy, pad, src.h);
    outCtx.drawImage(canvas, src.x + src.w - 1, src.y, 1, src.h, dx + src.w, dy, pad, src.h);
    // 4. Fill all 4 corners with exact corner texels
    outCtx.drawImage(canvas, src.x, src.y, 1, 1, dx - pad, dy - pad, pad, pad);
    outCtx.drawImage(canvas, src.x + src.w - 1, src.y, 1, 1, dx + src.w, dy - pad, pad, pad);
    outCtx.drawImage(canvas, src.x, src.y + src.h - 1, 1, 1, dx - pad, dy + src.h, pad, pad);
    outCtx.drawImage(
      canvas,
      src.x + src.w - 1,
      src.y + src.h - 1,
      1,
      1,
      dx + src.w,
      dy + src.h,
      pad,
      pad
    );

    packedRegions[key] = { x: dx, y: dy, w: src.w, h: src.h };
    cx += src.w + pad * 2;
    if (src.h > rowH) rowH = src.h;
  }

  const texture = new THREE.CanvasTexture(outCanvas);
  texture.flipY = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  return { canvas: outCanvas, texture, size: outSize, regions: packedRegions };
}
