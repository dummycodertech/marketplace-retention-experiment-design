import { Camera, Mesh, Program, Renderer, Sphere, Transform } from 'ogl';
import { PALETTE, hexToOklabVec3 } from '../palette.js';
import {
  FUNNEL_FATES,
  buildPrecomputedFunnelEnsemble,
  computeBandRadii,
  computePlateGeometry,
  bandLocalToPlate,
} from '../funnel/funnelModel.js';

const GLSL_OKLAB_OUT = `
vec3 oklab2srgb(vec3 c) {
  float l_ = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m_ = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s_ = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  vec3 lms = vec3(l_ * l_ * l_, m_ * m_ * m_, s_ * s_ * s_);
  vec3 lin = clamp(vec3(
    +4.0767416621 * lms.x - 3.3077115913 * lms.y + 0.2309699292 * lms.z,
    -1.2684380046 * lms.x + 2.6097574011 * lms.y - 0.3413193965 * lms.z,
    -0.0041960863 * lms.x - 0.7034186147 * lms.y + 1.7076147010 * lms.z
  ), 0.0, 1.0);
  return pow(lin, vec3(1.0 / 2.2));
}
`;

// Pixel-exact orthographic DOM-aligned 3D sphere beads for the Funnel Plate
const FUNNEL_BEAD_VERT = /* glsl */ `
attribute vec3 position;
attribute vec3 normal;
attribute vec4 aPos12;   // s1x, s1y, s2x, s2y (plate px)
attribute vec4 aPos34;   // s3x, s3y, s4x, s4y (plate px)
attribute vec4 aPos5T;   // s5x, s5y, trayX, trayY (plate px)
attribute vec4 aRadii;   // r0, r1, r2, r3 (px)
attribute vec4 aMeta;    // role (0..4), r4, stagger, sizeJitter
attribute vec4 aExitSeed;// ghost1X, ghost1Y, hueMix, mergedGhostMode

uniform vec4 uFunnelDomRect; // leftPx, topPx, widthPx, heightPx
uniform vec2 uViewport;      // innerWidth, innerHeight
uniform vec4 uRadiiScale;    // optional responsive multiplier
uniform float uFunnelProg;   // [0..1]
uniform float uTime;

varying vec3 vNormal;
varying vec3 vViewDir;
varying float vRole;
varying float vHueMix;
varying float vAlpha;
varying float vHatch;
varying float vRecede;
varying float vGhostTone; // 0 = normal, 1 = ochre ghost, 2 = prussian ghost

float beadEase(float tSeg, float stagger) {
  float s = stagger * 0.12;
  float raw = clamp((tSeg - (0.12 + s)) / 0.64, 0.0, 1.0);
  return raw * raw * (3.0 - 2.0 * raw);
}

void main() {
  float role = aMeta.x;
  float r4 = aMeta.y;
  float stagger = aMeta.z;
  float jitter = aMeta.w;
  float prog = clamp(uFunnelProg, 0.0, 1.0);

  vec2 pxPos = aPos12.xy;
  float rPx = aRadii.x;
  float alpha = 1.0;
  float hatch = 0.0;
  float recede = 0.0;
  float ghostTone = 0.0;

  // Stage 1 -> 2 (0.00 .. 0.25): undelivered slide sideways + become Band 1 ochre ghost beads
  if (prog <= 0.25) {
    float t = beadEase(prog / 0.25, stagger);
    if (role > 3.5) {
      pxPos = mix(aPos12.xy, aExitSeed.xy, t);
      rPx = mix(aRadii.x, aRadii.x * 0.82, t);
      alpha = mix(1.0, 0.28, t);
      ghostTone = t;
    } else {
      pxPos = mix(aPos12.xy, aPos12.zw, t);
      rPx = mix(aRadii.x, aRadii.y, t);
    }
  }
  // Stage 2 -> 3 (0.25 .. 0.50): duplicate pairs coalesce into partners, leave Band 2 Prussian ghost echoes
  else if (prog <= 0.50) {
    float t = beadEase((prog - 0.25) / 0.25, stagger);
    if (role > 3.5) {
      pxPos = aExitSeed.xy;
      rPx = aRadii.x * 0.82;
      alpha = 0.28;
      ghostTone = 1.0;
    } else if (role > 2.5) {
      if (t < 0.72) {
        float mt = t / 0.72;
        pxPos = mix(aPos12.zw, aPos34.xy, mt);
        rPx = mix(aRadii.y, aRadii.y * 0.78, mt);
        alpha = mix(1.0, 0.30, mt);
      } else {
        float gt = (t - 0.72) / 0.28;
        pxPos = mix(aPos34.xy, aPos12.zw, gt);
        rPx = aRadii.y * 0.82;
        alpha = 0.30;
        ghostTone = 2.0;
      }
    } else {
      pxPos = mix(aPos12.zw, aPos34.xy, t);
      rPx = mix(aRadii.y, aRadii.z, t);
    }
  }
  // Stage 3 -> 4 (0.50 .. 0.75): right-censored beads dim, hatch, move to "Can't judge yet" tray
  else if (prog <= 0.75) {
    float t = beadEase((prog - 0.50) / 0.25, stagger);
    if (role > 3.5) {
      pxPos = aExitSeed.xy;
      rPx = aRadii.x * 0.82;
      alpha = 0.28;
      ghostTone = 1.0;
    } else if (role > 2.5) {
      pxPos = aPos12.zw;
      rPx = aRadii.y * 0.82;
      alpha = 0.30;
      ghostTone = 2.0;
    } else if (role > 1.5) {
      pxPos = mix(aPos34.xy, aPos5T.zw, t);
      rPx = mix(aRadii.z, aRadii.z * 0.90, t);
      alpha = mix(1.0, 0.58, t);
      hatch = t;
    } else {
      pxPos = mix(aPos34.xy, aPos34.zw, t);
      rPx = mix(aRadii.z, aRadii.w, t);
    }
  }
  // Stage 4 -> 5 (0.75 .. 1.00): non-returners recede in Band 4 (cool grey-blue), returners move to Band 5 & grow
  else {
    float t = beadEase((prog - 0.75) / 0.25, stagger);
    if (role > 3.5) {
      pxPos = aExitSeed.xy;
      rPx = aRadii.x * 0.82;
      alpha = 0.28;
      ghostTone = 1.0;
    } else if (role > 2.5) {
      pxPos = aPos12.zw;
      rPx = aRadii.y * 0.82;
      alpha = 0.30;
      ghostTone = 2.0;
    } else if (role > 1.5) {
      pxPos = aPos5T.zw;
      rPx = aRadii.z * 0.90;
      alpha = 0.58;
      hatch = 1.0;
    } else if (role > 0.5) {
      pxPos = aPos34.zw;
      rPx = mix(aRadii.w, aRadii.w * 0.86, t);
      alpha = mix(1.0, 0.26, t);
      recede = t;
    } else {
      pxPos = mix(aPos34.zw, aPos5T.xy, t);
      rPx = mix(aRadii.w, r4, t);
      alpha = 1.0;
    }
  }

  rPx *= jitter;

  // Very subtle ambient micro-float (<= 1.1px) only when alive so spheres breathe softly without escaping bands
  float driftAmp = alpha > 0.5 ? 0.95 : 0.2;
  pxPos.x += sin(uTime * 0.9 + stagger * 6.283) * driftAmp;
  pxPos.y += cos(uTime * 0.75 + aExitSeed.z * 6.283) * driftAmp;

  // Convert plate px -> viewport px -> NDC [-1..1]
  float viewX = uFunnelDomRect.x + pxPos.x;
  float viewY = uFunnelDomRect.y + pxPos.y;
  float ndcX = (viewX / max(1.0, uViewport.x)) * 2.0 - 1.0;
  float ndcY = 1.0 - (viewY / max(1.0, uViewport.y)) * 2.0;

  float rxNdc = (rPx / max(1.0, uViewport.x)) * 2.0;
  float ryNdc = (rPx / max(1.0, uViewport.y)) * 2.0;

  // Map sphere radius offset cleanly in orthographic viewport coords (front z keeps depth sorting crisp per band)
  float zOrder = role < 0.5 ? -0.30 : (hatch > 0.1 ? -0.15 : (alpha < 0.4 ? 0.15 : 0.0));
  vec3 clipPos = vec3(
    ndcX + position.x * rxNdc,
    ndcY + position.y * ryNdc,
    zOrder - position.z * 0.08
  );

  vNormal = normalize(normal);
  vViewDir = vec3(0.0, 0.0, 1.0);
  vRole = role;
  vHueMix = aExitSeed.z;
  vAlpha = alpha;
  vHatch = hatch;
  vRecede = recede;
  vGhostTone = ghostTone;
  gl_Position = vec4(clipPos, 1.0);
}
`;

const FUNNEL_BEAD_FRAG = /* glsl */ `
precision highp float;

uniform vec3 uInk;
uniform vec3 uPrussian;
uniform vec3 uRule;
uniform vec3 uRuleMuted;
uniform vec3 uVermilion;
uniform vec3 uHighlight;
uniform vec3 uMuted;
uniform vec3 uOchre;
uniform float uMasterAlpha;

varying vec3 vNormal;
varying vec3 vViewDir;
varying float vRole;
varying float vHueMix;
varying float vAlpha;
varying float vHatch;
varying float vRecede;
varying float vGhostTone;

${GLSL_OKLAB_OUT}

void main() {
  if (vAlpha < 0.03 || uMasterAlpha < 0.01) discard;
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewDir);
  vec3 L = normalize(vec3(-0.42, 0.65, 0.90));

  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float diff = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);

  vec3 fillLab;
  if (vRole < 0.5) {
    fillLab = uVermilion;
  } else {
    fillLab = vHueMix < 0.56 ? uPrussian : uRuleMuted;
  }

  // Stage 4 -> 5 non-returners cool toward muted Prussian grey-blue
  if (vRecede > 0.02) {
    vec3 coolRecedeLab = mix(uPrussian, uRule, 0.42);
    fillLab = mix(fillLab, coolRecedeLab, vRecede);
  }

  // Ghost categories
  if (vGhostTone > 0.05) {
    vec3 gLab = vGhostTone > 1.5 ? mix(uPrussian, uMuted, 0.5) : mix(uOchre, uMuted, 0.4);
    fillLab = mix(fillLab, gLab, clamp(vGhostTone, 0.0, 1.0));
  }

  // Stage 3 -> 4 right-censored beads get soft muted fill + crisp hatched rim/stripe pattern
  if (vHatch > 0.05) {
    float stripe = step(0.10, sin((gl_FragCoord.x + gl_FragCoord.y) * 1.1));
    float rimMask = smoothstep(0.62, 0.25, ndv);
    vec3 hatchBase = mix(uMuted, uRule, stripe * 0.65);
    vec3 hatchCol = mix(hatchBase, uInk, rimMask * 0.30);
    fillLab = mix(fillLab, hatchCol, vHatch);
  }

  // Existing tactile soft matte shading (no hard black outlines)
  vec3 litLab = mix(fillLab, uHighlight, pow(diff, 2.4) * 0.20);
  vec3 matteLab = mix(litLab, uInk, (1.0 - diff) * 0.14);
  float rimShadow = smoothstep(0.48, 0.20, ndv) * 0.28;
  vec3 finalLab = mix(matteLab, uInk, rimShadow);

  float alpha = clamp(vAlpha * uMasterAlpha, 0.0, 1.0);
  gl_FragColor = vec4(oklab2srgb(finalLab), alpha);
}
`;

const RIBBON_VERT = /* glsl */ `
attribute vec3 position;
attribute vec3 aRibbonPos;
uniform float uTime;
uniform float uMorph;
uniform vec4 uRect;

varying float vT;

void main() {
  vT = aRibbonPos.z;
  float xNorm = aRibbonPos.x;
  float waveY = 0.5 + 0.22 * sin(xNorm * 8.2 + uTime * 1.6) + 0.08 * cos(xNorm * 14.0 - uTime * 1.1);
  float yNorm = mix(waveY, aRibbonPos.y, uMorph);

  float ndcX = uRect.x + xNorm * uRect.z;
  float ndcY = uRect.y + yNorm * uRect.w;
  vec2 offset = position.xy * vec2(0.009, 0.015);
  gl_Position = vec4(ndcX + offset.x, ndcY + offset.y, 0.0, 1.0);
}
`;

const RIBBON_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uCobalt;
uniform vec3 uInkBlack;
uniform vec3 uVermilion;
uniform float uAlpha;
varying float vT;

${GLSL_OKLAB_OUT}

void main() {
  if (uAlpha < 0.01) discard;
  float hi = smoothstep(0.45, 0.67, vT) * (1.0 - smoothstep(0.67, 0.85, vT));
  vec3 labCol = mix(uCobalt, uInkBlack, vT * 0.25);
  labCol = mix(labCol, uVermilion, hi * 0.95);
  gl_FragColor = vec4(oklab2srgb(labCol), uAlpha * 0.92);
}
`;

export class SceneManager {
  constructor(canvas, claims, derived, opts = {}) {
    this.canvas = canvas;
    this.claims = claims;
    this.derived = derived;
    this.reducedMotion = Boolean(opts.reducedMotion);
    this.isMobile = window.innerWidth < 600 || window.matchMedia('(pointer: coarse)').matches;
    this.maxPool = Number(opts.desktopMaxBeads || opts.mobileMaxBeads || 1000);
    this.activeCount = this.maxPool;

    this.state = {
      time: 0,
      funnelMix: 0.0,
      funnelProgress: 0.0,
      funnelDomRect: [0, 0, 800, 500],
      ribbonAlpha: 0.0,
      ribbonMorph: 0.0,
      ribbonRect: [-0.8, -0.4, 1.6, 0.5],
    };

    this.paused = false;
    this.offscreen = false;
    this.rafId = 0;
    this.frameTimes = [];
    this.highFrameCount = 0;
    this.lastPlateKey = '';
    this.onReady = opts.onReady || (() => {});
    this.onFail = opts.onFail || (() => {});

    try {
      this._initGL();
      this.onReady();
    } catch (err) {
      this.onFail(err);
    }
  }

  _funnelPaletteUniforms() {
    return {
      uInk: { value: hexToOklabVec3(PALETTE.heroObsidian) },
      uPrussian: { value: hexToOklabVec3(PALETTE.mRuleMuted) },
      uRule: { value: hexToOklabVec3(PALETTE.rulePress) },
      uRuleMuted: { value: hexToOklabVec3(PALETTE.inkChalkMuted) },
      uVermilion: { value: hexToOklabVec3(PALETTE.risoHotRed) },
      uHighlight: { value: hexToOklabVec3(PALETTE.heroBone) },
      uMuted: { value: hexToOklabVec3(PALETTE.mMuted) },
      uOchre: { value: hexToOklabVec3(PALETTE.mRuleMuted) },
    };
  }

  _ribbonPaletteUniforms() {
    return {
      uInkBlack: { value: hexToOklabVec3(PALETTE.inkBlack) },
      uCobalt: { value: hexToOklabVec3(PALETTE.risoCobalt) },
      uVermilion: { value: hexToOklabVec3(PALETTE.risoVermilion) },
    };
  }

  _buildOrUpdateFunnelBuffers(poolCount, plateW, plateH) {
    const key = `${poolCount}|${Math.round(plateW)}x${Math.round(plateH)}`;
    if (key === this.lastPlateKey) return;
    this.lastPlateKey = key;

    if (!this.ensemble || this.ensemble.plan.targetTotal !== poolCount) {
      this.ensemble = buildPrecomputedFunnelEnsemble(
        this.claims,
        this.derived,
        poolCount,
        this.claims.olist.c05_repeat_90d.repeaters,
      );
    }

    const layout = computePlateGeometry(plateW, plateH, this.derived);
    this.lastLayout = layout;
    const radii = computeBandRadii(layout, this.ensemble.plan.stageCounts);
    const beads = this.ensemble.beads;
    const total = beads.length;

    const aPos12 = new Float32Array(total * 4);
    const aPos34 = new Float32Array(total * 4);
    const aPos5T = new Float32Array(total * 4);
    const aRadii = new Float32Array(total * 4);
    const aMeta = new Float32Array(total * 4);
    const aExitSeed = new Float32Array(total * 4);

    for (let i = 0; i < total; i += 1) {
      const b = beads[i];
      const p1 = bandLocalToPlate(layout.bands[0], b.s1.u, b.s1.v, radii[0]);
      const p2 = b.s2 ? bandLocalToPlate(layout.bands[1], b.s2.u, b.s2.v, radii[1]) : p1;
      const p3 = b.s3 ? bandLocalToPlate(layout.bands[2], b.s3.u, b.s3.v, radii[2]) : p2;
      const p4 = b.s4 ? bandLocalToPlate(layout.bands[3], b.s4.u, b.s4.v, radii[3]) : p3;
      const p5 = b.s5 ? bandLocalToPlate(layout.bands[4], b.s5.u, b.s5.v, radii[4]) : p4;

      const trayX = b.traySlot
        ? layout.tray.x + 8 + b.traySlot.u * Math.max(14, layout.tray.w - 16)
        : p3.x;
      const trayY = b.traySlot
        ? layout.tray.y + 18 + b.traySlot.v * Math.max(14, layout.tray.h - 24)
        : p3.y;

      const ghost1X =
        layout.bands[0].midRight - 14 - (1 - b.undeliveredExit.uSide) * (layout.bands[0].topW * 0.34);
      const ghost1Y = layout.bands[0].y0 + b.undeliveredExit.vBand * layout.bands[0].h;

      aPos12[i * 4] = p1.x;
      aPos12[i * 4 + 1] = p1.y;
      aPos12[i * 4 + 2] = p2.x;
      aPos12[i * 4 + 3] = p2.y;

      aPos34[i * 4] = p3.x;
      aPos34[i * 4 + 1] = p3.y;
      aPos34[i * 4 + 2] = p4.x;
      aPos34[i * 4 + 3] = p4.y;

      aPos5T[i * 4] = p5.x;
      aPos5T[i * 4 + 1] = p5.y;
      aPos5T[i * 4 + 2] = trayX;
      aPos5T[i * 4 + 3] = trayY;

      aRadii[i * 4] = radii[0];
      aRadii[i * 4 + 1] = radii[1];
      aRadii[i * 4 + 2] = radii[2];
      aRadii[i * 4 + 3] = radii[3];

      aMeta[i * 4] = b.role;
      aMeta[i * 4 + 1] = radii[4];
      aMeta[i * 4 + 2] = b.stagger;
      aMeta[i * 4 + 3] = b.sizeJitter;

      aExitSeed[i * 4] = ghost1X;
      aExitSeed[i * 4 + 1] = ghost1Y;
      aExitSeed[i * 4 + 2] = b.hueMix;
      aExitSeed[i * 4 + 3] = 0;
    }

    if (!this.funnelGeo) {
      this.funnelGeo = new Sphere(this.gl, { radius: 1.0, widthSegments: 10, heightSegments: 8 });
      this.funnelGeo.addAttribute('aPos12', { instanced: 1, size: 4, data: aPos12 });
      this.funnelGeo.addAttribute('aPos34', { instanced: 1, size: 4, data: aPos34 });
      this.funnelGeo.addAttribute('aPos5T', { instanced: 1, size: 4, data: aPos5T });
      this.funnelGeo.addAttribute('aRadii', { instanced: 1, size: 4, data: aRadii });
      this.funnelGeo.addAttribute('aMeta', { instanced: 1, size: 4, data: aMeta });
      this.funnelGeo.addAttribute('aExitSeed', { instanced: 1, size: 4, data: aExitSeed });
    } else {
      const updateAttr = (attrName, arr) => {
        this.funnelGeo.attributes[attrName].data = arr;
        this.funnelGeo.attributes[attrName].needsUpdate = true;
      };
      updateAttr('aPos12', aPos12);
      updateAttr('aPos34', aPos34);
      updateAttr('aPos5T', aPos5T);
      updateAttr('aRadii', aRadii);
      updateAttr('aMeta', aMeta);
      updateAttr('aExitSeed', aExitSeed);
    }
    this.funnelGeo.instancedCount = total;
  }

  _initGL() {
    const renderer = new Renderer({
      canvas: this.canvas,
      dpr: Math.min(window.devicePixelRatio || 1, 1.5),
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      autoClear: false,
      powerPreference: 'high-performance',
    });
    const gl = renderer.gl;
    if (!gl) throw new Error('WebGL context unavailable');
    gl.clearColor(0, 0, 0, 0);

    this.renderer = renderer;
    this.gl = gl;
    this.scene = new Transform();
    this.camera = new Camera(gl, { fov: 38 });
    this.camera.position.set(0, 0, 7.2);

    this._buildOrUpdateFunnelBuffers(this.activeCount, 960, 480);

    this.funnelProgram = new Program(gl, {
      vertex: FUNNEL_BEAD_VERT,
      fragment: FUNNEL_BEAD_FRAG,
      transparent: true,
      depthTest: true,
      uniforms: {
        ...this._funnelPaletteUniforms(),
        uFunnelDomRect: { value: [0, 0, 960, 480] },
        uViewport: { value: [window.innerWidth, window.innerHeight] },
        uRadiiScale: { value: [1, 1, 1, 1] },
        uFunnelProg: { value: 0.0 },
        uTime: { value: 0.0 },
        uMasterAlpha: { value: 1.0 },
      },
    });
    this.funnelMesh = new Mesh(gl, { geometry: this.funnelGeo, program: this.funnelProgram });

    // Chapter 3 wave-ribbon
    const winPts = this.claims.olist.c06_windows;
    const ribCount = 160;
    const ribArr = new Float32Array(ribCount * 3);
    const maxW = 2.0;
    const interpY = (t) => {
      const scaled = t * (winPts.length - 1);
      const lo = Math.min(winPts.length - 2, Math.floor(scaled));
      const f = scaled - lo;
      const p0 = winPts[lo].rate_pct / maxW;
      const p1 = winPts[lo + 1].rate_pct / maxW;
      return 0.14 + (p0 + (p1 - p0) * f) * 0.72;
    };
    for (let i = 0; i < ribCount; i += 1) {
      const t = i / (ribCount - 1);
      ribArr[i * 3] = 0.08 + t * 0.84;
      ribArr[i * 3 + 1] = interpY(t);
      ribArr[i * 3 + 2] = t;
    }
    const ribGeo = new Sphere(gl, { radius: 0.42, widthSegments: 8, heightSegments: 6 });
    ribGeo.addAttribute('aRibbonPos', { instanced: 1, size: 3, data: ribArr });
    this.ribbonProgram = new Program(gl, {
      vertex: RIBBON_VERT,
      fragment: RIBBON_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        ...this._ribbonPaletteUniforms(),
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uRect: { value: [-0.8, -0.4, 1.6, 0.5] },
        uAlpha: { value: 0 },
      },
    });
    this.ribbonMesh = new Mesh(gl, { geometry: ribGeo, program: this.ribbonProgram });

    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      this.paused = document.hidden;
      if (!this.paused && !this.rafId && !this.reducedMotion) this._tick();
    });
  }

  resize() {
    if (!this.renderer) return;
    this.isMobile = window.innerWidth < 600 || window.matchMedia('(pointer: coarse)').matches;
    this.renderer.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera.perspective({ aspect: window.innerWidth / Math.max(1, window.innerHeight) });
  }

  setSceneParams(patch) {
    Object.assign(this.state, patch);
    if (patch.funnelDomRect) {
      const [, , pw, ph] = patch.funnelDomRect;
      if (pw > 100 && ph > 100) {
        this._buildOrUpdateFunnelBuffers(this.activeCount, pw, ph);
      }
    }
    const anyActive = this.state.funnelMix > 0.02 || this.state.ribbonAlpha > 0.02;
    if (anyActive && this.offscreen) {
      this.offscreen = false;
      if (!this.paused && !this.rafId && !this.reducedMotion) {
        this.lastTs = performance.now();
        this._tick();
      }
    } else if (!anyActive && !this.offscreen) {
      this.offscreen = true;
      if (this.gl) this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT);
    }
  }

  renderSingleFrame(dt = 0.016) {
    if (!this.renderer) return;
    const gl = this.gl;
    this.state.time += dt;

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (this.state.ribbonAlpha > 0.02) {
      this.ribbonProgram.uniforms.uTime.value = this.state.time;
      this.ribbonProgram.uniforms.uMorph.value = this.state.ribbonMorph;
      this.ribbonProgram.uniforms.uAlpha.value = this.state.ribbonAlpha;
      this.ribbonProgram.uniforms.uRect.value = this.state.ribbonRect;
      this.renderer.render({ scene: this.ribbonMesh });
    }

    if (this.state.funnelMix > 0.02) {
      const [, , pw, ph] = this.state.funnelDomRect;
      if (pw > 100 && ph > 100) {
        this._buildOrUpdateFunnelBuffers(this.activeCount, pw, ph);
      }
      this.funnelProgram.uniforms.uFunnelDomRect.value = this.state.funnelDomRect;
      this.funnelProgram.uniforms.uViewport.value = [window.innerWidth, window.innerHeight];
      this.funnelProgram.uniforms.uFunnelProg.value = this.state.funnelProgress;
      this.funnelProgram.uniforms.uTime.value = this.state.time;
      this.funnelProgram.uniforms.uMasterAlpha.value = this.state.funnelMix;
      this.renderer.render({ scene: this.funnelMesh, clear: false });
    }
  }

  start() {
    if (this.reducedMotion || !this.renderer) {
      this.renderSingleFrame(0);
      return;
    }
    this.lastTs = performance.now();
    this._tick();
  }

  _tick = () => {
    if (this.paused || this.offscreen || this.reducedMotion) {
      this.rafId = 0;
      return;
    }
    const now = performance.now();
    const dtMs = now - this.lastTs;
    this.lastTs = now;

    if (dtMs > 0 && dtMs < 150) {
      this.frameTimes.push(dtMs);
      if (this.frameTimes.length > 180) this.frameTimes.shift();

      // Adaptive bead cap if sustained frame time > 20ms
      if (dtMs > 20) {
        this.highFrameCount += 1;
        if (this.highFrameCount >= 4) {
          this.highFrameCount = 0;
          if (this.activeCount > 650) {
            this.activeCount = 650;
            this.lastPlateKey = '';
          } else if (this.activeCount > 400) {
            this.activeCount = 400;
            this.lastPlateKey = '';
          } else if (this.activeCount > 240) {
            this.activeCount = 240;
            this.lastPlateKey = '';
          } else if (this.activeCount > 150) {
            this.activeCount = 150;
            this.lastPlateKey = '';
          }
          if (this.isMobile && this.renderer.dpr > 1) {
            this.renderer.dpr = 1;
            this.renderer.setSize(window.innerWidth, window.innerHeight);
          }
        }
      } else {
        this.highFrameCount = Math.max(0, this.highFrameCount - 1);
      }

      const sorted = [...this.frameTimes].sort((a, b) => a - b);
      window.__GL_PERF__ = {
        samples: sorted.length,
        medianMs: Number(sorted[Math.floor(sorted.length * 0.5)].toFixed(2)),
        p95Ms: Number(sorted[Math.floor(sorted.length * 0.95)].toFixed(2)),
        activeBeads: this.activeCount,
        allocations: this.ensemble?.plan?.counts || null,
      };
    }

    this.renderSingleFrame(Math.min(dtMs / 1000, 0.05));
    this.rafId = requestAnimationFrame(this._tick);
  };
}
