// Strict 19-color 3-Stock Risograph Monograph allowlist (single source of truth for JS & GLSL uniforms)
export const PALETTE = {
  // STOCK A: Uncoated Bone
  stockBone: '#F5F1E8',
  stockBoneCard: '#ECE6DA',
  inkBlack: '#111110',
  inkMuted: '#57534B',
  ruleBone: '#CBC3B4',

  // HIGH-CHROMA RISOGRAPH SPOT INKS & MATTE BEAD TONES
  risoVermilion: '#E83820',
  risoVermilionTxt: '#B82814',
  risoCobalt: '#1D428A',
  risoVerdigris: '#1B6B54',
  paperStone: '#D8D1C5',
  highlightCream: '#F7F4EE',
  mutedStone: '#9E9687',
  cardBone: '#E8E2D6',

  // STOCK B: Inverted Press Black Plate
  stockPress: '#111214',
  stockPressCard: '#191B1F',
  inkChalkMuted: '#9A968E',
  rulePress: '#2E3138',
  risoHotRed: '#FF4426',
  risoSulfur: '#E5FF3B',

  // STOCK C: Archival Banknote Sage
  stockSage: '#E3EAE1',
  stockSageCard: '#D6E0D3',
  ruleSage: '#B2BFB0',

  // HERO: Obsidian Parametric Instrument Cover
  heroObsidian: '#090A0C',
  heroBone: '#EFECE4',
  heroCoreVermilion: '#FF7A59',
  heroSlateCobalt: '#426694',
  heroCanvasCobalt: '#4272B2',

  // MASTER 13-COLOR ARCHIVAL PALETTE (Funnel & new UI)
  mGround: '#F2EEE6',
  mSurface: '#E8E2D6',
  mHighlight: '#F7F4EE',
  mRule: '#CFC7B8',
  mRuleMuted: '#9E9687',
  mInk: '#1A1917',
  mMuted: '#666158',
  mVermilion: '#C6492E',
  mVermilionTxt: '#A83B24',
  mPrussian: '#2B4C65',
  mVerdigris: '#2D6A58',
  mOxide: '#8F2D22',
  mOchre: '#A66E22',
};

export function hexToVec3(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function srgbToLin(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function hexToOklabVec3(hex) {
  const [r, g, b] = hexToVec3(hex);
  const lr = srgbToLin(r);
  const lg = srgbToLin(g);
  const lb = srgbToLin(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}
