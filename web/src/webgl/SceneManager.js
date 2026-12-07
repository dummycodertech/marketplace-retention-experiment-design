import { Camera, Mesh, Program, Renderer, Sphere, Transform } from 'ogl';
import { PALETTE, hexToOklabVec3 } from '../palette.js';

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

const BEAD_VERT = /* glsl */ `
attribute vec3 position;
attribute vec3 normal;
attribute vec3 aHeroPos;    // normalized [-1..1]
attribute vec4 aFunnelAttr; // xyz normalized funnel cone, w = roleBucket (0=vermilion, 1=retained, 2=censored, 3=dupMerge, 4=undelivered)
attribute vec3 aMergeTarget; // destination cluster position when duplicate orders merge
attribute vec3 aOffset;
attribute vec4 aSeed;       // hueMix, scale, phase, isVermilion

uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
uniform float uTime;
uniform float uFunnelMix;
uniform float uFunnelProg; // continuous [0..1] across 5 funnel stages
uniform vec4 uHeroBox;
uniform vec4 uFunnelBox;

varying vec3 vNormal;
varying vec3 vViewDir;
varying vec4 vSeed;
varying float vFade;
varying float vCensorDim;

void main() {
  float bucket = aFunnelAttr.w;
  float survival = 1.0;
  float censorDim = 0.0;
  vec3 coneNorm = aFunnelAttr.xyz;

  // Stage 1 -> 2 (0.12 .. 0.32): undelivered orders drop away
  if (bucket > 3.5) {
    survival = 1.0 - smoothstep(0.12, 0.30, uFunnelProg);
    coneNorm.y -= smoothstep(0.12, 0.30, uFunnelProg) * 0.28;
  }
  // Stage 2 -> 3 (0.34 .. 0.56): duplicate follow-up orders coalesce/merge into buyer beads
  else if (bucket > 2.5) {
    float mergeT = smoothstep(0.34, 0.54, uFunnelProg);
    coneNorm = mix(coneNorm, aMergeTarget, mergeT);
    survival = 1.0 - smoothstep(0.46, 0.57, uFunnelProg);
  }
  // Stage 3 -> 4 (0.56 .. 0.78): right-censored recent buyers dim into muted stone/hatch, then leave
  else if (bucket > 1.5) {
    censorDim = smoothstep(0.54, 0.68, uFunnelProg);
    survival = 1.0 - smoothstep(0.76, 0.86, uFunnelProg) * 0.92;
  }
  // Stage 4 -> 5 (0.78 .. 0.96): non-returning eligible buyers clear to reveal 11 repeaters
  else if (bucket > 0.5) {
    float exitBias = aSeed.x * 0.08;
    survival = 1.0 - smoothstep(0.76 + exitBias, 0.90 + exitBias, uFunnelProg);
  }

  vFade = survival;
  vCensorDim = censorDim;

  vec3 basePos = vec3(
    uFunnelBox.x + coneNorm.x * uFunnelBox.z,
    uFunnelBox.y + coneNorm.y * uFunnelBox.w,
    coneNorm.z * 0.44
  );

  float waveAmp = 0.011;
  float waveX = sin(uTime * 0.85 + aSeed.z * 6.283) * waveAmp;
  float waveY = cos(uTime * 0.70 + aSeed.z * 4.712 + basePos.x) * waveAmp;
  float waveZ = sin(uTime * 0.65 + aSeed.z * 3.141 + basePos.y) * waveAmp;

  vec3 posCenter = basePos + vec3(waveX, waveY, waveZ);

  float stageHalf = min(uFunnelBox.z, uFunnelBox.w);
  float beadUnit = clamp(stageHalf * 0.056, 0.025, 0.066);
  float radScale = beadUnit * aSeed.y * (0.28 + 0.72 * survival);
  if (aSeed.w > 0.5) {
    float focusBoost = mix(1.45, 1.85, smoothstep(0.78, 0.95, uFunnelProg));
    radScale *= focusBoost;
  }

  vec3 worldPos = posCenter + position * radScale;
  vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  vSeed = aSeed;
  gl_Position = projectionMatrix * mvPos;
}
`;

const BEAD_FRAG = /* glsl */ `
precision highp float;

uniform vec3 uInkBlack;
uniform vec3 uCobalt;
uniform vec3 uStone;
uniform vec3 uVermilion;
uniform vec3 uCream;
uniform vec3 uMuted;
uniform float uMasterAlpha;

varying vec3 vNormal;
varying vec3 vViewDir;
varying vec4 vSeed;
varying float vFade;
varying float vCensorDim;

${GLSL_OKLAB_OUT}

void main() {
  if (vFade < 0.03 || uMasterAlpha < 0.01) discard;
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewDir);
  vec3 L = normalize(vec3(-0.42, 0.68, 0.88));

  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float diff = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);

  vec3 fillLab;
  if (vSeed.w > 0.5) {
    fillLab = uVermilion;
  } else {
    fillLab = vSeed.x < 0.54 ? uCobalt : uStone;
  }

  // Right-censored Stage 4 buyers shift cleanly into hatched muted stone
  if (vCensorDim > 0.05) {
    float hatch = step(0.15, sin((gl_FragCoord.x + gl_FragCoord.y) * 1.15));
    vec3 censoredLab = mix(uMuted, uStone, hatch * 0.55);
    fillLab = mix(fillLab, censoredLab, vCensorDim);
  }

  // Soft tactile matte clay/paper shading: warm cream rim key + soft shadowed edge to separate overlapping beads
  vec3 litLab = mix(fillLab, uCream, pow(diff, 2.4) * 0.18);
  vec3 matteLab = mix(litLab, uInkBlack, (1.0 - diff) * 0.16);
  float rimShadow = smoothstep(0.50, 0.22, ndv) * 0.34;
  vec3 finalLab = mix(matteLab, uInkBlack, rimShadow);

  float alpha = vFade * uMasterAlpha * mix(1.0, 0.42, vCensorDim);
  gl_FragColor = vec4(oklab2srgb(finalLab), clamp(alpha, 0.0, 1.0));
}
`;

const RIBBON_VERT = /* glsl */ `
attribute vec3 position;
attribute vec3 aRibbonPos; // x_norm, y_curve_norm, idx_norm
uniform float uTime;
uniform float uMorph;
uniform vec4 uRect; // x0, y0, w, h in NDC [-1..1]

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

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SceneManager {
  constructor(canvas, claims, opts = {}) {
    this.canvas = canvas;
    this.claims = claims;
    this.reducedMotion = Boolean(opts.reducedMotion);
    this.isMobile = window.innerWidth < 600 || window.matchMedia('(pointer: coarse)').matches;
    this.maxPool = this.isMobile ? 400 : 1000;
    this.activeCount = this.maxPool;

    this.state = {
      time: 0,
      heroMix: 1.0,
      funnelMix: 0.0,
      funnelProgress: 0.0,
      heroRect: [0.0, -0.45, 0.85, 0.9], // NDC [x0, y0, w, h]
      funnelRect: [-0.85, -0.45, 1.7, 0.7], // NDC [x0, y0, w, h]
      ribbonAlpha: 0.0,
      ribbonMorph: 0.0,
      ribbonRect: [-0.8, -0.4, 1.6, 0.5],
      cursorNdcX: 99,
      cursorNdcY: 99,
      cursorVelX: 0,
      cursorVelY: 0,
      pointerActive: false,
    };

    this.paused = false;
    this.offscreen = false;
    this.rafId = 0;
    this.frameTimes = [];
    this.highFrameCount = 0;
    this.heroWorldBox = [0.6, 0, 1.4, 0.9];
    this.onReady = opts.onReady || (() => {});
    this.onFail = opts.onFail || (() => {});

    try {
      this._initGL();
      this.onReady();
    } catch (err) {
      this.onFail(err);
    }
  }

  _paletteUniforms() {
    return {
      uInkBlack: { value: hexToOklabVec3(PALETTE.inkBlack) },
      uCobalt: { value: hexToOklabVec3(PALETTE.risoCobalt) },
      uStone: { value: hexToOklabVec3(PALETTE.paperStone) },
      uVermilion: { value: hexToOklabVec3(PALETTE.risoVermilion) },
      uCream: { value: hexToOklabVec3(PALETTE.highlightCream) },
      uMuted: { value: hexToOklabVec3(PALETTE.mutedStone) },
    };
  }

  _rectToWorldBox(ndcRect, camZ, padX = 0.88, padY = 0.84) {
    const [x0, y0, w, h] = ndcRect;
    const worldHalfH = Math.tan((38 * Math.PI) / 360) * camZ;
    const worldHalfW = worldHalfH * (window.innerWidth / Math.max(1, window.innerHeight));
    const cxNdc = x0 + w * 0.5;
    const cyNdc = y0 + h * 0.5;
    return [
      cxNdc * worldHalfW,
      cyNdc * worldHalfH,
      Math.max(0.15, w * 0.5 * worldHalfW * padX),
      Math.max(0.15, h * 0.5 * worldHalfH * padY),
    ];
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

    const pal = this._paletteUniforms();

    // 1. Matte Risograph Instanced Bead Funnel (5 calibrated attrition buckets)
    const rand = mulberry32(this.claims.olist.c05_repeat_90d.repeaters);
    const total = this.maxPool;
    const heroArr = new Float32Array(total * 3);
    const funnelArr = new Float32Array(total * 4);
    const mergeArr = new Float32Array(total * 3);
    const seedArr = new Float32Array(total * 4);
    this.offsetArr = new Float32Array(total * 3);
    this.velArr = new Float32Array(total * 3);
    this.heroNorm = heroArr;

    const highlightCount = Math.max(4, Math.round((this.claims.olist.c05_repeat_90d.dots_in_thousand / 1000) * total));
    const undeliveredCount = Math.round((2971 / 99441) * total);
    const dupMergeCount = Math.round((3120 / 99441) * total);
    const censoredCount = Math.round((10848 / 99441) * total);

    const bucket1Start = total - undeliveredCount; // bucket 4 = undelivered
    const bucket2Start = bucket1Start - dupMergeCount; // bucket 3 = duplicate orders merged
    const bucket3Start = bucket2Start - censoredCount; // bucket 2 = right-censored recent buyers

    for (let i = 0; i < total; i += 1) {
      const isV = i < highlightCount ? 1.0 : 0.0;
      let roleBucket = 1.0; // retained eligible non-repeater
      if (isV > 0.5) roleBucket = 0.0;
      else if (i >= bucket1Start) roleBucket = 4.0;
      else if (i >= bucket2Start) roleBucket = 3.0;
      else if (i >= bucket3Start) roleBucket = 2.0;

      const a = i * 2.39996323;
      const r = isV ? 0.16 + Math.sqrt((i + 0.5) / highlightCount) * 0.42 : Math.sqrt((i + 0.5) / total) * 0.88;
      heroArr[i * 3] = Math.cos(a) * r + (rand() - 0.5) * 0.10;
      heroArr[i * 3 + 1] = Math.sin(a) * r + (rand() - 0.5) * 0.10;
      heroArr[i * 3 + 2] = isV ? 0.65 + rand() * 0.25 : (rand() - 0.5) * 0.7;

      // Distribute across subtle trapezoid funnel bands: repeaters at bottom apex, drops in upper/middle bands
      const bandT = isV ? 0.02 + (i / highlightCount) * 0.07 : Math.min(0.98, 0.12 + ((i - highlightCount) / Math.max(1, total - highlightCount)) * 0.86);
      const coneW = 0.09 + Math.pow(bandT, 0.76) * 0.82;
      const fAngle = rand() * Math.PI * 2;
      const fx = Math.cos(fAngle) * coneW * (0.42 + 0.58 * rand());
      const fy = (bandT - 0.5) * 1.66;
      const fz = isV ? 0.65 : Math.sin(fAngle) * coneW * 0.52;

      funnelArr[i * 4] = fx;
      funnelArr[i * 4 + 1] = fy;
      funnelArr[i * 4 + 2] = fz;
      funnelArr[i * 4 + 3] = roleBucket;

      // Duplicate order merge destination pulls gently inward/downward toward surviving buyer cluster
      mergeArr[i * 3] = fx * 0.58;
      mergeArr[i * 3 + 1] = Math.max(-0.55, fy - 0.22);
      mergeArr[i * 3 + 2] = fz * 0.55;

      seedArr[i * 4] = rand();
      seedArr[i * 4 + 1] = isV ? 1.18 + rand() * 0.2 : 0.78 + rand() * 0.42;
      seedArr[i * 4 + 2] = rand();
      seedArr[i * 4 + 3] = isV;
    }

    const sphereGeo = new Sphere(gl, { radius: 1.0, widthSegments: 10, heightSegments: 8 });
    sphereGeo.addAttribute('aHeroPos', { instanced: 1, size: 3, data: heroArr });
    sphereGeo.addAttribute('aFunnelAttr', { instanced: 1, size: 4, data: funnelArr });
    sphereGeo.addAttribute('aMergeTarget', { instanced: 1, size: 3, data: mergeArr });
    sphereGeo.addAttribute('aOffset', { instanced: 1, size: 3, data: this.offsetArr });
    sphereGeo.addAttribute('aSeed', { instanced: 1, size: 4, data: seedArr });
    this.sphereGeo = sphereGeo;

    this.beadProgram = new Program(gl, {
      vertex: BEAD_VERT,
      fragment: BEAD_FRAG,
      transparent: true,
      depthTest: true,
      uniforms: {
        ...pal,
        uTime: { value: 0 },
        uFunnelMix: { value: 0 },
        uFunnelProg: { value: 0.0 },
        uHeroBox: { value: this.heroWorldBox },
        uFunnelBox: { value: [0, 0, 1.8, 0.75] },
        uMasterAlpha: { value: 1.0 },
      },
    });
    this.beadsMesh = new Mesh(gl, { geometry: sphereGeo, program: this.beadProgram });
    this.beadsMesh.setParent(this.scene);

    // 2. Repeat-Windows Wave-Ribbon into 4-point trajectory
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
        ...pal,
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

    if (!this.isMobile && !this.reducedMotion) {
      window.addEventListener('pointermove', (ev) => {
        const nx = (ev.clientX / window.innerWidth) * 2 - 1;
        const ny = -((ev.clientY / window.innerHeight) * 2 - 1);
        this.state.cursorVelX = nx - this.state.cursorNdcX;
        this.state.cursorVelY = ny - this.state.cursorNdcY;
        this.state.cursorNdcX = nx;
        this.state.cursorNdcY = ny;
        this.state.pointerActive = true;
      });
    }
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
    const anyActive =
      this.state.heroMix > 0.02 ||
      this.state.funnelMix > 0.02 ||
      this.state.ribbonAlpha > 0.02;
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

  _updateCursorPhysics(dt, camZ) {
    if (this.isMobile || this.reducedMotion || this.state.funnelMix > 0.45) {
      let changed = false;
      for (let i = 0; i < this.activeCount * 3; i += 1) {
        if (Math.abs(this.offsetArr[i]) > 0.001) {
          this.offsetArr[i] *= 0.84;
          this.velArr[i] *= 0.75;
          changed = true;
        }
      }
      if (changed) this.sphereGeo.attributes.aOffset.needsUpdate = true;
      return;
    }

    const [hx, hy, hw, hh] = this.heroWorldBox;
    const worldHalfH = Math.tan((38 * Math.PI) / 360) * camZ;
    const worldHalfW = worldHalfH * (window.innerWidth / Math.max(1, window.innerHeight));
    const cx = this.state.cursorNdcX * worldHalfW;
    const cy = this.state.cursorNdcY * worldHalfH;

    const radius = Math.min(hw, hh) * 0.65;
    const radiusSq = radius * radius;
    const maxOffX = hw * 0.14;
    const maxOffY = hh * 0.14;
    const kSpring = 38.0;
    const damping = 0.84;

    for (let i = 0; i < this.activeCount; i += 1) {
      const ix = i * 3;
      const bx = hx + this.heroNorm[ix] * hw + this.offsetArr[ix];
      const by = hy + this.heroNorm[ix + 1] * hh + this.offsetArr[ix + 1];
      const dx = bx - cx;
      const dy = by - cy;
      const dSq = dx * dx + dy * dy;

      let fx = -kSpring * this.offsetArr[ix];
      let fy = -kSpring * this.offsetArr[ix + 1];
      let fz = -kSpring * this.offsetArr[ix + 2];

      if (this.state.pointerActive && dSq < radiusSq && dSq > 1e-5) {
        const d = Math.sqrt(dSq);
        const push = (1 - d / radius) * 20.0;
        fx += (dx / d) * push + this.state.cursorVelX * 9.0;
        fy += (dy / d) * push + this.state.cursorVelY * 9.0;
        fz += (1 - d / radius) * 4.0;
      }

      this.velArr[ix] = (this.velArr[ix] + fx * dt) * damping;
      this.velArr[ix + 1] = (this.velArr[ix + 1] + fy * dt) * damping;
      this.velArr[ix + 2] = (this.velArr[ix + 2] + fz * dt) * damping;

      this.offsetArr[ix] = Math.max(-maxOffX, Math.min(maxOffX, this.offsetArr[ix] + this.velArr[ix] * dt));
      this.offsetArr[ix + 1] = Math.max(-maxOffY, Math.min(maxOffY, this.offsetArr[ix + 1] + this.velArr[ix + 1] * dt));
      this.offsetArr[ix + 2] = Math.max(-0.2, Math.min(0.2, this.offsetArr[ix + 2] + this.velArr[ix + 2] * dt));
    }

    this.state.cursorVelX *= 0.85;
    this.state.cursorVelY *= 0.85;
    this.sphereGeo.attributes.aOffset.needsUpdate = true;
  }

  renderSingleFrame(dt = 0.016) {
    if (!this.renderer) return;
    const gl = this.gl;
    this.state.time += dt;

    const funnelProg = this.state.funnelProgress;
    const endFade = funnelProg > 0.96 ? Math.max(0.12, 1 - (funnelProg - 0.96) / 0.06) : 1.0;

    const camZ = 7.2 - this.state.funnelMix * 0.45 - funnelProg * this.state.funnelMix * 0.35;
    this.camera.position.set(0, 0, camZ);

    this.heroWorldBox = this._rectToWorldBox(this.state.heroRect, camZ, 0.88, 0.84);
    const funnelWorldBox = this._rectToWorldBox(this.state.funnelRect, camZ, 0.90, 0.82);

    this._updateCursorPhysics(Math.min(dt, 0.033), camZ);
    this.sphereGeo.instancedCount = this.activeCount;

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (this.state.ribbonAlpha > 0.02) {
      this.ribbonProgram.uniforms.uTime.value = this.state.time;
      this.ribbonProgram.uniforms.uMorph.value = this.state.ribbonMorph;
      this.ribbonProgram.uniforms.uAlpha.value = this.state.ribbonAlpha;
      this.ribbonProgram.uniforms.uRect.value = this.state.ribbonRect;
      this.renderer.render({ scene: this.ribbonMesh });
    }

    const beadAlpha = Math.max(this.state.heroMix, this.state.funnelMix) * endFade;
    if (beadAlpha > 0.02) {
      this.beadProgram.uniforms.uTime.value = this.state.time;
      this.beadProgram.uniforms.uFunnelMix.value = this.state.funnelMix;
      this.beadProgram.uniforms.uFunnelProg.value = funnelProg;
      this.beadProgram.uniforms.uHeroBox.value = this.heroWorldBox;
      this.beadProgram.uniforms.uFunnelBox.value = funnelWorldBox;
      this.beadProgram.uniforms.uMasterAlpha.value = beadAlpha;
      this.renderer.render({ scene: this.scene, camera: this.camera, clear: false });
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

      if (dtMs > 20) {
        this.highFrameCount += 1;
        if (this.highFrameCount >= 8) {
          this.highFrameCount = 0;
          if (this.activeCount > 600) this.activeCount = 600;
          else if (this.activeCount > 400) this.activeCount = 400;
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
      };
    }

    this.renderSingleFrame(Math.min(dtMs / 1000, 0.05));
    this.rafId = requestAnimationFrame(this._tick);
  };
}
