import type * as THREE from 'three';

export type Vec3 = [number, number, number];
export type Vec2 = [number, number];

export type ViewMode = 'male' | 'compare' | 'reference';

export type ExpressionId =
  | 'neutral'
  | 'happy'
  | 'determined'
  | 'surprised'
  | 'angry'
  | 'smirk'
  | 'wink'
  | 'talking';

export type HandPoseId = 'relaxed' | 'open' | 'fist' | 'point' | 'grip';

export type BodyPoseId = 'idle' | 'walk' | 'ready' | 'action';

export type CameraPresetId = 'full' | 'face' | 'hands' | 'back';

export type PropType = 'none' | 'blade' | 'block';

export interface BedrockPolyMesh {
  normalized_uvs: boolean;
  positions: Vec3[];
  normals: Vec3[];
  uvs: Vec2[];
  polys: number[][][];
}

export interface BedrockBone {
  name: string;
  parent?: string;
  pivot?: Vec3;
  rotation?: Vec3;
  locators?: Record<string, Vec3>;
  poly_mesh?: BedrockPolyMesh;
}

export interface BedrockGeometryDef {
  texturewidth: number;
  textureheight: number;
  visible_bounds_width?: number;
  visible_bounds_height?: number;
  visible_bounds_offset?: Vec3;
  bones: BedrockBone[];
}

export interface BedrockGeometryFile {
  format_version: string;
  [geometryKey: string]: string | BedrockGeometryDef;
}

export interface ExpressionParams {
  mouthOpen: number; // 0..1
  mouthWidth: number; // 0.5..1.4
  mouthSmile: number; // -1 (frown) .. +1 (smile)
  mouthSmirk: number; // -1 .. +1 asymmetric corner tilt
  mouthPout: number; // 0..1 narrows & rounds mouth ("O")
  teethShow: number; // 0..1
  tongueShow: number; // 0..1
  browRaise: number; // -1 .. +1
  browTilt: number; // -1 (sad/worried) .. +1 (angry/determined)
  browAsym: number; // -1 .. +1
  eyeSquintLeft: number; // 0..1 (closed)
  eyeSquintRight: number; // 0..1 (closed)
  eyeWide: number; // 0..1
  pupilScale: number; // 0.7..1.25
  blush: number; // 0..1
  jawDrop: number; // 0..1
}

export interface FingerBonePair {
  proximal: THREE.Group;
  distal: THREE.Group;
  baseCurlZ: number;
  baseSplay: number;
}

export interface HandRig {
  side: 'left' | 'right';
  wrist: THREE.Group;
  palm: THREE.Group;
  thumb: FingerBonePair;
  fingers: {
    index: FingerBonePair;
    middle: FingerBonePair;
    ring: FingerBonePair;
    pinky: FingerBonePair;
  };
  itemAnchor: THREE.Group;
  gripPropBlade: THREE.Group;
  gripPropBlock: THREE.Group;
}

export interface MouthRig {
  root: THREE.Group;
  interior: THREE.Mesh;
  upperTeeth: THREE.Mesh;
  tongue: THREE.Mesh;
  upperLipCenter: THREE.Mesh;
  upperLipLeft: THREE.Mesh;
  upperLipRight: THREE.Mesh;
  lowerLipCenter: THREE.Mesh;
  lowerLipLeft: THREE.Mesh;
  lowerLipRight: THREE.Mesh;
  jawAccent: THREE.Mesh;
  cheekLeft: THREE.Mesh;
  cheekRight: THREE.Mesh;
  closedSmile?: THREE.Mesh;
  closedSmirk?: THREE.Mesh;
  closedFrown?: THREE.Mesh;
}

export interface EyeRig {
  leftRoot: THREE.Group;
  rightRoot: THREE.Group;
  leftIris: THREE.Group;
  rightIris: THREE.Group;
  leftUpperLid: THREE.Mesh;
  rightUpperLid: THREE.Mesh;
  leftLowerLid: THREE.Mesh;
  rightLowerLid: THREE.Mesh;
  leftClosedLash?: THREE.Mesh;
  rightClosedLash?: THREE.Mesh;
  leftBrow: THREE.Group;
  rightBrow: THREE.Group;
}

export interface ExportableMeshRecord {
  boneName: string;
  mesh: THREE.Mesh;
  pivotBedrock: Vec3;
}

export interface MaleCharacterRig {
  root: THREE.Group;
  waist: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  hairGroup: THREE.Group;
  hairLocks: THREE.Group[];
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  leftHand: HandRig;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  rightHand: HandRig;
  leftLeg: THREE.Group;
  leftLowerLeg: THREE.Group;
  leftFoot: THREE.Group;
  rightLeg: THREE.Group;
  rightLowerLeg: THREE.Group;
  rightFoot: THREE.Group;
  eyes: EyeRig;
  mouth: MouthRig;
  bonesMap: Map<string, THREE.Group>;
  boneParents: Map<string, string | undefined>;
  bonePivotsBedrock: Map<string, Vec3>;
  exportRecords: ExportableMeshRecord[];
  textureCanvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  material: THREE.MeshStandardMaterial;
  extraMaterials: THREE.Material[];
  stats: {
    bones: number;
    vertices: number;
    triangles: number;
    fingerSegments: number;
  };
  syncSkeleton?: () => void;
  updateDynamicFace?: (
    params: ExpressionParams,
    blinkLeft: number,
    blinkRight: number,
    gazeX: number,
    gazeY: number,
    happySquint: boolean
  ) => void;
  dispose: () => void;
}
