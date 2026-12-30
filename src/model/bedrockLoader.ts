import * as THREE from 'three';
import type { BedrockGeometryDef, BedrockGeometryFile } from './types';

export interface LoadedReferenceRig {
  root: THREE.Group;
  head: THREE.Group | null;
  body: THREE.Group | null;
  leftArm: THREE.Group | null;
  rightArm: THREE.Group | null;
  leftLeg: THREE.Group | null;
  rightLeg: THREE.Group | null;
  stats: {
    bones: number;
    vertices: number;
    triangles: number;
  };
  dispose: () => void;
}

function buildPolyMeshGeometry(polyMesh: NonNullable<BedrockGeometryDef['bones'][number]['poly_mesh']>, pivot: [number, number, number]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const px = pivot[0];
  const py = pivot[1];
  const pz = pivot[2];

  const srcPos = polyMesh.positions;
  const srcNorm = polyMesh.normals;
  const srcUv = polyMesh.uvs;

  const pushVertex = (corner: number[]) => {
    const p = srcPos[corner[0]] ?? [0, 0, 0];
    const n = srcNorm[corner[1]] ?? [0, 1, 0];
    const u = srcUv[corner[2]] ?? [0, 0];
    // Store vertex positions relative to the bone pivot for correct hierarchical rotation
    positions.push(p[0] - px, p[1] - py, p[2] - pz);
    normals.push(n[0], n[1], n[2]);
    uvs.push(u[0], u[1]);
  };

  for (let i = 0; i < polyMesh.polys.length; i++) {
    const poly = polyMesh.polys[i];
    if (!poly || poly.length < 3) continue;
    if (poly.length === 3) {
      pushVertex(poly[0]);
      pushVertex(poly[1]);
      pushVertex(poly[2]);
    } else if (poly.length === 4) {
      // Fan triangulate quad
      pushVertex(poly[0]);
      pushVertex(poly[1]);
      pushVertex(poly[2]);
      pushVertex(poly[0]);
      pushVertex(poly[2]);
      pushVertex(poly[3]);
    } else {
      for (let k = 1; k < poly.length - 1; k++) {
        pushVertex(poly[0]);
        pushVertex(poly[k]);
        pushVertex(poly[k + 1]);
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

const refJsonCache = new Map<string, Promise<BedrockGeometryFile>>();
const refTexCache = new Map<string, Promise<THREE.Texture>>();

function loadCachedJson(url: string): Promise<BedrockGeometryFile> {
  const existing = refJsonCache.get(url);
  if (existing) return existing;
  const p = fetch(url)
    .then(async (r) => {
      if (!r.ok) throw new Error(`Failed to fetch reference geometry: ${r.status}`);
      return (await r.json()) as BedrockGeometryFile;
    })
    .catch((err) => {
      refJsonCache.delete(url);
      throw err;
    });
  refJsonCache.set(url, p);
  return p;
}

function loadCachedTexture(url: string): Promise<THREE.Texture> {
  const existing = refTexCache.get(url);
  if (existing) return existing;
  const p = new Promise<THREE.Texture>((resolve, reject) => {
    const loader = new THREE.TextureLoader();
    loader.load(url, resolve, undefined, (err) => {
      refTexCache.delete(url);
      reject(err);
    });
  });
  refTexCache.set(url, p);
  return p;
}

export async function loadReferenceBedrockModel(
  geometryUrl: string,
  textureUrl: string
): Promise<LoadedReferenceRig> {
  const [jsonRes, baseTexture] = await Promise.all([
    loadCachedJson(geometryUrl),
    loadCachedTexture(textureUrl),
  ]);
  const texture = baseTexture.clone();

  // Reference Bedrock poly_mesh normalized_uvs use OpenGL bottom-up V (flipY = true)
  texture.flipY = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;

  const modelDef = Object.entries(jsonRes).find(
    ([key, value]) => key !== 'format_version' && value && typeof value === 'object' && 'bones' in value
  )?.[1] as BedrockGeometryDef | undefined;

  if (!modelDef) {
    throw new Error('No Bedrock geometry definition found in reference JSON.');
  }

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.72,
    metalness: 0.04,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
  });

  const root = new THREE.Group();
  root.name = 'reference_female_root';

  const boneGroups = new Map<string, THREE.Group>();
  const bonePivots = new Map<string, [number, number, number]>();
  const geometries: THREE.BufferGeometry[] = [];

  let totalVerts = 0;
  let totalTris = 0;

  for (const bone of modelDef.bones) {
    const group = new THREE.Group();
    group.name = `ref_${bone.name}`;
    boneGroups.set(bone.name, group);
    bonePivots.set(bone.name, bone.pivot ?? [0, 0, 0]);
  }

  for (const bone of modelDef.bones) {
    const group = boneGroups.get(bone.name)!;
    const pivot = bonePivots.get(bone.name)!;
    const parentGroup = bone.parent ? boneGroups.get(bone.parent) : undefined;
    const parentPivot = bone.parent ? bonePivots.get(bone.parent) ?? [0, 0, 0] : [0, 0, 0];

    group.position.set(
      pivot[0] - parentPivot[0],
      pivot[1] - parentPivot[1],
      pivot[2] - parentPivot[2]
    );

    if (bone.poly_mesh && bone.poly_mesh.polys.length > 0) {
      const geo = buildPolyMeshGeometry(bone.poly_mesh, pivot);
      geometries.push(geo);
      totalVerts += bone.poly_mesh.positions.length;
      totalTris += geo.attributes.position.count / 3;

      const mesh = new THREE.Mesh(geo, material);
      mesh.name = `ref_mesh_${bone.name}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    if (parentGroup) {
      parentGroup.add(group);
    } else {
      root.add(group);
    }
  }

  return {
    root,
    head: boneGroups.get('head') ?? null,
    body: boneGroups.get('body') ?? null,
    leftArm: boneGroups.get('leftArm') ?? null,
    rightArm: boneGroups.get('rightArm') ?? null,
    leftLeg: boneGroups.get('leftLeg') ?? null,
    rightLeg: boneGroups.get('rightLeg') ?? null,
    stats: {
      bones: modelDef.bones.length,
      vertices: totalVerts,
      triangles: Math.round(totalTris),
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      material.dispose();
      texture.dispose();
    },
  };
}
