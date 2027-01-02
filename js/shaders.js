/* Slip & Metal: every GLSL source, as plain strings. A classic script (not a module) so index.html still
   opens straight from disk; it loads first and the app reads window.SM_SHADERS.
   GL_H is the height chunk shared by the 2D material shader, the 3D mesh and the model export.
   fsComp(mesh) builds the material shader; mesh = true compiles the 3D view's variant (#define MESH). */
window.SM_SHADERS = (() => {
'use strict';

const VS_FULL = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1.,-1.), vec2(3.,-1.), vec2(-1.,3.));
out vec2 vUv;
void main(){ vec2 p = P[gl_VertexID]; vUv = p*.5+.5; gl_Position = vec4(p,0.,1.); }`;

const VS_STAMP = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aStamp;   // x, y, sigma, weight (doc px)
layout(location=2) in float aR;      // stroke radius at this stamp
uniform vec4 uRect;      // the part of the board the target covers, doc px (x, y, w, h): the whole board but for a pile
uniform float uMinSigma;
out vec2 vD; out float vW; out float vR;
void main(){
  float s = max(aStamp.z, uMinSigma);
  vD = aCorner * 3.2;
  vW = aStamp.w; vR = aR;
  vec2 p = aStamp.xy + aCorner * s * 3.2;
  vec2 c = (p - uRect.xy) / uRect.zw * 2. - 1.;
  gl_Position = vec4(c.x, -c.y, 0., 1.);
}`;
const FS_STAMP = `#version 300 es
precision highp float;
in vec2 vD; in float vW; in float vR;
uniform float uScale;
out vec4 o;
void main(){
  float d2 = dot(vD, vD);
  float k = exp(-.5*d2) * (1. - smoothstep(6.76, 10.24, d2));
  float f = vW * k * uScale;
  // radius weighted by radius (b / g): where a wedge's hair-thin end lies inside a fat blob, a plain average
  // would let the many thin stamps drag the blob's radius, and its height, down into a pit
  // alpha = density × form, with form .5 neutral; Flatten pulls it towards 0, Roll towards 1 (see FS_MOD)
  o = vec4(f, f * vR / 64., f * vR * vR / 4096., f * .5);
}`;
const FS_COPY = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D uSrc; out vec4 o;
void main(){ o = texture(uSrc, vUv); }`;
// one mip level from the one below: a bilinear read at each texel's centre, which is what generateMipmap gives
// here bit for bit (sampling only the level below, set as the texture's base and max level)
const FS_MIP = `#version 300 es
precision highp float; uniform highp sampler2D uSrc; uniform vec2 uDst; out vec4 o;
void main(){ o = textureLod(uSrc, gl_FragCoord.xy / uDst, 0.); }`;
const FS_ERASE = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D uSrc, uE; uniform float uInv; out vec4 o;
void main(){ vec4 f = texture(uSrc, vUv); float e = texture(uE, vUv).r * uInv; o = f * clamp(1. - e, 0., 1.); }`;
/* Flatten (uKind 0) and Roll (1): a stroke of the tool lays a soft mask (its stamps, like the eraser's) and
   reshapes the material under it instead of cutting it. Every channel is density-weighted, so material drawn
   later mixes in at its own weight, the way fresh clay pressed onto flattened clay is round again.
   Below the ridge (R < uA) density is bent by a power curve that leaves the ridge where it is and moves only
   the outline: a gaussian ridge's width scales by 1 / sqrt(p). Pools and merges (R >= uA) are left alone.
   - Flatten presses it down: p < 1 spreads the outline wider, and the form channel shrinks the bevel so the
     top goes low and flat, like a thumb pressing a ball of clay.
   - Roll rolls it between the palms: p > 1 draws the outline in, and the form channel takes the bevel to the
     full radius and lifts it a little (F3), so it comes out round all the way over.
   Mask: 1 under one pass of the tool, a little past 1 where it was held still (pressing longer goes deeper).
   Both act in proportion to how far the form can still go, so passes settle instead of compounding (a rope rolled
   ten times used to stand 4× as tall as it was wide); Roll's lift is read from the form in F3, not stored. */
const FS_MOD = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D uSrc, uE; uniform float uInv, uK, uA; uniform int uKind; out vec4 o;
void main(){
  vec4 f = texture(uSrc, vUv);
  float e = min(texture(uE, vUv).r * uInv / 2.2, 1.8);
  // untouched clay is passed through bit for bit: recomposing it (form × density) rounds the last bit, which
  // shifted the shading of a whole layer at every Roll or Flatten, and kept a stroke's first frame from being
  // drawn as a part
  if (f.r <= 0. || e <= 0.) { o = f; return; }
  e = smoothstep(0., 1., min(e, 1.)) + max(e - 1., 0.);
  float k = e * uK;
  float form = clamp(f.a / f.r, 0., 1.);
  // what's left to go: fresh clay (.5) gets the full pass, and each pass after it less, so going over and over
  // settles into a round rope (or a flat pad) instead of a fin; Roll on flattened clay, or Flatten on rolled,
  // gets more, and brings it back
  float kk = k * (uKind == 0 ? form : 1. - form) * 2.;
  float p = uKind == 0 ? 1. / (1. + .5 * kk) : 1. + .6 * kk, tgt = uKind == 0 ? 0. : 1.;
  float R = f.r * uInv, R2 = R < uA ? uA * pow(R / uA, p) : R, m = R2 / R;
  form = mix(form, tgt, clamp(.6 * k, 0., 1.));
  o = vec4(f.r * m, f.g * m, f.b * m, form * f.r * m);
}`;
/* Level: a merged stroke drawn mostly over clay already there (st.lv) smooths it instead of adding to it. Its
   stamps are drawn on their own (uE); the clay under it, blurred by about the stroke's radius (uB, FS_BLUR), takes
   the place of the clay as it was wherever the stroke covers it (ridges, creases and lumps soften, the volume
   only spreading), and the two then meet as a smooth max: hollows fill up to the stroke, nothing gets thicker
   than the thicker of the two, with a small fillet where they're equal. Every other channel is density-weighted. */
const FS_LEVEL = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D uSrc, uE, uB; uniform float uInv, uA, uJoin; out vec4 o;
void main(){
  vec4 f = texture(uSrc, vUv), n = texture(uE, vUv);
  float Rn = n.r * uInv;
  if (Rn <= 0.) { o = f; return; }
  // a stroke joining a cut end (uJoin): the higher of the two, unblurred, so a tube meeting its own cut comes out
  // the one tube. A soft max that never adds: each weighted by exp(30 R/A), so two equal heights stay that height,
  // and where one rises past the other the crease is rounded over about a tenth of the body
  if (uJoin > .5) { float Rf = f.r * uInv, m = max(Rf, Rn), wf = exp(30. * (Rf - m) / uA), wn = exp(30. * (Rn - m) / uA);
    float t = wn / (wf + wn), R = mix(Rf, Rn, t); vec3 xn = n.gba / n.r, xf = f.r > 0. ? f.gba / f.r : xn;
    o = vec4(R / uInv, mix(xf, xn, t) * (R / uInv)); return; }
  vec4 s = mix(f, texture(uB, vUv), smoothstep(.05 * uA, .7 * uA, Rn));
  // the blur may raise hollows and bring lumps down to a full body, never take a plain coil below it (a blur
  // across a coil lowers its crest: at the stroke's thin ends nothing would cover that)
  float Rs = max(s.r * uInv, min(f.r * uInv, uA));
  s *= Rs / max(s.r * uInv, 1e-6);
  float k = .3 * min(Rs, Rn), h = k > 0. ? max(k - abs(Rs - Rn), 0.) / k : 0.;
  float R = max(Rs, Rn) + h * h * k * .25;
  vec3 xn = n.gba / n.r, xs = s.r > 0. ? s.gba / s.r : xn;
  o = vec4(R / uInv, mix(xs, xn, Rn / max(Rs + Rn, 1e-6)) * (R / uInv));
}`;
// a 13-tap gaussian along uDir (one tap per uDir, sigma 3 taps): the two halves of FS_LEVEL's blur
const FS_BLUR = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D uSrc; uniform vec2 uDir; out vec4 o;
void main(){
  vec4 a = vec4(0.); float ws = 0.;
  for (int i = -6; i <= 6; i++) { float w = exp(-.5 * float(i * i) / 9.); a += w * texture(uSrc, vUv + uDir * float(i)); ws += w; }
  o = a / ws;
}`;
/* Shapes (28-shapes.js): an outline filled as a flat slab. Two draws measure it into one target: each piece of the
   outline as a quad, writing how far every texel near it is from it (red, kept with MIN), and the inside as a fan of
   triangles adding +1 or -1 by which way they face (alpha), so a texel is inside where that isn't 0. */
const VS_EDGE = `#version 300 es
layout(location=0) in vec2 aCorner; layout(location=1) in vec4 aSeg;
uniform vec4 uRect; uniform vec2 uOff; uniform float uReach; out vec2 vP; flat out vec4 vS;
void main(){
  vec2 a = aSeg.xy + uOff, b = aSeg.zw + uOff, d = b - a; float l = length(d); d = l > 1e-4 ? d / l : vec2(1., 0.);
  vP = mix(a, b, aCorner.x * .5 + .5) + (d * aCorner.x + vec2(-d.y, d.x) * aCorner.y) * uReach; vS = vec4(a, b);
  vec2 c = (vP - uRect.xy) / uRect.zw * 2. - 1.; gl_Position = vec4(c.x, -c.y, 0., 1.);
}`;
const FS_EDGE = `#version 300 es
precision highp float; in vec2 vP; flat in vec4 vS; out vec4 o;
void main(){ vec2 p = vP - vS.xy, d = vS.zw - vS.xy; o = vec4(vec3(length(p - d * clamp(dot(p, d) / max(dot(d, d), 1e-8), 0., 1.))), 0.); }`;
const VS_FAN = `#version 300 es
layout(location=0) in vec2 aP; uniform vec4 uRect; uniform vec2 uOff;
void main(){ vec2 c = (aP + uOff - uRect.xy) / uRect.zw * 2. - 1.; gl_Position = vec4(c.x, -c.y, 0., 1.); }`;
const FS_FAN = `#version 300 es
precision highp float; uniform float uW; out vec4 o; void main(){ o = vec4(vec3(1e4), gl_FrontFacing ? uW : -uW); }`;
/* That distance as a field like any stroke's: the density a bead uRad in radius would have so far in from its rim, held
   at the ridge past it, so the bevel (GL_H) runs round the rim and the rest is level. Laid over what's there, the
   higher of the two wins and nothing adds up; a cut (uCut) is the same with inside and outside swapped, the lower winning. */
const FS_SLAB = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D uSrc, uE; uniform float uInv, uA, uRad; uniform int uCut; out vec4 o;
void main(){
  vec4 f = texture(uSrc, vUv), e = texture(uE, vUv);
  float d = abs(e.a) > .5 ? e.r : -e.r, Rf = f.r * uInv;
  if (uCut == 1) d = -d;
  float q = 1. - clamp(d / uRad, -1.2, 1.), R = d < -1.2 * uRad ? 0. : pow(uA, 1. - q * q);
  if (uCut == 1) { o = R < Rf ? f * (R / Rf) : f; return; }
  o = R > 0. && R >= Rf ? vec4(1., uRad / 64., uRad * uRad / 4096., .5) * (R / uInv) : f;
}`;
/* A shape joined to strokes (fillInto in 28-shapes): it fills in up to them at their own height, with no rim or groove
   between. Beside its outline (uE red, alpha) it has a level part (green, and 64ths of alpha), which runs to the middle of
   the strokes round it: there it's as high as they are, and past it falls away as they do. uH is the radius (so the
   height) that takes, a small picture over uHR (doc px), read smoothly. What stood higher inside comes level with it. */
const FS_FILL = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D uSrc, uE, uH; uniform float uInv, uA, uRad; uniform vec4 uRect, uHR; uniform vec2 uOff; out vec4 o;
float radAt(vec2 p){
  vec2 n = vec2(textureSize(uH, 0)), q = clamp((p - uHR.xy) / uHR.zw, 0., 1.) * n - .5, i = floor(q), f = q - i;
  vec2 a = (1. - f) * (1. - f) * (1. - f) / 6., b = (4. - 6. * f * f + 3. * f * f * f) / 6., d = f * f * f / 6., c = 1. - a - b - d;
  vec2 g0 = a + b, g1 = c + d, h0 = (i - .5 + b / g0) / n, h1 = (i + 1.5 + d / g1) / n;
  return g0.y * (g0.x * texture(uH, h0).r + g1.x * texture(uH, vec2(h1.x, h0.y)).r) + g1.y * (g0.x * texture(uH, vec2(h0.x, h1.y)).r + g1.x * texture(uH, h1).r);
}
void main(){
  vec4 f = texture(uSrc, vUv), e = texture(uE, vUv);
  float wq = floor(e.a / 64. + .5), w = e.a - 64. * wq, R0 = f.r * uInv, r = uRad, d = clamp((abs(w) > .5 ? e.r : -e.r) / uRad, -1.2, 1.), t = d;
  if (uHR.z > 0.) {
    r = radAt(vec2(uRect.x + vUv.x * uRect.z, uRect.y + (1. - vUv.y) * uRect.w) - uOff);
    float q = clamp((abs(wq) > .5 ? e.g : -e.g) / r, -2.2, 1.);
    t = max(t, min(1. + q, 1.)); d = max(d, q);
  }
  float Rf = mix(R0, min(R0, uA), smoothstep(0., 1., d)), R = t <= -1.2 ? 0. : pow(uA, 1. - (1. - t) * (1. - t)), up = R - Rf;
  if (up <= 0.) { o = R0 > 0. ? f * (Rf / R0) : f; return; }
  vec3 xn = vec3(r / 64., r * r / 4096., .5), xf = R0 > 0. ? f.gba / f.r : xn;
  o = vec4(1., mix(xf, xn, smoothstep(0., .1 * uA, up) * (1. - smoothstep(.05 * uA, uA, R0)))) * (R / uInv);
}`;
/* Scene light. Everything on the board shares one key light and one sky. Three small buffers (half the field's
   resolution, in the board's uv) carry what a single layer can't know on its own:
   - heights: every visible layer's height summed (doc px), mipmapped, so blurred heights are one fetch away;
   - colours: the backdrop with each layer's colour laid over it, mipmapped: what a surface sees around it,
     for bounce light (red clay warms the paper beside it, green paper tints the clay's lower walls);
   - light: per texel, how much of the key light gets through (cast shadow) and how open the sky is (occlusion).
   The ground and every layer read them back in one or two fetches. */
const PAPER_GLSL = `
float phash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float pnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(phash(i), phash(i+vec2(1,0)), f.x), mix(phash(i+vec2(0,1)), phash(i+vec2(1,1)), f.x), f.y); }
float pfbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * pnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
// paper at doc px p: xy = slope of the sheet (for its normal), z = tone (multiplies the colour)
vec3 paper(vec2 p, int kind, float seed){
  if (kind == 0) return vec3(0., 0., 1.);
  vec2 s = vec2(seed * 7.1, seed * 3.3);
  float e = .7;
  // formation: the cloudy unevenness of pulp, and short fibres at ~1 px
  float form = pfbm(p / 11. + s) - .5;
  float fib = pnoise(vec2(p.x * .9 + p.y * .4, p.y * .9 - p.x * .4) / 1.3 + s) - .5;
  float tone = 1. + form * .07 + fib * .035 + (phash(floor(p * 1.1) + s) - .5) * .025;
  // tooth: the grain the light rakes across
  vec2 g = vec2(pnoise((p + vec2(e, 0.)) / 2. + s) - pnoise((p - vec2(e, 0.)) / 2. + s),
                pnoise((p + vec2(0., e)) / 2. + s) - pnoise((p - vec2(0., e)) / 2. + s)) * .065;
  // cockle: a sheet is never quite flat
  float c0 = pfbm(p / 260. + s * .1);
  g += vec2(pfbm((p + vec2(9., 0.)) / 260. + s * .1) - c0, pfbm((p + vec2(0., 9.)) / 260. + s * .1) - c0) * .55;
  return vec3(g, tone);
}`;
/* Reading the scene light (see FS_LIGHT), shared by the ground, the layers and the light buffer itself.
   Occlusion is computed right where it's needed from the blurred heights: trilinear mips are smooth, so it
   never traces the half-res grid. The cast shadow comes from the light buffer, which holds two values per
   texel: the light on top of whatever stands there (r, at height b) and the light at paper level, ignoring
   what stands on that very spot (g). Every point reads r from the texels whose height matches its own: read
   plainly, a stroke's rim would take the paper's shadow and the paper beside it the stroke's (a dark outline,
   jagged on the half-res grid). Where none matches, it takes g. */
const SCENE_GLSL = `
uniform sampler2D uSH;
uniform float uTexDoc;        // doc px per scene texel
uniform vec3 uSL;             // towards the key light, doc frame (y down)
uniform float uSoft;          // tan of the light's angular radius
uniform float uReach;         // the longest a shadow can fall (doc px)
uniform int uSteps;           // 0: no cast shadow
uniform vec2 uLBTexel;
float shash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// how open the sky is at height z: how far the blurred heights around rise above it, from contact to broad
float sceneAO(vec2 uv, float z){
  float occ = 0., ws = 0.;
  // from the second level up, each ramping over twice its own width: finer, or saturating within a texel,
  // the contact band follows the half-res texel staircase along every diagonal outline
  for (int l = 2; l <= 7; l++) {
    float fl = float(l), r = uTexDoc * exp2(fl) * 1.6, w = 1.8 / (fl - .5);
    occ += w * smoothstep(0., 1., (textureLod(uSH, uv, fl).r - z) / r); ws += w;
  }
  // eased, never clipped: a clipped floor reads as a flat dark band hugging every outline
  return 1. - .62 * (1. - exp(-2.4 * occ / ws));
}
// the key light reaching height z at uv: march towards the light over the summed heights. The ray's closest
// pass over anything in the way, over how far along it is, is the penumbra: wide far from the occluder, sharp
// where it touches. Further out it reads blurrier heights, as a cone from a light of real size would.
float sceneVis(vec2 uv, float z, int steps, float j, vec2 docSz, float t0){
  if (steps <= 0) return 1.;
  vec2 duv = normalize(vec2(uSL.x, -uSL.y) + 1e-6) / docSz;
  float tanE = uSL.z / max(length(uSL.xy), 1e-4), n = float(steps), vis = 1.;
  for (int i = 0; i < 64; i++) {
    if (i >= steps) break;
    float f = (float(i) + j) / n;
    float t = uTexDoc * t0 + uReach * f * f;
    vec2 q = uv + duv * t;
    if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) break;
    float lod = clamp(log2(max(t * uSoft * .6 / uTexDoc, 1.)), 0., 4.);
    vis = min(vis, (z + t * tanE - textureLod(uSH, q, lod).r + uTexDoc * .35) / (t * uSoft));
    if (vis <= 0.) break;
  }
  vis = clamp(vis, 0., 1.);
  return vis * vis * (3. - 2. * vis);
}
float keyVis(sampler2D lb, vec2 uv, float z){
  if (uSteps <= 0) return 1.;
  vec2 p = uv / uLBTexel - .5, f = fract(p), b = (floor(p) + .5) * uLBTexel;
  vec4 s00 = texture(lb, b), s10 = texture(lb, b + vec2(uLBTexel.x, 0.)), s01 = texture(lb, b + vec2(0., uLBTexel.y)), s11 = texture(lb, b + uLBTexel);
  vec4 w = vec4((1. - f.x) * (1. - f.y), f.x * (1. - f.y), (1. - f.x) * f.y, f.x * f.y)
         * exp(-abs(vec4(s00.b, s10.b, s01.b, s11.b) - z) / (2. + z * .15));
  float ws = w.x + w.y + w.z + w.w;
  if (ws < .01) return texture(lb, uv).g;     // none at this height (paper tucked under an outline): paper level
  return dot(vec4(s00.r, s10.r, s01.r, s11.r), w) / ws;
}`;
const FS_BG = `#version 300 es
precision highp float; in vec2 vUv;
uniform vec3 uBg; uniform int uImg; uniform sampler2D uTex; uniform vec4 uView; uniform vec2 uDoc, uOrg;   // uOrg: where the tile starts on the endless sheet, doc px
uniform vec4 uImgR; uniform float uOp;  // uImg 1: an image layer instead of the paper, where it lies as parts of the tile, from its top left, and its opacity

uniform int uPaper; uniform float uSeed;
uniform int uLit;                       // 1: the scene buffers are there to read
uniform sampler2D uLB, uSA;
uniform vec3 uKeyC, uSkyC, uOpenC;
uniform float uBleedLod, uShade;
uniform int uClear;                     // a transparent board: only the shade, as darkness
out vec4 o;
${PAPER_GLSL}
${SCENE_GLSL}
void main(){
  vec2 uv = uView.xy + vUv * uView.zw;       // uView: the part of the board on the canvas (all of it, but in close-up)
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) { o = vec4(0.); return; }
  vec3 c = uBg; float a = 1.;
  if (uImg == 1) {
    vec2 q = (vec2(uv.x, 1. - uv.y) - uImgR.xy) / uImgR.zw; vec4 t = texture(uTex, q);
    if (any(lessThan(q, vec2(0.))) || any(greaterThan(q, vec2(1.)))) { o = vec4(0.); return; }
    c = t.rgb; a = t.a * uOp;
  }
  if (uLit == 0 && uPaper == 0) { o = uClear == 1 ? vec4(0.) : vec4(c, 1.) * a; return; }
  vec2 doc = vec2(uv.x, 1. - uv.y) * uDoc + uOrg;
  vec3 pp = paper(doc, uPaper, uSeed);
  vec3 alb = pow(c, vec3(2.2)) * pp.z;
  vec3 N = normalize(vec3(-pp.xy, 1.));
  float vis = 1., ao = 1.;
  vec3 bounce = vec3(0.);
  if (uLit == 1) {
    vis = keyVis(uLB, uv, 0.);
    float a0 = sceneAO(uv, 0.);
    ao = mix(1., a0, uShade);
    // light thrown back by whatever stands close by, in its colour
    bounce = textureLod(uSA, uv, uBleedLod).rgb * (1. - a0) * .45 * uShade * uOpenC;
  }
  vec3 E = uKeyC * max(dot(N, uSL), 0.) * vis + uSkyC * ao + bounce;
  if (uClear == 1) { o = vec4(0., 0., 0., 1. - clamp(dot(E / uOpenC, vec3(.2126, .7152, .0722)), 0., 1.)); return; }
  vec3 col = alb * E / uOpenC;
  col = col / (1. + max(col - 1., 0.));
  o = vec4(pow(max(col, 0.), vec3(1. / 2.2)), 1.) * a;
}`;

/* A reference image: a picture laid over the board at its own place and size (uRect: x, y, w, h as parts of the
   board, from the top left), at uOp opacity, never lit. An image layer lying over strokes is drawn with it too. */
const FS_REF = `#version 300 es
precision highp float; in vec2 vUv;
uniform sampler2D uTex; uniform vec4 uView, uRect; uniform float uOp;
out vec4 o;
void main(){
  vec2 uv = uView.xy + vUv * uView.zw, d = (vec2(uv.x, 1. - uv.y) - uRect.xy) / uRect.zw;
  if (d.x < 0. || d.y < 0. || d.x > 1. || d.y > 1.) { o = vec4(0.); return; }
  vec4 c = texture(uTex, d);
  o = vec4(c.rgb, 1.) * c.a * uOp;
}`;

/* The material shader. The field texture holds R = summed gaussian density, G = density × radius, B = density × radius²
   (the local radius is B / G, so thin stamps can't drag a fat one's radius down).
   Surface = where R > 1. From R we recover the distance to the silhouette, then build the height as a
   quarter-circle bevel of radius Edge: thin lines come out round, wide pools and merges go flat on top,
   like a liquid held by surface tension (the reference brushes' puddles).
   The height is shared with the 3D view's mesh and the model export, so it lives in its own chunk. */
const GL_H = `
precision highp sampler2D;
uniform sampler2D uField;
uniform float uInv, uA, uBevel, uBulge, uPipe;
uniform float uFlat;      // 1 for a layer of shapes (28-shapes.js): level on top, standing on the board with no hidden lower half
uniform vec2 uDoc;
// x = summed density R, y = the local radius (doc px)
// z = form, -1 (flattened) .. 0 (as drawn) .. 1 (rolled); a small dead zone absorbs half-float rounding, so
// anything never touched by Flatten or Roll shades exactly as before
// A stacked pile's field covers only its own part of the board: uFRect is that part in uv (x, y, w, h), and
// zero for a field of the whole board, which then reads exactly as it always did
uniform vec4 uFRect;
vec3 F3(vec2 uv){
  if (uFRect.z > 0.) { uv = (uv - uFRect.xy) / uFRect.zw; if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) return vec3(0.); }
  vec4 t = texture(uField, uv);
  float fm = t.r > 1e-6 ? clamp(t.a / t.r * 2. - 1., -1., 1.) : 0.;
  fm = sign(fm) * max(abs(fm) - .03, 0.) / .97;
  if (uFlat > .5) fm = min(fm, 0.);      // a slab has no round to be rolled to
  // rolled clay stands a little taller: up to 22% at full Roll, read from the form so it can't build up pass on pass
  return vec3(t.r * uInv, t.b / max(t.g, 1e-7) * 64. * (1. + .22 * max(fm, 0.)), fm); }
vec2 F(vec2 uv){ return F3(uv).xy; }
// the bevel under Flatten (a low flat top) and Roll (the full radius: round all the way over)
float bev(float rad, float fm){ float b = min(rad, uBevel); return max(fm < 0. ? b * mix(1., .22, -fm) : mix(b, rad, fm), .5); }
float lnA;
// 0 at the silhouette, 1 on the ridge of a lone line (exact for a straight gaussian ridge)
float innerE(float R){ return R >= uA ? 1. : 1. - sqrt(max(log(uA / R) / lnA, 0.)); }
/* Piping (clay): where material piles up (density past a lone bead's peak, as at a held pen, or where strokes
   cross), the bead's own curve carries on upward. A lone bead is B·sqrt(1 + u), u = ln(R / uA) / lnA, from its
   silhouette (u = -1) to its ridge (u = 0); past the ridge it keeps going as B·sqrt(1 + u + p·u²), so the slope
   where it starts is the bead's (no crease) and nothing ever levels off. A held pen's pool is one gaussian, so
   u falls off with the square of the distance and its top is round all the way over: a mound of clay, not
   a puddle under glass. It used to ease towards a ceiling (uPipe radii more), which flattened every pool and
   every scribbled fill into the same plateau. p grows with Bulge (uPipe); 0 is the bead's plain curve. */
float dome(float over, float B){ float u = log(1. + over) / lnA; return B * (sqrt(1. + u + .8 * uPipe * u * u) - 1.); }
float H(vec2 uv){
  vec3 f = F3(uv);
  if (f.x <= 1.) return 0.;
  float rad = f.y;
  float over = max(f.x / uA - 1., 0.);
  float B = bev(rad, f.z);
  if (uPipe > 0.) { float t = min(innerE(f.x) * rad / B, 1.); return B * sqrt(1. - (1. - t) * (1. - t)) + dome(over, B); }
  float d = innerE(f.x) * rad + over * rad * .6;
  float t = min(d / B, 1.);
  return B * sqrt(1. - (1. - t) * (1. - t)) + uBulge * rad * min(over, 1.2) * .3;
}
// 0 at the board's edge, 1 a bevel's width in: a stroke that runs off the board closes there like at its outline
float edgeT(vec2 uv){ vec2 d = min(uv, 1. - uv) * uDoc; return clamp(min(d.x, d.y) / uBevel, 0., 1.); }
// clay's cap at the board's edge: none past a bevel's width in, so piled clay isn't cut off (the others keep
// theirs everywhere, as they always had)
float edgeCap(float te, float c){ return te < 1. ? c * (1. - (1. - te) * (1. - te)) : 1e9; }
/* The same form for geometry. The bevel above meets the board with a vertical wall, which a grid can't follow:
   one vertex outside, the next already high, and the silhouette lands at a different height in every cell
   (a comb along each stroke once tilted). Here the wall has a finite slope and carries on below the board
   outside the stroke (the distance is signed), so every triangle crosses zero right at the silhouette. */
float Hg(vec2 uv){
  vec3 f = F3(uv);
  if (f.x <= .02) return -2. * uBevel;
  float rad = f.y;
  float over = max(f.x / uA - 1., 0.);
  float B = bev(rad, f.z);
  float te = edgeT(uv);
  if (uPipe > 0.) { float t = clamp(innerE(f.x) * rad / B, -1., 1.);
    return min(B * (t < 0. ? 2. * t : 1. - (1. - t) * (1. - t)) + dome(over, B), edgeCap(te, max(uBevel, B))); }
  float t = clamp((innerE(f.x) * rad + over * rad * .6) / B, -1., 1.);
  return min(B * (t < 0. ? 2. * t : 1. - (1. - t) * (1. - t)) + uBulge * rad * min(over, 1.2) * .3, max(uBevel, B) * (1. - (1. - te) * (1. - te)));
}
// the bevel, also closed off at the board's edge (for the 3D view's shading)
// (the cap is the bevel, or the full radius where Roll took it there; never lower than before)
float Hc(vec2 uv){ float te = edgeT(uv); if (te >= 1. && uPipe > 0.) return H(uv); vec3 f = F3(uv); return min(H(uv), te < 1. || uPipe <= 0. ? max(uBevel, bev(f.y, f.z)) * sqrt(1. - (1. - te) * (1. - te)) : 1e9); }`;

/* One visible layer into the scene buffers: its surface (uMode 0), its colour where it covers (1), the backdrop
   the colours start from (2), or what it will stand on (3). A layer stands on the layers below blurred over about
   its own radius, so a snake laid across another drapes over it and down, instead of stepping off a cliff (and
   shadowing itself where it does). Its surface is laid over the heights so far like paint: where it covers,
   the top is its base plus its own height. */
const FS_SCENE = `#version 300 es
precision highp float; in vec2 vUv;
${GL_H}
uniform int uMode; uniform float uK, uLift, uLod; uniform vec3 uCol; uniform int uImg; uniform sampler2D uTex;
uniform sampler2D uBase; uniform vec4 uBaseCh, uImgR;
out vec4 o;
void main(){
  if (uMode == 2) {      // the paper, or (uImg) an image layer over it at uK opacity, straight alpha
    if (uImg == 0) { o = vec4(pow(uCol, vec3(2.2)), 1.); return; }
    vec2 q = (vec2(vUv.x, 1. - vUv.y) - uImgR.xy) / uImgR.zw; vec4 t = textureLod(uTex, q, 0.);
    o = any(lessThan(q, vec2(0.))) || any(greaterThan(q, vec2(1.))) ? vec4(0.) : vec4(pow(t.rgb, vec3(2.2)), t.a * uK); return; }
  if (uMode == 3) { o = vec4(textureLod(uTex, vUv, uLod).r); return; }
  lnA = log(uA);
  // a rolled snake of clay is a whole cylinder lying on the board: what we see is its upper half, standing on a
  // lower half that's tucked out of sight. uLift adds that hidden half (one radius) so it casts like one.
  if (uMode == 0) { vec2 f = F(vUv); float on = step(1., f.x);         // a clean step: a texel is ground or stroke, never between
    float top = (H(vUv) + uLift * f.y) * uK + dot(texture(uBase, vUv), uBaseCh);
    o = vec4(top * on, 0., 0., on); return; }
  float a = clamp((F(vUv).x - 1.) * 3. + .5, 0., 1.);
  o = vec4(uCol * a, a);
}`;
// the light buffer: per scene texel, the key light on top of whatever stands there (r), at paper level (g), that height (b)
const FS_LIGHT = `#version 300 es
precision highp float; in vec2 vUv;
uniform vec2 uDoc;
${SCENE_GLSL}
out vec4 o;
void main(){
  float z0 = textureLod(uSH, vUv, 0.).r, j = shash(gl_FragCoord.xy);
  // paper texels start a texel and a half out: on the half-res grid every outline is a staircase, and a paper
  // texel tucked into one of its steps would otherwise shadow itself on the stroke right beside it (dots)
  float top = sceneVis(vUv, z0, uSteps, j, uDoc, z0 > .5 ? .8 : 1.5);
  // at paper level under a stroke, start the ray past the stroke's own edge: what reaches the paper just beside it
  o = vec4(top, z0 > .5 ? sceneVis(vUv, 0., uSteps, j, uDoc, 4.) : top, z0, 1.);
}`;
// mesh = the 3D view: V comes from the real camera, after a depth pass (FS_DEPTH) has laid down what's in front
/* Left out of the 3D mesh: triangles lying flat on the seam outside the stroke (both halves have the same ones, so
   what's left still closes), and any that web across a narrow gap or a tight corner. */
const OFF_MESH = `bool offMesh(float R, float rad){ return (vH <= 0. && fwidth(vH) <= 0. && R < 1.) || innerE(R) * rad < -uStep.x * uDoc.x * .4; }`;
// brush: which material (as uBrush), fixed when the shader is compiled. One shader holding all four ran at the speed of the
// heaviest; 3D shades far more, so there each material gets its own (meshFor)
const fsComp = (mesh, brush) => `#version 300 es
precision highp float;
${mesh ? '#define MESH' : ''}
in vec2 vUv;
#ifdef MESH
in vec3 vP; in float vH;
uniform vec3 uCam;
// the shadows pieces throw on each other: the depth map seen from the board's light, read plain and compared
uniform highp sampler2D uSunD; uniform highp sampler2DShadow uSunC; uniform mat4 uSunM; uniform vec3 uSunL; uniform float uSunOn, uSunR, uSunSoft; uniform mat3 uRot; uniform float uSide, uDepth; uniform vec2 uStep;
// textures are sampled at the surface's 3D position (TX), and every direction is turned into the room (OW)
#define TX vec3
#define OW(v) (uRot * (v))
#define SPECK .4
#else
#define TX vec2
#define OW(v) (v)
#define SPECK .2
uniform vec4 uView;   // the part of the board on the canvas: (0,0,1,1) but in close-up
#endif
${GL_H}
uniform vec2 uRes, uOrg;      // uOrg: where the tile starts on the endless sheet, doc px
uniform float uVol;
uniform vec3 uL; uniform float uFill, uExpo;
${brush == null ? 'uniform int uBrush;' : `const int uBrush = ${brush};`}
uniform vec3 uC0, uC1, uC2;
uniform float uGloss, uShine, uBreak, uSpeckle, uGrain, uRough, uContrast, uIri, uShadow, uShadowDist, uSeed, uSky, uRim;
uniform float uPits, uFacets, uDScale, uRelief, uGlow, uMetal;
// scene light (FS_LIGHT): uLit 0 = none, 1 = shadow and occlusion, 2 = occlusion only (the 3D view, where the
// room's light turns with the camera and a shadow baked on the board would point the wrong way)
uniform int uLit; uniform sampler2D uLB, uSA; uniform vec3 uKeyC, uSkyC, uOpenC, uBgC; uniform float uEnvLod, uShade;
uniform sampler2D uBase; uniform vec4 uBaseCh;      // what this layer stands on: the layers below, summed (one channel)
out vec4 o;
${SCENE_GLSL}
${mesh ? OFF_MESH : ''}
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
/* integer hash for lattice features. A float hash of (cell + offset + seed) can differ by a rounding step
   depending on which neighbouring pixel cell evaluates it (Metal's fast-math reassociates), and that
   clips craters along cell lines. Integers hash identically from every side. */
float ihash(ivec2 c, int k){
  uvec2 q = uvec2(c + ivec2(k * 7919, k * 104729)) * uvec2(1597334673u, 3812015801u);
  return float(((q.x ^ q.y) * 1597334673u) >> 8) / 16777216.;
}
vec2 ihash2(ivec2 c, int k){ return vec2(ihash(c, k), ihash(c, k + 31)); }
// value noise with its analytic gradient (x = value, yz = d/dp)
vec3 noised(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.-2.*f), du = 6.*f*(1.-f);
  float a = hash(i), b = hash(i+vec2(1,0)), c = hash(i+vec2(0,1)), d = hash(i+vec2(1,1));
  return vec3(a + (b-a)*u.x + (c-a)*u.y + (a-b-c+d)*u.x*u.y, du * (vec2(b-a, c-a) + (a-b-c+d)*u.yx)); }

/* Stone relief, after Illustrator's Comet Pit Surface and Ominous Obsidian. Every layer returns
   height (doc px) and its gradient, so it adds straight onto the inflate's normal with no extra taps. */
// craters: some cells hold a steep-walled bowl with a raised lip. w = how deep inside a bowl (0..1)
vec4 craters(vec2 p, float cs, float dens, float depth, int s){
  vec2 g = p / cs, f = fract(g);
  ivec2 i = ivec2(floor(g));
  vec4 acc = vec4(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 id = i + ivec2(x, y);
    vec2 o = vec2(x, y);
    float on = step(ihash(id, s + 7), dens);
    vec2 d = f - o - (.15 + .7 * ihash2(id, s));
    float r = mix(.2, .55, ihash(id, s + 3));
    float l = length(d), u = l / r, inb = step(u, 1.);
    float lip = exp(-(u - 1.) * (u - 1.) / .05);
    float hh = inb * (.5 * (u*u + u*u*u*u) - 1.) + .28 * lip;
    float dh = inb * (u + 2. * u*u*u) - .28 * lip * 2. * (u - 1.) / .05;
    acc.x += on * hh * r * cs * depth;
    acc.yz += on * dh * depth * d / max(l, 1e-4);
    acc.w = max(acc.w, on * inb * (1. - u*u));
  }
  return acc;
}
// conchoidal fracture: each cell is a shallow elongated scoop (height ∝ squared distance to its centre),
// so neighbouring scoops meet in sharp ridges, with faint rings like a struck flint. w = 0 at a scoop centre.
// The metric only ever stretches (e ≥ 1, capped at 1.6), which keeps the true nearest scoop inside a 5×5 search:
// a narrower search lets a far, stretched scoop win in some cells and not others, leaving straight seams.
vec4 scoops(vec2 p, float cs, float depth, int s){
  vec2 g = p / cs, f = fract(g);
  ivec2 i = ivec2(floor(g));
  float d1 = 99.; vec2 v1 = vec2(0.), tl = vec2(0.);
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    ivec2 id = i + ivec2(x, y);
    vec2 o = vec2(x, y);
    vec2 d = f - o - (.1 + .8 * ihash2(id, s));
    float an = ihash(id, s + 9) * 6.2832, e = mix(1., 1.6, ihash(id, s + 5));
    mat2 Rm = mat2(cos(an), sin(an), -sin(an), cos(an));
    vec2 q = Rm * d; q.x *= e;
    float dd = dot(q, q);
    if (dd < d1) { d1 = dd; v1 = 2. * transpose(Rm) * vec2(q.x * e, q.y); tl = ihash2(id, s + 13) * 2. - 1.; }
  }
  // each chip is a gently dished plane with its own tilt, so whole facets flash at once like struck glass
  float sq = sqrt(d1) + 1e-4, ring = .0015 * cs * depth;
  vec2 gr = v1 * depth * .55 + tl * depth * .9 + ring * cos(sq * 22.) * 22. * v1 / (2. * sq) / cs;
  return vec4(d1 * cs * depth + ring * sin(sq * 22.), gr, d1);
}
vec3 stoneRelief(vec2 p, out float cav, out float bite){
  float sc = uDScale, s = uSeed * 7.;
  int si = int(uSeed * 97.);
  vec3 r = vec3(0.); cav = 0.; bite = 0.;
  if (uPits > 0.) {
    // warp the crater lattice so bowls come out lumpy and irregular rather than machined circles
    vec2 wq = p / (14. * sc) + s;
    vec2 cp = p + 6. * sc * (vec2(fbm(wq), fbm(wq + 8.3)) - .5);
    vec4 a = craters(cp, 58. * sc, .6 * uPits, .8, si);
    vec4 b = craters(cp + 31.7, 21. * sc, .45 * uPits, .7, si + 101);
    vec4 c = craters(cp + 77.1, 6. * sc, .22 * uPits, 1.1, si + 211);
    r += a.xyz + b.xyz + c.xyz;
    cav = max(max(a.w, b.w * .85), c.w);
    bite += uPits * .45 * max(a.w, b.w * .6);
  }
  if (uFacets > 0.) {
    vec2 wp = p + 12. * sc * (vec2(vnoise(p / (70. * sc) + s), vnoise(p / (70. * sc) + s + 5.2)) - .5);
    vec4 a = scoops(wp, 90. * sc, .55 * uFacets, si + 307);
    vec4 b = scoops(wp + 13.3, 30. * sc, .3 * uFacets, si + 401);
    r += a.xyz + b.xyz * .3;
    bite += uFacets * .3 * (1. - smoothstep(0., .3, a.w));
  }
  if (uGrain > 0.) {                                                // grit: a few octaves of fine pocking
    float fq = 1. / (5. * sc), amp = 1.8 * sc * uGrain;
    for (int k = 0; k < 4; k++) { vec3 n = noised(p * fq + s + float(k) * 13.7); r += vec3(n.x * amp, n.yz * amp * fq); fq *= 2.1; amp *= .5; }
  }
  return r * vec3(uRelief, uRelief, uRelief);
}
// a small studio for glossy stone: one softbox along the light, a long strip, a faint card opposite, dim ceiling
float stoneEnv(vec3 Rr, vec3 L, float g){
  float key = smoothstep(mix(.55, .93, g), mix(.75, .975, g), dot(Rr, L));
  vec2 Lxy = normalize(L.xy + 1e-5);
  float az = dot(normalize(Rr.xy + 1e-5), Lxy);
  float strip = (1. - smoothstep(0., mix(.3, .05, g), abs(Rr.z - L.z))) * smoothstep(.3, .9, az);
  float card = smoothstep(.2, .9, -az) * (1. - smoothstep(0., .3, abs(Rr.z - .35))) * .15;
  return key * 1.6 + strip * .7 + card + .025 * max(Rr.z, 0.) + .004;   // dark floor: steep walls stay black
}

#ifdef MESH
/* Solid versions for the 3D view. The 2D patterns live in the drawing's plane, so on a tilted wall they
   smear straight down it like a slit-scan. These live in space: the surface slices through them, so pits,
   chips, grit and speckle look the same on a top, a wall or the back. */
float hash(vec3 p){ p = fract(p * vec3(123.34, 456.21, 789.92)); p += dot(p, p.yzx + 45.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
float ihash(ivec3 c, int k){
  uvec3 q = uvec3(c + ivec3(k * 7919, k * 104729, k * 15485863)) * uvec3(1597334673u, 3812015801u, 2798796415u);
  return float(((q.x ^ q.y ^ q.z) * 1597334673u) >> 8) / 16777216.;
}
vec3 ihash3(ivec3 c, int k){ return vec3(ihash(c, k), ihash(c, k + 31), ihash(c, k + 57)); }
// value noise with its analytic gradient (x = value, yzw = d/dp)
vec4 noised(vec3 x){ vec3 i = floor(x), f = fract(x), u = f*f*(3.-2.*f), du = 6.*f*(1.-f);
  float a = hash(i), b = hash(i+vec3(1,0,0)), c = hash(i+vec3(0,1,0)), d = hash(i+vec3(1,1,0));
  float e = hash(i+vec3(0,0,1)), g = hash(i+vec3(1,0,1)), hh = hash(i+vec3(0,1,1)), k = hash(i+vec3(1,1,1));
  float k1 = b-a, k2 = c-a, k3 = e-a, k4 = a-b-c+d, k5 = a-c-e+hh, k6 = a-b-e+g, k7 = -a+b+c-d+e-g-hh+k;
  return vec4(a + k1*u.x + k2*u.y + k3*u.z + k4*u.x*u.y + k5*u.y*u.z + k6*u.z*u.x + k7*u.x*u.y*u.z,
    du * vec3(k1 + k4*u.y + k6*u.z + k7*u.y*u.z, k2 + k5*u.z + k4*u.x + k7*u.z*u.x, k3 + k6*u.x + k5*u.y + k7*u.x*u.y)); }
// craters as spherical bowls in a 3D lattice: a surface passing through one at any depth shows a pit of that size.
// Centres stay in the middle half of their cell and bowls (with lip) reach .63 of a cell, so only the 2×2×2
// cells on this point's side can touch it: 8 lookups instead of 27.
vec4 craters(vec3 p, float cs, float dens, float depth, int s, out float w){
  vec3 g = p / cs, fl = floor(g), f = g - fl;
  ivec3 i = ivec3(fl), o0 = ivec3(step(.5, f)) - 1;
  vec4 acc = vec4(0.); w = 0.;
  for (int z = 0; z <= 1; z++) for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) {
    ivec3 oc = o0 + ivec3(x, y, z), id = i + oc;
    float on = step(ihash(id, s + 7), dens);
    vec3 d = f - vec3(oc) - (.25 + .5 * ihash3(id, s));
    float r = mix(.2, .45, ihash(id, s + 3));
    float l = length(d), u = l / r, inb = step(u, 1.);
    float lip = exp(-(u - 1.) * (u - 1.) / .05);
    float hh = inb * (.5 * (u*u + u*u*u*u) - 1.) + .28 * lip;
    float dh = inb * (u + 2. * u*u*u) - .28 * lip * 2. * (u - 1.) / .05;
    acc.x += on * hh * r * cs * depth;
    acc.yzw += on * dh * depth * d / max(l, 1e-4);
    w = max(w, on * inb * (1. - u*u));
  }
  return acc;
}
// conchoidal chips: 3D Voronoi cells, each a dished plane with its own tilt. w = squared distance to the centre
vec4 scoops(vec3 p, float cs, float depth, int s, out float w){
  vec3 g = p / cs, f = fract(g);
  ivec3 i = ivec3(floor(g));
  float d1 = 99.; vec3 v1 = vec3(0.), tl = vec3(0.);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 id = i + ivec3(x, y, z);
    vec3 d = f - vec3(x, y, z) - (.1 + .8 * ihash3(id, s));
    float dd = dot(d, d);
    if (dd < d1) { d1 = dd; v1 = 2. * d; tl = ihash3(id, s + 13) * 2. - 1.; }
  }
  float sq = sqrt(d1) + 1e-4, ring = .0015 * cs * depth;
  w = d1;
  return vec4(d1 * cs * depth + ring * sin(sq * 22.), v1 * depth * .55 + tl * depth * .9 + ring * cos(sq * 22.) * 22. * v1 / (2. * sq) / cs);
}
vec4 stoneRelief(vec3 p, out float cav, out float bite){
  float sc = uDScale, s = uSeed * 7.;
  int si = int(uSeed * 97.);
  vec4 r = vec4(0.); cav = 0.; bite = 0.;
  if (uPits > 0.) {
    vec3 wq = p / (14. * sc) + s;                     // two octaves of warp are plenty for lumpy rims
    vec3 cp = p + 6. * sc * (vec3(vnoise(wq) + .5 * vnoise(wq * 2.03 + 17.1), vnoise(wq + 8.3) + .5 * vnoise(wq * 2.03 + 25.4),
                                  vnoise(wq + 4.1) + .5 * vnoise(wq * 2.03 + 21.2)) / 1.5 - .5);
    // a surface only meets the bowls it passes through, so the lattice is fuller than the 2D one
    float wa, wb, wc;
    vec4 a = craters(cp, 58. * sc, min(1., uPits), .8, si, wa);
    vec4 b = craters(cp + 31.7, 21. * sc, min(1., .75 * uPits), .7, si + 101, wb);
    vec4 c = craters(cp + 77.1, 6. * sc, min(1., .37 * uPits), 1.1, si + 211, wc);
    r += a + b + c;
    cav = max(max(wa, wb * .85), wc);
    bite += uPits * .45 * max(wa, wb * .6);
  }
  if (uFacets > 0.) {
    vec3 q = p / (70. * sc) + s;
    vec3 wp = p + 12. * sc * (vec3(vnoise(q), vnoise(q + 5.2), vnoise(q + 2.9)) - .5);
    float w1, w2;
    vec4 a = scoops(wp, 90. * sc, .55 * uFacets, si + 307, w1);
    vec4 b = scoops(wp + 13.3, 30. * sc, .3 * uFacets, si + 401, w2);
    r += a + b * .3;
    bite += uFacets * .3 * (1. - smoothstep(0., .3, w1));
  }
  if (uGrain > 0.) {
    float fq = 1. / (5. * sc), amp = 1.8 * sc * uGrain;
    for (int k = 0; k < 4; k++) { vec4 n = noised(p * fq + s + float(k) * 13.7); r += vec4(n.x * amp, n.yzw * amp * fq); fq *= 2.1; amp *= .5; }
  }
  return r * uRelief;
}
vec3 jit(vec3 p, float o){ return vec3(vnoise(p) - .5, vnoise(p + o) - .5, vnoise(p + o * 1.7) - .5); }
vec3 rnd(vec3 c){ return vec3(hash(c + 3.1), hash(c + 7.7), hash(c + 5.3)); }
vec3 tang(vec3 v, vec3 n){ return v - dot(v, n) * n; }       // bumps tilt the normal, never lengthen it
/* How much of the board's light reaches this point past the other pieces. A few looks find how far off whatever
   blocks it is, which sets how wide the edge blurs: crisp where pieces touch, soft where they hang apart. The
   looks spiral out from the point, turned by a different angle at each pixel. */
float sunVis(vec3 p, vec3 n){
  float ndl = dot(n, uSunL);
  if (uSunOn < .5 || ndl < -.05) return 1.;
  vec3 s = (uSunM * vec4(p + transpose(uRot) * n * uSunR * .004, 1.)).xyz * .5 + .5;
  float a0 = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  float wide = clamp(uSunSoft * .16, .003, .05), d = 0., k = 0.;
  for (int i = 0; i < 8; i++) { float q = sqrt((float(i) + .5) / 8.), a = a0 + float(i) * 2.39996;
    float z = textureLod(uSunD, s.xy + q * wide * vec2(cos(a), sin(a)), 0.).r; if (z < s.z - .001) { d += z; k += 1.; } }
  if (k < .5) return 1.;
  float w = clamp((s.z - d / k) * uSunSoft, .0007, wide), v = 0.;
  for (int i = 0; i < 10; i++) { float q = sqrt((float(i) + .5) / 10.), a = a0 + float(i) * 2.39996;
    v += texture(uSunC, vec3(s.xy + q * w * vec2(cos(a), sin(a)), s.z - .0006 - w * .25)); }
  return mix(1., v / 10., smoothstep(-.05, .12, ndl));
}
#else
vec3 jit(vec2 p, float o){ return vec3(vnoise(p) - .5, vnoise(p + o) - .5, 0.); }
vec2 rnd(vec2 c){ return vec2(hash(c + 3.1), hash(c + 7.7)); }
vec3 tang(vec3 v, vec3 n){ return v; }
#endif
float lump(TX p){ return vnoise(p) + .5 * vnoise(p * 2.1 + 3.3); }
#ifdef MESH
vec3 lumpGrad(vec3 p, float l0){ return vec3(l0 - lump(p + vec3(.3, 0., 0.)), l0 - lump(p + vec3(0., .3, 0.)), l0 - lump(p + vec3(0., 0., .3))); }
#else
vec3 lumpGrad(vec2 p, float l0){ return vec3(l0 - lump(p + vec2(.3, 0.)), l0 - lump(p + vec2(0., .3)), 0.); }
#endif

/* Worked clay, after the sculpts it's modelled on: a smooth body with broad soft dents (slope: the gradient of
   one octave of noise, as a tilt), and here and there a nick, a short curved crease where the surface folded over
   itself: a sharp drop along one side, easing back out on the other. */
#ifdef MESH
vec3 slope(vec3 p){ return noised(p).yzw; }
#else
vec3 slope(vec2 p){ return vec3(noised(p).yz, 0.); }
#endif
vec2 nicks(vec2 p, int s){
  vec2 g = p / 74., f = fract(g), acc = vec2(0.); ivec2 i = ivec2(floor(g));
  ivec2 o0 = ivec2(step(.5, f)) - 1;      // a nick never reaches past the near half of the next cell
  for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) {
    ivec2 oc = o0 + ivec2(x, y), id = i + oc;
    float on = ihash(id, s);
    if (on > .4) continue;
    vec2 d = f - vec2(oc) - (.2 + .6 * ihash2(id, s + 3));
    float an = ihash(id, s + 11) * 6.2832, c = cos(an), sn = sin(an), l = mix(.12, .32, ihash(id, s + 17));
    vec2 q = vec2(c * d.x + sn * d.y, c * d.y - sn * d.x);
    float t = 1. - q.x * q.x / (l * l);
    if (t <= 0.) continue;
    float v = (q.y + (ihash(id, s + 23) - .5) * 3. * q.x * q.x) / .02;
    float a = (exp(-v * v) - .24 * step(0., v) * exp(-v / 7.)) * t * t * mix(.35, 1., on / .4);
    acc += a * vec2(-sn, c);
  }
  return acc;
}
/* Metal's own normal. The bevel comes to a point on a pool and creases a little where strokes meet; clay hides that and
   a mirror doesn't. A stroke's density is a gaussian, so its slope alone says where a point sits on a round body:
   sin(tilt) = |grad ln R| s / sqrt(2 ln Rmax), with ln Rmax = ln R + |grad ln R|^2 s^2 / 2 and s the gaussian's width. A
   rope comes out a cylinder, a pool a dome, a join a smooth saddle, and all of them stand upright at the outline */
vec2 lnF(vec2 uv){ vec2 f = F(uv); return vec2(log(max(f.x, .02)), f.y); }
vec3 roundN(vec2 uv, vec2 c, float k, float sd){
  float w = 12. * uDScale, e = max(c.y * .12, 1.4 * uDoc.x / uRes.x);
  vec2 d = vec2(e) / uDoc, D = vec2(w) / uDoc;
  vec2 g = vec2(lnF(uv + vec2(d.x, 0.)).x - lnF(uv - vec2(d.x, 0.)).x, lnF(uv - vec2(0., d.y)).x - lnF(uv + vec2(0., d.y)).x) / (2. * e);
  // a branch's thin tip buried in another stroke spikes the density there and would leave a nick: well inside a body,
  // the slope is read across that spike and at the wider stroke's scale. ln R of a gaussian falls away as a parabola, so
  // a wide reading gives a plain rope the same slope as a narrow one
  float lr = log(max(c.x, 1.)), mn = 9., av = 0., ar = 0.; vec2 G = vec2(0.);
  for (int i = 0; i < 12; i++) {      // two rings, so a spike touches one reading in twelve and leaves no echo of itself
    float a = i > 7 ? float(i) * 1.5708 + .39 : float(i) * .7854, r = i > 7 ? .55 : 1.;
    vec2 dir = vec2(cos(a), sin(a)), f = lnF(uv + vec2(dir.x, -dir.y) * D * r);
    G += dir * f.x * r; av += f.x + .5 * lnA * w * w * r * r / (c.y * c.y); ar += f.y; if (i < 8) mn = min(mn, f.x);
  }
  float rad = max(c.y, ar / 12.), t = smoothstep(-.1, .35, mn);
  g = mix(g, G / (4.605 * w), t);      // sum of (dir . dir) r^2 over the rings, one axis
  lr = mix(lr, av / 12., t);
  g *= mix(c.y, rad, t) / sqrt(2. * max(lnA, .05));
  float q = dot(g, g), sn = sqrt(q / max(q + 2. * max(lr, 0.), 1e-6));
  return normalize(vec3(-g / max(sqrt(q), 1e-6) * sn * k, sd * max(sqrt(1. - sn * sn), .02)));
}
/* What polished metal mirrors: a studio with its horizon tipped towards the light, so it runs along the middle of a
   stroke. Above it a white wall falls to grey, then a black flag and a lamp; below it black, rising to a grey floor
   with one long tube light. Hard edges between them are what reads as metal. g = polish: how hard those edges are */
vec3 metalRoom(vec3 Rr, vec3 L, float g, float vis){
  vec2 Lxy = normalize(L.xy + 1e-5);
  float side = dot(Rr.xy, vec2(-Lxy.y, Lxy.x)), h = dot(Rr, normalize(vec3(Lxy, .3))) + .1 * side;
  float w = mix(.55, .035, sqrt(g)) + min(fwidth(h), .4), w2 = w + .05;
  float sky = mix(1.25, .3, smoothstep(.0, .72, h));
  sky = mix(sky, .05, smoothstep(.62 - w2, .62 + w2, h + .16 * side) * mix(.55, 1., g));      // the flag
  sky = mix(sky, 1.7, smoothstep(.86 - w, .86 + w, h));      // the lamp
  float flr = mix(.02, .42, smoothstep(-.1, -.5, h)) * mix(1., .12, smoothstep(-.62, -.95, h));
  flr += 1.1 * (1. - smoothstep(.05, .05 + w2, abs(h + .52 - .14 * side))) * mix(.45, 1., g) * smoothstep(-.6, -.1, Rr.z);      // the tube light
  float e = mix(flr, sky * mix(.6, 1., vis), smoothstep(-w, w, h));
  // a card to one side and a dark doorway to the other, for strokes that run straight at the light
  e = mix(e, 1.15, smoothstep(.74 - w, .74 + w, side) * .85);
  e = mix(e, .04, smoothstep(.66 - w, .66 + w, -side) * (1. - smoothstep(.9 - w, .9 + w, -side)) * .85);
  e = mix(e, e * smoothstep(-.05, .62, e), g);      // polish deepens the darks
  return e * vec3(.975, .99, 1.03);
}

void main(){
  lnA = log(uA);
#ifdef MESH
  vec2 uv = vUv;
#else
  vec2 uv = uView.xy + vUv * uView.zw;
  // off the board (close-up covers the window) nothing is drawn; masked rather than returned, so fwidth stays defined
  float inDoc = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
#endif
  vec2 c = F(uv);
  float R = c.x;
  float fw = max(fwidth(R), 1e-4);
  vec2 doc = vec2(uv.x, 1. - uv.y) * uDoc + uOrg;
#ifdef MESH
  vec3 tx = vP;
#else
  vec2 tx = doc;
#endif

  // optional soft cast shadow (off by default: the references carry depth in the material alone)
  float shA = 0.;
#ifndef MESH
  if (uShadow > 0.) {
    vec2 tl = normalize(uL.xy + vec2(1e-5));
    vec2 so = vec2(tl.x, -tl.y) * uShadowDist / uDoc;
    vec2 sp = vec2(-so.y, so.x) * .5;
    float rs = .25 * (F(uv + so + sp).x + F(uv + so - sp).x + F(uv + so * 1.5).x + F(uv + so * .6).x);
    shA = clamp(max(smoothstep(.06, 1.3, rs) * .5, smoothstep(.3, 1., R) * .28) * uShadow, 0., 1.);
  }
#endif

  // stone relief is needed before coverage: craters and scoops chip the silhouette
#ifdef MESH
  vec4 rel = vec4(0.); float cav = 0., bite = 0.;
  if (uBrush == 2 && R > .6) rel = stoneRelief(tx, cav, bite);
  bite = 0.;       // chipping the outline is a 2D trick; on the tall 3D walls it punches holes
#else
  vec3 rel = vec3(0.); float cav = 0., bite = 0.;
  if (uBrush == 2 && R > .6) rel = stoneRelief(doc, cav, bite);
#endif
  float a = clamp((R - bite - 1.) / (fw * 1.5) + .5, 0., 1.);
#ifndef MESH
  a *= inDoc; shA *= inDoc;
#endif
  // in 3D the outline is the mesh's own edge (antialiased by MSAA): a soft cut there would leave a seam of pinholes
  // where the halves meet. What the depth pass leaves out (FS_DEPTH) is left out here too
  ${mesh ? 'if (offMesh(R, c.y)) discard; a = 1.;' : ''}
  if (a <= 0. && shA < .002) { o = vec4(0.); return; }

  vec3 col = vec3(0.);
  if (a > 0.) {
    vec2 t = 1.1 / uRes;
    float tDoc = 2. * 1.1 * uDoc.x / uRes.x;
    float hl = 0., hR = 0., hu = 0., hd = 0.;
    ${mesh ? 'if (uBrush == 1)' : ''} { hl = H(uv - vec2(t.x, 0.)); hR = H(uv + vec2(t.x, 0.)); hu = H(uv + vec2(0., t.y)); hd = H(uv - vec2(0., t.y)); }
    vec3 N0 = normalize(vec3(-(hR - hl) / tDoc * uVol, -(hd - hu) / tDoc * uVol, 1.));
#ifdef MESH
    // the surface at its real height (× Depth), on this side of the stroke, turned into the room. Shaded with
    // the round bevel rather than the mesh's own profile: its normal lies flat at the rim, so the two halves
    // of a stroke shade as one rounded body instead of meeting at a crease
    float k3 = uVol * uDepth;
    float cl = Hc(uv - vec2(t.x, 0.)), cr = Hc(uv + vec2(t.x, 0.)), cu = Hc(uv + vec2(0., t.y)), cd = Hc(uv - vec2(0., t.y));
    N0 = normalize(vec3(-(cr - cl) / tDoc * k3, -(cd - cu) / tDoc * k3, uSide));
    if (uBrush == 3 && uMetal > 0. && uFlat < .5) N0 = normalize(mix(N0, roundN(uv, c, k3, uSide), uMetal * min(bev(c.y, F3(uv).z) / c.y, 1.)));
    N0 = OW(N0);
    // off the canvas, the last cells before the seam are flat triangles standing in for a steep curve: there the
    // slope is read from the height the surface really has, which is the same on both sides of every triangle.
    // (Read from the field instead, each triangle turned at its own rate and the seam showed as a zigzag.)
    {
      float cell = uStep.x * uDoc.x, dn = innerE(R) * c.y, lim = min(1.2 * cell, .4 * c.y), k = 1. - smoothstep(lim, 2. * lim, dn);
      if (k > 0.) {
        vec2 e = vec2(.35 * cell) / uDoc;
        vec2 g = vec2(F(uv + vec2(e.x, 0.)).x - F(uv - vec2(e.x, 0.)).x, F(uv - vec2(0., e.y)).x - F(uv + vec2(0., e.y)).x);
        float q = clamp(vH / bev(c.y, F3(uv).z), 0., 1.);
        // height q of a quarter circle: its normal rises q, and leans sqrt(1 - q*q) outwards, times the depth
        vec3 n = normalize(vec3(-normalize(g + 1e-9) * sqrt(1. - q * q) * max(k3, .05), uSide * max(q, 1e-3)));
        N0 = normalize(mix(N0, OW(n), k));
      }
    }
#endif
#ifndef MESH
    if (uBrush == 3 && uMetal > 0. && uFlat < .5) N0 = normalize(mix(N0, roundN(uv, c, uVol, 1.), uMetal * min(bev(c.y, F3(uv).z) / c.y, 1.)));
    // laid over other layers, it drapes (see FS_SCENE): tilt it by the slope of what it stands on, so it turns
    // from the light as it climbs down rather than staying flat and meeting a hard shadow there
    if (uLit > 0 && dot(uBaseCh, uBaseCh) > 0.) {
      vec2 bt = uLBTexel;
      float bl = dot(texture(uBase, uv - vec2(bt.x, 0.)), uBaseCh), br = dot(texture(uBase, uv + vec2(bt.x, 0.)), uBaseCh);
      float bd = dot(texture(uBase, uv - vec2(0., bt.y)), uBaseCh), bu = dot(texture(uBase, uv + vec2(0., bt.y)), uBaseCh);
      N0 = normalize(vec3(N0.xy / N0.z - vec2((br - bl) / (2. * bt.x * uDoc.x), -(bu - bd) / (2. * bt.y * uDoc.y)), 1.));
    }
#endif
    vec3 N = N0;
    vec3 L = uL, V = ${mesh ? 'OW(normalize(uCam - vP))' : 'vec3(0., 0., 1.)'};
    vec2 Lxy = normalize(L.xy + vec2(1e-5));
    float rad = c.y;
    float e0 = innerE(max(R, 1.0001));
    float wob = uBrush == 1 ? fbm(tx / 120. + uSeed) - .5 : 0.;       // only liquid metal wavers
    // fine photographic grain: two octaves of ~1 doc-px noise
    float gn = (hash(floor(tx * 1.4) + uSeed) - .5) * .9 + (vnoise(tx / 1.6 + uSeed * 3.1) - .5) * .7;
    // scene light: how much of the key gets through, how open the sky is, and the colour of what's around
    float sVis = 1., sAo = 1.;
    vec3 envG = uBgC;
    if (uLit > 0) {
      // this point's height in the scene: its own (clay stands on its hidden lower half, see FS_SCENE, so its
      // visible rim is the equator, a radius up) on top of the layers below it
      float zs = (H(uv) + (uBrush == 3 && uFlat < .5 ? rad : 0.)) * uVol + dot(texture(uBase, uv), uBaseCh);
      if (uLit == 1) sVis = keyVis(uLB, uv, zs);
      sAo = mix(1., sceneAO(uv, zs), uShade);
      envG = textureLod(uSA, uv, uEnvLod).rgb;
    }

#ifdef MESH
    float sun = mix(1., sunVis(vP, N0), uShade);
    sVis *= sun; sAo *= mix(.8, 1., sun);
#endif
    if (uBrush == 0) {
      // ── glazed ceramic / slip ──
      TX op = tx / 2.8 + uSeed;
      N = normalize(N + tang(OW(jit(op, 9.1)), N) * uGrain * .08);
      TX lp = tx / 30. + uSeed * 5.;                                    // gentle hand-made lumps
      N = normalize(N + tang(OW(lumpGrad(lp, lump(lp))), N) * (.1 + .2 * uGrain) * smoothstep(0., .35, e0));
      float mott = fbm(tx / 34. + uSeed * 2.) - .5;
      vec3 base = uC0;
      float thin = 1. - smoothstep(.1, .8, e0);
      vec3 brk = mix(base, vec3(1., .84, .62), .4);               // glaze breaks warm & pale on thin edges
      vec3 alb = mix(base, brk, thin * uBreak * .8);
      alb *= 1. + mott * .035 * (.35 + uGrain) + gn * .02 * uGrain;
      TX cell = floor(tx / 4.2), fc = fract(tx / 4.2);              // iron speckle
      float on = step(1. - uSpeckle * SPECK, hash(cell + uSeed));
      TX cp = rnd(cell) * .6 + .2;
      float rr = .1 + .26 * hash(cell + 11.3);
      alb = mix(alb, vec3(.035, .025, .02), on * (1. - smoothstep(rr * .55, rr, length(fc - cp))) * .9);
      float ndl = dot(N, L);
      float diff = smoothstep(-.6, .95, ndl);
      float amb = .35 + .65 * N.z;
      col = alb * (.34 * amb + mix(.72, .6, uGloss) * diff * diff);
      vec3 Rr = reflect(-V, N);
      float rl = dot(Rr, L);
      float sheen = smoothstep(.45, .98, rl); sheen *= sheen;      // broad satin band along the lit crest
      col += sheen * mix(.05, .24, uGloss) * uShine;
      float glint = smoothstep(mix(.94, .978, uGloss), .996, rl + gn * .02);
      col += glint * smoothstep(.55, .95, uGloss) * uShine * .5;        // crisp glint only on real glazes
      float away = clamp(-dot(normalize(N.xy + 1e-5), Lxy), 0., 1.);
      col += alb * .07 * smoothstep(.55, 1., 1. - N.z) * away;      // bounce light on the shadow rim
    } else if (uBrush == 2) {
      // ── stone: comet pit / obsidian ──
#ifdef MESH
      N = normalize(N0 - tang(OW(rel.yzw), N0));
#else
      N = normalize(vec3(N0.xy / N0.z - rel.yz, 1.));
#endif
      float mott = fbm(tx / (16. * uDScale) + uSeed) - .5;
      float fleck = hash(floor(tx / 1.6) + uSeed) - .5;            // granular light and dark flecks
      vec3 alb = uC0 * (1. + mott * .5 * uGrain + gn * .1 * uGrain + fleck * .4 * uGrain);
      alb *= 1. - cav * .65;                                         // crater floors sit in shadow and dust
      float ndl = dot(N, L);
      float diff = clamp((ndl + .08) / 1.08, 0., 1.);
      float amb = (.12 + .22 * N.z) * uFill;
      col = alb * (amb * (1. - cav * .5) + 1.3 * diff) * uExpo;
      vec3 Rr = reflect(-V, N);
      float fres = .04 + .96 * pow(1. - clamp(N.z, 0., 1.), 5.);
      float spec = stoneEnv(Rr, L, uGloss) * fres * mix(.2, 14., uGloss * uGloss);
      col += spec * uShine * (1. - cav * .7);
    } else if (uBrush == 3) {
      // ── modelling clay ── lit like a photograph: a soft key, the sky, and bounce from what's around.
      // Divided by what flat open ground receives, so a lit top shows the chosen colour as it is.
      float inner = smoothstep(0., .3, e0), face = ${mesh ? 'abs(dot(N0, OW(vec3(0., 0., 1.))))' : '1.'};
      vec3 dent = slope(tx / (58. * uDScale) + uSeed * 5.) * (.03 + .42 * uGrain) + slope(tx / (21. * uDScale) + uSeed * 2.3) * (.015 + .17 * uGrain) * (1. - uMetal);
      // the nicks lie in the drawing's plane, so they fade where a side turns away from it
      if (uGrain > 0.) dent += vec3(nicks(doc / uDScale, int(uSeed * 97.) ${mesh ? '+ (uSide < 0. ? 509 : 0)' : ''}), 0.) * min(1.6 * uGrain, 1.) * .8 * face * face * (1. - uMetal);
      N = normalize(N + tang(OW(dent), N) * inner);
      if (uMetal < 1.) N = normalize(N + tang(OW(slope(tx / 1.9 + uSeed)), N) * .012 * uGrain * (1. - uMetal));      // the clay's own fine tooth
      // metal swells and dips slowly along its length, so what it mirrors slides and pinches instead of running in rails
      if (uMetal > 0.) N = normalize(N + tang(OW(slope(tx / (120. * uDScale) + uSeed * 3.7)), N) * .24 * uMetal * inner);
      vec3 alb = uC0 * (1. + gn * .018 * uGrain);
      // hollows (the groove between two ropes, a dip in a pad) lie below what's around them: less sky gets in
      vec2 cw = vec2(clamp(rad * .5, 3., 40.)) / uDoc;
      float hollow = .25 * (H(uv + vec2(cw.x, 0.)) + H(uv - vec2(cw.x, 0.)) + H(uv + vec2(0., cw.y)) + H(uv - vec2(0., cw.y))) - H(uv);
      hollow = smoothstep(0., 1., clamp(hollow * uVol / rad * 3.5, 0., 1.)) * inner;
      sAo *= 1. - .6 * hollow;
      float ndl = dot(N, L), lam = max(ndl, 0.);
      // soft clay lets light in: the terminator wraps further round, in the colour at full strength
      float wk = .2 + .5 * uGlow, wrap = clamp((ndl + wk) / (1. + wk), 0., 1.);
      vec3 deep = alb / max(max(alb.r, max(alb.g, alb.b)), .03);
      vec3 key = uKeyC * lam * sVis;
      vec3 sss = uKeyC * (wrap - lam) * mix(.4, 1., sVis) * uGlow * .55 * deep;
      // the sky from above; from below, the ground the wall faces, as lit as that ground is: in front of the
      // lit side it's bright paper, in front of the shadow side it's the shadow, so that side goes deep
      float up = .5 + .5 * clamp(N.z, -1., 1.);
      vec3 gRad = envG * uOpenC * .5;
      if (uLit > 0) {
#ifdef MESH
        vec2 gq = uv;
#else
        vec2 gq = uv + vec2(N.x, -N.y) * rad * .9 / uDoc;
#endif
        vec3 ga = textureLod(uSA, gq, max(uEnvLod - 1., 0.)).rgb;
        gRad = ga * (uKeyC * uL.z * (uLit == 1 ? texture(uLB, gq).g : 1.) + uSkyC * .75) * .5;   // cheap: paper-level light, typical occlusion
      }
      // the clay meets the board just below what we see; its lowest band sits in that crease
      float crease = ${mesh ? '1.' : 'mix(.6, 1., smoothstep(0., .4, e0))'};
      vec3 amb = uSkyC * up * sAo + gRad * (1. - up) * crease;
      col = alb * (key + amb * crease) + alb * sss;
      // satin: the soft key mirrored as a broad sheen along the lit crest, tightening as Sheen goes up
      vec3 Hh = normalize(L + V);
      float nh = max(dot(N, Hh), 0.);
      float lobe = pow(nh, mix(5., 60., uGloss * uGloss)) * mix(.03, .34, uGloss);
      col += uKeyC * lobe * smoothstep(0., .2, lam) * sVis * uShine;
      // grazing walls mirror a little of what's around them
      vec3 Rr = reflect(-V, N);
      float fr = .04 + .96 * pow(1. - clamp(dot(N, V), 0., 1.), 5.);
      col += fr * mix(gRad, uSkyC * sAo, smoothstep(-.2, .5, Rr.z)) * .45 * (.3 + uGloss);
      // warm light creeping round the side turned away from the lamp
      float edge = 1. - clamp(dot(N, V), 0., 1.), awayL = smoothstep(.1, -.7, dot(N.xy, Lxy));
      col += alb * vec3(1., .8, .6) * edge * edge * awayL * .3 * sAo;
      col /= uOpenC;
      // a soft shoulder, as film has: a slope facing the lamp gets more than flat ground does, and used to clip to
      // plain white there, losing the form where it's brightest
      float pk = max(col.r, max(col.g, col.b));
      if (pk > .6) col *= (.6 + .4 * (1. - exp((.6 - pk) / .45))) / pk;
      if (uMetal > 0.) {
        vec3 F0 = mix(alb, vec3(1.), pow(edge, 5.) * .7);
        vec3 mt = metalRoom(Rr, L, uGloss, sVis) * F0 * mix(.45, 1., sAo) * (.8 + .6 * uSkyC.g);
        // the last sliver mirrors what's behind it, crushed too thin to read: it sinks into shade rather than drawing a line
        mt *= mix(mix(.3, .07, smoothstep(.05, .5, dot(uBgC, vec3(.3, .6, .1)))), 1., smoothstep(.06, .42, dot(N0, V)));
        // the rose light that rims the far side (Glow)
        mt += vec3(1., .3, .19) * uGlow * pow(edge, 1.6) * smoothstep(.35, -.5, dot(N.xy, Lxy)) * .75;
        mt *= 1. + gn * .05 * uGrain;
        pk = max(mt.r, max(mt.g, mt.b));
        if (pk > .7) mt *= (.7 + .3 * (1. - exp((.7 - pk) / .5))) / pk;
        mt = mix(mt, vec3(1.), smoothstep(.75, 1.7, pk) * .75);      // the lamp itself burns out to white, on gold too
        col = mix(col, mt, uMetal);
      }
    } else {
      // ── liquid metal ──
      TX np = tx / 6. + uSeed;
      N = normalize(N + tang(OW(jit(np, 31.7)), N) * uRough * .9);
      vec3 Rr = reflect(-V, N);
      float tilt = 1. - N.z;                                         // 0 = flat top, 1 = vertical wall
      float side = dot(normalize(N.xy + 1e-5), Lxy) * smoothstep(.0, .2, tilt);
      // the flat top mirrors the room overhead (Sky), the bevel mirrors the bright floor around it (Rim);
      // the boundary between them is dithered by the grain, which is what reads as real metal
      float hc = H(uv), px = uDoc.x / uRes.x, hs = tDoc * .5;
      float turn = .9 * max(abs(hl + hR - 2. * hc), abs(hu + hd - 2. * hc)) / (hs * hs) * uVol * px;
      float w = max(.015, min(turn, .06));                            // boundary stays crisp; Banding only shapes the palette
      float t1 = .11 + wob * .05;
      float tt = smoothstep(t1 - w - .012, t1 + w + .012, tilt);
      float dn = hash(floor(tx * 1.7) + uSeed * 1.3) - .5;              // crisp per-pixel dither, like film grain
      tt = clamp(tt + dn * 1.1 * uGrain * (1. - abs(2. * tt - 1.)), 0., 1.);   // grain only dithers the boundary
      float top = uSky + wob * .2 + gn * .14 * uGrain + .1 * clamp(side * 4., -1., 1.) * smoothstep(0., t1, tilt);
      // bevel profile sampled from the reference: away from the light it brightens toward the outer edge,
      // on the lit side it peaks right after the boundary (where the glint sits) and falls off outward
      float sAway = mix(.76, 1.07, smoothstep(t1, .75, tilt));
      float sLit = mix(1., .88, smoothstep(t1, .9, tilt));
      float rimv = uRim * mix(sAway, sLit, smoothstep(-.15, .55, side)) - .12 * smoothstep(.9, 1., tilt) + gn * .02 * uGrain;
      float e = mix(top, rimv, tt);
      float rl = dot(Rr, L);
      float az = dot(normalize(Rr.xy + 1e-5), Lxy);
      float lineSpec = (1. - smoothstep(0., mix(.03, .09, uRough), abs(Rr.z - L.z))) * smoothstep(.15, .85, az);   // long softbox
      float spec = max(lineSpec * .85, smoothstep(mix(.955, .9, uRough), .997, rl));
      e += spec * uShine * .9;
      e = clamp((e - .5) * uContrast + .5, 0., 1.);
      float k = max(mix(.5, .03, uBreak), min(turn * 1.2, .12));
      float tp = e < .5 ? e * 2. : e * 2. - 1.;
      tp = mix(tp, smoothstep(.5 - k, .5 + k, tp), uBreak);          // Banding: linear ramp → posterised steps
      vec3 cm = e < .5 ? mix(uC0, uC1, tp) : mix(uC1, uC2, tp);
      vec3 iri = .5 + .5 * cos(6.2831 * (vec3(0., .33, .67) + Rr.z * 1.1 + side * .25 + wob * 1.5));
      cm = mix(cm, cm * (.3 + 1.15 * iri), uIri);
      col = cm;
    }
    // the other materials keep their own lighting; the scene only shades them where it's blocked
#ifdef MESH
    if (uBrush != 3) col *= mix(.42, 1., sun);
#endif
    if (uLit > 0 && uBrush != 3) col *= mix(1. - .45 * uShade, 1., sVis) * mix(1., sAo, .7);
  }
  col = col / (1. + max(col - 1., 0.));
  vec3 srgb = pow(max(col, 0.), vec3(1. / 2.2));
  o = vec4(srgb * a, a + (1. - a) * shA);
}`;

/* 3D view. Each layer is a grid lifted by its own height (× Depth) and stood on the layers below it
   (uStack holds their summed heights). Positions are doc px with z towards the viewer. */
/* Working out where each point goes reads the field some thirty times, so it's done once per layer and kept (VS_GEO,
   captured by transform feedback into a buffer: uv, height, height standing on what's below), and every pass and frame
   after that just places the points (VS_MESH) until the layer itself changes. */
const VS_GEO = `#version 300 es
precision highp float;
layout(location=0) in vec2 aUv;
${GL_H}
uniform sampler2D uStack;
uniform int uHasStack;
uniform float uVol, uDepth;
uniform float uRound;             // off the canvas: round sides (see below)
uniform vec2 uStep;               // the grid's spacing, in uv
uniform vec2 uUvOff, uUvScale;    // where the grid lies on the board: the whole of it, or a patch over a pile
out vec4 gV;
/* Off the canvas each stroke is two mirrored halves, so its side is where they meet. With Hg's gentle wall they
   met at an angle (a pointed, lens-shaped side). Here the grid points along a stroke's outline are moved onto it, at
   height zero, so the halves can use the same round profile as the shading and meet vertically: a round side.
   Which points move: those just inside it (under half a cell in, which would otherwise leave slivers and a bumpy
   outline), and every point outside that shares a triangle's edge with one further in. So no triangle runs from
   the stroke to beyond its outline, and the two halves share every point along the seam. (Going only by distance
   missed cells the outline crossed diagonally, and blobs, where the distance is a guess: the halves stopped short
   there and the far inside showed through.) */
// well inside the stroke: more than half a cell from its outline (never less than it says on a pooled blob)
bool deep(vec2 uv){ vec2 f = F(uv); return f.x > 1. && innerE(f.x) * f.y > .5 * uStep.x * uDoc.x; }
// distance in from the outline, doc px
float Dn(vec2 uv){ vec2 f = F(uv); return innerE(f.x) * f.y; }
// where the outline crosses between an inside point and an outside one
vec2 rim(vec2 on, vec2 off){ for (int k = 0; k < 7; k++) { vec2 m = .5 * (on + off); if (F(m).x > 1.) on = m; else off = m; } return off; }
float Hm(vec2 uv){
  vec3 f = F3(uv);
  if (f.x <= .02) return -2. * uBevel;
  float rad = f.y, over = max(f.x / uA - 1., 0.);
  float B = bev(rad, f.z);
  float t = clamp((innerE(f.x) * rad + (uPipe > 0. ? 0. : over * rad * .6)) / B, -1., 1.);
  float h = t < 0. ? 2. * B * t : B * sqrt(1. - (1. - t) * (1. - t));
  h += uPipe > 0. ? dome(over, B) : uBulge * rad * min(over, 1.2) * .3;
  float te = edgeT(uv);
  return min(h, max(uBevel, B) * sqrt(1. - (1. - te) * (1. - te)));
}
void main(){
  lnA = log(uA);
  vec2 uv = uUvOff + aUv * uUvScale;
  float h;
  if (uRound > 0.) {
    uv = clamp(uv, 0., 1.);
    h = 0.;
    float R = F(uv).x;
    if (deep(uv)) {
      /* The first rows in from the outline are pulled onto set distances from it, closest together where
         the side is steepest, so they climb it in even steps. Left where the grid put them, neighbours sat at very different heights, and a side seen at an angle got
         a saw-toothed edge. */
      float cell = uStep.x * uDoc.x, dn = Dn(uv) / cell;
      if (dn < 3.5 && dn * cell < .72 * F(uv).y) {
        vec2 e = .5 * uStep, g = vec2(Dn(uv + vec2(e.x, 0.)) - Dn(uv - vec2(e.x, 0.)), Dn(uv + vec2(0., e.y)) - Dn(uv - vec2(0., e.y))) / cell;
        float l = length(g), to = dn < 1.5 ? .35 : dn < 2.5 ? 1.4 : 3.;
        if (l > .4) { vec2 q = uv + g / l * clamp((to - dn) / l, -1.2, .55) * uStep; if (F(q).x > 1.) uv = q; }
      }
      h = max(Hm(uv), 0.);
    }
    else if (R > 5e-4) {
      vec2 e = .5 * uStep, g = vec2(F(uv + vec2(e.x, 0.)).x - F(uv - vec2(e.x, 0.)).x, F(uv + vec2(0., e.y)).x - F(uv - vec2(0., e.y)).x);
      g = dot(g, g) > 0. ? normalize(g) * uStep : vec2(0.);          // a cell's length, straight up the slope
      if (R > 1.) { vec2 q = clamp(uv - g, 0., 1.); if (F(q).x <= 1.) uv = rim(uv, q); }
      else {
        // the points it shares an edge with: four cell centres round a corner and the four corners next to it, or,
        // from a centre, its cell's four corners
        vec2 hit = vec2(-1.);
        int n = fract(uv.x / uStep.x + .25) > .5 ? 4 : 8;
        for (int k = 0; k < n; k++) {
          vec2 d = k < 4 ? vec2(k % 2 == 0 ? .5 : -.5, k < 2 ? .5 : -.5) : k < 6 ? vec2(k == 4 ? 1. : -1., 0.) : vec2(0., k == 6 ? 1. : -1.);
          vec2 q = clamp(uv + d * uStep, 0., 1.);
          if (deep(q)) { hit = q; break; }
        }
        if (hit.x >= 0.) { vec2 q = clamp(uv + g, 0., 1.); uv = rim(F(q).x > 1. ? q : hit, uv); }
      }
    }
  } else h = Hg(uv);
  float st = uHasStack == 1 ? texture(uStack, uFRect.z > 0. ? (uv - uFRect.xy) / uFRect.zw : uv).r : 0.;   // a pile's stack covers its own part
  gV = vec4(uv, h, h * uVol * uDepth + st);
  gl_Position = vec4(0.);
}`;
const FS_NONE = `#version 300 es
precision highp float; out vec4 o; void main(){ o = vec4(0.); }`;
const VS_MESH = `#version 300 es
precision highp float;
layout(location=0) in vec4 aV;
uniform mat4 uMVP; uniform float uLift, uSide; uniform vec2 uDoc, uOrg;      // uOrg: where the tile starts, doc px
out vec2 vUv; out vec3 vP; out float vH;
invariant gl_Position;      // the depth pass and the colour pass are different programs, and must land on the same depth
void main(){
  vUv = aV.xy; vH = aV.z;
  float z = aV.w > 0. ? aV.w + uLift : aV.w;      // the seam itself isn't lifted: the halves meet there
  vP = vec3(vUv.x * uDoc.x + uOrg.x, (1. - vUv.y) * uDoc.y + uOrg.y, z * uSide);
  gl_Position = uMVP * vec4(vP, 1.);
}`;
// the mesh into depth alone: for the camera, the board's light, and picking (which piece is under the pointer: uPick)
const FS_DEPTH = `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vP; in float vH;
${GL_H}
uniform vec2 uStep; uniform vec4 uPick; out vec4 o;
${OFF_MESH}
void main(){ lnA = log(uA); vec2 c = F(vUv); if (offMesh(c.x, c.y)) discard; o = uPick; }`;
// one layer's height × uK: raw into a float target (the stack), or packed into 16 bits of RGBA8 for reading back
const FS_HGT = `#version 300 es
precision highp float; in vec2 vUv;
${GL_H}
uniform float uK, uEnc; out vec4 o;
void main(){
  lnA = log(uA);
  float hh = max(Hg(vUv), 0.) * uK;
  if (uEnc > 0.) { float x = floor(clamp(hh / uEnc, 0., 1.) * 65535. + .5), hi = floor(x / 256.); o = vec4(hi / 255., (x - hi * 256.) / 255., 0., 1.); }
  else o = vec4(hh, 0., 0., 0.);
}`;
/* 2D with pieces in depth: the shadow they throw on the paper behind them, as darkness. For each pixel, the point of the
   paper seen there (uGz: how far back it lies), then how much of the light reaches it, softer the further off whatever
   blocks it is, as sunVis does between pieces. */
const FS_GROUND = `#version 300 es
precision highp float; precision highp sampler2DShadow; in vec2 vUv;
uniform vec4 uView; uniform vec2 uDoc, uOrg; uniform vec3 uEye; uniform float uGz, uSunSoft, uAmt, uQ;      // uQ: how much of the sampling to do, 1 or, while drawing, a third
 uniform mat4 uSunM;
uniform sampler2D uSunD; uniform sampler2DShadow uSunC; out vec4 o;
void main(){
  vec2 uv = uView.xy + vUv * uView.zw, doc = vec2(uv.x, 1. - uv.y) * uDoc + uOrg;
  vec3 s = (uSunM * vec4(uEye.xy + (doc - uEye.xy) * (uEye.z - uGz) / uEye.z, uGz, 1.)).xyz * .5 + .5;
  o = vec4(0.);
  if (s.x < 0. || s.y < 0. || s.x > 1. || s.y > 1.) return;
  s.z = min(s.z, .9995);
  float a0 = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  float wide = clamp(uSunSoft * .16, .003, .05), d = 0., k = 0.;
  for (int i = 0; i < int(24. * uQ); i++) { float q = sqrt((float(i) + .5) / (24. * uQ)), a = a0 + float(i) * 2.39996;
    float z = textureLod(uSunD, s.xy + q * wide * vec2(cos(a), sin(a)), 0.).r; if (z < s.z - .001) { d += z; k += 1.; } }
  if (k < .5) return;
  float w = clamp((s.z - d / k) * uSunSoft, .0007, wide), v = 0.;
  for (int i = 0; i < int(33. * uQ); i++) { float q = sqrt((float(i) + .5) / (33. * uQ)), a = a0 + float(i) * 2.39996;
    v += texture(uSunC, vec3(s.xy + q * w * vec2(cos(a), sin(a)), s.z - .0006)); }
  o = vec4(0., 0., 0., uAmt * (1. - v / (33. * uQ)));
}`;

return { VS_FULL, VS_STAMP, FS_STAMP, FS_COPY, FS_MIP, FS_ERASE, FS_MOD, FS_LEVEL, FS_BLUR, VS_EDGE, FS_EDGE, VS_FAN, FS_FAN, FS_SLAB, FS_FILL, FS_BG, FS_REF, FS_SCENE, FS_LIGHT, GL_H, fsComp, VS_GEO, FS_NONE, VS_MESH, FS_DEPTH, FS_HGT, FS_GROUND };
})();
