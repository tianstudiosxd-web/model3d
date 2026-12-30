import * as THREE from 'three';
import type { BedrockBone, BedrockGeometryFile, MaleCharacterRig, Vec2, Vec3 } from './types';

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Serializes the remodeled male 5D blocky character (including articulated
 * finger bones, hair, male torso, shorts, and item locators) into a valid
 * Minecraft Bedrock `format_version: "1.8.0"` poly_mesh `geometry.json`.
 */
export function buildBedrockGeometryJSON(rig: MaleCharacterRig): BedrockGeometryFile {
  rig.root.updateMatrixWorld(true);

  const bonesByName = new Map<string, BedrockBone>();

  for (const [name] of rig.bonesMap.entries()) {
    const parent = rig.boneParents.get(name);
    const pivot = rig.bonePivotsBedrock.get(name) ?? [0, 0, 0];
    const bone: BedrockBone = {
      name,
      pivot: [round3(pivot[0]), round3(pivot[1]), round3(pivot[2])],
    };
    if (parent) bone.parent = parent;
    if (name === 'rightItem') {
      bone.locators = { lead_hold: [-3.09, 11.6, -0.14] };
    }
    if (name === 'leftItem') {
      bone.locators = { lead_hold: [3.09, 11.6, -0.14] };
    }
    bonesByName.set(name, bone);
  }

  // Group exportable meshes per bone in rest coordinates (Bedrock bone space)
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  for (const rec of rig.exportRecords) {
    const bone = bonesByName.get(rec.boneName);
    if (!bone) continue;
    const geo = rec.mesh.geometry;
    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    const uvAttr = geo.attributes.uv;
    if (!posAttr || !normAttr || !uvAttr) continue;

    if (!bone.poly_mesh) {
      bone.poly_mesh = {
        normalized_uvs: true,
        positions: [],
        normals: [],
        uvs: [],
        polys: [],
      };
    }

    const pm = bone.poly_mesh;
    const pivot = rec.pivotBedrock;
    const boneGroup = rig.bonesMap.get(rec.boneName);

    // Compute relative transform from mesh to its parent bone group
    // (preserves hair lock angles/positions while ignoring animated sway)
    const relMat = new THREE.Matrix4().identity();
    let cur: THREE.Object3D | null = rec.mesh;
    const chain: THREE.Object3D[] = [];
    while (cur && cur !== boneGroup) {
      chain.push(cur);
      cur = cur.parent;
    }
    const tmpMat = new THREE.Matrix4();
    const tmpEuler = new THREE.Euler();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3(1, 1, 1);
    for (let k = chain.length - 1; k >= 0; k--) {
      const obj = chain[k];
      const baseRx = typeof obj.userData.baseRotX === 'number' ? obj.userData.baseRotX : obj.rotation.x;
      const baseRz = typeof obj.userData.baseRotZ === 'number' ? obj.userData.baseRotZ : obj.rotation.z;
      tmpEuler.set(baseRx, obj.rotation.y, baseRz, obj.rotation.order);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.copy(obj.scale);
      tmpMat.compose(obj.position, tmpQuat, tmpScale);
      relMat.multiply(tmpMat);
    }
    normalMat.getNormalMatrix(relMat);

    const basePosIdx = pm.positions.length;
    for (let i = 0; i < posAttr.count; i++) {
      v.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      v.applyMatrix4(relMat);
      // Bedrock poly_mesh positions are in model world space
      const wp: Vec3 = [round3(v.x + pivot[0]), round3(v.y + pivot[1]), round3(v.z + pivot[2])];
      pm.positions.push(wp);

      n.set(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      n.applyMatrix3(normalMat).normalize();
      pm.normals.push([round3(n.x), round3(n.y), round3(n.z)]);

      const uv: Vec2 = [round3(uvAttr.getX(i)), round3(uvAttr.getY(i))];
      pm.uvs.push(uv);
    }

    // Export triangles (or quads when 2 consecutive triangles form a quad)
    for (let i = 0; i < posAttr.count; i += 3) {
      const i0 = basePosIdx + i;
      const i1 = basePosIdx + i + 1;
      const i2 = basePosIdx + i + 2;
      pm.polys.push([
        [i0, i0, i0],
        [i1, i1, i1],
        [i2, i2, i2],
      ]);
    }
  }

  return {
    format_version: '1.8.0',
    'geometry.kuro_male_5d': {
      texturewidth: 256,
      textureheight: 256,
      visible_bounds_width: 2.0,
      visible_bounds_height: 2.5,
      visible_bounds_offset: [0, 1.0, 0],
      bones: Array.from(bonesByName.values()),
    },
  };
}

export function downloadBedrockGeometryJSON(rig: MaleCharacterRig, filename = 'kuro_male_5d.geometry.json') {
  const data = buildBedrockGeometryJSON(rig);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadCharacterTexturePNG(rig: MaleCharacterRig, filename = 'kuro_male_5d_texture.png') {
  const url = rig.textureCanvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
