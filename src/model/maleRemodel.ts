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

// Smooth rounded back/side arc (CCW from +Y) eliminating the sharp cheek-to-side slab edge.
// Shared between head geometry generation and Hair Layer 1 exact clearance fitting.
function getHeadBackRingPts(r: HeadRing): Vec3[] {
  const midSideZ = (r.sideFrontZ + r.sideBackZ) * 0.5;
  const bulgeX = r.sideX + Math.min(0.06, Math.max(0.0, (r.sideBackZ - r.sideFrontZ) * 0.032));
  const q1Z = r.sideFrontZ + (r.sideBackZ - r.sideFrontZ) * 0.25;
  const q3Z = r.sideFrontZ + (r.sideBackZ - r.sideFrontZ) * 0.75;
  const qX = r.sideX + (bulgeX - r.sideX) * 0.72;
  return [
    [-r.sideX, r.y, r.sideFrontZ],
    [-qX, r.y, q1Z],
    [-bulgeX, r.y, midSideZ],
    [-qX, r.y, q3Z],
    [-r.sideX, r.y, r.sideBackZ],
    [-r.backHW, r.y, r.backZ],
    [r.backHW, r.y, r.backZ],
    [r.sideX, r.y, r.sideBackZ],
    [qX, r.y, q3Z],
    [bulgeX, r.y, midSideZ],
    [qX, r.y, q1Z],
    [r.sideX, r.y, r.sideFrontZ],
  ];
}

// True 11-node (10-facet) sculpted low-poly anime front arc matching explicit anatomical planes:
// sideSkull -> temple/jawBevel -> outerEye/zygomatic -> eyeSocket/cheekApple -> noseWing -> midline
function getHeadFrontRingPts(r: HeadRing): Vec3[] {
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

  const getBackRingPts = getHeadBackRingPts;
  const getFrontRingPts = getHeadFrontRingPts;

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

  // Unified smooth normals across the entire face AND side/back head walls (keeping
  // only horizontal top/bottom caps crisp). Uses direction-balanced averaging (unit
  // triangle normals) so large side quads NEVER overpower thin cheek bevels into a
  // dark vertical edge line, making the face edge blend completely seamlessly.
  const fVertCount = fPos.length / 3;
  const fSmoothNorm = new Float32Array(fNorm.length);
  const fCornerGroups = new Map<string, number[]>();

  for (let v = 0; v < fVertCount; v++) {
    const key = `${Math.round(fPos[v * 3] * 1000)},${Math.round(fPos[v * 3 + 1] * 1000)},${Math.round(fPos[v * 3 + 2] * 1000)}`;
    let g = fCornerGroups.get(key);
    if (!g) {
      g = [];
      fCornerGroups.set(key, g);
    }
    g.push(v);
  }

  const bVertCount = positions.length / 3;
  const bSmoothNorm = new Float32Array(normals);
  const bWallGroups = new Map<string, number[]>();
  const bIsCapTri = new Uint8Array(bVertCount / 3);

  for (let t = 0; t < bVertCount / 3; t++) {
    if (Math.abs(normals[t * 9 + 1]) > 0.92) {
      bIsCapTri[t] = 1;
    }
  }

  for (let v = 0; v < bVertCount; v++) {
    if (bIsCapTri[Math.floor(v / 3)]) continue;
    const key = `${Math.round(positions[v * 3] * 1000)},${Math.round(positions[v * 3 + 1] * 1000)},${Math.round(positions[v * 3 + 2] * 1000)}`;
    let g = bWallGroups.get(key);
    if (!g) {
      g = [];
      bWallGroups.set(key, g);
    }
    g.push(v);
  }

  const allKeys = new Set<string>([...fCornerGroups.keys(), ...bWallGroups.keys()]);
  for (const key of allKeys) {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    const fGroup = fCornerGroups.get(key);
    if (fGroup) {
      for (const fi of fGroup) {
        sx += fNorm[fi * 3];
        sy += fNorm[fi * 3 + 1];
        sz += fNorm[fi * 3 + 2];
      }
    }
    const bGroup = bWallGroups.get(key);
    if (bGroup) {
      for (const bi of bGroup) {
        sx += normals[bi * 3];
        sy += normals[bi * 3 + 1];
        sz += normals[bi * 3 + 2];
      }
    }
    const len = Math.hypot(sx, sy, sz) || 1;
    const nx = sx / len;
    const ny = sy / len;
    const nz = sz / len;
    if (fGroup) {
      for (const fi of fGroup) {
        fSmoothNorm[fi * 3] = nx;
        fSmoothNorm[fi * 3 + 1] = ny;
        fSmoothNorm[fi * 3 + 2] = nz;
      }
    }
    if (bGroup) {
      for (const bi of bGroup) {
        bSmoothNorm[bi * 3] = nx;
        bSmoothNorm[bi * 3 + 1] = ny;
        bSmoothNorm[bi * 3 + 2] = nz;
      }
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
  geo.setAttribute('normal', new THREE.BufferAttribute(bSmoothNorm, 3));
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

  // Smooth front face skin material matched 1:1 with the side/back head PBR so zero sheen seam shows
  const faceSkinMaterial = new THREE.MeshStandardMaterial({
    map: smoothSkinTex,
    roughness: 0.74,
    metalness: 0.04,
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
      // Trapezius slope into human-proportioned neck curving cleanly up into the occipital skull
      { y: 22.92 + LEG_EXT, w: 4.02, d: 2.28, z: 0.01, weights: [{ bone: 'body', w: 1.0 }] },
      { y: 23.38 + LEG_EXT, w: 1.74, d: 1.48, z: 0.14, weights: [{ bone: 'body', w: 0.90 }, { bone: 'head', w: 0.10 }] },
      { y: 23.70 + LEG_EXT, w: 1.50, d: 1.36, z: 0.20, weights: [{ bone: 'body', w: 0.64 }, { bone: 'head', w: 0.36 }] },
      // Nape rises cleanly behind the jaw and welds smoothly inside the occipital skull base
      { y: 24.05 + LEG_EXT, w: 1.38, d: 1.30, z: 0.26, weights: [{ bone: 'body', w: 0.28 }, { bone: 'head', w: 0.72 }] },
      { y: 24.42 + LEG_EXT, w: 1.40, d: 1.34, z: 0.34, weights: [{ bone: 'head', w: 1.0 }] },
      { y: 24.75 + LEG_EXT, w: 1.52, d: 1.44, z: 0.46, weights: [{ bone: 'head', w: 1.0 }] },
      { y: 25.08 + LEG_EXT, w: 1.78, d: 1.64, z: 0.62, weights: [{ bone: 'head', w: 1.0 }] },
      { y: 25.25 + LEG_EXT, w: 1.92, d: 1.72, z: 0.66, weights: [{ bone: 'head', w: 1.0 }] },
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
        endRing: 18,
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

  // Sleek smooth 3D anime male face with a crisp ~30-degree diagonal jawline matching the
  // side reference sketch: tucked rounded chin base, straight mandibular sweep to a firm
  // gonion corner directly beneath the earlobe (y=0.56, z=0.14), and a near-vertical ramus
  // rising cleanly into the bottom of the ear (y=1.18, z=0.28).
  // Upper/back skull (y >= 1.78) stays aligned with hairBackRings so hair remains unchanged.
  const headRings: HeadRing[] = [
    {
      y: -0.28, frontZ: -1.80, backZ: -1.24, frontHW: 0.22, backHW: 0.20, sideX: 0.34, sideFrontZ: -1.48, sideBackZ: -1.28,
      frontProfile: [[0.00, -1.94], [0.09, -1.90], [0.18, -1.82], [0.26, -1.70], [0.31, -1.58], [0.34, -1.48]], // crisp softly rounded chin tip
    },
    {
      y: -0.04, frontZ: -1.86, backZ: -0.84, frontHW: 0.43, backHW: 0.32, sideX: 0.68, sideFrontZ: -1.36, sideBackZ: -0.88,
      frontProfile: [[0.00, -2.06], [0.15, -2.00], [0.35, -1.85], [0.51, -1.66], [0.61, -1.48], [0.68, -1.36]], // tight chin curve into straight jaw line
    },
    {
      y: 0.22, frontZ: -1.86, backZ: -0.39, frontHW: 0.62, backHW: 0.46, sideX: 1.00, sideFrontZ: -1.27, sideBackZ: -0.44,
      frontProfile: [[0.00, -1.97], [0.17, -1.92], [0.44, -1.76], [0.69, -1.56], [0.87, -1.39], [1.00, -1.27]], // crisp ~30-degree mandibular border
    },
    {
      y: 0.40, frontZ: -1.88, backZ: -0.07, frontHW: 0.76, backHW: 0.58, sideX: 1.22, sideFrontZ: -1.22, sideBackZ: -0.12,
      frontProfile: [[0.00, -2.06], [0.18, -1.99], [0.51, -1.79], [0.82, -1.55], [1.05, -1.35], [1.22, -1.22]], // lower lip & straight jaw edge
    },
    {
      y: 0.56, frontZ: -1.88, backZ: 0.19, frontHW: 0.90, backHW: 0.72, sideX: 1.44, sideFrontZ: -1.18, sideBackZ: 0.14,
      frontProfile: [[0.00, -1.99], [0.18, -1.94], [0.56, -1.76], [0.94, -1.54], [1.23, -1.32], [1.44, -1.18]], // sharp gonion corner directly under ear
    },
    {
      y: 0.76, frontZ: -1.88, backZ: 0.26, frontHW: 1.00, backHW: 0.76, sideX: 1.56, sideFrontZ: -1.15, sideBackZ: 0.19,
      frontProfile: [[0.00, -2.06], [0.19, -2.00], [0.61, -1.80], [1.04, -1.56], [1.35, -1.31], [1.56, -1.15]], // crisp ~77-degree ascending ramus
    },
    {
      y: 0.98, frontZ: -1.88, backZ: 0.34, frontHW: 1.10, backHW: 0.78, sideX: 1.66, sideFrontZ: -1.11, sideBackZ: 0.24,
      frontProfile: [[0.00, -2.06], [0.19, -1.98], [0.66, -1.81], [1.12, -1.57], [1.44, -1.30], [1.66, -1.11]], // ramus rising cleanly to earlobe
    },
    {
      y: 1.18, frontZ: -1.88, backZ: 0.62, frontHW: 1.18, backHW: 0.66, sideX: 1.72, sideFrontZ: -1.08, sideBackZ: 0.28,
      frontProfile: [[0.00, -2.42], [0.20, -2.02], [0.71, -1.88], [1.18, -1.60], [1.49, -1.31], [1.72, -1.08]], // meets bottom of earlobe cleanly
    },
    {
      y: 1.34, frontZ: -1.88, backZ: 1.24, frontHW: 1.22, backHW: 0.78, sideX: 1.78, sideFrontZ: -1.06, sideBackZ: 0.58,
      frontProfile: [[0.00, -2.36], [0.21, -2.02], [0.73, -1.87], [1.22, -1.60], [1.55, -1.29], [1.78, -1.06]], // smooth occipital curve behind ear
    },
    {
      y: 1.48, frontZ: -1.88, backZ: 1.76, frontHW: 1.26, backHW: 0.86, sideX: 1.84, sideFrontZ: -1.05, sideBackZ: 0.88,
      frontProfile: [[0.00, -2.30], [0.21, -2.02], [0.75, -1.86], [1.26, -1.60], [1.61, -1.28], [1.84, -1.05]], // sleek lower cheek & full occiput
    },
    {
      y: 1.78, frontZ: -1.88, backZ: 1.91, frontHW: 1.32, backHW: 0.92, sideX: 1.94, sideFrontZ: -1.04, sideBackZ: 1.15,
      frontProfile: [[0.00, -2.14], [0.22, -1.95], [0.79, -1.83], [1.32, -1.58], [1.68, -1.28], [1.94, -1.04]], // gentle zygomatic cheek
    },
    {
      y: 2.08, frontZ: -1.88, backZ: 1.96, frontHW: 1.34, backHW: 0.94, sideX: 1.96, sideFrontZ: -1.06, sideBackZ: 1.18,
      frontProfile: [[0.00, -1.98], [0.24, -1.91], [0.80, -1.82], [1.34, -1.58], [1.72, -1.30], [1.96, -1.06]], // smooth eye socket (hair-fitted)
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
          xBottom: s * 1.84,
          xTop: s * 1.96,
          zBottom: 0.20,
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

      // Actual reworked skull + nape + ears in head-local coordinates for fitting Hair Layer 1
      // (keeps hairBackWallZ frozen exclusively for Layer 2 outer spike classification).
      const neckLocalProfile: Array<{ y: number; hw: number; front: number; back: number }> = [
        { y: -0.14, hw: 0.88, front: -0.56, back: 1.04 },
        { y: 0.27, hw: 0.81, front: -0.46, back: 1.07 },
        { y: 0.71, hw: 0.82, front: -0.39, back: 1.19 },
        { y: 1.09, hw: 0.89, front: -0.31, back: 1.39 },
        { y: 1.48, hw: 1.05, front: -0.24, back: 1.69 },
        { y: 1.68, hw: 1.13, front: -0.24, back: 1.79 },
      ];

      const sampleHeadRingObj = (py: number): HeadRing => {
        const yc = Math.max(headRings[0].y, Math.min(headRings[headRings.length - 1].y, py));
        let r0 = headRings[0];
        let r1 = headRings[headRings.length - 1];
        let t = 0;
        for (let ri = 0; ri < headRings.length - 1; ri++) {
          if (yc >= headRings[ri].y && yc <= headRings[ri + 1].y) {
            r0 = headRings[ri];
            r1 = headRings[ri + 1];
            t = (yc - r0.y) / Math.max(0.0001, r1.y - r0.y);
            break;
          }
        }
        const lerp = (a: number, b: number) => a + (b - a) * t;
        const fp0 = getFrontHalfNodes(r0);
        const fp1 = getFrontHalfNodes(r1);
        const frontProfile: Array<[number, number]> = fp0.map((p, i) => [
          lerp(p[0], fp1[i][0]),
          lerp(p[1], fp1[i][1]),
        ]);
        return {
          y: yc,
          frontZ: lerp(r0.frontZ, r1.frontZ),
          backZ: lerp(r0.backZ, r1.backZ),
          frontHW: lerp(r0.frontHW, r1.frontHW),
          backHW: lerp(r0.backHW, r1.backHW),
          sideX: lerp(r0.sideX, r1.sideX),
          sideFrontZ: lerp(r0.sideFrontZ, r1.sideFrontZ),
          sideBackZ: lerp(r0.sideBackZ, r1.sideBackZ),
          frontProfile,
        };
      };

      const sampleHeadPolyXZ = (py: number): Array<[number, number]> => {
        const r = sampleHeadRingObj(py);
        const fPts = getHeadFrontRingPts(r);
        const bPts = getHeadBackRingPts(r);
        const poly: Array<[number, number]> = [];
        for (let i = 0; i < fPts.length - 1; i++) poly.push([fPts[i][0], fPts[i][2]]);
        for (let i = 0; i < bPts.length - 1; i++) poly.push([bPts[i][0], bPts[i][2]]);
        return poly;
      };

      const sampleHeadRing = (py: number) => {
        const r = sampleHeadRingObj(py);
        const bulgeX = r.sideX + Math.min(0.06, Math.max(0.0, (r.sideBackZ - r.sideFrontZ) * 0.032));
        return {
          frontZ: r.frontZ,
          backHW: r.backHW,
          backZ: r.backZ,
          sideX: r.sideX,
          bulgeX,
          sideFrontZ: r.sideFrontZ,
          sideBackZ: r.sideBackZ,
        };
      };

      const sampleNeckAtY = (py: number) => {
        const yc = Math.max(neckLocalProfile[0].y, Math.min(neckLocalProfile[neckLocalProfile.length - 1].y, py));
        let n0 = neckLocalProfile[0];
        let n1 = neckLocalProfile[neckLocalProfile.length - 1];
        let nt = 0;
        for (let ni = 0; ni < neckLocalProfile.length - 1; ni++) {
          if (yc >= neckLocalProfile[ni].y && yc <= neckLocalProfile[ni + 1].y) {
            n0 = neckLocalProfile[ni];
            n1 = neckLocalProfile[ni + 1];
            nt = (yc - n0.y) / Math.max(0.0001, n1.y - n0.y);
            break;
          }
        }
        return {
          hw: n0.hw + (n1.hw - n0.hw) * nt,
          front: n0.front + (n1.front - n0.front) * nt,
          back: n0.back + (n1.back - n0.back) * nt,
        };
      };

      const sampleEarAtY = (py: number) => {
        const t = Math.max(0, Math.min(1, (py - 1.18) / 1.06));
        const cx = 1.84 + (1.96 - 1.84) * t;
        const hw = (0.28 + (0.3 - 0.28) * t) * 0.5;
        const cz = 0.20 + (0.16 - 0.20) * t;
        const hd = (0.68 + (0.74 - 0.68) * t) * 0.5;
        return { minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd };
      };

      const actualHeadSideX = (py: number) => sampleHeadRing(py).bulgeX;

      const actualHeadBackWallZ = (px: number, py: number) => {
        const r = sampleHeadRing(py);
        const ax = Math.abs(px);
        const tEdge = smoothstep(r.backHW * 0.85, Math.max(r.backHW + 0.01, r.bulgeX), ax);
        const zSkull = r.backZ + (r.sideBackZ - r.backZ) * tEdge;

        if (py <= 1.72) {
          const neck = sampleNeckAtY(py);
          // Smoothly blend the nape back profile only across the neck width so side hair hugs the jaw
          const neckMask = 1 - smoothstep(neck.hw * 0.82, neck.hw + 0.34, ax);
          const neckFadeY = 1 - smoothstep(1.48, 1.72, py);
          const zNeck = zSkull + (neck.back - zSkull) * neckMask * neckFadeY;
          return Math.max(zSkull, zNeck);
        }
        return zSkull;
      };

      const pointInPoly2D = (x: number, z: number, poly: Array<[number, number]>): boolean => {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i][0];
          const zi = poly[i][1];
          const xj = poly[j][0];
          const zj = poly[j][1];
          if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
            inside = !inside;
          }
        }
        return inside;
      };

      const closestPointOnPoly2D = (x: number, z: number, poly: Array<[number, number]>) => {
        let minD = Infinity;
        let cx = x;
        let cz = z;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const ax = poly[j][0];
          const az = poly[j][1];
          const bx = poly[i][0];
          const bz = poly[i][1];
          const dx = bx - ax;
          const dz = bz - az;
          const lenSq = dx * dx + dz * dz;
          const u = lenSq > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq)) : 0;
          const px = ax + dx * u;
          const pz = az + dz * u;
          const d = Math.hypot(x - px, z - pz);
          if (d < minD) {
            minD = d;
            cx = px;
            cz = pz;
          }
        }
        return { dist: minD, cx, cz };
      };

      // Exact signed distance to rendered head + neck + ears (< 0 inside, >= 0 outside)
      const exactBodySignedDist = (x: number, y: number, z: number): number => {
        let minSD = Infinity;
        const headTopY = headRings[headRings.length - 1].y;
        const headBotY = headRings[0].y;
        if (y >= headBotY - 0.12 && y <= headTopY + 0.12) {
          const poly = sampleHeadPolyXZ(y);
          const cp = closestPointOnPoly2D(x, z, poly);
          const inside2D = pointInPoly2D(x, z, poly);
          const sd2D = inside2D ? -cp.dist : cp.dist;
          const sdY = Math.max(headBotY - y, y - headTopY);
          const headSD = Math.max(sd2D, sdY);
          if (headSD < minSD) minSD = headSD;
        }
        if (y >= -0.22 && y <= 1.72) {
          const n = sampleNeckAtY(y);
          const dx = Math.abs(x) - n.hw;
          const dz = Math.max(n.front - z, z - n.back);
          const neckSD = dx < 0 && dz < 0 ? Math.max(dx, dz) : Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
          if (neckSD < minSD) minSD = neckSD;
        }
        if (y >= 1.12 && y <= 2.30) {
          const e = sampleEarAtY(y);
          const dx = Math.max(e.minX - Math.abs(x), Math.abs(x) - e.maxX);
          const dz = Math.max(e.minZ - z, z - e.maxZ);
          const dy = Math.max(1.18 - y, y - 2.24);
          const m = Math.max(dx, dz, dy);
          const earSD = m < 0 ? m : Math.hypot(Math.max(dx, 0), Math.max(dz, 0), Math.max(dy, 0));
          if (earSD < minSD) minSD = earSD;
        }
        return minSD;
      };

      // Exact outward push against rendered head polygon, beveled crown, neck, and both ears
      const pushOutsideHeadAndNeck = (x: number, y: number, z: number, clearance: number): [number, number, number] => {
        let px = x;
        let py = y;
        let pz = z;
        const headTopY = headRings[headRings.length - 1].y;
        const headBotY = headRings[0].y;

        for (let pass = 0; pass < 2; pass++) {
          // 1. Exact rendered head polygon + beveled crown cap
          if (py >= headBotY - clearance && py <= headTopY + clearance) {
            const poly = sampleHeadPolyXZ(py);
            const inside2D = pointInPoly2D(px, pz, poly);
            const cp = closestPointOnPoly2D(px, pz, poly);
            const sd2D = inside2D ? -cp.dist : cp.dist;
            if (sd2D < clearance) {
              const horizPush = clearance - sd2D;
              const topLift = py > 3.45 ? headTopY + clearance - py : Infinity;
              if (topLift < horizPush * 0.92) {
                py = headTopY + clearance;
              } else {
                let nx = inside2D ? cp.cx - px : px - cp.cx;
                let nz = inside2D ? cp.cz - pz : pz - cp.cz;
                const nLen = Math.hypot(nx, nz);
                if (nLen < 1e-6) {
                  // Degenerate center fallback: push straight back
                  nx = 0;
                  nz = 1;
                } else {
                  nx /= nLen;
                  nz /= nLen;
                }
                px = cp.cx + nx * clearance;
                pz = cp.cz + nz * clearance;
              }
            }
          }

          // 2. Exact rendered torso_neck_skinned nape/neck wall
          if (py >= -0.22 && py <= 1.72 + clearance) {
            const n = sampleNeckAtY(py);
            const ax = Math.abs(px);
            if (ax < n.hw + clearance && pz > n.front - clearance && pz < n.back + clearance) {
              const dBack = n.back + clearance - pz;
              const dSide = n.hw + clearance - ax;
              if (dBack <= dSide * 1.15) {
                pz = n.back + clearance;
              } else {
                px = (px >= 0 ? 1 : -1) * (n.hw + clearance);
              }
            }
          }

          // 3. Exact left/right ear boxes so side hair hugs cleanly over ears without slicing
          if (py >= 1.18 - clearance && py <= 2.24 + clearance) {
            const e = sampleEarAtY(py);
            const ax = Math.abs(px);
            if (ax > e.minX - clearance && ax < e.maxX + clearance && pz > e.minZ - clearance && pz < e.maxZ + clearance) {
              const dSideOut = e.maxX + clearance - ax;
              const dBack = e.maxZ + clearance - pz;
              const dBot = py - (1.18 - clearance);
              if (dBack <= dSideOut * 0.85 && dBack <= dBot) {
                pz = e.maxZ + clearance;
              } else if (dBot < dSideOut * 0.65 && py < 1.32) {
                py = 1.18 - clearance;
              } else {
                px = (px >= 0 ? 1 : -1) * (e.maxX + clearance);
              }
            }
          }
        }

        return [px, py, pz];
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
            const isPoleVert = new Uint8Array(vCount);
            const vCanon = new Int32Array(vCount);
            const posMap = new Map<string, number>();

            const evalBasePoint = (rx: number, ry: number, rz: number, skipPush: boolean): [number, number, number] => {
              let x = rx;
              let y = ry;
              let z = rz;
              const mz = smoothstep(0.18, 1.55, z);
              if (mz > 0 && !skipPush) {
                const myDown = 1 - smoothstep(1.5, 4.95, y);
                const xFade = 1 - 0.22 * smoothstep(0.6, 2.5, Math.abs(x));
                let ny = y - mz * myDown * xFade * 0.52;

                // Tuck center-back nape inward smoothly without jamming sides into the skull
                const lowNape = 1 - smoothstep(0.45, 2.45, ny);
                const xTuckFade = 1 - smoothstep(1.05, 1.95, Math.abs(x));
                let nx = x * (1 - mz * xTuckFade * (myDown * 0.04 + lowNape * 0.11));

                // Gentle behind-the-ear blend keeping positive outward clearance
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
                nx += -0.10 * wNeg + 0.12 * wPos * (1 - smoothstep(1.75, 2.08, x));
                ny += -0.12 * wNeg - 0.08 * wPos;

                // Wrap lower side/side-back Layer 1 hair cleanly around the slimmer reworked jaw/ear
                const sideFitBand = (1 - smoothstep(1.68, 2.28, ny)) * smoothstep(-0.25, 0.75, z);
                if (sideFitBand > 0) {
                  const targetAbsX = actualHeadSideX(ny) + 0.075;
                  const excessX = softExcess(Math.abs(nx) - targetAbsX, 0.07);
                  const signX = nx >= 0 ? 1 : -1;
                  nx = signX * (Math.abs(nx) - sideFitBand * 0.84 * excessX);
                }

                const zWall = actualHeadBackWallZ(nx, ny) + 0.075;
                const excess = softExcess(z - zWall, 0.06);
                const hMid = smoothstep(0.85, 2.45, ny);
                const hTop = smoothstep(2.45, 4.25, ny);
                const k = 0.06 + (0.18 - 0.06) * hMid + (0.58 - 0.18) * hTop;
                const zTarget = z - (1 - k) * excess + 0.05 * wPos;

                x = nx;
                y = ny;
                z = z + mz * (zTarget - z);
              }
              if (!skipPush) {
                [x, y, z] = pushOutsideHeadAndNeck(x, y, z, 0.075);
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

              // Identify the 3 internal closing-cap pole vertices inside the opaque skull
              const isPole = ry < 3.2 && Math.hypot(rx, rz) < 0.35;
              isPoleVert[i] = isPole ? 1 : 0;

              const [bx, by, bz] = evalBasePoint(rx, ry, rz, isPole);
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

            // Identify all 25 outer pointed back/side-back hair locks (Layers 2 & 3) using frozen hairBackWallZ
            const l2Roots = new Set<number>();
            const l2Meta = new Map<
              number,
              { rawTipY: number; meanEx: number; minR: number; maxR: number; cverts: number[] }
            >();
            const backAxisZ = 0.25;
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
                let minR = Infinity;
                let maxR = -Infinity;
                for (const ci of cverts) {
                  const rx = rawCoords[ci * 3];
                  const ry = rawCoords[ci * 3 + 1];
                  const rz = rawCoords[ci * 3 + 2];
                  if (ry < 2.9) {
                    const rad = Math.hypot(rx, rz - backAxisZ);
                    if (rad < minR) minR = rad;
                    if (rad > maxR) maxR = rad;
                  }
                }
                l2Meta.set(root, { rawTipY, meanEx: rawMeanEx, minR, maxR, cverts });
              }
            }

            // Pack the 19 lower-back locks (rawTipY < 2.0) into strictly ordered non-overlapping
            // concentric radial slots (Layer 2 inner = 0..1, Layer 3 outer = 2+) while leaving
            // all 6 upper spiky crown locks AND everything above y = 3.05 completely untouched.
            const lowerBackSorted = [...l2Roots]
              .filter((r) => (l2Meta.get(r)?.rawTipY ?? 99) < 2.0)
              .sort((a, b) => (l2Meta.get(a)?.meanEx ?? 0) - (l2Meta.get(b)?.meanEx ?? 0));
            const lockSlot = new Map<number, number>();
            const slotAngRanges: Array<Array<[number, number]>> = [];
            for (const r of lowerBackSorted) {
              const meta = l2Meta.get(r)!;
              let minAng = Infinity;
              let maxAng = -Infinity;
              for (const ci of meta.cverts) {
                const ry = rawCoords[ci * 3 + 1];
                if (ry < 2.9) {
                  const ang = (Math.atan2(rawCoords[ci * 3], rawCoords[ci * 3 + 2] - backAxisZ) * 180) / Math.PI;
                  if (ang < minAng) minAng = ang;
                  if (ang > maxAng) maxAng = ang;
                }
              }
              const startSlot = meta.meanEx >= 0.62 ? 2 : 0;
              let chosen = startSlot;
              while (true) {
                if (!slotAngRanges[chosen]) slotAngRanges[chosen] = [];
                const clashes = slotAngRanges[chosen].some(([b0, b1]) => !(maxAng + 2.0 < b0 || b1 + 2.0 < minAng));
                if (!clashes) break;
                chosen++;
              }
              slotAngRanges[chosen].push([minAng, maxAng]);
              lockSlot.set(r, chosen);
            }

            const headBackRadiusAt = (ux: number, uz: number, py: number): number => {
              const yc = Math.max(0.2, Math.min(3.5, py));
              const poly = sampleHeadPolyXZ(yc);
              let best = 0.8;
              for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
                const ax = poly[j][0];
                const az = poly[j][1] - backAxisZ;
                const bx = poly[i][0];
                const bz = poly[i][1] - backAxisZ;
                const ex = bx - ax;
                const ez = bz - az;
                const denom = ux * ez - uz * ex;
                if (Math.abs(denom) < 1e-8) continue;
                const t = (ax * ez - az * ex) / denom;
                const s = (ax * uz - az * ux) / denom;
                if (t > 0 && s >= -1e-4 && s <= 1 + 1e-4 && t > best) best = t;
              }
              if (py < 1.72 && uz > 0.15) {
                const n = sampleNeckAtY(py);
                const tBack = (n.back - backAxisZ) / uz;
                const xHit = tBack * ux;
                if (tBack > 0 && Math.abs(xHit) <= n.hw + 0.05 && tBack > best) best = tBack;
              }
              return best;
            };

            const backLayerCoords = new Float32Array(rawCoords);
            const BACK_BASE_CLR = 0.105;
            const BACK_SLOT_STEP = 0.072;
            const BACK_SHELL_THICK = 0.056;
            for (let i = 0; i < vCount; i++) {
              const root = findRoot(vCanon[i]);
              const slot = lockSlot.get(root);
              if (slot === undefined) continue;
              const meta = l2Meta.get(root)!;
              const rx = rawCoords[i * 3];
              const ry = rawCoords[i * 3 + 1];
              const rz = rawCoords[i * 3 + 2];

              // Strictly affect ONLY the lower section (y < 3.05); upper hair remains 100% untouched.
              const wBlend = smoothstep(3.05, 1.95, ry);
              const wDrop = Math.pow(smoothstep(3.05, 1.21, ry), 1.25);
              if (wBlend <= 0 && wDrop <= 0) continue;

              const dx = rx;
              const dz = rz - backAxisZ;
              const rad = Math.hypot(dx, dz) || 1;
              const ux = dx / rad;
              const uz = dz / rad;
              const span = Math.max(0.06, meta.maxR - meta.minR);
              const tLocal = Math.max(0, Math.min(1, (rad - meta.minR) / span));

              const ny = ry - wDrop * 0.28;
              const rHeadExact = headBackRadiusAt(ux, uz, Math.max(0.75, ny));
              const rOcciput = headBackRadiusAt(ux, uz, Math.max(1.55, ny));
              const rSoft = rHeadExact * 0.56 + rOcciput * 0.44;
              const targetR = Math.max(rHeadExact + BACK_BASE_CLR, rSoft + BACK_BASE_CLR) + slot * BACK_SLOT_STEP + tLocal * BACK_SHELL_THICK;

              const newRad = rad + wBlend * (targetR - rad);
              const [ox, oy, oz] = pushOutsideHeadAndNeck(ux * newRad, ny, backAxisZ + uz * newRad, 0.095);
              backLayerCoords[i * 3] = ox;
              backLayerCoords[i * 3 + 1] = oy;
              backLayerCoords[i * 3 + 2] = oz;
            }

            const getNorm = (i: number): [number, number, number] => {
              if (!normAttr) return [0, 1, 0];
              const nnx = normAttr.getX(i) / hairSX;
              const nny = normAttr.getY(i) / hairSY;
              const nnz = normAttr.getZ(i) / hairSZ;
              const nLen = Math.hypot(nnx, nny, nnz) || 1;
              return [nnx / nLen, nny / nLen, nnz / nLen];
            };

            const avgNorm = (a: [number, number, number], b: [number, number, number]): [number, number, number] => {
              const x = a[0] + b[0];
              const y = a[1] + b[1];
              const z = a[2] + b[2];
              const l = Math.hypot(x, y, z) || 1;
              return [x / l, y / l, z / l];
            };

            const HAIR_CLEARANCE = 0.075;
            const CLIP_PAD = 0.02;

            const edgeClipsSurface = (p0: [number, number, number], p1: [number, number, number]): boolean => {
              for (const t of [0.25, 0.5, 0.75]) {
                const sx = p0[0] + (p1[0] - p0[0]) * t;
                const sy = p0[1] + (p1[1] - p0[1]) * t;
                const sz = p0[2] + (p1[2] - p0[2]) * t;
                if (exactBodySignedDist(sx, sy, sz) < CLIP_PAD) return true;
              }
              return false;
            };

            const triInteriorClipsSurface = (
              p0: [number, number, number],
              p1: [number, number, number],
              p2: [number, number, number]
            ): boolean => {
              for (let u = 1; u <= 4; u++) {
                for (let v = 1; v <= 5 - u; v++) {
                  const a = u / 6;
                  const b = v / 6;
                  const c = 1 - a - b;
                  const sx = p0[0] * a + p1[0] * b + p2[0] * c;
                  const sy = p0[1] * a + p1[1] * b + p2[1] * c;
                  const sz = p0[2] * a + p1[2] * b + p2[2] * c;
                  if (exactBodySignedDist(sx, sy, sz) < CLIP_PAD) return true;
                }
              }
              return false;
            };

            interface WrapTri {
              p: [[number, number, number], [number, number, number], [number, number, number]];
              n: [[number, number, number], [number, number, number], [number, number, number]];
            }

            const posKey = (p: [number, number, number]) =>
              `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)}`;
            const edgeKey = (a: [number, number, number], b: [number, number, number]) => {
              const ka = posKey(a);
              const kb = posKey(b);
              return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
            };

            const outPos: number[] = [];
            const outNorm: number[] = [];
            const pushOutTri = (tr: WrapTri) => {
              outPos.push(
                tr.p[0][0], tr.p[0][1] - hairGroupYOffset, tr.p[0][2],
                tr.p[1][0], tr.p[1][1] - hairGroupYOffset, tr.p[1][2],
                tr.p[2][0], tr.p[2][1] - hairGroupYOffset, tr.p[2][2]
              );
              outNorm.push(
                tr.n[0][0], tr.n[0][1], tr.n[0][2],
                tr.n[1][0], tr.n[1][1], tr.n[1][2],
                tr.n[2][0], tr.n[2][1], tr.n[2][2]
              );
            };

            // Separate draped/untouched Layers 2 & 3 from Layer 1 shells while dropping the 103
            // interior closing-cap pole triangles that cut straight through the skull/forehead/temples.
            let wrapTris: WrapTri[] = [];
            for (let t = 0; t < triCount; t++) {
              const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
              const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
              const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
              const hasPole = isPoleVert[i0] === 1 || isPoleVert[i1] === 1 || isPoleVert[i2] === 1;
              if (hasPole) continue;

              const isL2 = l2Roots.has(findRoot(vCanon[i0]));
              const src = isL2 ? backLayerCoords : baseCoords;
              const tr: WrapTri = {
                p: [
                  [src[i0 * 3], src[i0 * 3 + 1], src[i0 * 3 + 2]],
                  [src[i1 * 3], src[i1 * 3 + 1], src[i1 * 3 + 2]],
                  [src[i2 * 3], src[i2 * 3 + 1], src[i2 * 3 + 2]],
                ],
                n: [getNorm(i0), getNorm(i1), getNorm(i2)],
              };
              if (isL2) {
                pushOutTri(tr);
              } else {
                wrapTris.push(tr);
              }
            }

            // Watertight red-green subdivision passes (ZERO T-junction cracks between neighbors!)
            for (let iter = 0; iter < 5; iter++) {
              const splitEdges = new Set<string>();
              const midCache = new Map<string, [number, number, number]>();

              const getMidPos = (a: [number, number, number], b: [number, number, number]): [number, number, number] => {
                const ek = edgeKey(a, b);
                let mp = midCache.get(ek);
                if (!mp) {
                  mp = pushOutsideHeadAndNeck(
                    (a[0] + b[0]) * 0.5,
                    (a[1] + b[1]) * 0.5,
                    (a[2] + b[2]) * 0.5,
                    HAIR_CLEARANCE
                  );
                  midCache.set(ek, mp);
                }
                return mp;
              };

              for (const tr of wrapTris) {
                const e0 = edgeClipsSurface(tr.p[0], tr.p[1]);
                const e1 = edgeClipsSurface(tr.p[1], tr.p[2]);
                const e2 = edgeClipsSurface(tr.p[2], tr.p[0]);
                if (e0) splitEdges.add(edgeKey(tr.p[0], tr.p[1]));
                if (e1) splitEdges.add(edgeKey(tr.p[1], tr.p[2]));
                if (e2) splitEdges.add(edgeKey(tr.p[2], tr.p[0]));
                if (!e0 && !e1 && !e2 && triInteriorClipsSurface(tr.p[0], tr.p[1], tr.p[2])) {
                  splitEdges.add(edgeKey(tr.p[0], tr.p[1]));
                  splitEdges.add(edgeKey(tr.p[1], tr.p[2]));
                  splitEdges.add(edgeKey(tr.p[2], tr.p[0]));
                }
              }

              if (splitEdges.size === 0) break;

              const nextTris: WrapTri[] = [];
              for (const tr of wrapTris) {
                const s0 = splitEdges.has(edgeKey(tr.p[0], tr.p[1]));
                const s1 = splitEdges.has(edgeKey(tr.p[1], tr.p[2]));
                const s2 = splitEdges.has(edgeKey(tr.p[2], tr.p[0]));
                const count = (s0 ? 1 : 0) + (s1 ? 1 : 0) + (s2 ? 1 : 0);

                if (count === 0) {
                  nextTris.push(tr);
                } else if (count === 3) {
                  const m0 = getMidPos(tr.p[0], tr.p[1]);
                  const m1 = getMidPos(tr.p[1], tr.p[2]);
                  const m2 = getMidPos(tr.p[2], tr.p[0]);
                  const n0 = avgNorm(tr.n[0], tr.n[1]);
                  const n1 = avgNorm(tr.n[1], tr.n[2]);
                  const n2 = avgNorm(tr.n[2], tr.n[0]);
                  nextTris.push(
                    { p: [tr.p[0], m0, m2], n: [tr.n[0], n0, n2] },
                    { p: [m0, tr.p[1], m1], n: [n0, tr.n[1], n1] },
                    { p: [m2, m1, tr.p[2]], n: [n2, n1, tr.n[2]] },
                    { p: [m0, m1, m2], n: [n0, n1, n2] }
                  );
                } else if (count === 1) {
                  // Rotate so the single split edge is (0 -> 1)
                  const rot = s0 ? 0 : s1 ? 1 : 2;
                  const a = tr.p[rot];
                  const b = tr.p[(rot + 1) % 3];
                  const c = tr.p[(rot + 2) % 3];
                  const na = tr.n[rot];
                  const nb = tr.n[(rot + 1) % 3];
                  const nc = tr.n[(rot + 2) % 3];
                  const m = getMidPos(a, b);
                  const nm = avgNorm(na, nb);
                  nextTris.push(
                    { p: [a, m, c], n: [na, nm, nc] },
                    { p: [m, b, c], n: [nm, nb, nc] }
                  );
                } else {
                  // Two split edges: rotate so the UNSPLIT edge is (1 -> 2), splits are (0->1) and (2->0)
                  const rot = !s1 ? 0 : !s2 ? 1 : 2;
                  const a = tr.p[rot];
                  const b = tr.p[(rot + 1) % 3];
                  const c = tr.p[(rot + 2) % 3];
                  const na = tr.n[rot];
                  const nb = tr.n[(rot + 1) % 3];
                  const nc = tr.n[(rot + 2) % 3];
                  const mAB = getMidPos(a, b);
                  const mCA = getMidPos(c, a);
                  const nAB = avgNorm(na, nb);
                  const nCA = avgNorm(nc, na);
                  nextTris.push(
                    { p: [a, mAB, mCA], n: [na, nAB, nCA] },
                    { p: [mAB, b, c], n: [nAB, nb, nc] },
                    { p: [mAB, c, mCA], n: [nAB, nc, nCA] }
                  );
                }
              }
              wrapTris = nextTris;
            }

            // Final exact clearance guard on every emitted Layer 1 vertex
            for (const tr of wrapTris) {
              const p0 = pushOutsideHeadAndNeck(tr.p[0][0], tr.p[0][1], tr.p[0][2], HAIR_CLEARANCE);
              const p1 = pushOutsideHeadAndNeck(tr.p[1][0], tr.p[1][1], tr.p[1][2], HAIR_CLEARANCE);
              const p2 = pushOutsideHeadAndNeck(tr.p[2][0], tr.p[2][1], tr.p[2][2], HAIR_CLEARANCE);
              pushOutTri({ p: [p0, p1, p2], n: tr.n });
            }

            const newGeo = new THREE.BufferGeometry();
            newGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
            if (normAttr) {
              newGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
            } else {
              newGeo.computeVertexNormals();
            }
            newGeo.computeBoundingSphere();
            newGeo.computeBoundingBox();
            geo.dispose();
            child.geometry = newGeo;
            child.material = hairMaterial;
            child.castShadow = true;
            child.receiveShadow = true;
            geometries.push(newGeo);

            addedVerts += outPos.length / 3;
            addedTris += outPos.length / 9;
          } else {
            if (!geo.attributes.normal) {
              geo.computeVertexNormals();
            }
            geo.computeBoundingSphere();
            geo.computeBoundingBox();
            child.material = hairMaterial;
            child.castShadow = true;
            child.receiveShadow = true;
            geometries.push(geo);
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
