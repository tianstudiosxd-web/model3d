import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import hairObjRaw from '../assets/hair/black_messy_hair.obj?raw';
import { createMaleTextureAtlas, rectToNormalizedUV, type UVRect } from './maleTexture';
import {
  createAnimeFaceAtlas,
  createSmoothAnimeSkinTexture,
  faceRectToUV,
  SMOOTH_SKIN_BOUNDS,
  type FaceUVRect,
} from './animeFaceTexture';
import { createDynamicFaceRenderer, DYNAMIC_FACE_BOUNDS } from './dynamicFaceRenderer';
import type {
  ExportableMeshRecord,
  EyeRig,
  FingerBonePair,
  HandRig,
  MaleCharacterRig,
  MouthRig,
  Vec3,
} from './types';

interface FaceUVMap {
  front?: UVRect; // -Z
  back?: UVRect; // +Z
  left?: UVRect; // +X
  right?: UVRect; // -X
  top?: UVRect; // +Y
  bottom?: UVRect; // -Y
  all?: UVRect;
}

interface TaperedBoxOpts {
  wBottom: number;
  wTop: number;
  dBottom: number;
  dTop: number;
  height: number;
  // Center X/Z of bottom and top cross sections (local coords)
  xBottom?: number;
  xTop?: number;
  zBottom?: number;
  zTop?: number;
  // Y offset of bottom face (default 0)
  y0?: number;
  uvs: FaceUVMap;
}

/**
 * Builds an outward-wound 6-quad (12-tri) tapered blocky prism BufferGeometry
 * with explicit flat per-face normals and exact atlas UV bounds.
 * Because it uses pure quads (2 tris each), it exports cleanly to Bedrock poly_mesh!
 */
function createTaperedBox(opts: TaperedBoxOpts, atlasSize: number): THREE.BufferGeometry {
  const {
    wBottom,
    wTop,
    dBottom,
    dTop,
    height,
    xBottom = 0,
    xTop = 0,
    zBottom = 0,
    zTop = 0,
    y0 = 0,
    uvs,
  } = opts;
  const y1 = y0 + height;
  const hwb = wBottom * 0.5;
  const hdb = dBottom * 0.5;
  const hwt = wTop * 0.5;
  const hdt = dTop * 0.5;

  // Bottom corners
  const bFL: Vec3 = [xBottom + hwb, y0, zBottom - hdb];
  const bFR: Vec3 = [xBottom - hwb, y0, zBottom - hdb];
  const bBR: Vec3 = [xBottom - hwb, y0, zBottom + hdb];
  const bBL: Vec3 = [xBottom + hwb, y0, zBottom + hdb];
  // Top corners
  const tFL: Vec3 = [xTop + hwt, y1, zTop - hdt];
  const tFR: Vec3 = [xTop - hwt, y1, zTop - hdt];
  const tBR: Vec3 = [xTop - hwt, y1, zTop + hdt];
  const tBL: Vec3 = [xTop + hwt, y1, zTop + hdt];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvArr: number[] = [];

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  // Push quad CCW as seen from outside (p0=bottom-left, p1=bottom-right, p2=top-right, p3=top-left)
  const addQuad = (p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, rect: UVRect | undefined) => {
    const r = rect ?? uvs.all ?? { x: 0, y: 0, w: 16, h: 16 };
    const { u0, v0, u1, v1 } = rectToNormalizedUV(r, atlasSize);

    a.set(p0[0], p0[1], p0[2]);
    b.set(p1[0], p1[1], p1[2]);
    c.set(p2[0], p2[1], p2[2]);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac).normalize();

    const pushV = (p: Vec3, u: number, v: number) => {
      positions.push(p[0], p[1], p[2]);
      normals.push(n.x, n.y, n.z);
      uvArr.push(u, v);
    };

    // Tri 1: p0, p1, p2
    pushV(p0, u0, v0);
    pushV(p1, u1, v0);
    pushV(p2, u1, v1);
    // Tri 2: p0, p2, p3
    pushV(p0, u0, v0);
    pushV(p2, u1, v1);
    pushV(p3, u0, v1);
  };

  // Front face (-Z): viewed from -Z, screen-left is +X, screen-right is -X
  addQuad(bFL, bFR, tFR, tFL, uvs.front ?? uvs.all);
  // Back face (+Z): viewed from +Z, screen-left is -X, screen-right is +X
  addQuad(bBR, bBL, tBL, tBR, uvs.back ?? uvs.all);
  // Character Left face (+X): viewed from +X, screen-left is +Z, screen-right is -Z
  addQuad(bBL, bFL, tFL, tBL, uvs.left ?? uvs.all);
  // Character Right face (-X): viewed from -X, screen-left is -Z, screen-right is +Z
  addQuad(bFR, bBR, tBR, tFR, uvs.right ?? uvs.all);
  // Top face (+Y): viewed from +Y, front (-Z) at bottom
  addQuad(tFL, tFR, tBR, tBL, uvs.top ?? uvs.all);
  // Bottom face (-Y)
  addQuad(bBL, bBR, bFR, bFL, uvs.bottom ?? uvs.all);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

/**
 * Builds a flat face-aligned quad facing -Z with exact UV mapping.
 */
function createFrontPlane(
  w: number,
  h: number,
  rect: UVRect,
  atlasSize: number,
  centerX = 0,
  centerY = 0,
  z = 0
): THREE.BufferGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const { u0, v0, u1, v1 } = rectToNormalizedUV(rect, atlasSize);
  // Facing -Z: left is +X, right is -X
  const p0: Vec3 = [centerX + hw, centerY - hh, z];
  const p1: Vec3 = [centerX - hw, centerY - hh, z];
  const p2: Vec3 = [centerX - hw, centerY + hh, z];
  const p3: Vec3 = [centerX + hw, centerY + hh, z];
  const positions = new Float32Array([
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p0[0], p0[1], p0[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2],
  ]);
  const normals = new Float32Array([
    0, 0, -1, 0, 0, -1, 0, 0, -1,
    0, 0, -1, 0, 0, -1, 0, 0, -1,
  ]);
  const uvs = new Float32Array([
    u0, v0, u1, v0, u1, v1,
    u0, v0, u1, v1, u0, v1,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeBoundingSphere();
  return geo;
}

interface HeadRing {
  y: number;
  frontZ: number;
  backZ: number;
  frontHW: number;
  backHW: number;
  sideX: number;
  sideFrontZ: number;
  sideBackZ: number;
  /** Optional explicit 6-node low-poly half-face contour from midline (x=0) to side skull (x=sideX):
   *  [midline, noseWing/innerSocket, eyeSocket/cheekApple, outerEye/zygomatic, temple/jawEdge, sideX] */
  frontProfile?: Array<[number, number]>;
}

/** Returns the 6 explicit symmetric [x, z] half-face nodes from midline (0) out to side skull (sideX). */
function getFrontHalfNodes(r: HeadRing): Array<[number, number]> {
  if (r.frontProfile && r.frontProfile.length === 6) {
    return r.frontProfile;
  }
  return [
    [0, r.frontZ - 0.04],
    [r.frontHW * 0.2, r.frontZ - 0.02],
    [r.frontHW * 0.52, r.frontZ - 0.01],
    [r.frontHW * 0.85, r.frontZ],
    [r.frontHW, r.frontZ],
    [r.sideX, r.sideFrontZ],
  ];
}

function sampleHeadRing(rings: HeadRing[], y: number): HeadRing {
  const yc = Math.max(rings[0].y, Math.min(rings[rings.length - 1].y, y));
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    if (yc >= r0.y && yc <= r1.y) {
      const t = (yc - r0.y) / Math.max(1e-6, r1.y - r0.y);
      const p0 = getFrontHalfNodes(r0);
      const p1 = getFrontHalfNodes(r1);
      const frontProfile: Array<[number, number]> = p0.map((pt, k) => [
        pt[0] + (p1[k][0] - pt[0]) * t,
        pt[1] + (p1[k][1] - pt[1]) * t,
      ]);
      return {
        y: yc,
        frontZ: r0.frontZ + (r1.frontZ - r0.frontZ) * t,
        backZ: r0.backZ + (r1.backZ - r0.backZ) * t,
        frontHW: r0.frontHW + (r1.frontHW - r0.frontHW) * t,
        backHW: r0.backHW + (r1.backHW - r0.backHW) * t,
        sideX: r0.sideX + (r1.sideX - r0.sideX) * t,
        sideFrontZ: r0.sideFrontZ + (r1.sideFrontZ - r0.sideFrontZ) * t,
        sideBackZ: r0.sideBackZ + (r1.sideBackZ - r0.sideBackZ) * t,
        frontProfile,
      };
    }
  }
  return rings[rings.length - 1];
}

/**
 * Evaluates exact 3D sculpted Z depth across the low-poly anime face cross-section
 * by linearly interpolating between the 6 anatomical nodes on the given ring.
 */
function evalHeadFrontZForRing(x: number, r: HeadRing): number {
  const ax = Math.abs(x);
  const nodes = getFrontHalfNodes(r);
  if (ax <= nodes[0][0]) return nodes[0][1];
  for (let i = 0; i < nodes.length - 1; i++) {
    const [x0, z0] = nodes[i];
    const [x1, z1] = nodes[i + 1];
    if (ax <= x1) {
      const t = (ax - x0) / Math.max(1e-5, x1 - x0);
      return z0 + (z1 - z0) * t;
    }
  }
  return nodes[nodes.length - 1][1];
}

/**
 * Builds a single seamless transparent expression overlay conforming 1:1 to every
 * explicit node, edge loop, and mirror-symmetric facet of the 3D sculpted low-poly
 * anime face so expressions wrap naturally around eye sockets, cheeks, nose, and lips.
 */
function createDynamicFaceOverlayGeometry(
  rings: HeadRing[],
  zOffset = 0.018
): THREE.BufferGeometry {
  const { xMin, xMax, yMin, yMax } = DYNAMIC_FACE_BOUNDS;
  const spanX = xMax - xMin;
  const spanY = yMax - yMin;

  // Include every ring Y inside bounds so horizontal bands match the head mesh creases 1:1
  const yStops: number[] = [yMin];
  for (const r of rings) {
    if (r.y > yMin + 0.02 && r.y < yMax - 0.02) yStops.push(r.y);
  }
  yStops.push(yMax);
  yStops.sort((a, b) => a - b);

  const rowPts = (y: number): Vec3[] => {
    const r = sampleHeadRing(rings, y);
    const nodes = getFrontHalfNodes(r);
    const xs: number[] = [];
    for (let i = nodes.length - 1; i >= 1; i--) xs.push(Math.min(xMax, nodes[i][0]));
    xs.push(0);
    for (let i = 1; i < nodes.length; i++) xs.push(-Math.min(xMax, nodes[i][0]));
    return xs.map((x) => [x, y, evalHeadFrontZForRing(x, r) - zOffset]);
  };

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const nVec = new THREE.Vector3();
  const emit = (p: Vec3) => {
    positions.push(p[0], p[1], p[2]);
    // Follow the deeper curved 3D anime face planes smoothly without creating harsh facet seams
    nVec.set(-p[0] * 0.48, 0, -1).normalize();
    normals.push(nVec.x, nVec.y, nVec.z);
    uvs.push((xMax - p[0]) / spanX, (p[1] - yMin) / spanY);
  };

  for (let iy = 0; iy < yStops.length - 1; iy++) {
    const r0 = rowPts(yStops[iy]);
    const r1 = rowPts(yStops[iy + 1]);
    const half = (r0.length - 1) / 2;
    for (let ix = 0; ix < r0.length - 1; ix++) {
      const p0 = r0[ix];
      const p1 = r0[ix + 1];
      const p2 = r1[ix + 1];
      const p3 = r1[ix];
      // Mirror-symmetric diagonal split across X=0 for crisp symmetric nose & chin overlay
      if (ix < half) {
        emit(p0);
        emit(p1);
        emit(p3);
        emit(p1);
        emit(p2);
        emit(p3);
      } else {
        emit(p0);
        emit(p1);
        emit(p2);
        emit(p0);
        emit(p2);
        emit(p3);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

/**
 * Builds the crisp low-poly faceted anime head matching the defined chin,
 * angled jaw corner, and flat cheek bevels of the reference portrait while
 * preserving the exact back/side/crown contour so the imported hair stays fitted.
 */
function createSculptedHeadGeometry(
  rings: HeadRing[],
  uvs: { front: FaceUVRect; side: UVRect; crown: UVRect; skin: UVRect },
  faceAtlasSize: number,
  atlasSize: number,
  frontSkinGeoOut: { geo: THREE.BufferGeometry | null }
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvArr: number[] = [];

  const fPos: number[] = [];
  const fNorm: number[] = [];
  const fUV: number[] = [];

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  // Back/side arc (CCW from +Y)
  const getBackRingPts = (r: HeadRing): Vec3[] => [
    [-r.sideX, r.y, r.sideFrontZ],
    [-r.sideX, r.y, r.sideBackZ],
    [-r.backHW, r.y, r.backZ],
    [r.backHW, r.y, r.backZ],
    [r.sideX, r.y, r.sideBackZ],
    [r.sideX, r.y, r.sideFrontZ],
  ];

  // True 11-node (10-facet) sculpted low-poly anime front arc matching explicit anatomical planes:
  // sideSkull -> temple/jawBevel -> outerEye/zygomatic -> eyeSocket/cheekApple -> noseWing -> midline
  const getFrontRingPts = (r: HeadRing): Vec3[] => {
    const nodes = getFrontHalfNodes(r);
    const out: Vec3[] = [];
    for (let i = nodes.length - 1; i >= 1; i--) {
      out.push([nodes[i][0], r.y, nodes[i][1]]);
    }
    out.push([0, r.y, nodes[0][1]]);
    for (let i = 1; i < nodes.length; i++) {
      out.push([-nodes[i][0], r.y, nodes[i][1]]);
    }
    return out;
  };

  const pushTri = (p0: Vec3, p1: Vec3, p2: Vec3, uv0: [number, number], uv1: [number, number], uv2: [number, number]) => {
    a.set(p0[0], p0[1], p0[2]);
    b.set(p1[0], p1[1], p1[2]);
    c.set(p2[0], p2[1], p2[2]);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac).normalize();
    if (n.lengthSq() < 1e-6) return;
    positions.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
    uvArr.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
  };

  // True flat-faceted low-poly normal on the front jawline, chin & cheek bevels
  const pushFrontTri = (p0: Vec3, p1: Vec3, p2: Vec3, uv0: [number, number], uv1: [number, number], uv2: [number, number]) => {
    a.set(p0[0], p0[1], p0[2]);
    b.set(p1[0], p1[1], p1[2]);
    c.set(p2[0], p2[1], p2[2]);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac).normalize();
    if (n.lengthSq() < 1e-6) return;
    fPos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    fNorm.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
    fUV.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
  };

  const yMin = rings[0].y;
  const yMax = rings[rings.length - 1].y;
  const ySpan = Math.max(0.001, yMax - yMin);

  const frontUV = faceRectToUV(uvs.front, faceAtlasSize, 2);
  const sideUV = rectToNormalizedUV(uvs.side, atlasSize);
  const crownUV = rectToNormalizedUV(uvs.crown, atlasSize);
  const skinUV = rectToNormalizedUV(uvs.skin, atlasSize);

  const skinXMax = SMOOTH_SKIN_BOUNDS.xMax;
  const skinXSpan = SMOOTH_SKIN_BOUNDS.xMax - SMOOTH_SKIN_BOUNDS.xMin;
  const skinYMin = SMOOTH_SKIN_BOUNDS.yMin;
  const skinYSpan = SMOOTH_SKIN_BOUNDS.yMax - SMOOTH_SKIN_BOUNDS.yMin;
  const toSkinUV = (p: Vec3): [number, number] => [
    (skinXMax - p[0]) / skinXSpan,
    (p[1] - skinYMin) / skinYSpan,
  ];
  void frontUV;

  for (let ri = 0; ri < rings.length - 1; ri++) {
    const r0 = rings[ri];
    const r1 = rings[ri + 1];
    const t0 = (r0.y - yMin) / ySpan;
    const t1 = (r1.y - yMin) / ySpan;

    // 1. Back/side panels (exact hair-compatible hull)
    const bPts0 = getBackRingPts(r0);
    const bPts1 = getBackRingPts(r1);
    for (let i = 0; i < bPts0.length - 1; i++) {
      const p0 = bPts0[i];
      const p1 = bPts0[i + 1];
      const p2 = bPts1[i + 1];
      const p3 = bPts1[i];
      const rect = ri >= rings.length - 2 ? skinUV : sideUV;
      const v0 = THREE.MathUtils.lerp(rect.v0, rect.v1, t0);
      const v1 = THREE.MathUtils.lerp(rect.v0, rect.v1, t1);
      pushTri(p0, p1, p2, [rect.u0, v0], [rect.u1, v0], [rect.u1, v1]);
      pushTri(p0, p2, p3, [rect.u0, v0], [rect.u1, v1], [rect.u0, v1]);
    }

    // 2. Sculpted anime front face panels (exact 1:1 planar UV + mirror-symmetric triangulation)
    const fPts0 = getFrontRingPts(r0);
    const fPts1 = getFrontRingPts(r1);
    const half = (fPts0.length - 1) / 2;
    for (let s = 0; s < fPts0.length - 1; s++) {
      const p0 = fPts0[s];
      const p1 = fPts0[s + 1];
      const p2 = fPts1[s + 1];
      const p3 = fPts1[s];
      if (s < half) {
        pushFrontTri(p0, p1, p3, toSkinUV(p0), toSkinUV(p1), toSkinUV(p3));
        pushFrontTri(p1, p2, p3, toSkinUV(p1), toSkinUV(p2), toSkinUV(p3));
      } else {
        pushFrontTri(p0, p1, p2, toSkinUV(p0), toSkinUV(p1), toSkinUV(p2));
        pushFrontTri(p0, p2, p3, toSkinUV(p0), toSkinUV(p2), toSkinUV(p3));
      }
    }
  }

  // Cap top (+Y) and bottom (-Y) spanning full closed ring (back + front)
  const addCap = (ring: HeadRing, wantUp: boolean, uvRect: { u0: number; v0: number; u1: number; v1: number }) => {
    const fPts = getFrontRingPts(ring);
    const bPts = getBackRingPts(ring);
    const loop: Vec3[] = [...fPts.slice(0, -1), ...bPts.slice(0, -1)];
    const midZ = (ring.frontZ + ring.backZ) * 0.5;
    const center: Vec3 = [0, ring.y, midZ];
    const uc = (uvRect.u0 + uvRect.u1) * 0.5;
    const vc = (uvRect.v0 + uvRect.v1) * 0.5;
    for (let i = 0; i < loop.length; i++) {
      const ni = (i + 1) % loop.length;
      const pA = loop[i];
      const pB = loop[ni];
      a.set(center[0], center[1], center[2]);
      b.set(pA[0], pA[1], pA[2]);
      c.set(pB[0], pB[1], pB[2]);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      const ny = ab.z * ac.x - ab.x * ac.z;
      if ((wantUp && ny >= 0) || (!wantUp && ny <= 0)) {
        pushTri(center, pA, pB, [uc, vc], [uvRect.u0, uvRect.v0], [uvRect.u1, uvRect.v1]);
      } else {
        pushTri(center, pB, pA, [uc, vc], [uvRect.u1, uvRect.v1], [uvRect.u0, uvRect.v0]);
      }
    }
  };

  addCap(rings[rings.length - 1], true, crownUV);
  addCap(rings[0], false, skinUV);

  // Pure area-weighted smooth normals across the inner front face (zero lines/creases
  // inside the face) while keeping crisp flat-faceted bevel shading on the outermost
  // jaw/face-edge vertices (tepi muka, |x| matching each ring's sideX rim).
  const rimMaxXByY = new Map<number, number>();
  for (const r of rings) {
    rimMaxXByY.set(Math.round(r.y * 1000), r.sideX);
  }
  const fVertCount = fPos.length / 3;
  const fSmoothNorm = new Float32Array(fNorm.length);
  const cornerGroups = new Map<string, number[]>();
  const triArea = new Float32Array(fVertCount / 3);

  for (let t = 0; t < fVertCount / 3; t++) {
    const i0 = t * 9;
    const ax_ = fPos[i0 + 3] - fPos[i0];
    const ay_ = fPos[i0 + 4] - fPos[i0 + 1];
    const az_ = fPos[i0 + 5] - fPos[i0 + 2];
    const bx_ = fPos[i0 + 6] - fPos[i0];
    const by_ = fPos[i0 + 7] - fPos[i0 + 1];
    const bz_ = fPos[i0 + 8] - fPos[i0 + 2];
    const cx_ = ay_ * bz_ - az_ * by_;
    const cy_ = az_ * bx_ - ax_ * bz_;
    const cz_ = ax_ * by_ - ay_ * bx_;
    triArea[t] = Math.hypot(cx_, cy_, cz_) * 0.5;
  }

  for (let v = 0; v < fVertCount; v++) {
    const px = fPos[v * 3];
    const py = fPos[v * 3 + 1];
    const pz = fPos[v * 3 + 2];
    const rimX = rimMaxXByY.get(Math.round(py * 1000));
    const isOuterRim = rimX !== undefined && Math.abs(Math.abs(px) - rimX) < 0.01;
    if (isOuterRim) {
      fSmoothNorm[v * 3] = fNorm[v * 3];
      fSmoothNorm[v * 3 + 1] = fNorm[v * 3 + 1];
      fSmoothNorm[v * 3 + 2] = fNorm[v * 3 + 2];
      continue;
    }
    const key = `${Math.round(px * 1000)},${Math.round(py * 1000)},${Math.round(pz * 1000)}`;
    let g = cornerGroups.get(key);
    if (!g) {
      g = [];
      cornerGroups.set(key, g);
    }
    g.push(v);
  }

  for (const group of cornerGroups.values()) {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const vj of group) {
      const w = Math.max(0.001, triArea[Math.floor(vj / 3)]);
      sx += fNorm[vj * 3] * w;
      sy += fNorm[vj * 3 + 1] * w;
      sz += fNorm[vj * 3 + 2] * w;
    }
    const len = Math.hypot(sx, sy, sz) || 1;
    const nx = sx / len;
    const ny = sy / len;
    const nz = sz / len;
    for (const vi of group) {
      fSmoothNorm[vi * 3] = nx;
      fSmoothNorm[vi * 3 + 1] = ny;
      fSmoothNorm[vi * 3 + 2] = nz;
    }
  }

  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  fGeo.setAttribute('normal', new THREE.BufferAttribute(fSmoothNorm, 3));
  fGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUV, 2));
  fGeo.computeBoundingSphere();
  fGeo.computeBoundingBox();
  frontSkinGeoOut.geo = fGeo;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

export function createMaleCharacter(): MaleCharacterRig {
  const atlas = createMaleTextureAtlas();
  const faceAtlas = createAnimeFaceAtlas();
  const smoothSkinTex = createSmoothAnimeSkinTexture();
  const dynamicFace = createDynamicFaceRenderer();
  const S = atlas.size;
  const R = atlas.regions;
  const FS = faceAtlas.size;
  const FR = faceAtlas.regions;

  const geometries: THREE.BufferGeometry[] = [];
  const extraMaterials: THREE.Material[] = [];
  const exportRecords: ExportableMeshRecord[] = [];
  const bonesMap = new Map<string, THREE.Group>();
  const boneParents = new Map<string, string | undefined>();
  const bonePivotsBedrock = new Map<string, Vec3>();
  // Parallel THREE.Bone skeleton driving continuous welded SkinnedMeshes (zero joint balls!)
  const skelBones: THREE.Bone[] = [];
  const skelBoneIndex = new Map<string, number>();
  const skelBoneByName = new Map<string, THREE.Bone>();
  const skelPairs: Array<{ group: THREE.Group; bone: THREE.Bone }> = [];
  const pendingSkinnedMeshes: THREE.SkinnedMesh[] = [];
  let skelRootBone: THREE.Bone | null = null;

  let totalVerts = 0;
  let totalTris = 0;

  let isDisposed = false;

  // Primary crisp anime cel-compatible PBR material
  const material = new THREE.MeshStandardMaterial({
    map: atlas.texture,
    roughness: 0.74,
    metalness: 0.04,
    side: THREE.FrontSide,
  });

  // Solid natural obsidian black PBR material for the imported OBJ hair model
  // (model has no embedded color/texture; DoubleSide keeps thin hair strands solid from all angles)
  const hairMaterial = new THREE.MeshStandardMaterial({
    color: 0x15171d,
    roughness: 0.42,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  extraMaterials.push(hairMaterial);

  // Subtle matte fabric for black short pants
  const shortsMaterial = new THREE.MeshStandardMaterial({
    map: atlas.texture,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.FrontSide,
  });
  extraMaterials.push(shortsMaterial);

  // Smooth front face skin material (uses hybrid normals so center face stays smooth while outer jawbone is sharp!)
  const faceSkinMaterial = new THREE.MeshStandardMaterial({
    map: smoothSkinTex,
    roughness: 0.68,
    metalness: 0.0,
    side: THREE.FrontSide,
  });
  extraMaterials.push(faceSkinMaterial);

  // Unified seamless transparent dynamic expression material (ZERO cut-out patches!)
  const dynamicFaceMaterial = new THREE.MeshStandardMaterial({
    map: dynamicFace.texture,
    transparent: true,
    depthWrite: false,
    roughness: 0.56,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.FrontSide,
  });
  extraMaterials.push(dynamicFaceMaterial);

  // Metallic prop material
  const metalPropMaterial = new THREE.MeshStandardMaterial({
    map: atlas.texture,
    roughness: 0.28,
    metalness: 0.78,
  });
  extraMaterials.push(metalPropMaterial);

  const registerBone = (
    name: string,
    parent: THREE.Group | null,
    parentName: string | undefined,
    bedrockPivot: Vec3
  ): THREE.Group => {
    const g = new THREE.Group();
    g.name = name;
    const parentPivot = parentName ? bonePivotsBedrock.get(parentName) ?? [0, 0, 0] : [0, 0, 0];
    const relX = bedrockPivot[0] - parentPivot[0];
    const relY = bedrockPivot[1] - parentPivot[1];
    const relZ = bedrockPivot[2] - parentPivot[2];
    g.position.set(relX, relY, relZ);
    bonesMap.set(name, g);
    boneParents.set(name, parentName);
    bonePivotsBedrock.set(name, bedrockPivot);
    if (parent) parent.add(g);

    // Create paired THREE.Bone mirroring exact hierarchy & rest pivot
    const sb = new THREE.Bone();
    sb.name = `skel_${name}`;
    sb.position.set(relX, relY, relZ);
    skelBoneIndex.set(name, skelBones.length);
    skelBoneByName.set(name, sb);
    skelBones.push(sb);
    skelPairs.push({ group: g, bone: sb });
    if (parentName && skelBoneByName.has(parentName)) {
      skelBoneByName.get(parentName)!.add(sb);
    } else if (!skelRootBone) {
      skelRootBone = sb;
    }

    return g;
  };

  const addMesh = (
    boneName: string,
    group: THREE.Group,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    localPos?: Vec3,
    localRot?: Vec3,
    exportable = true,
    castShadow = true
  ): THREE.Mesh => {
    geometries.push(geo);
    totalVerts += geo.attributes.position.count;
    totalTris += geo.attributes.position.count / 3;
    const m = new THREE.Mesh(geo, mat);
    m.name = `${boneName}_mesh`;
    m.castShadow = castShadow;
    m.receiveShadow = true;
    if (localPos) m.position.set(localPos[0], localPos[1], localPos[2]);
    if (localRot) m.rotation.set(localRot[0], localRot[1], localRot[2]);
    group.add(m);
    if (exportable) {
      exportRecords.push({
        boneName,
        mesh: m,
        pivotBedrock: bonePivotsBedrock.get(boneName) ?? [0, 0, 0],
      });
    }
    return m;
  };

  // =========================================================================
  // CONTINUOUS WELDED SKINNED BLOCKY TUBE BUILDER
  // Eliminates ALL visible joint spheres/balls & ALL cracks/gaps at bends!
  // Every ring corner shares identical position + bone weights across faces.
  // =========================================================================
  interface SkinWeightEntry {
    bone: string;
    w: number;
  }

  interface TubeRing {
    y: number;
    w: number;
    d: number;
    x?: number;
    z?: number;
    weights: SkinWeightEntry[];
    // Vertical UV coord inside current band's rect (0=bottom, 1=top)
    v?: number;
  }

  interface TubeBandUV {
    startRing: number;
    endRing: number;
    front: UVRect;
    back: UVRect;
    left: UVRect;
    right: UVRect;
  }

  interface SkinnedTubeOpts {
    name: string;
    rings: TubeRing[];
    bands: TubeBandUV[];
    material: THREE.Material;
    capBottom?: UVRect;
    capTop?: UVRect;
    exportBoneFallback?: string;
    castShadow?: boolean;
  }

  const normalizeWeights = (entries: SkinWeightEntry[]): [number[], number[]] => {
    const top = [...entries].filter((e) => e.w > 0).sort((a, b) => b.w - a.w).slice(0, 4);
    let sum = 0;
    for (const e of top) sum += e.w;
    const idx = [0, 0, 0, 0];
    const wts = [0, 0, 0, 0];
    if (sum <= 0) return [idx, wts];
    for (let i = 0; i < top.length; i++) {
      idx[i] = skelBoneIndex.get(top[i].bone) ?? 0;
      wts[i] = top[i].w / sum;
    }
    return [idx, wts];
  };

  const dominantBone = (a: SkinWeightEntry[], b: SkinWeightEntry[]): string => {
    const totals = new Map<string, number>();
    for (const e of a) totals.set(e.bone, (totals.get(e.bone) ?? 0) + e.w);
    for (const e of b) totals.set(e.bone, (totals.get(e.bone) ?? 0) + e.w);
    let best = 'waist';
    let bestW = -1;
    for (const [k, v] of totals.entries()) {
      if (v > bestW) {
        bestW = v;
        best = k;
      }
    }
    return best;
  };

  // Builds a watertight outward-wound CCW SkinnedMesh blocky tube + optional exportable static mesh slices
  const addSkinnedBlockyTube = (opts: SkinnedTubeOpts): THREE.SkinnedMesh => {
    const { rings, bands, material: mat, capBottom, capTop, castShadow = true } = opts;

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const skinIndices: number[] = [];
    const skinWeights: number[] = [];

    // Also record rest-pose static quads per dominant bone for Bedrock geometry.json export
    const exportBuckets = new Map<string, { pos: number[]; norm: number[]; uv: number[] }>();
    const getBucket = (bn: string) => {
      let bk = exportBuckets.get(bn);
      if (!bk) {
        bk = { pos: [], norm: [], uv: [] };
        exportBuckets.set(bn, bk);
      }
      return bk;
    };

    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const nVec = new THREE.Vector3();

    const corner = (r: TubeRing, sx: number, sz: number): Vec3 => [
      (r.x ?? 0) + sx * r.w * 0.5,
      r.y,
      (r.z ?? 0) + sz * r.d * 0.5,
    ];

    const pushSkinnedQuad = (
      p0: Vec3,
      w0: SkinWeightEntry[],
      p1: Vec3,
      w1: SkinWeightEntry[],
      p2: Vec3,
      w2: SkinWeightEntry[],
      p3: Vec3,
      w3: SkinWeightEntry[],
      u0: number,
      v0: number,
      u1: number,
      v1: number,
      expBone: string
    ) => {
      va.set(p0[0], p0[1], p0[2]);
      vb.set(p1[0], p1[1], p1[2]);
      vc.set(p2[0], p2[1], p2[2]);
      ab.subVectors(vb, va);
      ac.subVectors(vc, va);
      nVec.crossVectors(ab, ac).normalize();
      if (nVec.lengthSq() < 1e-8) return;

      const [i0, wt0] = normalizeWeights(w0);
      const [i1, wt1] = normalizeWeights(w1);
      const [i2, wt2] = normalizeWeights(w2);
      const [i3, wt3] = normalizeWeights(w3);

      const bk = getBucket(expBone);

      const emit = (p: Vec3, si: number[], sw: number[], u: number, v: number) => {
        positions.push(p[0], p[1], p[2]);
        normals.push(nVec.x, nVec.y, nVec.z);
        uvs.push(u, v);
        skinIndices.push(si[0], si[1], si[2], si[3]);
        skinWeights.push(sw[0], sw[1], sw[2], sw[3]);
        const pivot = bonePivotsBedrock.get(expBone) ?? [0, 0, 0];
        bk.pos.push(p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]);
        bk.norm.push(nVec.x, nVec.y, nVec.z);
        bk.uv.push(u, v);
      };

      // CCW outward triangles
      emit(p0, i0, wt0, u0, v0);
      emit(p1, i1, wt1, u1, v0);
      emit(p2, i2, wt2, u1, v1);
      emit(p0, i0, wt0, u0, v0);
      emit(p2, i2, wt2, u1, v1);
      emit(p3, i3, wt3, u0, v1);
    };

    for (const band of bands) {
      const yMin = rings[band.startRing].y;
      const yMax = rings[band.endRing].y;
      const ySpan = Math.abs(yMax - yMin) > 1e-6 ? yMax - yMin : 1;

      const fRect = rectToNormalizedUV(band.front, S, 0.0);
      const bRect = rectToNormalizedUV(band.back, S, 0.0);
      const lRect = rectToNormalizedUV(band.left, S, 0.0);
      const rRect = rectToNormalizedUV(band.right, S, 0.0);

      for (let i = band.startRing; i < band.endRing; i++) {
        const ra = rings[i];
        const rb = rings[i + 1];

        // Ensure vertical t goes strictly 0..1 from bottom to top of the band
        const ta = THREE.MathUtils.clamp((ra.y - yMin) / ySpan, 0, 1);
        const tb = THREE.MathUtils.clamp((rb.y - yMin) / ySpan, 0, 1);

        // Make sure bottom/top winding is ALWAYS outward regardless of ring order
        const isAscending = rb.y >= ra.y;
        const rLo = isAscending ? ra : rb;
        const rHi = isAscending ? rb : ra;
        const tLo = isAscending ? ta : tb;
        const tHi = isAscending ? tb : ta;

        const loFL = corner(rLo, 1, -1);
        const loFR = corner(rLo, -1, -1);
        const loBR = corner(rLo, -1, 1);
        const loBL = corner(rLo, 1, 1);
        const hiFL = corner(rHi, 1, -1);
        const hiFR = corner(rHi, -1, -1);
        const hiBR = corner(rHi, -1, 1);
        const hiBL = corner(rHi, 1, 1);

        const bn = opts.exportBoneFallback ?? dominantBone(rLo.weights, rHi.weights);

        // Front (-Z): left=+X, right=-X
        pushSkinnedQuad(
          loFL, rLo.weights, loFR, rLo.weights, hiFR, rHi.weights, hiFL, rHi.weights,
          fRect.u0, THREE.MathUtils.lerp(fRect.v0, fRect.v1, tLo),
          fRect.u1, THREE.MathUtils.lerp(fRect.v0, fRect.v1, tHi),
          bn
        );
        // Back (+Z): left=-X, right=+X
        pushSkinnedQuad(
          loBR, rLo.weights, loBL, rLo.weights, hiBL, rHi.weights, hiBR, rHi.weights,
          bRect.u0, THREE.MathUtils.lerp(bRect.v0, bRect.v1, tLo),
          bRect.u1, THREE.MathUtils.lerp(bRect.v0, bRect.v1, tHi),
          bn
        );
        // Character Left (+X): left=+Z, right=-Z
        pushSkinnedQuad(
          loBL, rLo.weights, loFL, rLo.weights, hiFL, rHi.weights, hiBL, rHi.weights,
          lRect.u0, THREE.MathUtils.lerp(lRect.v0, lRect.v1, tLo),
          lRect.u1, THREE.MathUtils.lerp(lRect.v0, lRect.v1, tHi),
          bn
        );
        // Character Right (-X): left=-Z, right=+Z
        pushSkinnedQuad(
          loFR, rLo.weights, loBR, rLo.weights, hiBR, rHi.weights, hiFR, rHi.weights,
          rRect.u0, THREE.MathUtils.lerp(rRect.v0, rRect.v1, tLo),
          rRect.u1, THREE.MathUtils.lerp(rRect.v0, rRect.v1, tHi),
          bn
        );
      }
    }

    if (capBottom && rings.length > 0) {
      // Pick the ring with lowest Y
      let botR = rings[0];
      for (const r of rings) if (r.y < botR.y) botR = r;
      const cr = rectToNormalizedUV(capBottom, S, 0.0);
      const bn = opts.exportBoneFallback ?? dominantBone(botR.weights, []);
      pushSkinnedQuad(
        corner(botR, 1, 1), botR.weights,
        corner(botR, -1, 1), botR.weights,
        corner(botR, -1, -1), botR.weights,
        corner(botR, 1, -1), botR.weights,
        cr.u0, cr.v0, cr.u1, cr.v1, bn
      );
    }

    if (capTop && rings.length > 0) {
      let topR = rings[0];
      for (const r of rings) if (r.y > topR.y) topR = r;
      const cr = rectToNormalizedUV(capTop, S, 0.0);
      const bn = opts.exportBoneFallback ?? dominantBone(topR.weights, []);
      pushSkinnedQuad(
        corner(topR, 1, -1), topR.weights,
        corner(topR, -1, -1), topR.weights,
        corner(topR, -1, 1), topR.weights,
        corner(topR, 1, 1), topR.weights,
        cr.u0, cr.v0, cr.u1, cr.v1, bn
      );
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    geometries.push(geo);

    totalVerts += geo.attributes.position.count;
    totalTris += geo.attributes.position.count / 3;

    const sm = new THREE.SkinnedMesh(geo, mat);
    sm.name = opts.name;
    sm.castShadow = castShadow;
    sm.receiveShadow = true;
    sm.frustumCulled = false;
    root.add(sm);
    pendingSkinnedMeshes.push(sm);

    // Record clean static export slices per bone (used only by bedrockExporter.ts, never rendered)
    for (const [bn, bk] of exportBuckets.entries()) {
      const expGeo = new THREE.BufferGeometry();
      expGeo.setAttribute('position', new THREE.Float32BufferAttribute(bk.pos, 3));
      expGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bk.norm, 3));
      expGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bk.uv, 2));
      geometries.push(expGeo);
      const expMesh = new THREE.Mesh(expGeo, mat);
      const bg = bonesMap.get(bn);
      if (bg) {
        exportRecords.push({
          boneName: bn,
          mesh: expMesh,
          pivotBedrock: bonePivotsBedrock.get(bn) ?? [0, 0, 0],
        });
      }
    }

    return sm;
  };

  // =========================================================================
  // ROOT / WAIST / BODY (Unified seamless blocky torso, waist & black shorts)
  // =========================================================================
  // Subtle leg extension (+1.0 thigh, +1.0 shin) for balanced athletic anime male proportions (leg/torso = 1.36)
  const LEG_EXT = 2.0;
  const root = registerBone('root', null, undefined, [0, 0, 0]);
  const waist = registerBone('waist', root, 'root', [0, 12.2 + LEG_EXT, 0]);
  // Torso hinge sits smoothly at waistband line (14.32 + LEG_EXT); vertices blend continuously across it!
  const body = registerBone('body', waist, 'waist', [0, 14.32 + LEG_EXT, 0]);
  // Register head bone before building torso_neck_skinned so neck vertices bind to 'head' instead of falling back to 'root' (bone 0)!
  const HEAD_SCALE = 0.85;
  const HEAD_PIVOT_Y = 23.82 + LEG_EXT;
  const head = registerBone('head', body, 'body', [0, HEAD_PIVOT_Y, 0.0]);

  // --- 1. Continuous Black Shorts Pelvis -> Waistband (Y = 12.15..14.32 + LEG_EXT) ---
  // Top ring matches shirtless Abdomen bottom ring EXACTLY (w=4.54, d=2.48, weights waist:0.30/body:0.70)!
  addSkinnedBlockyTube({
    name: 'shorts_pelvis_skinned',
    material: shortsMaterial,
    rings: [
      { y: 12.15 + LEG_EXT, w: 4.96, d: 2.52, weights: [{ bone: 'waist', w: 1.0 }] },
      { y: 12.72 + LEG_EXT, w: 4.92, d: 2.56, weights: [{ bone: 'waist', w: 1.0 }] },
      { y: 13.26 + LEG_EXT, w: 4.84, d: 2.60, weights: [{ bone: 'waist', w: 1.0 }] },
      { y: 13.68 + LEG_EXT, w: 4.78, d: 2.60, weights: [{ bone: 'waist', w: 0.90 }, { bone: 'body', w: 0.10 }] },
      { y: 13.92 + LEG_EXT, w: 4.72, d: 2.58, weights: [{ bone: 'waist', w: 0.68 }, { bone: 'body', w: 0.32 }] },
      { y: 14.14 + LEG_EXT, w: 4.64, d: 2.54, weights: [{ bone: 'waist', w: 0.48 }, { bone: 'body', w: 0.52 }] },
      { y: 14.32 + LEG_EXT, w: 4.54, d: 2.48, weights: [{ bone: 'waist', w: 0.30 }, { bone: 'body', w: 0.70 }] },
    ],
    bands: [
      {
        startRing: 0,
        endRing: 3,
        front: R.shortsPelvisFront,
        back: R.shortsPelvisBack,
        left: R.shortsPelvisSide,
        right: R.shortsPelvisSide,
      },
      {
        startRing: 3,
        endRing: 6,
        front: R.shortsWaistFront,
        back: R.shortsWaistBack,
        left: R.shortsPelvisSide,
        right: R.shortsPelvisSide,
      },
    ],
    capBottom: R.shortsHem,
  });

  // Subtle tailored elastic waistband ridge wrapping flush on the shorts top (identical weights -> zero clip!)
  addSkinnedBlockyTube({
    name: 'shorts_waist_lip_skinned',
    material: shortsMaterial,
    rings: [
      { y: 13.70 + LEG_EXT, w: 4.86, d: 2.66, weights: [{ bone: 'waist', w: 0.90 }, { bone: 'body', w: 0.10 }] },
      { y: 13.94 + LEG_EXT, w: 4.80, d: 2.64, weights: [{ bone: 'waist', w: 0.68 }, { bone: 'body', w: 0.32 }] },
      { y: 14.16 + LEG_EXT, w: 4.72, d: 2.60, weights: [{ bone: 'waist', w: 0.48 }, { bone: 'body', w: 0.52 }] },
      { y: 14.34 + LEG_EXT, w: 4.62, d: 2.54, weights: [{ bone: 'waist', w: 0.30 }, { bone: 'body', w: 0.70 }] },
    ],
    bands: [
      {
        startRing: 0,
        endRing: 3,
        front: R.shortsWaistFront,
        back: R.shortsWaistBack,
        left: R.shortsPelvisSide,
        right: R.shortsPelvisSide,
      },
    ],
    capBottom: R.shortsHem,
    capTop: R.shortsHem,
    castShadow: false,
  });

  // --- 2. Continuous Shirtless Torso + Abdomen + Chest + Trapezius + Neck ---
  // Welded 1:1 to shorts waistband top ring (w=4.54, d=2.48, weights waist:0.30/body:0.70)!
  addSkinnedBlockyTube({
    name: 'torso_neck_skinned',
    material,
    rings: [
      // Lower abdomen & waist blend (ZERO break, ZERO oval peg!)
      { y: 14.32 + LEG_EXT, w: 4.54, d: 2.48, weights: [{ bone: 'waist', w: 0.30 }, { bone: 'body', w: 0.70 }] },
      { y: 14.62 + LEG_EXT, w: 4.56, d: 2.50, weights: [{ bone: 'waist', w: 0.14 }, { bone: 'body', w: 0.86 }] },
      { y: 15.02 + LEG_EXT, w: 4.64, d: 2.56, weights: [{ bone: 'waist', w: 0.04 }, { bone: 'body', w: 0.96 }] },
      { y: 15.72 + LEG_EXT, w: 4.80, d: 2.66, weights: [{ bone: 'body', w: 1.0 }] },
      { y: 16.65 + LEG_EXT, w: 5.00, d: 2.76, weights: [{ bone: 'body', w: 1.0 }] },
      { y: 17.55 + LEG_EXT, w: 5.18, d: 2.86, weights: [{ bone: 'body', w: 1.0 }] },
      // Lean athletic V-taper ribcage / chest aligned with the arm shoulder line
      // (outer torso corners follow exact arm slope angles so zero excess torso sticks out!)
      { y: 18.85 + LEG_EXT, w: 5.56, d: 2.98, z: -0.01, weights: [{ bone: 'body', w: 1.0 }] },
      { y: 20.15 + LEG_EXT, w: 6.02, d: 3.08, z: -0.02, weights: [{ bone: 'body', w: 1.0 }] },
      { y: 21.45 + LEG_EXT, w: 6.18, d: 3.12, z: -0.04, weights: [{ bone: 'body', w: 1.0 }] },
      { y: 22.15 + LEG_EXT, w: 5.96, d: 2.92, z: -0.04, weights: [{ bone: 'body', w: 1.0 }] },
      { y: 22.55 + LEG_EXT, w: 5.36, d: 2.66, z: -0.03, weights: [{ bone: 'body', w: 1.0 }] },
      // Trapezius slope parallel to the upper shoulder edge into neck base
      { y: 22.92 + LEG_EXT, w: 4.02, d: 2.28, z: 0.01, weights: [{ bone: 'body', w: 1.0 }] },
      { y: 23.38 + LEG_EXT, w: 1.72, d: 1.50, z: 0.14, weights: [{ bone: 'body', w: 0.92 }, { bone: 'head', w: 0.08 }] },
      // Continuous slender anime neck tailored to the slightly lowered, proportioned head (ZERO neck ball, ZERO chin clip!)
      { y: 23.70 + LEG_EXT, w: 1.48, d: 1.38, z: 0.20, weights: [{ bone: 'body', w: 0.68 }, { bone: 'head', w: 0.32 }] },
      { y: 24.05 + LEG_EXT, w: 1.32, d: 1.28, z: 0.26, weights: [{ bone: 'body', w: 0.34 }, { bone: 'head', w: 0.66 }] },
      { y: 24.42 + LEG_EXT, w: 1.24, d: 1.22, z: 0.30, weights: [{ bone: 'head', w: 1.0 }] },
      { y: 24.72 + LEG_EXT, w: 1.20, d: 1.18, z: 0.32, weights: [{ bone: 'head', w: 1.0 }] },
    ],
    bands: [
      {
        startRing: 0,
        endRing: 5,
        front: R.abFront,
        back: R.torsoBack,
        left: R.chestSide,
        right: R.chestSide,
      },
      {
        startRing: 5,
        endRing: 9,
        front: R.torsoFront,
        back: R.torsoBack,
        left: R.chestSide,
        right: R.chestSide,
      },
      {
        startRing: 9,
        endRing: 12,
        front: R.skinPlain,
        back: R.skinPlain,
        left: R.skinPlain,
        right: R.skinPlain,
      },
      {
        startRing: 12,
        endRing: 16,
        front: R.neck,
        back: R.skinPlain,
        left: R.skinPlain,
        right: R.skinPlain,
      },
    ],
    capTop: R.skinPlain,
  });

  // Sculpted flat 5D blocky pectoral planes (lean athletic chest contour, rigid on body)
  for (const s of [1, -1]) {
    addMesh(
      'body',
      body,
      createTaperedBox(
        {
          wBottom: 2.34,
          wTop: 2.5,
          dBottom: 0.34,
          dTop: 0.28,
          height: 2.24,
          y0: 4.98,
          xBottom: s * 1.32,
          xTop: s * 1.38,
          zBottom: -1.52,
          zTop: -1.56,
          uvs: { all: R.skinPlain },
        },
        S
      ),
      material
    );
  }

  // =========================================================================
  // CONTINUOUS LEGS, SHORTS SLEEVES & BARE FEET (Zero hip/knee/ankle balls!)
  // =========================================================================
  const buildLeg = (side: 'left' | 'right') => {
    const sign = side === 'left' ? 1 : -1;
    const legName = side === 'left' ? 'leftLeg' : 'rightLeg';
    const lowerName = side === 'left' ? 'leftLowerLeg' : 'rightLowerLeg';
    const footName = side === 'left' ? 'leftFoot' : 'rightFoot';
    const colX = sign * 1.32;

    const leg = registerBone(legName, waist, 'waist', [colX, 12.15 + LEG_EXT, 0.0]);
    const lower = registerBone(lowerName, leg, legName, [colX, 6.4 + LEG_EXT * 0.5, 0.0]);
    const foot = registerBone(footName, lower, lowerName, [colX, 1.05, 0.0]);

    // --- Black Short Pants Leg Sleeve: seamlessly blended from waist pelvis down to cuff hem! ---
    // NO protruding hip drum, NO ball, NO hard crease when walking/bending!
    addSkinnedBlockyTube({
      name: `${side}_shorts_leg_skinned`,
      material: shortsMaterial,
      rings: [
        { y: 8.38 + LEG_EXT - 0.15, w: 2.48, d: 2.50, x: sign * 1.38, weights: [{ bone: legName, w: 1.0 }] },
        { y: 9.55 + LEG_EXT - 0.10, w: 2.40, d: 2.44, x: sign * 1.36, weights: [{ bone: legName, w: 1.0 }] },
        { y: 10.75 + LEG_EXT, w: 2.34, d: 2.40, x: sign * 1.33, weights: [{ bone: legName, w: 0.94 }, { bone: 'waist', w: 0.06 }] },
        { y: 11.45 + LEG_EXT, w: 2.34, d: 2.42, x: sign * 1.30, weights: [{ bone: legName, w: 0.76 }, { bone: 'waist', w: 0.24 }] },
        { y: 11.95 + LEG_EXT, w: 2.36, d: 2.46, x: sign * 1.28, weights: [{ bone: legName, w: 0.52 }, { bone: 'waist', w: 0.48 }] },
        { y: 12.28 + LEG_EXT, w: 2.38, d: 2.48, x: sign * 1.25, weights: [{ bone: legName, w: 0.26 }, { bone: 'waist', w: 0.74 }] },
        { y: 12.68 + LEG_EXT, w: 2.40, d: 2.48, x: sign * 1.23, weights: [{ bone: legName, w: 0.08 }, { bone: 'waist', w: 0.92 }] },
        { y: 13.05 + LEG_EXT, w: 2.40, d: 2.48, x: sign * 1.23, weights: [{ bone: 'waist', w: 1.0 }] },
      ],
      bands: [
        {
          startRing: 0,
          endRing: 7,
          front: R.shortsLegFront,
          back: R.shortsLegBack,
          left: R.shortsLegSide,
          right: R.shortsLegSide,
        },
      ],
      capBottom: R.shortsHem,
    });

    // --- Continuous Bare Thigh -> Knee -> Calf -> Ankle -> Heel/Midfoot (ZERO knee/ankle balls!) ---
    addSkinnedBlockyTube({
      name: `${side}_leg_skin_skinned`,
      material,
      rings: [
        // Grounded flat foot base (Y = 0.00 strict!)
        { y: 0.00, w: 1.82, d: 3.00, x: colX, z: -0.60, weights: [{ bone: footName, w: 1.0 }] },
        { y: 0.42, w: 1.78, d: 2.95, x: colX, z: -0.58, weights: [{ bone: footName, w: 1.0 }] },
        { y: 0.68, w: 1.68, d: 2.18, x: colX, z: -0.26, weights: [{ bone: footName, w: 1.0 }] },
        // Ankle smooth bend rings (around Y = 1.05)
        { y: 0.90, w: 1.62, d: 1.92, x: colX, z: -0.14, weights: [{ bone: footName, w: 0.78 }, { bone: lowerName, w: 0.22 }] },
        { y: 1.18, w: 1.56, d: 1.72, x: colX, z: -0.04, weights: [{ bone: footName, w: 0.46 }, { bone: lowerName, w: 0.54 }] },
        { y: 1.48, w: 1.54, d: 1.64, x: colX, z: 0.00, weights: [{ bone: footName, w: 0.16 }, { bone: lowerName, w: 0.84 }] },
        // Sculpted lean elongated calf
        { y: 2.20, w: 1.56, d: 1.64, x: colX, z: 0.01, weights: [{ bone: lowerName, w: 1.0 }] },
        { y: 4.00, w: 1.78, d: 1.84, x: colX, z: 0.05, weights: [{ bone: lowerName, w: 1.0 }] },
        { y: 5.75, w: 1.94, d: 1.98, x: colX, z: 0.07, weights: [{ bone: lowerName, w: 1.0 }] },
        // Knee smooth bend rings (5 rings around Y = 6.40 + LEG_EXT * 0.5 = 7.40)
        { y: 5.82 + LEG_EXT * 0.5, w: 1.94, d: 1.96, x: colX, z: 0.02, weights: [{ bone: lowerName, w: 0.86 }, { bone: legName, w: 0.14 }] },
        { y: 6.14 + LEG_EXT * 0.5, w: 1.96, d: 1.98, x: colX, z: -0.02, weights: [{ bone: lowerName, w: 0.66 }, { bone: legName, w: 0.34 }] },
        { y: 6.40 + LEG_EXT * 0.5, w: 1.96, d: 1.98, x: colX, z: -0.03, weights: [{ bone: lowerName, w: 0.50 }, { bone: legName, w: 0.50 }] },
        { y: 6.66 + LEG_EXT * 0.5, w: 1.96, d: 1.98, x: colX, z: -0.03, weights: [{ bone: lowerName, w: 0.34 }, { bone: legName, w: 0.66 }] },
        { y: 6.95 + LEG_EXT * 0.5, w: 1.98, d: 1.98, x: colX, z: -0.02, weights: [{ bone: lowerName, w: 0.14 }, { bone: legName, w: 0.86 }] },
        // Bare upper thigh tucked neatly inside shorts cuff
        { y: 8.95, w: 2.00, d: 2.00, x: colX, z: 0.00, weights: [{ bone: legName, w: 1.0 }] },
        { y: 10.05, w: 2.02, d: 2.02, x: colX, z: 0.00, weights: [{ bone: legName, w: 1.0 }] },
        { y: 11.20, w: 2.02, d: 2.02, x: colX, z: 0.00, weights: [{ bone: legName, w: 1.0 }] },
      ],
      bands: [
        {
          startRing: 0,
          endRing: 3,
          front: R.footFront,
          back: R.footSide,
          left: R.footSide,
          right: R.footSide,
        },
        {
          startRing: 3,
          endRing: 12,
          front: R.calfFront,
          back: R.calfBack,
          left: R.skinPlain,
          right: R.skinPlain,
        },
        {
          startRing: 12,
          endRing: 16,
          front: R.thighBare,
          back: R.thighBare,
          left: R.thighBare,
          right: R.thighBare,
        },
      ],
      capBottom: R.skinPlain,
      capTop: R.skinPlain,
    });

    // Forefoot / blocky toes extension (grounded flat at local Y = -1.05 -> world Y = 0.00)
    addMesh(
      footName,
      foot,
      createTaperedBox(
        {
          wBottom: 1.88,
          wTop: 1.78,
          dBottom: 1.4,
          dTop: 1.22,
          height: 0.88,
          y0: -1.05,
          zBottom: -2.32,
          zTop: -2.18,
          uvs: {
            front: R.footFront,
            back: R.skinPlain,
            left: R.footSide,
            right: R.footSide,
            top: R.footTop,
            bottom: R.skinPlain,
          },
        },
        S
      ),
      material
    );

    return { leg, lower, foot };
  };

  const leftLegBuilt = buildLeg('left');
  const rightLegBuilt = buildLeg('right');

  // =========================================================================
  // CONTINUOUS ARMS + HANDS + 2-SEGMENT WELDED BLOCKY FINGERS (Zero balls!)
  // =========================================================================
  const buildFinger = (
    name: string,
    parent: THREE.Group,
    parentName: string,
    pivotLocal: Vec3,
    w: number,
    d: number,
    len1: number,
    len2: number,
    sideSign: number,
    isThumb: boolean
  ): FingerBonePair => {
    const parentWorld = bonePivotsBedrock.get(parentName) ?? [0, 0, 0];
    const p1World: Vec3 = [
      parentWorld[0] + pivotLocal[0],
      parentWorld[1] + pivotLocal[1],
      parentWorld[2] + pivotLocal[2],
    ];
    const prox = registerBone(name, parent, parentName, p1World);
    const distName = `${name}_tip`;
    const p2World: Vec3 = [p1World[0], p1World[1] - len1, p1World[2]];
    const dist = registerBone(distName, prox, name, p2World);

    const cx = p1World[0];
    const cy = p1World[1];
    const cz = p1World[2];

    // Single continuous welded blocky finger tube (ZERO knuckle/mid-joint balls!)
    addSkinnedBlockyTube({
      name: `${name}_skinned`,
      material,
      rings: [
        // Tip with subtle natural taper
        { y: cy - len1 - len2, w: w * 0.76, d: d * 0.76, x: cx, z: cz, weights: [{ bone: distName, w: 1.0 }] },
        { y: cy - len1 - len2 * 0.45, w: w * 0.86, d: d * 0.86, x: cx, z: cz, weights: [{ bone: distName, w: 1.0 }] },
        // Middle joint smooth bend rings
        { y: cy - len1 - 0.08, w: w * 0.90, d: d * 0.90, x: cx, z: cz, weights: [{ bone: distName, w: 0.82 }, { bone: name, w: 0.18 }] },
        { y: cy - len1, w: w * 0.92, d: d * 0.92, x: cx, z: cz, weights: [{ bone: distName, w: 0.50 }, { bone: name, w: 0.50 }] },
        { y: cy - len1 + 0.08, w: w * 0.94, d: d * 0.94, x: cx, z: cz, weights: [{ bone: distName, w: 0.18 }, { bone: name, w: 0.82 }] },
        // Proximal segment
        { y: cy - len1 * 0.5, w: w * 0.96, d: d * 0.96, x: cx, z: cz, weights: [{ bone: name, w: 1.0 }] },
        // Knuckle bend into palm
        { y: cy - 0.08, w: w * 0.98, d: d * 0.98, x: cx, z: cz, weights: [{ bone: name, w: 0.85 }, { bone: parentName, w: 0.15 }] },
        { y: cy + 0.02, w: w, d: d, x: cx, z: cz, weights: [{ bone: name, w: 0.52 }, { bone: parentName, w: 0.48 }] },
        { y: cy + 0.14, w: w * 0.98, d: d * 0.98, x: cx, z: cz, weights: [{ bone: parentName, w: 1.0 }] },
      ],
      bands: [
        {
          startRing: 0,
          endRing: 3,
          front: R.fingerTip,
          back: R.finger,
          left: isThumb ? R.finger : sideSign > 0 ? R.fingerTip : R.finger,
          right: isThumb ? R.finger : sideSign < 0 ? R.fingerTip : R.finger,
        },
        {
          startRing: 3,
          endRing: 8,
          front: R.finger,
          back: R.finger,
          left: R.finger,
          right: R.finger,
        },
      ],
      capBottom: R.finger,
      capTop: R.finger,
    });

    return {
      proximal: prox,
      distal: dist,
      baseCurlZ: 0,
      baseSplay: 0,
    };
  };

  const buildGripProps = (side: 'left' | 'right', anchor: THREE.Group) => {
    const sign = side === 'left' ? 1 : -1;
    const blade = new THREE.Group();
    blade.name = `${side}_prop_blade`;
    blade.visible = false;

    const hiltGeo = createTaperedBox(
      { wBottom: 0.44, wTop: 0.44, dBottom: 2.8, dTop: 2.8, height: 0.46, y0: -0.23, uvs: { all: R.propBladeHilt } },
      S
    );
    geometries.push(hiltGeo);
    const hiltMesh = new THREE.Mesh(hiltGeo, shortsMaterial);
    hiltMesh.castShadow = true;
    blade.add(hiltMesh);

    const guardGeo = createTaperedBox(
      { wBottom: 0.42, wTop: 0.42, dBottom: 0.48, dTop: 0.48, height: 2.4, y0: -1.2, zBottom: -1.55, zTop: -1.55, uvs: { all: R.propBladeHilt } },
      S
    );
    geometries.push(guardGeo);
    const guardMesh = new THREE.Mesh(guardGeo, metalPropMaterial);
    guardMesh.castShadow = true;
    blade.add(guardMesh);

    const steelGeo = createTaperedBox(
      { wBottom: 0.18, wTop: 0.18, dBottom: 8.8, dTop: 8.8, height: 0.78, y0: -0.39, zBottom: -6.15, zTop: -6.15, uvs: { all: R.propBladeMetal } },
      S
    );
    geometries.push(steelGeo);
    const steelMesh = new THREE.Mesh(steelGeo, metalPropMaterial);
    steelMesh.castShadow = true;
    blade.add(steelMesh);

    const pommelGeo = createTaperedBox(
      { wBottom: 0.56, wTop: 0.56, dBottom: 0.52, dTop: 0.52, height: 0.56, y0: -0.28, zBottom: 1.55, zTop: 1.55, uvs: { all: R.propBladeHilt } },
      S
    );
    geometries.push(pommelGeo);
    blade.add(new THREE.Mesh(pommelGeo, metalPropMaterial));

    blade.position.set(sign * 0.05, 0.0, 0.0);
    anchor.add(blade);

    const block = new THREE.Group();
    block.name = `${side}_prop_block`;
    block.visible = false;
    const cubeGeo = createTaperedBox(
      { wBottom: 1.9, wTop: 1.9, dBottom: 1.9, dTop: 1.9, height: 1.9, y0: -0.95, uvs: { all: R.propBlockWood } },
      S
    );
    geometries.push(cubeGeo);
    const cubeMesh = new THREE.Mesh(cubeGeo, material);
    cubeMesh.castShadow = true;
    cubeMesh.receiveShadow = true;
    block.add(cubeMesh);
    block.position.set(-sign * 0.65, 0.05, -0.05);
    anchor.add(block);

    return { blade, block };
  };

  const buildArm = (side: 'left' | 'right') => {
    const sign = side === 'left' ? 1 : -1;
    const armName = side === 'left' ? 'leftArm' : 'rightArm';
    const foreName = side === 'left' ? 'leftForearm' : 'rightForearm';
    const handName = side === 'left' ? 'leftHand' : 'rightHand';
    const itemName = side === 'left' ? 'leftItem' : 'rightItem';
    const colX = sign * 3.55;

    const arm = registerBone(armName, body, 'body', [colX, 21.85 + LEG_EXT, 0.0]);
    const forearm = registerBone(foreName, arm, armName, [colX, 17.55 + LEG_EXT, 0.0]);
    const palmGroup = registerBone(handName, forearm, foreName, [colX, 13.5 + LEG_EXT, -0.04]);

    // --- Single Continuous Welded Shoulder -> Upper Arm -> Elbow -> Forearm -> Wrist -> Palm ---
    // ZERO shoulder ball, ZERO elbow ball, ZERO wrist ball!
    addSkinnedBlockyTube({
      name: `${side}_arm_hand_skinned`,
      material,
      rings: [
        // Palm bottom edge (connects seamlessly to fingers)
        { y: 12.00 + LEG_EXT, w: 0.68, d: 1.56, x: colX, z: -0.04, weights: [{ bone: handName, w: 1.0 }] },
        { y: 12.60 + LEG_EXT, w: 0.78, d: 1.50, x: colX, z: -0.04, weights: [{ bone: handName, w: 1.0 }] },
        // Wrist smooth bend zone (around Y = 13.50 + LEG_EXT)
        { y: 13.18 + LEG_EXT, w: 0.84, d: 1.48, x: colX, z: -0.04, weights: [{ bone: handName, w: 0.92 }, { bone: foreName, w: 0.08 }] },
        { y: 13.50 + LEG_EXT, w: 0.96, d: 1.46, x: colX, z: -0.04, weights: [{ bone: handName, w: 0.56 }, { bone: foreName, w: 0.44 }] },
        { y: 13.86 + LEG_EXT, w: 1.12, d: 1.46, x: colX, z: -0.04, weights: [{ bone: handName, w: 0.20 }, { bone: foreName, w: 0.80 }] },
        // Toned forearm
        { y: 14.35 + LEG_EXT, w: 1.26, d: 1.46, x: colX, z: -0.04, weights: [{ bone: foreName, w: 1.0 }] },
        { y: 15.85 + LEG_EXT, w: 1.48, d: 1.56, x: colX, z: -0.02, weights: [{ bone: foreName, w: 1.0 }] },
        // Elbow smooth bend zone (5 rings around Y = 17.55 + LEG_EXT)
        { y: 17.05 + LEG_EXT, w: 1.56, d: 1.60, x: colX, z: 0.00, weights: [{ bone: foreName, w: 0.86 }, { bone: armName, w: 0.14 }] },
        { y: 17.32 + LEG_EXT, w: 1.58, d: 1.62, x: colX, z: 0.00, weights: [{ bone: foreName, w: 0.65 }, { bone: armName, w: 0.35 }] },
        { y: 17.55 + LEG_EXT, w: 1.58, d: 1.62, x: colX, z: 0.00, weights: [{ bone: foreName, w: 0.50 }, { bone: armName, w: 0.50 }] },
        { y: 17.78 + LEG_EXT, w: 1.60, d: 1.62, x: colX, z: 0.00, weights: [{ bone: foreName, w: 0.35 }, { bone: armName, w: 0.65 }] },
        { y: 18.02 + LEG_EXT, w: 1.62, d: 1.64, x: colX, z: 0.00, weights: [{ bone: foreName, w: 0.14 }, { bone: armName, w: 0.86 }] },
        // Upper arm
        { y: 18.65 + LEG_EXT, w: 1.68, d: 1.70, x: colX, z: 0.00, weights: [{ bone: armName, w: 1.0 }] },
        { y: 19.75 + LEG_EXT, w: 1.80, d: 1.82, x: colX, z: 0.00, weights: [{ bone: armName, w: 1.0 }] },
        { y: 20.85 + LEG_EXT, w: 1.94, d: 1.92, x: colX, z: 0.00, weights: [{ bone: armName, w: 1.0 }] },
        // Contoured deltoid shoulder matching the outer torso corner line (ZERO ball, ZERO excess edge!)
        { y: 21.75 + LEG_EXT, w: 2.00, d: 2.04, x: sign * 3.50, z: -0.02, weights: [{ bone: armName, w: 0.76 }, { bone: 'body', w: 0.24 }] },
        { y: 22.35 + LEG_EXT, w: 1.88, d: 2.04, x: sign * 3.16, z: -0.03, weights: [{ bone: armName, w: 0.44 }, { bone: 'body', w: 0.56 }] },
        { y: 22.72 + LEG_EXT, w: 1.62, d: 1.94, x: sign * 2.58, z: -0.03, weights: [{ bone: armName, w: 0.12 }, { bone: 'body', w: 0.88 }] },
      ],
      bands: [
        {
          startRing: 0,
          endRing: 3,
          front: R.skinPlain,
          back: R.skinPlain,
          left: R.palm,
          right: R.palm,
        },
        {
          startRing: 3,
          endRing: 9,
          front: R.forearm,
          back: R.forearm,
          left: R.forearm,
          right: R.forearm,
        },
        {
          startRing: 9,
          endRing: 17,
          front: R.upperArm,
          back: R.upperArm,
          left: R.upperArm,
          right: R.upperArm,
        },
      ],
      capBottom: R.skinPlain,
      capTop: R.skinPlain,
    });

    // Opposable 2-segment blocky thumb mounted on the forward (-Z) palm edge
    const thumb = buildFinger(
      `${side}Thumb`,
      palmGroup,
      handName,
      [-sign * 0.14, -0.58, -0.8],
      0.42,
      0.44,
      0.66,
      0.54,
      sign,
      true
    );

    // 4 articulated 2-segment blocky fingers spaced cleanly along Z edge of palm
    const index = buildFinger(
      `${side}Index`,
      palmGroup,
      handName,
      [0, -1.5, -0.61],
      0.38,
      0.35,
      0.64,
      0.54,
      sign,
      false
    );
    const middle = buildFinger(
      `${side}Middle`,
      palmGroup,
      handName,
      [0, -1.5, -0.21],
      0.39,
      0.36,
      0.72,
      0.58,
      sign,
      false
    );
    const ring = buildFinger(
      `${side}Ring`,
      palmGroup,
      handName,
      [0, -1.5, 0.2],
      0.38,
      0.35,
      0.67,
      0.55,
      sign,
      false
    );
    const pinky = buildFinger(
      `${side}Pinky`,
      palmGroup,
      handName,
      [0, -1.5, 0.59],
      0.34,
      0.32,
      0.52,
      0.44,
      sign,
      false
    );

    // Item hold locator anchor right inside the palm curl zone
    const itemAnchor = registerBone(itemName, palmGroup, handName, [
      colX - sign * 0.46,
      13.5 + LEG_EXT - 1.9,
      -0.04 - 0.1,
    ]);
    const props = buildGripProps(side, itemAnchor);

    const handRig: HandRig = {
      side,
      wrist: palmGroup,
      palm: palmGroup,
      thumb,
      fingers: { index, middle, ring, pinky },
      itemAnchor,
      gripPropBlade: props.blade,
      gripPropBlock: props.block,
    };

    return { arm, forearm, handRig };
  };

  const leftArmBuilt = buildArm('left');
  const rightArmBuilt = buildArm('right');

  // =========================================================================
  // HEAD, NATURAL BLACK EYES, DYNAMIC MOUTH & 5D BLOCKY MALE ANIME HAIR
  // =========================================================================
  // Scale head visuals (mesh, skin, ears, overlay) uniformly without scaling the head bone itself so neck skin weights never pinch
  const headVisualGroup = new THREE.Group();
  headVisualGroup.name = 'headVisualGroup';
  headVisualGroup.scale.setScalar(HEAD_SCALE);
  head.add(headVisualGroup);

  // Original 7 rear-skull reference rings kept exclusively for back-hair fitting so
  // side-profile jawline sculpting does not disturb Layer 1 or any of the 25 outer spikes.
  const hairBackRings: HeadRing[] = [
    { y: 0.04, frontZ: -1.78, backZ: 0.55, frontHW: 0.34, backHW: 0.44, sideX: 0.66, sideFrontZ: -1.24, sideBackZ: 0.18 },
    { y: 0.58, frontZ: -1.92, backZ: 1.48, frontHW: 1.24, backHW: 0.86, sideX: 1.78, sideFrontZ: -1.16, sideBackZ: 0.94 },
    { y: 1.48, frontZ: -1.94, backZ: 1.85, frontHW: 1.44, backHW: 0.9, sideX: 1.94, sideFrontZ: -1.18, sideBackZ: 1.12 },
    { y: 2.65, frontZ: -1.92, backZ: 2.02, frontHW: 1.44, backHW: 0.96, sideX: 1.98, sideFrontZ: -1.18, sideBackZ: 1.22 },
    { y: 3.55, frontZ: -1.86, backZ: 2.1, frontHW: 1.32, backHW: 0.94, sideX: 1.92, sideFrontZ: -1.12, sideBackZ: 1.22 },
    { y: 4.02, frontZ: -1.56, backZ: 1.98, frontHW: 1.08, backHW: 0.88, sideX: 1.6, sideFrontZ: -0.94, sideBackZ: 1.12 },
    { y: 4.28, frontZ: -1.02, backZ: 1.66, frontHW: 0.72, backHW: 0.66, sideX: 1.08, sideFrontZ: -0.62, sideBackZ: 0.88 },
  ];

  // Smooth clean inner front face (zero lines) paired with 4 distinct, evenly spaced
  // low-poly bends right along the front face outer edge (tepi muka) and jawbone:
  // Bend 1 (gonion corner, y=1.12, x=2.02, ~23.8° turn)
  // Bend 2 (upper-mid edge corner, y=0.72, x=1.94, ~23.7° turn)
  // Bend 3 (lower-mid edge corner, y=0.32, x=1.66, ~19.2° turn)
  // Bend 4 (under-chin edge corner, y=-0.04, x=1.16, ~20.3° turn) -> V-chin tip (y=-0.30, x=0.22)
  const headRings: HeadRing[] = [
    {
      y: -0.30, frontZ: -1.78, backZ: -1.02, frontHW: 0.18, backHW: 0.16, sideX: 0.22, sideFrontZ: -1.42, sideBackZ: -1.08,
      frontProfile: [[0.00, -1.84], [0.06, -1.80], [0.13, -1.70], [0.18, -1.58], [0.21, -1.49], [0.22, -1.42]], // V-chin tip
    },
    {
      y: -0.04, frontZ: -1.82, backZ: -0.64, frontHW: 0.74, backHW: 0.38, sideX: 1.16, sideFrontZ: -1.30, sideBackZ: -0.68,
      frontProfile: [[0.00, -1.93], [0.16, -1.89], [0.46, -1.76], [0.74, -1.59], [0.99, -1.43], [1.16, -1.30]], // Lekukan 4 (under-chin edge corner)
    },
    {
      y: 0.32, frontZ: -1.86, backZ: 0.46, frontHW: 1.06, backHW: 0.66, sideX: 1.66, sideFrontZ: -1.16, sideBackZ: 0.14,
      frontProfile: [[0.00, -1.95], [0.20, -1.91], [0.60, -1.76], [1.06, -1.55], [1.42, -1.35], [1.66, -1.16]], // Lekukan 3 (lower-mid edge corner)
    },
    {
      y: 0.46, frontZ: -1.88, backZ: 0.71, frontHW: 1.13, backHW: 0.72, sideX: 1.76, sideFrontZ: -1.12, sideBackZ: 0.33,
      frontProfile: [[0.00, -2.06], [0.21, -1.99], [0.64, -1.80], [1.13, -1.54], [1.50, -1.32], [1.76, -1.12]], // straight Seg 3 (collinear)
    },
    {
      y: 0.60, frontZ: -1.88, backZ: 0.96, frontHW: 1.20, backHW: 0.79, sideX: 1.86, sideFrontZ: -1.08, sideBackZ: 0.52,
      frontProfile: [[0.00, -1.99], [0.22, -1.94], [0.68, -1.76], [1.20, -1.49], [1.59, -1.28], [1.86, -1.08]], // straight Seg 3 (collinear)
    },
    {
      y: 0.72, frontZ: -1.88, backZ: 1.18, frontHW: 1.26, backHW: 0.84, sideX: 1.94, sideFrontZ: -1.04, sideBackZ: 0.68,
      frontProfile: [[0.00, -2.10], [0.22, -2.01], [0.71, -1.80], [1.26, -1.50], [1.66, -1.25], [1.94, -1.04]], // Lekukan 2 (upper-mid edge corner)
    },
    {
      y: 1.12, frontZ: -1.88, backZ: 1.68, frontHW: 1.34, backHW: 0.90, sideX: 2.02, sideFrontZ: -0.94, sideBackZ: 1.06,
      frontProfile: [[0.00, -2.12], [0.24, -1.99], [0.75, -1.84], [1.34, -1.54], [1.74, -1.22], [2.02, -0.94]], // Lekukan 1 (gonion edge corner)
    },
    {
      y: 1.18, frontZ: -1.88, backZ: 1.71, frontHW: 1.34, backHW: 0.90, sideX: 2.01, sideFrontZ: -0.96, sideBackZ: 1.07,
      frontProfile: [[0.00, -2.44], [0.24, -2.05], [0.76, -1.92], [1.34, -1.64], [1.73, -1.23], [2.01, -0.96]], // straight Seg 1 (collinear)
    },
    {
      y: 1.48, frontZ: -1.88, backZ: 1.85, frontHW: 1.32, backHW: 0.90, sideX: 1.94, sideFrontZ: -1.04, sideBackZ: 1.12,
      frontProfile: [[0.00, -2.28], [0.22, -2.02], [0.78, -1.90], [1.32, -1.66], [1.68, -1.30], [1.94, -1.04]], // cheek base
    },
    {
      y: 1.78, frontZ: -1.88, backZ: 1.91, frontHW: 1.33, backHW: 0.92, sideX: 1.95, sideFrontZ: -1.05, sideBackZ: 1.15,
      frontProfile: [[0.00, -2.12], [0.22, -1.94], [0.79, -1.82], [1.33, -1.56], [1.69, -1.26], [1.95, -1.05]], // smooth mid nose & eye plane
    },
    {
      y: 2.08, frontZ: -1.88, backZ: 1.96, frontHW: 1.34, backHW: 0.94, sideX: 1.96, sideFrontZ: -1.06, sideBackZ: 1.18,
      frontProfile: [[0.00, -1.96], [0.22, -1.87], [0.80, -1.76], [1.34, -1.50], [1.70, -1.24], [1.96, -1.06]], // smooth eye socket
    },
    {
      y: 2.65, frontZ: -1.90, backZ: 2.02, frontHW: 1.32, backHW: 0.96, sideX: 1.98, sideFrontZ: -1.08, sideBackZ: 1.22,
      frontProfile: [[0.00, -2.20], [0.24, -2.12], [0.80, -1.98], [1.32, -1.68], [1.68, -1.36], [1.98, -1.08]], // brow ridge
    },
    {
      y: 3.55, frontZ: -1.86, backZ: 2.10, frontHW: 1.22, backHW: 0.94, sideX: 1.92, sideFrontZ: -1.02, sideBackZ: 1.22,
      frontProfile: [[0.00, -1.98], [0.26, -1.94], [0.76, -1.82], [1.22, -1.56], [1.60, -1.28], [1.92, -1.02]], // forehead
    },
    {
      y: 4.02, frontZ: -1.56, backZ: 1.98, frontHW: 1.02, backHW: 0.88, sideX: 1.60, sideFrontZ: -0.88, sideBackZ: 1.12,
      frontProfile: [[0.00, -1.64], [0.22, -1.60], [0.62, -1.50], [1.02, -1.30], [1.34, -1.08], [1.60, -0.88]], // beveled crown
    },
    {
      y: 4.28, frontZ: -1.02, backZ: 1.66, frontHW: 0.70, backHW: 0.66, sideX: 1.08, sideFrontZ: -0.58, sideBackZ: 0.88,
      frontProfile: [[0.00, -1.08], [0.16, -1.06], [0.44, -0.98], [0.70, -0.86], [0.92, -0.72], [1.08, -0.58]], // top cap
    },
  ];

  const frontSkinGeoHolder: { geo: THREE.BufferGeometry | null } = { geo: null };
  addMesh(
    'head',
    headVisualGroup,
    createSculptedHeadGeometry(
      headRings,
      {
        front: FR.faceSkin,
        side: R.faceSide,
        crown: R.faceTop,
        skin: R.skinPlain,
      },
      FS,
      S,
      frontSkinGeoHolder
    ),
    material
  );
  if (frontSkinGeoHolder.geo) {
    addMesh('head', headVisualGroup, frontSkinGeoHolder.geo, faceSkinMaterial, undefined, undefined, false, true);
  }

  // Small blocky ears tucked cleanly inside side hair clearance
  for (const s of [-1, 1]) {
    addMesh(
      'head',
      headVisualGroup,
      createTaperedBox(
        {
          wBottom: 0.28,
          wTop: 0.3,
          dBottom: 0.68,
          dTop: 0.74,
          height: 1.06,
          y0: 1.18,
          xBottom: s * 1.98,
          xTop: s * 2.0,
          zBottom: 0.18,
          zTop: 0.16,
          uvs: { all: R.ear },
        },
        S
      ),
      material
    );
  }

  // Single unified seamless dynamic anime expression layer conforming flush to low-poly face facets
  const dynamicFaceMesh = addMesh(
    'head',
    headVisualGroup,
    createDynamicFaceOverlayGeometry(headRings, 0.018),
    dynamicFaceMaterial,
    undefined,
    undefined,
    false,
    false
  );
  dynamicFaceMesh.renderOrder = 2;

  // Render initial confident hunter-eye expression immediately on frame 1
  dynamicFace.update(
    {
      mouthOpen: 0.0,
      mouthWidth: 1.0,
      mouthSmile: 0.56,
      mouthSmirk: 0.0,
      mouthPout: 0.0,
      teethShow: 0.0,
      tongueShow: 0.0,
      browRaise: -0.14,
      browTilt: 0.42,
      browAsym: 0.0,
      eyeSquintLeft: 0.14,
      eyeSquintRight: 0.14,
      eyeWide: 0.0,
      pupilScale: 0.96,
      blush: 0.55,
      jawDrop: 0.0,
    },
    0.14,
    0.14,
    0,
    0,
    false
  );

  // Detached lightweight anchors for rig interface compatibility (zero cut-out meshes in scene)
  const makeStubMesh = () => new THREE.Mesh();
  const eyes: EyeRig = {
    leftRoot: new THREE.Group(),
    rightRoot: new THREE.Group(),
    leftIris: new THREE.Group(),
    rightIris: new THREE.Group(),
    leftUpperLid: makeStubMesh(),
    rightUpperLid: makeStubMesh(),
    leftLowerLid: makeStubMesh(),
    rightLowerLid: makeStubMesh(),
    leftBrow: new THREE.Group(),
    rightBrow: new THREE.Group(),
  };

  const mouth: MouthRig = {
    root: new THREE.Group(),
    interior: makeStubMesh(),
    upperTeeth: makeStubMesh(),
    tongue: makeStubMesh(),
    upperLipCenter: makeStubMesh(),
    upperLipLeft: makeStubMesh(),
    upperLipRight: makeStubMesh(),
    lowerLipCenter: makeStubMesh(),
    lowerLipLeft: makeStubMesh(),
    lowerLipRight: makeStubMesh(),
    jawAccent: makeStubMesh(),
    cheekLeft: makeStubMesh(),
    cheekRight: makeStubMesh(),
  };

  // --- Exact Imported Hair Model (horns/cat-ear pieces & rings removed, colored obsidian black) ---
  const hairPivotY = HEAD_PIVOT_Y + 2.6 * HEAD_SCALE;
  const hairGroup = registerBone('hair', head, 'head', [0, hairPivotY, 0.0]);
  const hairLocks: THREE.Group[] = [];
  const hairPivotBedrock = bonePivotsBedrock.get('hair') ?? [0, hairPivotY, 0.0];
  const statsObj = {
    bones: 0,
    vertices: totalVerts,
    triangles: Math.round(totalTris),
    fingerSegments: 20, // 2 hands * (thumb 2 + 4 fingers * 2)
  };

  const objLoader = new OBJLoader();
  const applyHairObj = (obj: THREE.Group) => {
    if (isDisposed) {
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
        }
      });
      return;
    }

      // Bake fit transform into hairGroup-local coordinates (hairGroup pivot is head.Y = 2.60)
      // and apply a smooth C2 diagonal back-hair slope from crown/occiput down to the nape
      // so the back hair hugs the skull contour cleanly with zero lower void, zero clipping,
      // and neat strand ordering.
      const hairSX = 4.28;
      const hairSY = 3.32;
      const hairSZ = 4.12;
      const hairTX = 0.08;
      const hairTY = 1.62;
      const hairTZ = 0.14;
      const hairGroupYOffset = 2.6;

      const smoothstep = (e0: number, e1: number, val: number) => {
        const t = Math.max(0, Math.min(1, (val - e0) / (e1 - e0)));
        return t * t * (3 - 2 * t);
      };

      const softExcess = (d: number, eps = 0.08) => 0.5 * (d + Math.sqrt(d * d + eps * eps));

      const headBackWallZ = (px: number, py: number) => {
        const yc = Math.max(hairBackRings[0].y, Math.min(hairBackRings[hairBackRings.length - 1].y, py));
        let r0 = hairBackRings[0];
        let r1 = hairBackRings[hairBackRings.length - 1];
        let t = 0;
        for (let ri = 0; ri < hairBackRings.length - 1; ri++) {
          if (yc >= hairBackRings[ri].y && yc <= hairBackRings[ri + 1].y) {
            r0 = hairBackRings[ri];
            r1 = hairBackRings[ri + 1];
            t = (yc - r0.y) / (r1.y - r0.y);
            break;
          }
        }
        const backHW = r0.backHW + (r1.backHW - r0.backHW) * t;
        const backZ = r0.backZ + (r1.backZ - r0.backZ) * t;
        const sideX = r0.sideX + (r1.sideX - r0.sideX) * t;
        const sideBackZ = r0.sideBackZ + (r1.sideBackZ - r0.sideBackZ) * t;
        const ax = Math.abs(px);
        const tEdge = smoothstep(backHW * 0.85, Math.max(backHW + 0.01, sideX), ax);
        const zProfile = backZ + (sideBackZ - backZ) * tEdge;
        const neckZ = ax < 1.18 ? 1.12 : 0.6;
        if (py < 0.7) {
          const tn = smoothstep(0.25, 0.7, py);
          return Math.max(neckZ, zProfile * tn + neckZ * (1 - tn));
        }
        return zProfile;
      };

      obj.name = 'importedBlackMessyHair';
      obj.position.set(0, 0, 0);
      obj.scale.setScalar(HEAD_SCALE);

      let addedVerts = 0;
      let addedTris = 0;
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          const geo = child.geometry;
          const posAttr = geo.attributes.position;
          const normAttr = geo.attributes.normal;

          if (posAttr) {
            const vCount = posAttr.count;
            const rawCoords = new Float32Array(vCount * 3);
            const baseCoords = new Float32Array(vCount * 3);
            const vCanon = new Int32Array(vCount);
            const posMap = new Map<string, number>();

            const evalBasePoint = (rx: number, ry: number, rz: number): [number, number, number] => {
              let x = rx;
              let y = ry;
              let z = rz;
              const mz = smoothstep(0.38, 1.82, z);
              if (mz > 0) {
                const myDown = 1 - smoothstep(1.5, 4.95, y);
                const xFade = 1 - 0.22 * smoothstep(0.6, 2.5, Math.abs(x));
                let ny = y - mz * myDown * xFade * 0.6;

                // Only tuck center-back nape inward so outer side-back hair keeps clean coverage outside skull
                const lowNape = 1 - smoothstep(0.45, 2.45, ny);
                const xTuckFade = 1 - smoothstep(1.05, 1.85, Math.abs(x));
                let nx = x * (1 - mz * xTuckFade * (myDown * 0.04 + lowNape * 0.11));

                // Smooth C2 behind-the-ear closure so side locks overlap cleanly with zero tear slit
                const wNeg = Math.exp(
                  -Math.pow((x + 1.85) / 0.65, 2) -
                    Math.pow((ny - 1.68) / 0.62, 2) -
                    Math.pow((z - 1.18) / 0.55, 2)
                );
                const wPos = Math.exp(
                  -Math.pow((x - 1.78) / 0.7, 2) -
                    Math.pow((ny - 1.32) / 0.65, 2) -
                    Math.pow((z - 1.52) / 0.6, 2)
                );
                nx += -0.14 * wNeg + 0.16 * wPos * (1 - smoothstep(1.75, 2.08, x));
                ny += -0.18 * wNeg - 0.1 * wPos;

                const zWall = headBackWallZ(nx, ny) + 0.065;
                const excess = softExcess(z - zWall, 0.08);
                const hMid = smoothstep(0.85, 2.45, ny);
                const hTop = smoothstep(2.45, 4.25, ny);
                const k = 0.17 + (0.38 - 0.17) * hMid + (0.72 - 0.38) * hTop;
                const zTarget = z - (1 - k) * excess - 0.08 * wNeg + 0.08 * wPos;

                x = nx;
                y = ny;
                z = z + mz * (zTarget - z);
              }
              return [x, y, z];
            };

            for (let i = 0; i < vCount; i++) {
              const rx = posAttr.getX(i) * hairSX + hairTX;
              const ry = posAttr.getY(i) * hairSY + hairTY;
              const rz = posAttr.getZ(i) * hairSZ + hairTZ;
              rawCoords[i * 3] = rx;
              rawCoords[i * 3 + 1] = ry;
              rawCoords[i * 3 + 2] = rz;

              const [bx, by, bz] = evalBasePoint(rx, ry, rz);
              baseCoords[i * 3] = bx;
              baseCoords[i * 3 + 1] = by;
              baseCoords[i * 3 + 2] = bz;

              const key = `${Math.round(rx * 1000)},${Math.round(ry * 1000)},${Math.round(rz * 1000)}`;
              let canon = posMap.get(key);
              if (canon === undefined) {
                canon = i;
                posMap.set(key, canon);
              }
              vCanon[i] = canon;
            }

            // Weld triangles into hair-strand components via Union-Find
            const parent = new Int32Array(vCount);
            for (let i = 0; i < vCount; i++) parent[i] = i;
            const findRoot = (n: number): number => {
              let x = n;
              while (parent[x] !== x) {
                parent[x] = parent[parent[x]];
                x = parent[x];
              }
              return x;
            };
            const unionRoots = (a: number, b: number) => {
              const ra = findRoot(a);
              const rb = findRoot(b);
              if (ra !== rb) parent[rb] = ra;
            };

            const idxAttr = geo.index;
            const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(vCount / 3);
            for (let t = 0; t < triCount; t++) {
              const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
              const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
              const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
              unionRoots(vCanon[i0], vCanon[i1]);
              unionRoots(vCanon[i1], vCanon[i2]);
            }

            const compCanonVerts = new Map<number, number[]>();
            for (const canonIdx of posMap.values()) {
              const root = findRoot(canonIdx);
              let list = compCanonVerts.get(root);
              if (!list) {
                list = [];
                compCanonVerts.set(root, list);
              }
              list.push(canonIdx);
            }

            // Identify all 25 outer pointed back/side-back hair locks (Layer 2) so NONE of
            // the spiky locks get flattened onto the head or Layer 1, while the 3 continuous
            // inner base shells (cverts.length >= 45) and inner ear-side lock stay fitted.
            const l2Roots = new Set<number>();
            for (const [root, cverts] of compCanonVerts.entries()) {
              if (cverts.length >= 45) continue;
              let rawTipY = Infinity;
              let rawMaxZ = -Infinity;
              let exSum = 0;
              let exCount = 0;

              for (const ci of cverts) {
                const rx = rawCoords[ci * 3];
                const ry = rawCoords[ci * 3 + 1];
                const rz = rawCoords[ci * 3 + 2];
                if (ry < rawTipY) rawTipY = ry;
                if (rz > rawMaxZ) rawMaxZ = rz;
                if (ry < 3.8 && rz > 0.8) {
                  exSum += rz - headBackWallZ(rx, ry);
                  exCount++;
                }
              }

              const rawMeanEx = exCount > 0 ? exSum / exCount : 0;
              if (rawMaxZ > 1.6 && rawTipY < 4.0 && rawMeanEx >= 0.2) {
                l2Roots.add(root);
              }
            }

            for (let i = 0; i < vCount; i++) {
              const isL2 = l2Roots.has(findRoot(vCanon[i]));
              const x = isL2 ? rawCoords[i * 3] : baseCoords[i * 3];
              const y = isL2 ? rawCoords[i * 3 + 1] : baseCoords[i * 3 + 1];
              const z = isL2 ? rawCoords[i * 3 + 2] : baseCoords[i * 3 + 2];

              // Store in hairGroup local space (head.Y - 2.60)
              posAttr.setXYZ(i, x, y - hairGroupYOffset, z);

              // Preserve smooth OBJ shading normals corrected for non-uniform scale
              if (normAttr) {
                const nnx = normAttr.getX(i) / hairSX;
                const nny = normAttr.getY(i) / hairSY;
                const nnz = normAttr.getZ(i) / hairSZ;
                const nLen = Math.hypot(nnx, nny, nnz) || 1;
                normAttr.setXYZ(i, nnx / nLen, nny / nLen, nnz / nLen);
              }
            }
            posAttr.needsUpdate = true;
            if (normAttr) normAttr.needsUpdate = true;
          }

          if (!geo.attributes.normal) {
            geo.computeVertexNormals();
          }
          geo.computeBoundingSphere();
          geo.computeBoundingBox();
          child.material = hairMaterial;
          child.castShadow = true;
          child.receiveShadow = true;
          geometries.push(geo);

          if (posAttr) {
            addedVerts += posAttr.count;
            addedTris += geo.index ? geo.index.count / 3 : posAttr.count / 3;
          }

          exportRecords.push({
            boneName: 'hair',
            mesh: child,
            pivotBedrock: hairPivotBedrock,
          });
        }
      });

      hairGroup.add(obj);
      totalVerts += addedVerts;
      totalTris += addedTris;
      statsObj.vertices = totalVerts;
      statsObj.triangles = Math.round(totalTris);
  };

  // Parse bundled hair OBJ synchronously on frame 1 (zero network requests, zero 429 rate-limit failures)
  applyHairObj(objLoader.parse(hairObjRaw));

  // Bind parallel THREE.Bone skeleton at exact zero rest pose for continuous SkinnedMeshes
  if (skelRootBone) {
    root.add(skelRootBone);
  }
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(skelBones);
  for (const sm of pendingSkinnedMeshes) {
    sm.bind(skeleton);
  }

  const syncSkeleton = () => {
    for (let i = 0; i < skelPairs.length; i++) {
      const { group, bone } = skelPairs[i];
      bone.position.copy(group.position);
      bone.quaternion.copy(group.quaternion);
      bone.scale.copy(group.scale);
    }
  };

  // Set natural thumb rest angle after skeleton bind so bind inverses remain exact identity
  leftArmBuilt.handRig.thumb.proximal.rotation.x = 0.42;
  leftArmBuilt.handRig.thumb.proximal.rotation.z = -0.22;
  rightArmBuilt.handRig.thumb.proximal.rotation.x = 0.42;
  rightArmBuilt.handRig.thumb.proximal.rotation.z = 0.22;
  syncSkeleton();

  statsObj.bones = bonesMap.size;
  statsObj.vertices = totalVerts;
  statsObj.triangles = Math.round(totalTris);

  return {
    root,
    waist,
    body,
    head,
    hairGroup,
    hairLocks,
    leftArm: leftArmBuilt.arm,
    leftForearm: leftArmBuilt.forearm,
    leftHand: leftArmBuilt.handRig,
    rightArm: rightArmBuilt.arm,
    rightForearm: rightArmBuilt.forearm,
    rightHand: rightArmBuilt.handRig,
    leftLeg: leftLegBuilt.leg,
    leftLowerLeg: leftLegBuilt.lower,
    leftFoot: leftLegBuilt.foot,
    rightLeg: rightLegBuilt.leg,
    rightLowerLeg: rightLegBuilt.lower,
    rightFoot: rightLegBuilt.foot,
    eyes,
    mouth,
    bonesMap,
    boneParents,
    bonePivotsBedrock,
    exportRecords,
    textureCanvas: atlas.canvas,
    texture: atlas.texture,
    material,
    extraMaterials,
    stats: statsObj,
    syncSkeleton,
    updateDynamicFace: dynamicFace.update,
    dispose: () => {
      isDisposed = true;
      skeleton.dispose();
      geometries.forEach((g) => g.dispose());
      material.dispose();
      extraMaterials.forEach((m) => m.dispose());
      atlas.texture.dispose();
      faceAtlas.texture.dispose();
      smoothSkinTex.dispose();
      dynamicFace.dispose();
    },
  };
}
