import * as THREE from 'three';
import type { ExpressionParams } from './types';

export interface DynamicFaceBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/**
 * Exact head-local front-face region covered by the unified seamless
 * dynamic anime expression canvas. Covers eyes + wings, raised brows,
 * rosy cheek blushes, nose dot, and wide open talking/shouting mouth.
 */
export const DYNAMIC_FACE_BOUNDS: DynamicFaceBounds = {
  xMin: -1.62,
  xMax: 1.62,
  yMin: 0.22,
  yMax: 2.94,
};

export interface DynamicFaceRenderer {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  update: (
    params: ExpressionParams,
    blinkLeft: number,
    blinkRight: number,
    gazeX: number,
    gazeY: number,
    happySquint: boolean
  ) => void;
  dispose: () => void;
}

/**
 * Creates a unified, high-resolution, transparent 1024x860 CanvasTexture that
 * renders true continuous Bezier-deformed anime facial expressions with ZERO
 * cut-out skin patches, ZERO sliding rectangular lids, and ZERO blocky lip bars:
 * - Eyes shrink/widen/smile-arc smoothly while clipping the layered smoky
 *   violet-slate irises strictly inside the real living eye aperture.
 * - Eyebrows flex and bend continuously via Bezier control points.
 * - Soft feathered radial blush breathes gently with expression.
 * - Mouth morphs seamlessly between delicate closed smile / smirk / frown and
 *   expressive curved open vowel cavities with arched teeth and tongue.
 */
export function createDynamicFaceRenderer(): DynamicFaceRenderer {
  const W = 1024;
  const H = 860;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;

  // Map head-local (x, y) to canvas pixels (facing -Z: +X is viewer-LEFT, -X is viewer-RIGHT)
  const { xMin, xMax, yMin, yMax } = DYNAMIC_FACE_BOUNDS;
  const spanX = xMax - xMin;
  const spanY = yMax - yMin;
  const toCX = (x: number) => ((xMax - x) / spanX) * W;
  const toCY = (y: number) => ((yMax - y) / spanY) * H;
  const scaleX = W / spanX; // ~316 px per unit
  const scaleY = H / spanY; // ~316 px per unit

  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  let lastKey = '';

  const drawBlush = (blushAmt: number) => {
    if (blushAmt <= 0.01) return;
    const alpha = clamp(blushAmt * 0.72, 0, 0.85);
    for (const sign of [1, -1]) {
      const cx = toCX(sign * 1.02);
      const cy = toCY(1.26);
      const rx = 0.54 * scaleX;
      const ry = 0.25 * scaleY;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
      g.addColorStop(0.0, `rgba(232, 134, 132, ${alpha})`);
      g.addColorStop(0.38, `rgba(236, 152, 148, ${alpha * 0.62})`);
      g.addColorStop(0.72, `rgba(240, 174, 166, ${alpha * 0.22})`);
      g.addColorStop(1.0, 'rgba(240, 180, 172, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  const drawIrisInsideClip = (
    icx: number,
    icy: number,
    rx: number,
    ry: number,
    sideSign: number
  ) => {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(icx, icy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();

    // Rich smoky obsidian-indigo-violet-slate vertical gradient matching reference portrait
    const baseGrad = ctx.createLinearGradient(icx, icy - ry, icx, icy + ry);
    baseGrad.addColorStop(0.0, '#180e24');
    baseGrad.addColorStop(0.26, '#231633');
    baseGrad.addColorStop(0.54, '#3d2c52');
    baseGrad.addColorStop(0.78, '#69557e');
    baseGrad.addColorStop(0.92, '#8b779e');
    baseGrad.addColorStop(1.0, '#5a466b');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(icx - rx - 2, icy - ry - 2, rx * 2 + 4, ry * 2 + 4);

    // Subtle radiating iris fiber sheen
    for (let i = -6; i <= 6; i++) {
      const ang = Math.PI * 0.5 + i * 0.16;
      ctx.beginPath();
      ctx.moveTo(icx, icy);
      ctx.lineTo(icx + Math.cos(ang) * rx * 0.94, icy + Math.sin(ang) * ry * 0.94);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(182, 166, 206, 0.16)' : 'rgba(28, 16, 42, 0.16)';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    // Luminous lower violet-lavender crescent glow
    const glow = ctx.createRadialGradient(
      icx,
      icy + ry * 0.56,
      ry * 0.04,
      icx,
      icy + ry * 0.46,
      rx * 0.78
    );
    glow.addColorStop(0.0, 'rgba(202, 184, 220, 0.76)');
    glow.addColorStop(0.45, 'rgba(144, 124, 168, 0.44)');
    glow.addColorStop(1.0, 'rgba(65, 50, 86, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(icx, icy + ry * 0.46, rx * 0.8, ry * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft bright inner lower rim arc
    ctx.beginPath();
    ctx.ellipse(icx, icy + ry * 0.1, rx * 0.72, ry * 0.74, 0, Math.PI * 0.18, Math.PI * 0.82);
    ctx.strokeStyle = 'rgba(226, 210, 240, 0.58)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Deep obsidian-violet pupil
    const pupilGrad = ctx.createRadialGradient(
      icx,
      icy - ry * 0.06,
      rx * 0.05,
      icx,
      icy - ry * 0.02,
      rx * 0.48
    );
    pupilGrad.addColorStop(0.0, '#0e0717');
    pupilGrad.addColorStop(0.65, '#190e29');
    pupilGrad.addColorStop(1.0, 'rgba(35, 22, 52, 0)');
    ctx.fillStyle = pupilGrad;
    ctx.beginPath();
    ctx.ellipse(icx, icy - ry * 0.04, rx * 0.48, ry * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft cast shadow band across upper iris
    const topBand = ctx.createLinearGradient(0, icy - ry, 0, icy - ry * 0.05);
    topBand.addColorStop(0.0, 'rgba(14, 7, 22, 0.90)');
    topBand.addColorStop(0.55, 'rgba(24, 14, 38, 0.45)');
    topBand.addColorStop(1.0, 'rgba(24, 14, 38, 0)');
    ctx.fillStyle = topBand;
    ctx.fillRect(icx - rx - 2, icy - ry - 2, rx * 2 + 4, ry + 2);

    // Subtle crisp limbal ring
    ctx.beginPath();
    ctx.ellipse(icx, icy, rx - 2.5, ry - 2.5, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(24, 14, 36, 0.85)';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Crisp white anime catchlights (upper-viewer-left on both eyes for unified key light)
    const hlX = icx - rx * (sideSign > 0 ? 0.42 : 0.34);
    const hlY = icy - ry * 0.24;
    const hlHalo = ctx.createRadialGradient(hlX, hlY, 2, hlX, hlY, rx * 0.32);
    hlHalo.addColorStop(0, 'rgba(255, 248, 255, 0.88)');
    hlHalo.addColorStop(0.55, 'rgba(232, 218, 244, 0.34)');
    hlHalo.addColorStop(1, 'rgba(232, 218, 244, 0)');
    ctx.fillStyle = hlHalo;
    ctx.beginPath();
    ctx.arc(hlX, hlY, rx * 0.32, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(hlX, hlY);
    ctx.rotate(-0.32);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 0.17, ry * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Tiny lower-right secondary glint
    ctx.fillStyle = 'rgba(248, 240, 252, 0.86)';
    ctx.beginPath();
    ctx.arc(icx + rx * 0.34, icy + ry * 0.34, rx * 0.07, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  const drawDynamicEye = (
    side: 'left' | 'right',
    closeAmt: number,
    eyeWide: number,
    angrySlant: number,
    happyArc: number,
    pupilScale: number,
    gazeX: number,
    gazeY: number
  ) => {
    const sign = side === 'left' ? 1 : -1;
    // Viewer-left (+X, char left): outer wing points toward -canvasX (dir = -1)
    // Viewer-right (-X, char right): outer wing points toward +canvasX (dir = +1)
    const dir = side === 'left' ? -1 : 1;

    const cx = toCX(sign * 0.82);
    const cy = toCY(1.88);
    const hw = 0.565 * scaleX; // half-width ~178px (sleek sharp hunter-eye width)
    const fullH = 0.205 * scaleY; // ~65px half-height (~2.4:1 fierce hunter-eye ratio)

    const openFactor = clamp(1 - closeAmt, 0, 1);
    const wideBoost = 1 + eyeWide * 0.28;
    const hOpen = fullH * openFactor * wideBoost;

    // Inner (nose side) and outer (temple side) horizontal coordinates
    const innerX = cx - dir * hw * 0.85;
    const outerX = cx + dir * hw * 0.90;

    // Vertical baseline when eye closes: slightly arched up when happy/smiling, sharp hunter slant otherwise
    const closeCenterY = lerp(cy + fullH * 0.12, cy - fullH * 0.08, happyArc);
    const innerCloseY = lerp(closeCenterY + fullH * 0.26, closeCenterY + fullH * 0.28, happyArc);
    const outerCloseY = lerp(closeCenterY - fullH * 0.18, closeCenterY + fullH * 0.10, happyArc);

    // Positive canthal tilt: inner corner tucked lower, outer corner sharply swept up
    const innerY = lerp(innerCloseY, cy + fullH * 0.28 + angrySlant * fullH * 0.24, openFactor);
    const outerY = lerp(outerCloseY, cy - fullH * 0.28 - angrySlant * fullH * 0.10, openFactor);

    // Upper Bezier control points (sweep gracefully when open, smooth smiling arc when closed!)
    const uArchClosedLift = lerp(-fullH * 0.04, fullH * 0.44, happyArc);
    const u1x = lerp(innerX, outerX, 0.28);
    const u2x = lerp(innerX, outerX, 0.66);
    const u1y = lerp(
      closeCenterY - uArchClosedLift,
      cy - hOpen * 1.02 + angrySlant * fullH * 0.34,
      openFactor
    );
    const u2y = lerp(
      closeCenterY - uArchClosedLift * 0.92,
      cy - hOpen * 0.98 - angrySlant * fullH * 0.04,
      openFactor
    );

    // Lower Bezier control points (lift smoothly upward as eye closes or happy-squints!)
    const lowerSmileLift = happyArc * fullH * 0.44;
    const l1x = lerp(innerX, outerX, 0.32);
    const l2x = lerp(innerX, outerX, 0.68);
    const l1y = lerp(
      closeCenterY - uArchClosedLift * 0.72,
      cy + hOpen * 0.94 - lowerSmileLift * openFactor,
      openFactor
    );
    const l2y = lerp(
      closeCenterY - uArchClosedLift * 0.7,
      cy + hOpen * 0.88 - lowerSmileLift * openFactor,
      openFactor
    );

    // Soft closed upper-to-lower aperture path (shared by clipping + liner strokes!)
    const traceAperture = () => {
      ctx.beginPath();
      ctx.moveTo(innerX, innerY);
      ctx.bezierCurveTo(u1x, u1y, u2x, u2y, outerX, outerY);
      ctx.bezierCurveTo(l2x, l2y, l1x, l1y, innerX, innerY);
      ctx.closePath();
    };

    // 1. Living sclera + clipped layered iris (ONLY visible inside real shrinking/widening aperture!)
    if (openFactor > 0.06) {
      ctx.save();
      traceAperture();
      ctx.clip();

      // Luminous soft off-white sclera with cool lavender-slate upper shadow
      const scleraTop = Math.min(u1y, u2y, outerY) - 6;
      const scleraBot = Math.max(l1y, l2y, innerY) + 6;
      const bg = ctx.createLinearGradient(0, scleraTop, 0, scleraBot);
      bg.addColorStop(0.0, '#c6b8cd');
      bg.addColorStop(0.28, '#e8dfec');
      bg.addColorStop(0.56, '#f9f5fa');
      bg.addColorStop(1.0, '#fdf9fd');
      ctx.fillStyle = bg;
      ctx.fillRect(cx - hw * 1.2, scleraTop - 10, hw * 2.4, scleraBot - scleraTop + 20);

      // Subtle deeper shadow cast right below upper lash
      const topCast = ctx.createLinearGradient(0, scleraTop, 0, scleraTop + (scleraBot - scleraTop) * 0.42);
      topCast.addColorStop(0.0, 'rgba(58, 36, 68, 0.56)');
      topCast.addColorStop(0.5, 'rgba(116, 88, 124, 0.24)');
      topCast.addColorStop(1.0, 'rgba(180, 160, 188, 0)');
      ctx.fillStyle = topCast;
      ctx.fillRect(cx - hw * 1.2, scleraTop - 6, hw * 2.4, (scleraBot - scleraTop) * 0.46 + 6);

      // Soft outer corner cool shadow
      const outerShade = ctx.createRadialGradient(outerX, (outerY + innerY) * 0.5, 4, outerX, (outerY + innerY) * 0.5, hw * 0.48);
      outerShade.addColorStop(0, 'rgba(128, 102, 134, 0.34)');
      outerShade.addColorStop(1, 'rgba(128, 102, 134, 0)');
      ctx.fillStyle = outerShade;
      ctx.fillRect(cx - hw * 1.2, scleraTop - 6, hw * 2.4, scleraBot - scleraTop + 12);

      // Draw smoky obsidian-indigo-violet-lavender iris slightly tucked under upper lash (classic hunter gaze!)
      const irisX = cx - dir * hw * 0.08 + gazeX * scaleX;
      const irisY = cy + fullH * 0.02 + gazeY * scaleY + (1 - openFactor) * fullH * 0.08;
      const irisRX = 0.225 * scaleX * pupilScale;
      const irisRY = 0.22 * scaleY * pupilScale * (1 - eyeWide * 0.06);
      drawIrisInsideClip(irisX, irisY, irisRX, irisRY, sign);

      ctx.restore();
    }

    // 2. Soft double-eyelid crease line gliding smoothly above the living upper lash
    const creaseAlpha = lerp(0.18, 0.62, openFactor);
    ctx.beginPath();
    ctx.moveTo(lerp(innerX, outerX, 0.12), lerp(innerY, u1y, 0.62) - fullH * 0.36);
    ctx.bezierCurveTo(
      u1x, u1y - fullH * 0.34,
      u2x, u2y - fullH * 0.30,
      lerp(innerX, outerX, 0.90), outerY - fullH * 0.28
    );
    ctx.strokeStyle = `rgba(118, 76, 88, ${creaseAlpha})`;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.stroke();

    // 3. Soft warm upper-eyelid shadow band directly above lash
    const lidShadeAlpha = lerp(0.08, 0.22, openFactor);
    ctx.beginPath();
    ctx.moveTo(innerX, innerY - 4);
    ctx.bezierCurveTo(u1x, u1y - 10, u2x, u2y - 10, outerX, outerY - 8);
    ctx.strokeStyle = `rgba(148, 96, 108, ${lidShadeAlpha})`;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.stroke();

    // 4. Bold crisp obsidian-plum upper eyeliner with sleek upturned winged outer flick!
    const wingLen = hw * lerp(0.14, 0.19, openFactor);
    const wingX = outerX + dir * wingLen;
    const wingY = outerY - fullH * lerp(0.02, 0.12, openFactor);
    const lashThickTop = lerp(18, 22, openFactor);

    ctx.fillStyle = '#1b0f21';
    ctx.beginPath();
    // Start slightly beyond inner corner
    ctx.moveTo(innerX - dir * 7, innerY + 2);
    // Upper outer contour of thick eyeliner sweeping gracefully into sharp wing
    ctx.bezierCurveTo(
      u1x - dir * 2, u1y - lashThickTop,
      u2x + dir * 2, u2y - lashThickTop * 1.08,
      wingX, wingY
    );
    // Wing tip curves back under outer corner
    ctx.quadraticCurveTo(
      outerX + dir * wingLen * 0.36, outerY + 10,
      outerX - dir * 6, outerY + lerp(8, 22, openFactor)
    );
    // Inner contour hugs upper edge of living eye opening
    ctx.bezierCurveTo(
      u2x, u2y + 3,
      u1x, u1y + 3,
      innerX + dir * 4, innerY + 3
    );
    ctx.closePath();
    ctx.fill();

    // Crisp soft lower corner stroke + delicate thin fading lower lid line
    if (openFactor > 0.14) {
      const lowerAlpha = clamp((openFactor - 0.14) / 0.55, 0, 1);
      ctx.beginPath();
      ctx.moveTo(outerX - dir * 5, outerY + 6);
      ctx.quadraticCurveTo(
        lerp(outerX, innerX, 0.12), lerp(outerY, l2y, 0.65),
        lerp(innerX, outerX, 0.78), lerp(l2y, innerY, 0.08)
      );
      ctx.strokeStyle = `rgba(42, 22, 42, ${0.84 * lowerAlpha})`;
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      const lowerGrad = ctx.createLinearGradient(innerX, 0, outerX, 0);
      lowerGrad.addColorStop(0.0, 'rgba(128, 86, 98, 0)');
      lowerGrad.addColorStop(0.32, `rgba(104, 66, 82, ${0.44 * lowerAlpha})`);
      lowerGrad.addColorStop(0.76, `rgba(68, 40, 58, ${0.78 * lowerAlpha})`);
      lowerGrad.addColorStop(1.0, `rgba(42, 22, 42, ${0.88 * lowerAlpha})`);
      ctx.beginPath();
      ctx.moveTo(lerp(innerX, outerX, 0.14), lerp(innerY, l1y, 0.52) + 2);
      ctx.bezierCurveTo(l1x, l1y + 1, l2x, l2y + 1, lerp(innerX, outerX, 0.84), lerp(l2y, outerY, 0.25));
      ctx.strokeStyle = lowerGrad;
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  };

  const drawDynamicBrow = (
    side: 'left' | 'right',
    browRaise: number,
    browTilt: number,
    browAsym: number
  ) => {
    const sign = side === 'left' ? 1 : -1;
    const dir = side === 'left' ? -1 : 1;

    const asymShift = side === 'left' ? browAsym * 0.10 : -browAsym * 0.07;
    const raiseShift = browRaise * 0.16 + asymShift;

    const cx = toCX(sign * 0.79);
    const cy = toCY(2.31 + raiseShift);
    const hw = 0.54 * scaleX;

    const innerX = cx - dir * hw * 0.98;
    const outerX = cx + dir * hw * 1.00;
    const midX = lerp(innerX, outerX, 0.50);

    // Low, confident, downward-angled hunter-eye brow dipping toward nose bridge!
    const innerY = cy + (0.06 + browTilt * 0.13) * scaleY;
    const archY = cy - (0.06 - browTilt * 0.02 + Math.max(0, browRaise) * 0.04) * scaleY;
    const outerY = cy + (-0.015 - browTilt * 0.095) * scaleY;

    const grad = ctx.createLinearGradient(innerX, 0, outerX, 0);
    grad.addColorStop(0.0, '#2c182a');
    grad.addColorStop(0.24, '#1b0f1e');
    grad.addColorStop(0.76, '#231325');
    grad.addColorStop(1.0, '#3a2237');

    ctx.fillStyle = grad;
    ctx.beginPath();
    // Thicker bold upper contour sweeping cleanly outward
    ctx.moveTo(innerX, innerY - 13);
    ctx.bezierCurveTo(
      lerp(innerX, midX, 0.54), archY - 19,
      lerp(midX, outerX, 0.44), archY - 16,
      outerX, outerY - 2
    );
    // Crisp tapered lower contour returning slightly heavier at inner corner
    ctx.bezierCurveTo(
      lerp(midX, outerX, 0.44), archY + 12,
      lerp(innerX, midX, 0.54), archY + 16,
      innerX, innerY + 19
    );
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(42, 22, 42, 0.38)';
    ctx.lineWidth = 3.0;
    ctx.stroke();
  };

  const drawNoseDot = (mouthOpen: number) => {
    const cx = toCX(0);
    const cy = toCY(1.07 + mouthOpen * 0.01);
    const r = 0.068 * scaleX;
    ctx.save();

    // Ultra-soft airbrushed warm skin tint beneath the nose tip (ZERO hard lines or dark dots)
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r * 2.6);
    g.addColorStop(0.0, 'rgba(202, 144, 138, 0.26)');
    g.addColorStop(0.45, 'rgba(214, 160, 152, 0.12)');
    g.addColorStop(1.0, 'rgba(226, 178, 170, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 2.0, r * 1.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sleek delicate vertical anime nose-bridge highlight sliver flowing evenly up the sculpted slope
    const hlGrad = ctx.createLinearGradient(0, toCY(2.02), 0, toCY(1.16));
    hlGrad.addColorStop(0.0, 'rgba(255, 246, 240, 0)');
    hlGrad.addColorStop(0.32, 'rgba(255, 248, 244, 0.30)');
    hlGrad.addColorStop(0.78, 'rgba(255, 250, 246, 0.56)');
    hlGrad.addColorStop(1.0, 'rgba(255, 248, 244, 0)');
    ctx.strokeStyle = hlGrad;
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, toCY(2.00));
    ctx.lineTo(cx, toCY(1.18));
    ctx.stroke();

    ctx.restore();
  };

  const drawDynamicMouth = (e: ExpressionParams) => {
    const mo = clamp(e.mouthOpen, 0, 1);
    const smile = clamp(e.mouthSmile, -1, 1);
    const smirk = clamp(e.mouthSmirk, -1, 1);
    const pout = clamp(e.mouthPout, 0, 1);
    const mw = clamp(e.mouthWidth * (1 - pout * 0.34), 0.45, 1.45);

    const cx = toCX(0);
    const cy = toCY(0.62 - e.jawDrop * 0.04);
    const hw = 0.33 * scaleX * mw;

    // Corner lift (viewer-left is +X -> canvas left; viewer-right is -X -> canvas right)
    const baseCornerLift = smile * 0.085 * scaleY;
    const leftLift = baseCornerLift - smirk * 0.03 * scaleY; // viewer-left
    const rightLift = baseCornerLift + smirk * 0.095 * scaleY; // viewer-right

    const leftX = cx - hw;
    const rightX = cx + hw;
    const leftY = cy - leftLift;
    const rightY = cy - rightLift;

    const lineGrad = ctx.createLinearGradient(leftX - 8, 0, rightX + 8, 0);
    lineGrad.addColorStop(0.0, 'rgba(186, 118, 114, 0.0)');
    lineGrad.addColorStop(0.14, 'rgba(176, 108, 104, 0.80)');
    lineGrad.addColorStop(0.5, 'rgba(158, 92, 90, 0.96)');
    lineGrad.addColorStop(0.86, 'rgba(176, 108, 104, 0.80)');
    lineGrad.addColorStop(1.0, 'rgba(186, 118, 114, 0.0)');

    if (mo <= 0.045) {
      // Seamless single continuous curved anime mouth line (smile / smirk / frown)!
      const midDrop = (smile * 0.065 + smirk * 0.025) * scaleY;
      ctx.beginPath();
      ctx.moveTo(leftX, leftY);
      ctx.bezierCurveTo(
        lerp(leftX, rightX, 0.32), cy + midDrop,
        lerp(leftX, rightX, 0.68), cy + midDrop - smirk * 0.02 * scaleY,
        rightX, rightY
      );
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 6.8;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Delicate center lip crease
      ctx.beginPath();
      ctx.moveTo(lerp(leftX, rightX, 0.25), lerp(leftY, cy + midDrop, 0.68));
      ctx.quadraticCurveTo(
        cx, cy + midDrop * 0.96,
        lerp(leftX, rightX, 0.75), lerp(rightY, cy + midDrop, 0.68)
      );
      ctx.strokeStyle = 'rgba(146, 82, 82, 0.48)';
      ctx.lineWidth = 3.0;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Tiny soft warm lower-lip shadow dimple
      const lg = ctx.createRadialGradient(cx, cy + midDrop + 12, 2, cx, cy + midDrop + 12, hw * 0.45);
      lg.addColorStop(0, 'rgba(218, 158, 148, 0.30)');
      lg.addColorStop(1, 'rgba(218, 158, 148, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(cx, cy + midDrop + 12, hw * 0.45, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Continuous morphing open mouth cavity (ZERO blocky disconnected lip slabs!)
    const closedMidDrop = (smile * 0.065 + smirk * 0.025) * scaleY;
    const openBlend = clamp((mo - 0.045) / 0.16, 0, 1);
    const openH = mo * (0.14 + pout * 0.08) * scaleY;
    const uMidY = lerp(
      cy + closedMidDrop - openH * 0.18,
      cy - openH * (0.28 + pout * 0.45 - Math.max(0, -smile) * 0.25) + smile * 0.022 * scaleY,
      openBlend
    );
    const lMidY = lerp(
      cy + closedMidDrop + openH * 0.55,
      cy + openH * (1.28 + Math.max(0, smile) * 0.28),
      openBlend
    );

    // Smoothly blend outer corners when mouth is O-shaped / pouting
    const cornerBlendL = lerp(leftY, (uMidY + lMidY) * 0.5, pout * 0.65);
    const cornerBlendR = lerp(rightY, (uMidY + lMidY) * 0.5, pout * 0.65);

    const traceMouth = () => {
      ctx.beginPath();
      ctx.moveTo(leftX, cornerBlendL);
      // Upper lip curve
      ctx.bezierCurveTo(
        lerp(leftX, rightX, 0.28), uMidY,
        lerp(leftX, rightX, 0.72), uMidY,
        rightX, cornerBlendR
      );
      // Lower jaw curve
      ctx.bezierCurveTo(
        lerp(leftX, rightX, 0.74), lMidY,
        lerp(leftX, rightX, 0.26), lMidY,
        leftX, cornerBlendL
      );
      ctx.closePath();
    };

    ctx.save();
    traceMouth();
    ctx.clip();

    // Rich warm dark berry-burgundy inner mouth gradient
    const cavGrad = ctx.createLinearGradient(0, uMidY - 8, 0, lMidY + 8);
    cavGrad.addColorStop(0.0, '#36121b');
    cavGrad.addColorStop(0.42, '#5a1f2c');
    cavGrad.addColorStop(1.0, '#7c303e');
    ctx.fillStyle = cavGrad;
    ctx.fillRect(leftX - 10, uMidY - 24, rightX - leftX + 20, lMidY - uMidY + 48);

    // Smooth arched pink tongue rising cleanly from bottom inside clip
    if (e.tongueShow > 0.08 && mo > 0.14) {
      const tRise = clamp(e.tongueShow * mo, 0, 1);
      const tx = cx;
      const ty = lerp(lMidY + openH * 0.35, lMidY - openH * 0.36, tRise);
      const trx = hw * 0.72;
      const try_ = Math.max(8, openH * 0.68);
      const tGrad = ctx.createLinearGradient(0, ty - try_, 0, ty + try_);
      tGrad.addColorStop(0.0, '#e39099');
      tGrad.addColorStop(0.55, '#d1727e');
      tGrad.addColorStop(1.0, '#ad505d');
      ctx.fillStyle = tGrad;
      ctx.beginPath();
      ctx.ellipse(tx, ty + try_ * 0.22, trx, try_, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Smooth crisp curved upper teeth band peeking below upper lip
    if (e.teethShow > 0.08 && mo > 0.07) {
      const tDrop = clamp(e.teethShow * Math.min(1, mo * 1.9), 0, 1) * openH * 0.56;
      ctx.fillStyle = '#faf6f3';
      ctx.beginPath();
      ctx.moveTo(leftX - 6, uMidY - 8);
      ctx.lineTo(rightX + 6, uMidY - 8);
      ctx.lineTo(rightX + 6, uMidY + tDrop * 0.78);
      ctx.bezierCurveTo(
        lerp(leftX, rightX, 0.72), uMidY + tDrop * 1.12,
        lerp(leftX, rightX, 0.28), uMidY + tDrop * 1.12,
        leftX - 6, uMidY + tDrop * 0.78
      );
      ctx.closePath();
      ctx.fill();
      // Faint tooth shadow bottom edge
      ctx.strokeStyle = 'rgba(182, 148, 146, 0.45)';
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }

    ctx.restore();

    // Crisp continuous upper lip stroke + softer lower rim outline
    ctx.beginPath();
    ctx.moveTo(leftX, cornerBlendL);
    ctx.bezierCurveTo(
      lerp(leftX, rightX, 0.28), uMidY,
      lerp(leftX, rightX, 0.72), uMidY,
      rightX, cornerBlendR
    );
    ctx.strokeStyle = 'rgba(116, 56, 62, 0.92)';
    ctx.lineWidth = 6.0;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(rightX, cornerBlendR);
    ctx.bezierCurveTo(
      lerp(leftX, rightX, 0.74), lMidY,
      lerp(leftX, rightX, 0.26), lMidY,
      leftX, cornerBlendL
    );
    ctx.strokeStyle = 'rgba(148, 86, 86, 0.72)';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Subtle soft lower-lip shadow below open chin
    const lg = ctx.createRadialGradient(cx, lMidY + 12, 2, cx, lMidY + 12, hw * 0.42);
    lg.addColorStop(0, 'rgba(218, 158, 148, 0.28)');
    lg.addColorStop(1, 'rgba(218, 158, 148, 0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.ellipse(cx, lMidY + 12, hw * 0.42, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  };

  const update = (
    params: ExpressionParams,
    blinkLeft: number,
    blinkRight: number,
    gazeX: number,
    gazeY: number,
    happySquint: boolean
  ) => {
    // Quantize slightly to skip redundant canvas repaints on identical frames
    const key = [
      Math.round(params.mouthOpen * 180),
      Math.round(params.mouthWidth * 120),
      Math.round(params.mouthSmile * 120),
      Math.round(params.mouthSmirk * 120),
      Math.round(params.mouthPout * 120),
      Math.round(params.teethShow * 80),
      Math.round(params.tongueShow * 80),
      Math.round(params.browRaise * 120),
      Math.round(params.browTilt * 120),
      Math.round(params.browAsym * 120),
      Math.round(blinkLeft * 180),
      Math.round(blinkRight * 180),
      Math.round(params.eyeWide * 120),
      Math.round(params.pupilScale * 100),
      Math.round(params.blush * 80),
      Math.round(params.jawDrop * 120),
      Math.round(gazeX * 250),
      Math.round(gazeY * 250),
      happySquint ? 1 : 0,
    ].join(',');
    if (key === lastKey) return;
    lastKey = key;

    ctx.clearRect(0, 0, W, H);

    const angrySlant = clamp((params.browTilt - 0.25) / 0.7, 0, 1);
    const happyArcL = happySquint ? clamp(blinkLeft * 1.4, 0, 1) : 0;
    const happyArcR = happySquint ? clamp(blinkRight * 1.4, 0, 1) : 0;

    drawBlush(params.blush);
    drawDynamicEye('left', blinkLeft, params.eyeWide, angrySlant, happyArcL, params.pupilScale, gazeX, gazeY);
    drawDynamicEye('right', blinkRight, params.eyeWide, angrySlant, happyArcR, params.pupilScale, gazeX, gazeY);
    drawDynamicBrow('left', params.browRaise, params.browTilt, params.browAsym);
    drawDynamicBrow('right', params.browRaise, params.browTilt, params.browAsym);
    drawNoseDot(params.mouthOpen);
    drawDynamicMouth(params);

    texture.needsUpdate = true;
  };

  return {
    canvas,
    texture,
    update,
    dispose: () => {
      texture.dispose();
    },
  };
}
