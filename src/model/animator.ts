import * as THREE from 'three';
import type {
  BodyPoseId,
  ExpressionId,
  ExpressionParams,
  FingerBonePair,
  HandPoseId,
  HandRig,
  MaleCharacterRig,
} from './types';

export const EXPRESSION_PRESETS: Record<ExpressionId, ExpressionParams> = {
  neutral: {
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
  happy: {
    mouthOpen: 0.52,
    mouthWidth: 1.18,
    mouthSmile: 0.92,
    mouthSmirk: 0.0,
    mouthPout: 0.0,
    teethShow: 0.82,
    tongueShow: 0.55,
    browRaise: 0.35,
    browTilt: -0.15,
    browAsym: 0.0,
    eyeSquintLeft: 0.38,
    eyeSquintRight: 0.38,
    eyeWide: 0.0,
    pupilScale: 1.06,
    blush: 0.24,
    jawDrop: 0.28,
  },
  determined: {
    mouthOpen: 0.0,
    mouthWidth: 0.96,
    mouthSmile: -0.45,
    mouthSmirk: 0.0,
    mouthPout: 0.0,
    teethShow: 0.0,
    tongueShow: 0.0,
    browRaise: -0.35,
    browTilt: 0.68,
    browAsym: 0.0,
    eyeSquintLeft: 0.18,
    eyeSquintRight: 0.18,
    eyeWide: 0.0,
    pupilScale: 0.92,
    blush: 0.2,
    jawDrop: 0.0,
  },
  surprised: {
    mouthOpen: 0.72,
    mouthWidth: 0.68,
    mouthSmile: 0.0,
    mouthSmirk: 0.0,
    mouthPout: 0.72,
    teethShow: 0.25,
    tongueShow: 0.45,
    browRaise: 0.78,
    browTilt: -0.22,
    browAsym: 0.0,
    eyeSquintLeft: 0.0,
    eyeSquintRight: 0.0,
    eyeWide: 1.0,
    pupilScale: 0.78,
    blush: 0.0,
    jawDrop: 0.58,
  },
  angry: {
    mouthOpen: 0.62,
    mouthWidth: 1.24,
    mouthSmile: -0.78,
    mouthSmirk: 0.0,
    mouthPout: 0.0,
    teethShow: 0.95,
    tongueShow: 0.52,
    browRaise: -0.62,
    browTilt: 0.95,
    browAsym: 0.0,
    eyeSquintLeft: 0.28,
    eyeSquintRight: 0.28,
    eyeWide: 0.15,
    pupilScale: 0.84,
    blush: 0.0,
    jawDrop: 0.45,
  },
  smirk: {
    mouthOpen: 0.0,
    mouthWidth: 1.02,
    mouthSmile: 0.35,
    mouthSmirk: 0.92,
    mouthPout: 0.0,
    teethShow: 0.0,
    tongueShow: 0.0,
    browRaise: 0.12,
    browTilt: 0.22,
    browAsym: 0.62,
    eyeSquintLeft: 0.12,
    eyeSquintRight: 0.04,
    eyeWide: 0.0,
    pupilScale: 0.98,
    blush: 0.45,
    jawDrop: 0.0,
  },
  wink: {
    mouthOpen: 0.38,
    mouthWidth: 1.08,
    mouthSmile: 0.78,
    mouthSmirk: 0.35,
    mouthPout: 0.0,
    teethShow: 0.65,
    tongueShow: 0.38,
    browRaise: 0.22,
    browTilt: -0.1,
    browAsym: -0.45,
    eyeSquintLeft: 0.0,
    eyeSquintRight: 1.0,
    eyeWide: 0.0,
    pupilScale: 1.08,
    blush: 0.18,
    jawDrop: 0.2,
  },
  talking: {
    mouthOpen: 0.45,
    mouthWidth: 0.96,
    mouthSmile: 0.28,
    mouthSmirk: 0.05,
    mouthPout: 0.15,
    teethShow: 0.58,
    tongueShow: 0.52,
    browRaise: 0.18,
    browTilt: 0.05,
    browAsym: 0.0,
    eyeSquintLeft: 0.02,
    eyeSquintRight: 0.02,
    eyeWide: 0.0,
    pupilScale: 1.0,
    blush: 0.0,
    jawDrop: 0.32,
  },
};

export interface AnimatorState {
  currentExpr: ExpressionParams;
  blinkTimer: number;
  blinkAmount: number;
  time: number;
}

export function createAnimatorState(): AnimatorState {
  return {
    currentExpr: { ...EXPRESSION_PRESETS.neutral },
    blinkTimer: 2.6,
    blinkAmount: 0,
    time: 0,
  };
}

function curlFinger(pair: FingerBonePair, sign: number, curl: number, splay: number, dt: number) {
  // Palm inner face points inward toward body (-sign * X).
  // Rotating around Z by (-sign * angle) curls finger inward across the palm!
  const targetProxZ = -sign * curl * 1.45;
  const targetDistZ = -sign * curl * 1.35;
  pair.proximal.rotation.z = THREE.MathUtils.damp(pair.proximal.rotation.z, targetProxZ, 12, dt);
  pair.distal.rotation.z = THREE.MathUtils.damp(pair.distal.rotation.z, targetDistZ, 12, dt);
  pair.proximal.rotation.x = THREE.MathUtils.damp(pair.proximal.rotation.x, splay, 10, dt);
}

function applyHandPose(
  hand: HandRig,
  pose: HandPoseId,
  manualCurl: number | null,
  dt: number
) {
  const sign = hand.side === 'left' ? 1 : -1;

  if (manualCurl !== null) {
    const c = manualCurl;
    curlFinger(hand.fingers.index, sign, c, -0.06 * (1 - c), dt);
    curlFinger(hand.fingers.middle, sign, c * 1.03, 0, dt);
    curlFinger(hand.fingers.ring, sign, c * 1.06, 0.05 * (1 - c), dt);
    curlFinger(hand.fingers.pinky, sign, c * 1.1, 0.1 * (1 - c), dt);
    // Thumb opposes diagonally across fingers
    hand.thumb.proximal.rotation.z = THREE.MathUtils.damp(
      hand.thumb.proximal.rotation.z,
      -sign * (0.18 + c * 0.85),
      12,
      dt
    );
    hand.thumb.proximal.rotation.x = THREE.MathUtils.damp(
      hand.thumb.proximal.rotation.x,
      0.42 - c * 0.18,
      12,
      dt
    );
    hand.thumb.distal.rotation.z = THREE.MathUtils.damp(
      hand.thumb.distal.rotation.z,
      -sign * c * 0.92,
      12,
      dt
    );
    return;
  }

  switch (pose) {
    case 'open':
      curlFinger(hand.fingers.index, sign, 0.0, -0.14, dt);
      curlFinger(hand.fingers.middle, sign, 0.0, -0.02, dt);
      curlFinger(hand.fingers.ring, sign, 0.0, 0.09, dt);
      curlFinger(hand.fingers.pinky, sign, 0.0, 0.19, dt);
      hand.thumb.proximal.rotation.z = THREE.MathUtils.damp(hand.thumb.proximal.rotation.z, -sign * 0.05, 10, dt);
      hand.thumb.proximal.rotation.x = THREE.MathUtils.damp(hand.thumb.proximal.rotation.x, 0.56, 10, dt);
      hand.thumb.distal.rotation.z = THREE.MathUtils.damp(hand.thumb.distal.rotation.z, 0.0, 10, dt);
      break;

    case 'fist':
      curlFinger(hand.fingers.index, sign, 1.0, 0, dt);
      curlFinger(hand.fingers.middle, sign, 1.04, 0, dt);
      curlFinger(hand.fingers.ring, sign, 1.08, 0, dt);
      curlFinger(hand.fingers.pinky, sign, 1.12, 0, dt);
      hand.thumb.proximal.rotation.z = THREE.MathUtils.damp(hand.thumb.proximal.rotation.z, -sign * 0.95, 12, dt);
      hand.thumb.proximal.rotation.x = THREE.MathUtils.damp(hand.thumb.proximal.rotation.x, 0.12, 12, dt);
      hand.thumb.distal.rotation.z = THREE.MathUtils.damp(hand.thumb.distal.rotation.z, -sign * 0.95, 12, dt);
      break;

    case 'point':
      curlFinger(hand.fingers.index, sign, 0.0, -0.03, dt);
      curlFinger(hand.fingers.middle, sign, 0.96, 0, dt);
      curlFinger(hand.fingers.ring, sign, 1.0, 0, dt);
      curlFinger(hand.fingers.pinky, sign, 1.05, 0, dt);
      hand.thumb.proximal.rotation.z = THREE.MathUtils.damp(hand.thumb.proximal.rotation.z, -sign * 0.85, 12, dt);
      hand.thumb.proximal.rotation.x = THREE.MathUtils.damp(hand.thumb.proximal.rotation.x, 0.18, 12, dt);
      hand.thumb.distal.rotation.z = THREE.MathUtils.damp(hand.thumb.distal.rotation.z, -sign * 0.8, 12, dt);
      break;

    case 'grip':
      // Tight wrap tailored to hold sword handle / cube prop inside palm
      curlFinger(hand.fingers.index, sign, 0.84, 0, dt);
      curlFinger(hand.fingers.middle, sign, 0.88, 0, dt);
      curlFinger(hand.fingers.ring, sign, 0.9, 0, dt);
      curlFinger(hand.fingers.pinky, sign, 0.94, 0, dt);
      hand.thumb.proximal.rotation.z = THREE.MathUtils.damp(hand.thumb.proximal.rotation.z, -sign * 0.72, 12, dt);
      hand.thumb.proximal.rotation.x = THREE.MathUtils.damp(hand.thumb.proximal.rotation.x, 0.25, 12, dt);
      hand.thumb.distal.rotation.z = THREE.MathUtils.damp(hand.thumb.distal.rotation.z, -sign * 0.78, 12, dt);
      break;

    case 'relaxed':
    default:
      curlFinger(hand.fingers.index, sign, 0.24, -0.05, dt);
      curlFinger(hand.fingers.middle, sign, 0.31, 0.0, dt);
      curlFinger(hand.fingers.ring, sign, 0.38, 0.04, dt);
      curlFinger(hand.fingers.pinky, sign, 0.44, 0.08, dt);
      hand.thumb.proximal.rotation.z = THREE.MathUtils.damp(hand.thumb.proximal.rotation.z, -sign * 0.28, 10, dt);
      hand.thumb.proximal.rotation.x = THREE.MathUtils.damp(hand.thumb.proximal.rotation.x, 0.36, 10, dt);
      hand.thumb.distal.rotation.z = THREE.MathUtils.damp(hand.thumb.distal.rotation.z, -sign * 0.2, 10, dt);
      break;
  }
}

export function updateMaleAnimation(
  rig: MaleCharacterRig,
  state: AnimatorState,
  dt: number,
  expression: ExpressionId,
  autoBlink: boolean,
  handPose: HandPoseId,
  manualFingerCurl: number | null,
  bodyPose: BodyPoseId
) {
  const safeDt = Math.min(dt, 0.05);
  state.time += safeDt;
  const t = state.time;

  // --- Auto-blink state machine ---
  if (autoBlink && expression !== 'wink') {
    state.blinkTimer -= safeDt;
    if (state.blinkTimer <= 0) {
      state.blinkTimer = 2.4 + (Math.sin(t * 7.3) * 0.5 + 0.5) * 2.6;
    }
    const phase = state.blinkTimer;
    // Brief smooth close/open blink pulse
    if (phase < 0.16) {
      state.blinkAmount = Math.sin((phase / 0.16) * Math.PI);
    } else {
      state.blinkAmount = 0;
    }
  } else {
    state.blinkAmount = 0;
  }

  // --- Dynamic Expression Blending ---
  const target = EXPRESSION_PRESETS[expression];
  const e = state.currentExpr;
  const dampRate = 10;

  let targetMouthOpen = target.mouthOpen;
  let targetMouthWidth = target.mouthWidth;
  let targetJawDrop = target.jawDrop;
  let targetTongue = target.tongueShow;
  let targetTeeth = target.teethShow;

  // Lively animated syllable lip-sync during 'talking' expression
  if (expression === 'talking') {
    const syllableA = Math.sin(t * 9.5) * 0.5 + 0.5;
    const syllableB = Math.sin(t * 4.7 + 1.2) * 0.5 + 0.5;
    const pauseGate = Math.sin(t * 1.45) > -0.68 ? 1 : 0.12;
    targetMouthOpen = (0.08 + syllableA * 0.62) * pauseGate;
    targetMouthWidth = 0.78 + syllableB * 0.34;
    targetJawDrop = targetMouthOpen * 0.65;
    targetTongue = targetMouthOpen > 0.25 ? 0.6 : 0.1;
    targetTeeth = targetMouthOpen > 0.18 ? 0.7 : 0.2;
  } else if (expression === 'angry') {
    // Subtle intense breathing shake on angry shout
    targetMouthOpen += Math.sin(t * 14) * 0.03;
  } else if (expression === 'happy') {
    targetMouthOpen += Math.sin(t * 5.2) * 0.03;
  }

  e.mouthOpen = THREE.MathUtils.damp(e.mouthOpen, targetMouthOpen, 18, safeDt);
  e.mouthWidth = THREE.MathUtils.damp(e.mouthWidth, targetMouthWidth, 14, safeDt);
  e.mouthSmile = THREE.MathUtils.damp(e.mouthSmile, target.mouthSmile, dampRate, safeDt);
  e.mouthSmirk = THREE.MathUtils.damp(e.mouthSmirk, target.mouthSmirk, dampRate, safeDt);
  e.mouthPout = THREE.MathUtils.damp(e.mouthPout, target.mouthPout, dampRate, safeDt);
  e.teethShow = THREE.MathUtils.damp(e.teethShow, targetTeeth, 16, safeDt);
  e.tongueShow = THREE.MathUtils.damp(e.tongueShow, targetTongue, 16, safeDt);
  e.browRaise = THREE.MathUtils.damp(e.browRaise, target.browRaise, dampRate, safeDt);
  e.browTilt = THREE.MathUtils.damp(e.browTilt, target.browTilt, dampRate, safeDt);
  e.browAsym = THREE.MathUtils.damp(e.browAsym, target.browAsym, dampRate, safeDt);
  e.eyeSquintLeft = THREE.MathUtils.damp(e.eyeSquintLeft, target.eyeSquintLeft, 14, safeDt);
  e.eyeSquintRight = THREE.MathUtils.damp(e.eyeSquintRight, target.eyeSquintRight, 14, safeDt);
  e.eyeWide = THREE.MathUtils.damp(e.eyeWide, target.eyeWide, 12, safeDt);
  e.pupilScale = THREE.MathUtils.damp(e.pupilScale, target.pupilScale, 12, safeDt);
  e.blush = THREE.MathUtils.damp(e.blush, target.blush, 6, safeDt);
  e.jawDrop = THREE.MathUtils.damp(e.jawDrop, targetJawDrop, 16, safeDt);

  // Drive unified seamless dynamic anime face (ZERO cut-out lids or blocky lip bars!)
  const leftClose = Math.max(e.eyeSquintLeft, state.blinkAmount);
  const rightClose = Math.max(e.eyeSquintRight, state.blinkAmount);
  const gazeX = Math.sin(t * 0.62) * 0.022;
  const gazeY = Math.sin(t * 0.42 + 0.8) * 0.012;
  const happySquint = expression === 'happy' || expression === 'wink';

  if (rig.updateDynamicFace) {
    rig.updateDynamicFace(e, leftClose, rightClose, gazeX, gazeY, happySquint);
  }

  // --- Body Poses & Subtle Alive Breathing ---
  // Note: Character faces -Z. Around +X (right-hand rule):
  //   +angle rotates downward limb (-Y) FORWARD toward -Z (natural elbow bend, arm/leg raise forward, foot dorsiflex).
  //   -angle rotates downward limb (-Y) BACKWARD toward +Z (natural knee bend, arm/leg swing back, foot toe-off).
  const breath = Math.sin(t * 2.2) * 0.5 + 0.5;
  const baseWaistY = rig.bonePivotsBedrock.get('waist')?.[1] ?? 12.2;
  let waistX = 0;
  let waistY = baseWaistY;
  let waistRotX = 0;
  let waistRotY = 0;
  let waistRotZ = 0;
  let bodyRotX = 0;
  let bodyRotY = 0;
  let bodyRotZ = 0;
  let headRotX = 0;
  let headRotY = 0;
  let headRotZ = 0;
  let lArmX = 0.04, lArmZ = 0.14, lForeX = 0.16;
  let rArmX = 0.04, rArmZ = -0.14, rForeX = 0.16;
  let lLegX = 0, lKneeX = 0, lFootX = 0;
  let rLegX = 0, rKneeX = 0, rFootX = 0;

  let hairBounce = Math.sin(t * 1.9) * 0.018;

  switch (bodyPose) {
    case 'walk': {
      // Calm, grounded everyday human walk (relaxed pace, natural weight transfer, no bounce)
      const c = t * 3.85;
      const sinC = Math.sin(c);
      const cosC = Math.cos(c);

      // Compute one leg's understated natural stride from phase phi
      const evalLeg = (phi: number) => {
        const s = Math.sin(phi);
        const co = Math.cos(phi);
        // Relaxed regular stride length (~19 deg max)
        const hip = s * 0.34 + Math.sin(phi * 2 + 0.2) * 0.025;
        // Soft natural knee bend for ground clearance during swing (co < 0)
        // and tiny shock absorption right after heel contact
        const swingLift = Math.pow(Math.max(0, -co), 1.4) * 0.4;
        const contactCushion = Math.pow(Math.max(0, s * 0.7 + co * 0.5), 1.8) * 0.07;
        const knee = -Math.min(0.46, swingLift + contactCushion + 0.02);
        // Subtle everyday ankle roll (gentle heel-strike & push-off, not floppy)
        const heelStrike = Math.pow(Math.max(0, s), 1.4) * 0.13;
        const toeOff = Math.pow(Math.max(0, -s), 1.3) * 0.19;
        const foot = heelStrike - toeOff + swingLift * 0.12;
        return { hip, knee, foot };
      };

      const leftGait = evalLeg(c);
      const rightGait = evalLeg(c + Math.PI);

      lLegX = leftGait.hip;
      lKneeX = leftGait.knee;
      lFootX = leftGait.foot;

      rLegX = rightGait.hip;
      rKneeX = rightGait.knee;
      rFootX = rightGait.foot;

      // Correct human gait vertical phase: slightly higher at passing mid-stance (cos=1),
      // slightly lower when feet split at contact (cos=-1), with minimal natural travel (±0.09)
      const bob = Math.cos(c * 2) * 0.09;
      waistY = baseWaistY - 0.16 + bob;
      waistX = -cosC * 0.06;
      waistRotX = 0.01 + Math.sin(c * 2) * 0.008;
      waistRotY = sinC * 0.045;
      waistRotZ = cosC * 0.018;

      // Relaxed, nearly upright torso with very subtle counter-rotation
      bodyRotX = -0.02;
      bodyRotY = -sinC * 0.055;
      bodyRotZ = -cosC * 0.014;

      // Steady level gaze with minimal head motion
      headRotX = 0.015;
      headRotY = sinC * 0.02;
      headRotZ = cosC * 0.006;

      // Easy, relaxed arm swing hanging naturally at sides
      lArmX = -Math.sin(c - 0.12) * 0.26;
      rArmX = Math.sin(c - 0.12) * 0.26;
      lForeX = 0.15 + (0.5 - 0.5 * Math.sin(c - 0.45)) * 0.14;
      rForeX = 0.15 + (0.5 + 0.5 * Math.sin(c - 0.45)) * 0.14;
      lArmZ = 0.11 + Math.max(0, -sinC) * 0.015;
      rArmZ = -0.11 - Math.max(0, sinC) * 0.015;

      // Subtle minimal secondary bob matching gentle steps
      hairBounce = Math.sin(c * 2 - 0.5) * 0.014;
      break;
    }

    case 'ready': {
      waistY = baseWaistY - 0.42 + breath * 0.14;
      waistRotY = -0.2;
      bodyRotX = -0.06;
      headRotY = 0.2;
      headRotX = 0.04;
      // Guard stance: arms forward (+X), elbows naturally bent forward (+X)
      lArmX = 0.46;
      lArmZ = 0.28;
      lForeX = 0.78;
      rArmX = 0.62;
      rArmZ = -0.22;
      rForeX = 0.86;
      lLegX = 0.22;
      lKneeX = -0.26;
      lFootX = 0.04;
      rLegX = -0.24;
      rKneeX = -0.18;
      rFootX = 0.34;
      break;
    }

    case 'action': {
      const pulse = Math.sin(t * 3.0) * 0.05;
      waistY = baseWaistY - 0.52 + pulse * 1.4;
      waistRotY = 0.3;
      bodyRotX = -0.09;
      headRotY = -0.26;
      headRotX = 0.06;
      // Right arm thrust forward (+X) gripping prop / blade, elbow bent gently forward (+X)
      rArmX = 1.18 + pulse;
      rArmZ = -0.18;
      rForeX = 0.28;
      // Left arm balanced back (-X), elbow bent naturally forward (+X)
      lArmX = -0.34 + pulse;
      lArmZ = 0.34;
      lForeX = 0.54;
      lLegX = -0.32;
      lKneeX = -0.26;
      lFootX = 0.42;
      rLegX = 0.36;
      rKneeX = -0.4;
      rFootX = 0.04;
      break;
    }

    case 'idle':
    default: {
      waistY = baseWaistY + breath * 0.12;
      bodyRotX = -breath * 0.018;
      headRotX = Math.sin(t * 1.1) * 0.03 + breath * 0.012;
      headRotY = Math.sin(t * 0.65) * 0.07;
      headRotZ = Math.sin(t * 0.5) * 0.022;
      lArmX = 0.05;
      rArmX = 0.05;
      lArmZ = 0.13 + breath * 0.025;
      rArmZ = -0.13 - breath * 0.025;
      // Natural slight forward bend at elbows (never bends backward!)
      lForeX = 0.16;
      rForeX = 0.16;
      break;
    }
  }

  // Anatomical joint limits: elbows only bend forward (>= 0.04), knees only backward (<= 0)
  lForeX = Math.max(0.04, lForeX);
  rForeX = Math.max(0.04, rForeX);
  lKneeX = Math.min(0.0, lKneeX);
  rKneeX = Math.min(0.0, rKneeX);

  const legDamp = bodyPose === 'walk' ? 14 : 9;

  rig.waist.position.x = THREE.MathUtils.damp(rig.waist.position.x, waistX, 10, safeDt);
  rig.waist.position.y = THREE.MathUtils.damp(rig.waist.position.y, waistY, 12, safeDt);
  rig.waist.rotation.x = THREE.MathUtils.damp(rig.waist.rotation.x, waistRotX, 10, safeDt);
  rig.waist.rotation.y = THREE.MathUtils.damp(rig.waist.rotation.y, waistRotY, 10, safeDt);
  rig.waist.rotation.z = THREE.MathUtils.damp(rig.waist.rotation.z, waistRotZ, 10, safeDt);

  rig.body.rotation.x = THREE.MathUtils.damp(rig.body.rotation.x, bodyRotX, 10, safeDt);
  rig.body.rotation.y = THREE.MathUtils.damp(rig.body.rotation.y, bodyRotY, 10, safeDt);
  rig.body.rotation.z = THREE.MathUtils.damp(rig.body.rotation.z, bodyRotZ, 10, safeDt);

  rig.head.rotation.x = THREE.MathUtils.damp(rig.head.rotation.x, headRotX, 8, safeDt);
  rig.head.rotation.y = THREE.MathUtils.damp(rig.head.rotation.y, headRotY, 8, safeDt);
  rig.head.rotation.z = THREE.MathUtils.damp(rig.head.rotation.z, headRotZ, 8, safeDt);

  rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, lArmX, 12, safeDt);
  rig.leftArm.rotation.z = THREE.MathUtils.damp(rig.leftArm.rotation.z, lArmZ, 10, safeDt);
  rig.leftForearm.rotation.x = THREE.MathUtils.damp(rig.leftForearm.rotation.x, lForeX, 12, safeDt);

  rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, rArmX, 12, safeDt);
  rig.rightArm.rotation.z = THREE.MathUtils.damp(rig.rightArm.rotation.z, rArmZ, 10, safeDt);
  rig.rightForearm.rotation.x = THREE.MathUtils.damp(rig.rightForearm.rotation.x, rForeX, 12, safeDt);

  rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, lLegX, legDamp, safeDt);
  rig.leftLowerLeg.rotation.x = THREE.MathUtils.damp(rig.leftLowerLeg.rotation.x, lKneeX, legDamp, safeDt);
  rig.leftFoot.rotation.x = THREE.MathUtils.damp(rig.leftFoot.rotation.x, lFootX, legDamp, safeDt);

  rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, rLegX, legDamp, safeDt);
  rig.rightLowerLeg.rotation.x = THREE.MathUtils.damp(rig.rightLowerLeg.rotation.x, rKneeX, legDamp, safeDt);
  rig.rightFoot.rotation.x = THREE.MathUtils.damp(rig.rightFoot.rotation.x, rFootX, legDamp, safeDt);

  // Subtle secondary hair sway reacting smoothly to breathing / footsteps
  for (let i = 0; i < rig.hairLocks.length; i++) {
    const lock = rig.hairLocks[i];
    const baseX = (lock.userData.baseRotX as number) ?? 0;
    lock.rotation.x = baseX + hairBounce * (0.65 + (i % 3) * 0.25);
  }

  // Apply articulated blocky fingers pose on both hands
  applyHandPose(rig.leftHand, handPose, manualFingerCurl, safeDt);
  applyHandPose(rig.rightHand, handPose, manualFingerCurl, safeDt);

  // Sync continuous SkinnedMesh bone skeleton with animated rig hierarchy
  rig.syncSkeleton?.();
}
