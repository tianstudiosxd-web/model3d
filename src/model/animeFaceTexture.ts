import * as THREE from 'three';

export interface FaceUVRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AnimeFaceAtlas {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  size: number;
  regions: {
    faceSkin: FaceUVRect;
    scleraLeft: FaceUVRect;
    scleraRight: FaceUVRect;
    irisLeft: FaceUVRect;
    irisRight: FaceUVRect;
    lashFrameLeft: FaceUVRect;
    lashFrameRight: FaceUVRect;
    closedLashLeft: FaceUVRect;
    closedLashRight: FaceUVRect;
    browLeft: FaceUVRect;
    browRight: FaceUVRect;
    blush: FaceUVRect;
    noseDot: FaceUVRect;
    smileClosed: FaceUVRect;
    smirkClosed: FaceUVRect;
    frownClosed: FaceUVRect;
  };
}

export function faceRectToUV(
  rect: FaceUVRect,
  size: number,
  inset = 0.5
): { u0: number; v0: number; u1: number; v1: number } {
  return {
    u0: (rect.x + inset) / size,
    u1: (rect.x + rect.w - inset) / size,
    v1: 1 - (rect.y + inset) / size,
    v0: 1 - (rect.y + rect.h - inset) / size,
  };
}

/**
 * Draws a sleek, high-resolution 1024x1024 smooth anime face atlas modeled
 * precisely after the target reference portrait:
 * - Warm creamy-peach fair skin with subtle soft bang & cheek shading
 * - Wide almond eyes with crisp winged obsidian-plum eyeliner, delicate
 *   double-eyelid crease, soft lilac-grey upper sclera shadow, and thin outer lower lid
 * - Deep smoky obsidian-indigo-slate-lavender irises with luminous lower crescent
 *   and crisp anime catchlights
 * - Sleek curved tapered dark plum-charcoal eyebrows
 * - Soft feathered radial rosy-peach cheek blush
 * - Delicate tiny anime nose dot shadow
 * - Gentle curved closed smile, smirk, and frown strokes
 */
export function createAnimeFaceAtlas(): AnimeFaceAtlas {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;

  const regions: AnimeFaceAtlas['regions'] = {
    faceSkin: { x: 16, y: 16, w: 256, h: 256 },
    blush: { x: 296, y: 16, w: 256, h: 128 },
    noseDot: { x: 576, y: 16, w: 128, h: 128 },

    scleraLeft: { x: 16, y: 296, w: 320, h: 192 },
    scleraRight: { x: 360, y: 296, w: 320, h: 192 },

    lashFrameLeft: { x: 16, y: 512, w: 320, h: 192 },
    lashFrameRight: { x: 360, y: 512, w: 320, h: 192 },

    irisLeft: { x: 704, y: 296, w: 224, h: 224 },
    irisRight: { x: 704, y: 544, w: 224, h: 224 },

    browLeft: { x: 16, y: 728, w: 320, h: 96 },
    browRight: { x: 360, y: 728, w: 320, h: 96 },

    closedLashLeft: { x: 16, y: 848, w: 320, h: 128 },
    closedLashRight: { x: 360, y: 848, w: 320, h: 128 },

    smileClosed: { x: 704, y: 792, w: 288, h: 96 },
    smirkClosed: { x: 704, y: 904, w: 288, h: 96 },
    frownClosed: { x: 720, y: 16, w: 288, h: 96 },
  };

  // --- 1. Face front skin base (natural warm skin tone matching maleTexture SKIN.base) ---
  {
    const r = regions.faceSkin;
    // Extrude slight bleed padding so filtering never pulls transparent pixels
    ctx.fillStyle = '#e8be9e';
    ctx.fillRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12);

    // Subtle top forehead hair-shadow gradient (warm terracotta-peach)
    const topGrad = ctx.createLinearGradient(0, r.y, 0, r.y + r.h * 0.34);
    topGrad.addColorStop(0, 'rgba(166, 110, 76, 0.36)');
    topGrad.addColorStop(0.55, 'rgba(195, 140, 103, 0.14)');
    topGrad.addColorStop(1, 'rgba(232, 190, 158, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(r.x, r.y, r.w, r.h * 0.36);

    // Soft central warmth (nose bridge / lower forehead / chin center)
    const glow = ctx.createRadialGradient(
      r.x + r.w * 0.5,
      r.y + r.h * 0.58,
      r.w * 0.04,
      r.x + r.w * 0.5,
      r.y + r.h * 0.58,
      r.w * 0.44
    );
    glow.addColorStop(0, 'rgba(248, 222, 198, 0.34)');
    glow.addColorStop(1, 'rgba(232, 190, 158, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    // Crisp warm lower jawline tone
    const jawGrad = ctx.createLinearGradient(0, r.y + r.h * 0.84, 0, r.y + r.h);
    jawGrad.addColorStop(0, 'rgba(195, 140, 103, 0)');
    jawGrad.addColorStop(1, 'rgba(166, 110, 76, 0.28)');
    ctx.fillStyle = jawGrad;
    ctx.fillRect(r.x, r.y + r.h * 0.82, r.w, r.h * 0.18 + 6);
  }

  // Helper to transform local eye coordinates in canonical "character LEFT eye (viewer-right)" space
  // u in [0..1] goes inner (nose side) -> outer (temple side)
  // v in [0..1] goes top -> bottom
  // For 'right' (character right, viewer-left), mirror horizontally!
  const withEyeCtx = (
    r: FaceUVRect,
    side: 'left' | 'right',
    drawFn: (W: number, H: number) => void
  ) => {
    ctx.save();
    // Clip cleanly inside rect
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.translate(r.x, r.y);
    // Facing -Z, u=0 is viewer-left (+X) and u=1 is viewer-right (-X), so mirror character-left eye horizontally
    // so both outer wings point outward toward the temples.
    if (side === 'left') {
      ctx.translate(r.w, 0);
      ctx.scale(-1, 1);
    }
    drawFn(r.w, r.h);
    ctx.restore();
  };

  // Canonical almond eye opening path (x=0 is INNER/nose corner, x=W is OUTER/temple corner)
  const traceEyeOpening = (W: number, H: number) => {
    ctx.beginPath();
    // Inner corner (slightly lower, soft tucked point)
    ctx.moveTo(W * 0.11, H * 0.63);
    // Upper lash arch: rises briskly over inner iris, flattens confidently, sweeps out/slightly up
    ctx.bezierCurveTo(
      W * 0.22, H * 0.34,
      W * 0.50, H * 0.28,
      W * 0.87, H * 0.38
    );
    // Sharp crisp outer corner dropping down softly to lower edge
    ctx.bezierCurveTo(
      W * 0.84, H * 0.56,
      W * 0.78, H * 0.67,
      W * 0.68, H * 0.71
    );
    // Soft smooth lower curve back to inner corner
    ctx.bezierCurveTo(
      W * 0.48, H * 0.75,
      W * 0.24, H * 0.73,
      W * 0.11, H * 0.63
    );
    ctx.closePath();
  };

  // --- 2. Sclera (bright off-white with cool lavender-slate upper shadow band) ---
  const drawSclera = (r: FaceUVRect, side: 'left' | 'right') => {
    withEyeCtx(r, side, (W, H) => {
      traceEyeOpening(W, H);
      ctx.save();
      ctx.clip();

      // Luminous soft off-white sclera matching reference
      const bg = ctx.createLinearGradient(0, H * 0.28, 0, H * 0.75);
      bg.addColorStop(0.0, '#cdc0d1');
      bg.addColorStop(0.28, '#e9e0ec');
      bg.addColorStop(0.55, '#f8f4f9');
      bg.addColorStop(1.0, '#fcf8fc');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Deeper cast shadow right under upper eyeliner
      const topShadow = ctx.createLinearGradient(0, H * 0.27, 0, H * 0.52);
      topShadow.addColorStop(0.0, 'rgba(66, 42, 74, 0.52)');
      topShadow.addColorStop(0.45, 'rgba(116, 88, 122, 0.24)');
      topShadow.addColorStop(1.0, 'rgba(180, 160, 188, 0)');
      ctx.fillStyle = topShadow;
      ctx.fillRect(0, H * 0.25, W, H * 0.30);

      // Soft outer-corner coolness
      const outerShade = ctx.createRadialGradient(
        W * 0.85, H * 0.48, W * 0.02,
        W * 0.85, H * 0.48, W * 0.24
      );
      outerShade.addColorStop(0, 'rgba(128, 102, 134, 0.36)');
      outerShade.addColorStop(1, 'rgba(128, 102, 134, 0)');
      ctx.fillStyle = outerShade;
      ctx.fillRect(0, 0, W, H);

      // Soft inner-corner shadow
      const innerShade = ctx.createRadialGradient(
        W * 0.12, H * 0.60, W * 0.01,
        W * 0.12, H * 0.60, W * 0.14
      );
      innerShade.addColorStop(0, 'rgba(162, 130, 146, 0.32)');
      innerShade.addColorStop(1, 'rgba(162, 130, 146, 0)');
      ctx.fillStyle = innerShade;
      ctx.fillRect(0, 0, W, H);

      ctx.restore();
    });
  };
  drawSclera(regions.scleraLeft, 'left');
  drawSclera(regions.scleraRight, 'right');

  // --- 3. Iris (smoky obsidian-indigo-violet-slate layered anime iris matching reference!) ---
  const drawIris = (r: FaceUVRect, side: 'left' | 'right') => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.translate(r.x, r.y);

    const W = r.w;
    const H = r.h;
    const cx = W * 0.5;
    const cy = H * 0.52;
    const rx = W * 0.41;
    const ry = H * 0.42;

    // Slight soft feather outer edge so iris blends organically
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.save();
    ctx.clip();

    // Base rich vertical indigo-slate gradient
    const baseGrad = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
    baseGrad.addColorStop(0.0, '#180e24');
    baseGrad.addColorStop(0.26, '#231633');
    baseGrad.addColorStop(0.52, '#3d2c52');
    baseGrad.addColorStop(0.76, '#69557e');
    baseGrad.addColorStop(0.92, '#8b779e');
    baseGrad.addColorStop(1.0, '#5a466b');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle radial anime iris fiber sheen inside lower half
    for (let i = -7; i <= 7; i++) {
      const ang = Math.PI * 0.5 + i * 0.14;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * rx * 0.92, cy + Math.sin(ang) * ry * 0.92);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(182, 166, 206, 0.16)' : 'rgba(28, 16, 42, 0.16)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // Luminous lower violet-lavender crescent glow (signature feature in reference!)
    const glow = ctx.createRadialGradient(
      cx, cy + ry * 0.58, ry * 0.04,
      cx, cy + ry * 0.48, rx * 0.78
    );
    glow.addColorStop(0.0, 'rgba(196, 178, 214, 0.72)');
    glow.addColorStop(0.45, 'rgba(142, 122, 166, 0.44)');
    glow.addColorStop(1.0, 'rgba(65, 50, 86, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.48, rx * 0.8, ry * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft bright inner lower rim arc
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.1, rx * 0.72, ry * 0.74, 0, Math.PI * 0.18, Math.PI * 0.82);
    ctx.strokeStyle = 'rgba(222, 206, 236, 0.55)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Deep obsidian-violet pupil (slightly above center)
    const pupilGrad = ctx.createRadialGradient(
      cx, cy - ry * 0.06, rx * 0.05,
      cx, cy - ry * 0.02, rx * 0.48
    );
    pupilGrad.addColorStop(0.0, '#0e0717');
    pupilGrad.addColorStop(0.65, '#190e29');
    pupilGrad.addColorStop(1.0, 'rgba(35, 22, 52, 0)');
    ctx.fillStyle = pupilGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy - ry * 0.04, rx * 0.48, ry * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();

    // Upper dark cast shadow band across top of iris
    const topBand = ctx.createLinearGradient(0, cy - ry, 0, cy - ry * 0.05);
    topBand.addColorStop(0.0, 'rgba(14, 7, 22, 0.92)');
    topBand.addColorStop(0.5, 'rgba(24, 14, 38, 0.48)');
    topBand.addColorStop(1.0, 'rgba(24, 14, 38, 0)');
    ctx.fillStyle = topBand;
    ctx.fillRect(0, 0, W, cy);

    // Subtle crisp dark outer iris limbal ring
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx - 3, ry - 3, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(24, 14, 36, 0.85)';
    ctx.lineWidth = 7;
    ctx.stroke();

    // Crisp white anime catchlights (upper-viewer-left on BOTH eyes to match studio light!)
    // Remember: in -Z front view, viewer-left is x=0..0.5 on both eyes (mirrored UV only flips eye shape, NOT iris!)
    const hlX = side === 'left' ? cx - rx * 0.44 : cx - rx * 0.36;
    const hlY = cy - ry * 0.24;
    // Soft halo
    const hlHalo = ctx.createRadialGradient(hlX, hlY, 2, hlX, hlY, 24);
    hlHalo.addColorStop(0, 'rgba(255, 248, 255, 0.85)');
    hlHalo.addColorStop(0.55, 'rgba(232, 218, 244, 0.32)');
    hlHalo.addColorStop(1, 'rgba(232, 218, 244, 0)');
    ctx.fillStyle = hlHalo;
    ctx.beginPath();
    ctx.arc(hlX, hlY, 24, 0, Math.PI * 2);
    ctx.fill();

    // Primary crisp tilted oval sparkle
    ctx.save();
    ctx.translate(hlX, hlY);
    ctx.rotate(-0.32);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Tiny subtle lower-right secondary glint
    ctx.fillStyle = 'rgba(248, 240, 252, 0.82)';
    ctx.beginPath();
    ctx.arc(cx + rx * 0.34, cy + ry * 0.34, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();
  };
  drawIris(regions.irisLeft, 'left');
  drawIris(regions.irisRight, 'right');

  // --- 4. Crisp Winged Upper Eyeliner + Double-Eyelid Crease + Delicate Lower Lid ---
  const drawLashFrame = (r: FaceUVRect, side: 'left' | 'right') => {
    withEyeCtx(r, side, (W, H) => {
      // Soft dark plum-lilac lid shadow right above upper lash edge
      const creaseGlow = ctx.createLinearGradient(0, H * 0.14, 0, H * 0.36);
      creaseGlow.addColorStop(0, 'rgba(176, 128, 134, 0)');
      creaseGlow.addColorStop(1, 'rgba(148, 98, 108, 0.24)');
      ctx.fillStyle = creaseGlow;
      ctx.beginPath();
      ctx.moveTo(W * 0.14, H * 0.44);
      ctx.bezierCurveTo(W * 0.28, H * 0.20, W * 0.56, H * 0.16, W * 0.88, H * 0.28);
      ctx.lineTo(W * 0.88, H * 0.40);
      ctx.lineTo(W * 0.14, H * 0.52);
      ctx.closePath();
      ctx.fill();

      // Subtle double-eyelid crease line (graceful thin warm-mauve stroke above upper lash)
      ctx.beginPath();
      ctx.moveTo(W * 0.18, H * 0.32);
      ctx.bezierCurveTo(W * 0.35, H * 0.16, W * 0.62, H * 0.15, W * 0.82, H * 0.22);
      ctx.strokeStyle = 'rgba(116, 72, 86, 0.62)';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Inner tiny tear-duct shadow tip
      ctx.beginPath();
      ctx.moveTo(W * 0.085, H * 0.635);
      ctx.quadraticCurveTo(W * 0.13, H * 0.59, W * 0.18, H * 0.48);
      ctx.strokeStyle = 'rgba(54, 30, 52, 0.85)';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Bold sleek upper eyeliner polygon with sharp slightly upturned anime wing!
      ctx.fillStyle = '#1b0f21';
      ctx.beginPath();
      // Start inner corner
      ctx.moveTo(W * 0.095, H * 0.625);
      // Outer (top) contour of thick upper lash — rises steeply, sweeps cleanly outward into sharp wing
      ctx.bezierCurveTo(
        W * 0.19, H * 0.29,
        W * 0.48, H * 0.19,
        W * 0.96, H * 0.27
      );
      // Sharp wing tip tapers back toward outer eye corner
      ctx.quadraticCurveTo(W * 0.90, H * 0.39, W * 0.85, H * 0.45);
      // Subtle small downward outer lash wedge (matches anime boy crisp outer corner)
      ctx.lineTo(W * 0.80, H * 0.56);
      ctx.quadraticCurveTo(W * 0.81, H * 0.45, W * 0.80, H * 0.40);
      // Inner (bottom) contour hugging top of sclera
      ctx.bezierCurveTo(
        W * 0.52, H * 0.30,
        W * 0.24, H * 0.35,
        W * 0.12, H * 0.63
      );
      ctx.closePath();
      ctx.fill();

      // Soft dark-plum upper-eyelash edge highlight/anti-alias warmth
      ctx.beginPath();
      ctx.moveTo(W * 0.15, H * 0.46);
      ctx.bezierCurveTo(W * 0.28, H * 0.26, W * 0.54, H * 0.22, W * 0.92, H * 0.27);
      ctx.strokeStyle = 'rgba(66, 40, 62, 0.55)';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Tiny crisp lower outer corner accent stroke (connects outer corner smoothly)
      ctx.beginPath();
      ctx.moveTo(W * 0.84, H * 0.42);
      ctx.quadraticCurveTo(W * 0.81, H * 0.63, W * 0.68, H * 0.71);
      ctx.strokeStyle = 'rgba(42, 22, 42, 0.88)';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Delicate thin soft lower eyelid line (fades gracefully toward inner corner)
      const lowerGrad = ctx.createLinearGradient(W * 0.22, 0, W * 0.76, 0);
      lowerGrad.addColorStop(0.0, 'rgba(128, 86, 98, 0.0)');
      lowerGrad.addColorStop(0.32, 'rgba(104, 66, 82, 0.42)');
      lowerGrad.addColorStop(0.76, 'rgba(68, 40, 58, 0.78)');
      lowerGrad.addColorStop(1.0, 'rgba(42, 22, 42, 0.90)');
      ctx.beginPath();
      ctx.moveTo(W * 0.22, H * 0.70);
      ctx.bezierCurveTo(W * 0.42, H * 0.745, W * 0.58, H * 0.74, W * 0.74, H * 0.695);
      ctx.strokeStyle = lowerGrad;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Subtle under-eye soft rosy shade directly below lower lid
      const underShade = ctx.createLinearGradient(0, H * 0.72, 0, H * 0.86);
      underShade.addColorStop(0, 'rgba(208, 146, 142, 0.24)');
      underShade.addColorStop(1, 'rgba(208, 146, 142, 0)');
      ctx.fillStyle = underShade;
      ctx.fillRect(W * 0.2, H * 0.72, W * 0.55, H * 0.14);

      // Tiny bright crisp inner sclera lash-shadow strip across top of iris
      ctx.beginPath();
      ctx.moveTo(W * 0.14, H * 0.55);
      ctx.bezierCurveTo(W * 0.26, H * 0.34, W * 0.52, H * 0.30, W * 0.82, H * 0.40);
      ctx.strokeStyle = 'rgba(28, 16, 36, 0.35)';
      ctx.lineWidth = 9;
      ctx.stroke();
    });
  };
  drawLashFrame(regions.lashFrameLeft, 'left');
  drawLashFrame(regions.lashFrameRight, 'right');

  // --- 5. Closed happy / blink curved lash arc ---
  const drawClosedLash = (r: FaceUVRect, side: 'left' | 'right') => {
    withEyeCtx(r, side, (W, H) => {
      ctx.fillStyle = '#1e1123';
      ctx.beginPath();
      ctx.moveTo(W * 0.10, H * 0.58);
      ctx.bezierCurveTo(W * 0.28, H * 0.32, W * 0.62, H * 0.28, W * 0.94, H * 0.50);
      ctx.quadraticCurveTo(W * 0.86, H * 0.59, W * 0.80, H * 0.58);
      ctx.bezierCurveTo(W * 0.58, H * 0.42, W * 0.30, H * 0.44, W * 0.12, H * 0.60);
      ctx.closePath();
      ctx.fill();
    });
  };
  drawClosedLash(regions.closedLashLeft, 'left');
  drawClosedLash(regions.closedLashRight, 'right');

  // --- 6. Sleek Curved Tapered Dark Plum-Charcoal Eyebrows ---
  const drawBrow = (r: FaceUVRect, side: 'left' | 'right') => {
    withEyeCtx(r, side, (W, H) => {
      // Soft dark plum-charcoal core matching reference (#2a1829)
      const grad = ctx.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0.0, '#3a2236');
      grad.addColorStop(0.22, '#241425');
      grad.addColorStop(0.75, '#2b182a');
      grad.addColorStop(1.0, '#442b40');
      ctx.fillStyle = grad;

      // Confident gently-arched anime boy brow (thicker inner-mid, crisp tapered outer tip)
      ctx.beginPath();
      ctx.moveTo(W * 0.06, H * 0.62);
      // Top edge
      ctx.bezierCurveTo(
        W * 0.28, H * 0.26,
        W * 0.58, H * 0.22,
        W * 0.94, H * 0.48
      );
      // Bottom edge returning to inner corner
      ctx.bezierCurveTo(
        W * 0.60, H * 0.44,
        W * 0.30, H * 0.50,
        W * 0.08, H * 0.78
      );
      ctx.closePath();
      ctx.fill();

      // Subtle softer hair-edge feather
      ctx.strokeStyle = 'rgba(54, 30, 50, 0.35)';
      ctx.lineWidth = 3;
      ctx.stroke();
    });
  };
  drawBrow(regions.browLeft, 'left');
  drawBrow(regions.browRight, 'right');

  // --- 7. Soft Feathered Radial Rosy-Peach Cheek Blush ---
  {
    const r = regions.blush;
    ctx.save();
    ctx.translate(r.x + r.w * 0.5, r.y + r.h * 0.5);
    ctx.scale(1.0, 0.52);
    const rad = r.w * 0.46;
    const g = ctx.createRadialGradient(0, 0, rad * 0.06, 0, 0, rad);
    g.addColorStop(0.0, 'rgba(232, 134, 132, 0.68)');
    g.addColorStop(0.36, 'rgba(236, 152, 148, 0.42)');
    g.addColorStop(0.68, 'rgba(240, 174, 166, 0.16)');
    g.addColorStop(1.0, 'rgba(240, 180, 172, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // --- 8. Delicate Tiny Anime Nose Dot Shadow ---
  {
    const r = regions.noseDot;
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.52;
    ctx.save();
    // Soft tiny triangular/teardrop warm nose shadow matching reference (#c9978c)
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r.w * 0.24);
    g.addColorStop(0.0, 'rgba(182, 122, 114, 0.85)');
    g.addColorStop(0.55, 'rgba(196, 138, 128, 0.46)');
    g.addColorStop(1.0, 'rgba(210, 156, 144, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, r.w * 0.15, r.h * 0.21, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle crisp tiny center dot for exact anime read
    ctx.fillStyle = 'rgba(168, 108, 102, 0.72)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, 6, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tiny subtle bright nose-bridge highlight just above dot
    ctx.fillStyle = 'rgba(255, 242, 236, 0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 16, 7, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // --- 9. Delicate Curved Warm-Rose Closed Smile / Smirk / Frown ---
  const drawClosedMouth = (
    r: FaceUVRect,
    kind: 'smile' | 'smirk' | 'frown'
  ) => {
    ctx.save();
    ctx.translate(r.x, r.y);
    const W = r.w;
    const H = r.h;

    const lineGrad = ctx.createLinearGradient(W * 0.12, 0, W * 0.88, 0);
    lineGrad.addColorStop(0.0, 'rgba(192, 126, 120, 0.0)');
    lineGrad.addColorStop(0.16, 'rgba(176, 108, 104, 0.72)');
    lineGrad.addColorStop(0.5, 'rgba(164, 98, 96, 0.94)');
    lineGrad.addColorStop(0.84, 'rgba(176, 108, 104, 0.72)');
    lineGrad.addColorStop(1.0, 'rgba(192, 126, 120, 0.0)');

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (kind === 'smile') {
      // Gentle sweet serene smile matching exact curve in reference photo!
      ctx.beginPath();
      ctx.moveTo(W * 0.16, H * 0.40);
      ctx.bezierCurveTo(
        W * 0.34, H * 0.62,
        W * 0.66, H * 0.62,
        W * 0.84, H * 0.40
      );
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 7.2;
      ctx.stroke();

      // Subtle darker center crease
      ctx.beginPath();
      ctx.moveTo(W * 0.30, H * 0.52);
      ctx.quadraticCurveTo(W * 0.5, H * 0.61, W * 0.70, H * 0.52);
      ctx.strokeStyle = 'rgba(148, 86, 86, 0.52)';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Tiny soft warm shadow dimple right beneath lower lip
      const lg = ctx.createRadialGradient(W * 0.5, H * 0.72, 2, W * 0.5, H * 0.72, W * 0.16);
      lg.addColorStop(0, 'rgba(218, 158, 148, 0.30)');
      lg.addColorStop(1, 'rgba(218, 158, 148, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(W * 0.5, H * 0.72, W * 0.16, H * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'smirk') {
      // Note: facing -Z, viewer-right is u=1 (x=W) and viewer-left is u=0 (x=0)
      ctx.beginPath();
      ctx.moveTo(W * 0.20, H * 0.56);
      ctx.bezierCurveTo(
        W * 0.44, H * 0.62,
        W * 0.66, H * 0.56,
        W * 0.84, H * 0.30
      );
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 7.5;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(W * 0.20, H * 0.62);
      ctx.bezierCurveTo(
        W * 0.38, H * 0.40,
        W * 0.62, H * 0.40,
        W * 0.80, H * 0.62
      );
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 7.5;
      ctx.stroke();
    }

    ctx.restore();
  };
  drawClosedMouth(regions.smileClosed, 'smile');
  drawClosedMouth(regions.smirkClosed, 'smirk');
  drawClosedMouth(regions.frownClosed, 'frown');

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  return { canvas, texture, size, regions };
}

export const SMOOTH_SKIN_BOUNDS = {
  xMin: -2.05,
  xMax: 2.05,
  yMin: -0.28,
  yMax: 4.32,
};

/**
 * Generates a completely clean, seamless 1024x1024 warm natural skin-tone texture
 * (#e8be9e) matching maleTexture SKIN.base with zero painted contour lines, streaks,
 * or hard shading marks on the face.
 */
export function createSmoothAnimeSkinTexture(): THREE.CanvasTexture {
  const S = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;

  // Pure seamless warm natural skin base matching maleTexture SKIN.base (#e8be9e)
  ctx.fillStyle = '#e8be9e';
  ctx.fillRect(0, 0, S, S);

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;

  return texture;
}
