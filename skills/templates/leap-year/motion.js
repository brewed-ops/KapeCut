// The motion helper of this Style: a dark room, a counter that rolls from one year to the next, and pictures that are places.
// A Scene loads it after kc-parts.js and wispy.js. Words, places, sizes, colours and times come from the Parts.
//
//   window.renderAt = kcParts(parts, motion.year(8.2))   // the film is one long take; a Scene shows it from that second on
//
// The story is in year() at the end: when the counter jams, how the ring turns, where the lens goes.
// Every picture is painted by one shader from a short list of numbers (LANDS below): sky, sun, mountains, trees, water, town, ground. It has
// depth, so it can be hung on a wall, flown past, or run through, and it is sharp at any size. The room is painted once on a canvas.
// Several pictures are taken while the lens is open and averaged, so all of it works from u, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Year Sans', `url("${new URL('fonts/year-sans.woff2', here).href}")`, { weight: '100 900' })
  document.fonts.add(face)
  const RAD = Math.PI / 180
  const SHUTTER = 0.02

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const smoother = (k) => ((k = clamp(k)), k * k * k * (k * (6 * k - 15) + 10))
  const out = (k, n = 3) => 1 - (1 - clamp(k)) ** n
  const into = (k, n = 3) => clamp(k) ** n
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))
  const spring = (s, k = 260, d = 15) => {
    if (s <= 0) return 0
    const w = Math.sqrt(k)
    const z = Math.min(0.999, d / (2 * w))
    const wd = w * Math.sqrt(1 - z * z)
    return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + ((z * w) / wd) * Math.sin(wd * s))
  }
  const ring = (s, speed = 24, dies = 7) => (s <= 0 ? 0 : Math.exp(-dies * s) * Math.sin(speed * s))
  /** A value that springs from one moment's to the next one's: [[t, value, stiff, damp], ...]. */
  const along = (u, list) => {
    let v = list[0][1]
    for (let i = 1; i < list.length && list[i][0] < u; i++) v += (list[i][1] - list[i - 1][1]) * spring(u - list[i][0], list[i][2], list[i][3])
    return v
  }
  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
  const lin = (c) => rgb(c).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const blend = (a, b, k) => {
    const [p, q] = [rgb(a), rgb(b)]
    return '#' + p.map((v, i) => Math.round(mix(v, q[i], clamp(k)) * 255).toString(16).padStart(2, '0')).join('')
  }

  // ---- the places. Heights are parts of the picture's height from its lower edge; the ground is at 0.2 ----
  const LAND = {
    top: '#16305a', mid: '#5f7da6', low: '#f3a78a', sun: '#ffd9a8', sunX: 1.2, sunY: 0.5, sunR: 0.03, glow: 0.5, stars: 0, cloud: 0.4, cloudLit: '#ffc6a0', aurora: 0,
    farH: 0.5, farA: 0.26, farF: 1.5, farLit: '#e8a08c', farDark: '#3a4670', snow: 0.8, snowC: '#ffd9cc', farHaze: 0.2,
    midH: 0.34, midA: 0.1, midF: 1.9, midLit: '#59607e', midDark: '#252c4a', midHaze: 0.15, haze: '#d99a92',
    trees: 0, treeC: '#141a2c', treeLit: '#2c3650', puffs: 0, puffC: '#f3a3b8', puffLit: '#ffe0e4', town: 0, townC: '#0c1626', lamps: '#ffce7a',
    water: 0, waterC: '#2d4468', wave: 0.5, ground: '#2a2632', groundLit: '#4b3f48', rough: 1, side: 1, fire: 0, wet: 0, flakes: 0, flakeC: '#ffffff', flakeV: 0.1, flakeL: 1, seed: 1,
  }
  const LANDS = {
    ridge: { water: 1, seed: 3, groundLit: '#6b4a50', ground: '#2c2431' },
    spring: { top: '#5fb0b4', mid: '#a4d6cc', low: '#f3ead0', sun: '#fff6da', sunX: 0.5, sunY: 0.78, sunR: 0.035, glow: 0.45, cloud: 0.7, cloudLit: '#ffffff', farH: 0.44, farA: 0.13, farF: 1.1, farLit: '#8fc4b4', farDark: '#4f918f', snow: 0, farHaze: 0.45, midH: 0.33, midA: 0.07, midF: 1.6, midLit: '#7dbb84', midDark: '#3a7f73', midHaze: 0.2, haze: '#cfe6d6', puffs: 1, ground: '#3f7d58', groundLit: '#92c777', seed: 7 },
    town: { top: '#050c1a', mid: '#0d2338', low: '#1f5560', sun: '#ffffff', sunR: 0, glow: 0, cloud: 0.5, cloudLit: '#2c6a72', farH: 0.2, farA: 0.02, snow: 0, farLit: '#0f2a38', farDark: '#0b1d2b', midH: 0.18, midA: 0.01, midLit: '#0c1c2a', midDark: '#0a1622', haze: '#17404c', town: 1, ground: '#0b1720', groundLit: '#1d3a46', wet: 1, seed: 11 },
    sea: { top: '#1e7fb0', mid: '#5cbcd0', low: '#d8f0de', sun: '#fffbe6', sunX: 1.25, sunY: 0.72, sunR: 0.045, glow: 0.7, cloud: 0.55, cloudLit: '#ffffff', farH: 0.4, farA: 0.1, farF: 0.9, farLit: '#6ea6b0', farDark: '#3d7f94', snow: 0, farHaze: 0.5, midH: 0.1, midA: 0.01, haze: '#c4e6de', water: 1, waterC: '#1c86a4', wave: 1, ground: '#c79a66', groundLit: '#f6dcab', rough: 0.4, seed: 17 },
    autumn: { top: '#3f5b78', mid: '#e0a566', low: '#ffd890', sun: '#fff0c0', sunX: 0.45, sunY: 0.44, sunR: 0.055, glow: 0.9, cloud: 0.6, cloudLit: '#ffbf73', farH: 0.46, farA: 0.16, farF: 1.2, farLit: '#d98a52', farDark: '#7c5260', snow: 0, farHaze: 0.45, midH: 0.34, midA: 0.09, midF: 1.7, midLit: '#c8682e', midDark: '#6a3330', midHaze: 0.2, haze: '#f0b878', puffs: 1, puffC: '#b8431f', puffLit: '#ffab43', ground: '#5a2f24', groundLit: '#b9692f', side: -1, seed: 23 },
    snow: { top: '#040a1e', mid: '#0b2348', low: '#2c5a7a', sun: '#eef6ff', sunX: 1.45, sunY: 0.8, sunR: 0.032, glow: 0.22, stars: 1, cloud: 0, aurora: 1, farH: 0.46, farA: 0.24, farF: 1.4, farLit: '#6f9cc4', farDark: '#142a50', snow: 1, snowC: '#b9dcf4', farHaze: 0.12, midH: 0.3, midA: 0.07, midF: 1.8, midLit: '#7aa6c8', midDark: '#23406a', midHaze: 0.1, haze: '#24507a', trees: 1, treeC: '#071226', treeLit: '#5d88ae', ground: '#38608c', groundLit: '#cfe6f6', rough: 0.5, seed: 31 },
    dunes: { top: '#2f6f8c', mid: '#e6bd84', low: '#ffdba0', sun: '#fff7dc', sunX: 0.95, sunY: 0.6, sunR: 0.075, glow: 0.8, cloud: 0.12, cloudLit: '#fff0d0', farH: 0.4, farA: 0.11, farF: 0.7, farLit: '#e59b56', farDark: '#a3583a', snow: 0, farHaze: 0.35, midH: 0.31, midA: 0.09, midF: 0.9, midLit: '#ef9f4e', midDark: '#93452c', midHaze: 0.05, haze: '#f6c889', ground: '#a34f2b', groundLit: '#f2a454', rough: 0.35, seed: 37 },
    fire: { top: '#04061a', mid: '#0c1338', low: '#33305e', sunR: 0, glow: 0, stars: 0.5, cloud: 0.25, cloudLit: '#5a3a5e', farH: 0.32, farA: 0.05, farF: 1, farLit: '#1c2148', farDark: '#10143a', snow: 0, farHaze: 0.2, midH: 0.1, midA: 0.01, haze: '#262a58', town: 0.6, townC: '#0a0f2a', water: 1, waterC: '#0d1840', wave: 0.6, ground: '#141432', groundLit: '#3c3560', fire: 1, seed: 41 },
    dawn: { top: '#0d2148', mid: '#4a6796', low: '#ffb27c', sun: '#fff1cf', sunX: 0.89, sunY: 0.44, sunR: 0.05, glow: 1, stars: 0.25, cloud: 0.5, cloudLit: '#ffb58c', farH: 0.42, farA: 0.27, farF: 1.35, farLit: '#f6a98c', farDark: '#33406c', snow: 1, snowC: '#ffdccb', farHaze: 0.24, midH: 0.31, midA: 0.09, midF: 1.7, midLit: '#6a6284', midDark: '#262c50', midHaze: 0.2, haze: '#e8a08a', water: 0.0, ground: '#1b1b30', groundLit: '#4d3d50', seed: 53 },
  }
  const NAMES = Object.keys(LAND)
  const IS_COLOR = NAMES.map((n) => typeof LAND[n] === 'string')

  const VERT = `#version 300 es
  in vec2 q; uniform mat4 m; uniform vec2 size; out vec2 p; out vec2 sheet;
  void main() { p = q; sheet = q * size; gl_Position = m * vec4((q - .5) * size, 0., 1.); }`
  const FRAG = `#version 300 es
  precision highp float;
  in vec2 p; in vec2 sheet; out vec4 color;
  uniform vec2 size; uniform float round, edge, time, scroll, light, open, alpha, dim; uniform vec3 paper;
  uniform sampler2D actor; uniform vec4 actorAt; uniform vec4 actorUV; uniform vec3 actorTint; uniform float actorOn; uniform int mode; uniform sampler2D art; uniform sampler2D digits; uniform vec4 digitsAt; uniform vec4 pan;
  ${NAMES.map((n, i) => `uniform ${IS_COLOR[i] ? 'vec3' : 'float'} ${n};`).join(' ')}
  float h1(float n) { uint x = uint(int(floor(n)) + 40000); x = (x ^ 61u) ^ (x >> 16); x *= 9u; x ^= x >> 4; x *= 0x27d4eb2du; x ^= x >> 15; return float(x & 0xffffffu) / 16777215.; }
  float h2(vec2 v) { ivec2 i = ivec2(floor(v)) + 9000; uint x = uint(i.x) * 1664525u + uint(i.y) * 1013904223u; x ^= x >> 16; x *= 0x45d9f3bu; x ^= x >> 16; return float(x & 0xffffffu) / 16777215.; }
  float n1(float x) { float f = fract(x); f = f * f * (3. - 2. * f); return mix(h1(x), h1(x + 1.), f); }
  float n2(vec2 v) { vec2 f = fract(v); f = f * f * (3. - 2. * f); return mix(mix(h2(v), h2(v + vec2(1, 0)), f.x), mix(h2(v + vec2(0, 1)), h2(v + 1.), f.x), f.y); }
  float f2(vec2 v) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n2(v); v = mat2(1.6, 1.2, -1.2, 1.6) * v; a *= .5; } return s; }
  float r2(vec2 v) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * (1. - abs(2. * n2(v) - 1.)); v = mat2(1.7, 1., -1., 1.7) * v; a *= .48; } return s; }
  float r1(float x) { float s = 0., a = .55; for (int i = 0; i < 7; i++) { float n = 1. - abs(2. * n1(x) - 1.); s += a * (i < 2 ? n * n : n); x = x * 2.13 + 3.7; a *= .43; } return s; }
  float px;
  float below(float y, float r) { return smoothstep(-px, px, r - y); }
  /** One range of mountains, seen from the side with light from it: colour and cover. */
  vec4 range(vec2 v, float base, float amp, float f, vec3 lit, vec3 dark, float snowy, float misty, float fine) {
    float x = v.x * f + seed * 7.3 + fine * 31.;
    float r = base + amp * (r1(x) - .62) * 1.5;
    float a = below(v.y, r);
    if (a <= 0.) return vec4(0.);
    float d = r - v.y;
    float slope = (r1(x + .03) - r1(x - .03)) * 7.;
    vec2 g = vec2(x * 2.4 + side * d * 2.2 + .5 * f2(vec2(x * 4., d * 9.)), d * 5. * f);
    float e = .035;
    float relief = (r2(g + vec2(e, 0.)) - r2(g - vec2(e, 0.))) * 5.;
    float l = clamp(.46 - side * (slope * .28 * exp(-d * 7.) + relief), 0., 1.);
    l = smoothstep(.12, .88, l);
    vec3 c = mix(dark, lit, l);
    float line = smoothstep(.02, .16, .17 * snowy + .16 * (f2(g * 1.7) - .5) - d * .62 + .05);
    c = mix(c, mix(snowC * dark * 2.1 + dark * .4, snowC, l), line * step(.01, snowy));
    c = mix(c, haze, clamp(misty + d * 1.5 * (misty + .12), 0., .96));
    return vec4(c, a);
  }
  vec3 sky(vec2 v, float asp) {
    float y = clamp((v.y - .2) / .8, 0., 1.);
    vec3 c = mix(low, mid, smoothstep(0., .42, y));
    c = mix(c, top, smoothstep(.3, 1., y));
    vec2 s = vec2(sunX * asp / 1.778, sunY);
    float d = length(v - s);
    c += sun * glow * (.55 * exp(-d * 3.4) + .5 * exp(-d * 11.));
    if (stars > 0.) {
      vec2 k = v * 62.; float n = h2(k); vec2 o = fract(k) - .5 - .5 * (vec2(h2(k + 71.), h2(k + 133.)) - .5);
      c += stars * vec3(.8, .9, 1.) * smoothstep(.90, 1., n) * exp(-dot(o, o) * 70.) * 1.6 * (.75 + .25 * sin(time * 3. + n * 90.)) * y;
    }
    if (aurora > 0.) {
      float w = v.x * 1.3 + .35 * f2(vec2(v.x * 1.5, time * .16)) + .1 * sin(v.x * 3. + time * .4);
      float foot = .52 + .1 * sin(w * 2.6) + .05 * sin(w * 6.1 + 1.);
      float band = smoothstep(foot - .015, foot + .04, v.y) * exp(-(v.y - foot) * 5.5);
      c += aurora * band * (.35 + .9 * pow(f2(vec2(w * 9., time * .22)), 2.) * 2.2) * mix(vec3(.12, .95, .55), vec3(.42, .25, .85), smoothstep(.0, .32, v.y - foot)) * .62;
    }
    if (cloud > 0.) {
      vec2 k = vec2(v.x * 1.5 + time * .02 + seed, v.y * 5.2);
      float n = f2(k + .6 * f2(k * 1.3)), m = f2(k + vec2(.0, -.24) + .6 * f2(k * 1.3 + vec2(0., -.3)));
      float a = smoothstep(.62 - cloud * .18, .86 - cloud * .12, n) * smoothstep(.06, .3, y) * smoothstep(1.15, .5, y);
      vec3 body = mix(mix(c, mid, .5) * .86, cloudLit, clamp(.45 + (n - m) * 3.2 + .3 * exp(-d * 2.), 0., 1.));
      c = mix(c, body, a * .85);
    }
    if (sunR > 0.) c = mix(c, sun * 1.35, smoothstep(sunR + .0025, sunR - .0025, d));
    if (fire > 0.) {
      for (int i = 0; i < 6; i++) {
        float n = float(i), t = time * .55 + n * .37, id = floor(t), s = fract(t);
        vec2 o = v - vec2(asp * (.1 + .8 * h1(id * 7. + n * 13.)), .56 + .32 * h1(id * 3. + n * 29.));
        float big = (.13 + .13 * h1(id + n * 5.)) * (1. - pow(1. - s, 3.)); o.y += s * s * .06;
        float r = length(o), an = atan(o.y, o.x), rays = 26., ray = abs(fract(an / 6.2832 * rays + h1(n + id)) - .5) * r * 6.2832 / rays;
        vec3 hue = .55 + .45 * cos(6.283 * (h1(id * 11. + n * 3.) * .6 + vec3(0., .28, .55)));
        float arm = exp(-ray * ray * 160000.) * smoothstep(big, big * .85, r) * smoothstep(big * (s * 1.02 - .3), big * .95, r);
        float tip = exp(-pow((r - big) * 130., 2.) - ray * ray * 70000.);
        c += fire * (hue * arm * .9 + (hue + .5) * tip * 1.7) * pow(1. - s, 1.4) * step(.02, s) * 2.;
        c += hue * exp(-r * 6.) * pow(1. - s, 3.) * .16;
      }
    }
    return c;
  }
  vec3 place(vec2 v, float asp) {
    px = fwidth(v.y) * .8;
    float far = scroll * .06, middle = scroll * .2, near = scroll * .46;
    vec3 c = sky(v, asp);
    vec4 r = range(v + vec2(far, 0.), farH, farA, farF, farLit, farDark, snow, farHaze, 0.);
    if (digitsAt.z > 0.) { // huge numbers that stand between the sky and the mountains
      vec2 k = (v - digitsAt.xy) / digitsAt.zw, kx = dFdx(k), ky = dFdy(k);
      if (k.x > 0. && k.x < 1. && k.y > 0. && k.y < 1.) {
        float a = textureGrad(digits, vec2(k.x, 1. - k.y), kx * vec2(1., -1.), ky * vec2(1., -1.)).a;
        vec3 ink = mix(vec3(1., .93, .82), low * 1.15 + .1, .3 * (1. - k.y));
        c = mix(c, ink, a);
      }
    }
    c = mix(c, r.rgb, r.a);
    if (water > .5) {
      float shore = .335;
      if (v.y < shore) {
        float d = shore - v.y, z = .03 / (d + .012);
        vec2 w = vec2((v.x - asp * .5) * z * 9. + scroll * .2 * z * 3. , z * 26. - time * .5);
        float n = f2(w) - .5;
        vec2 up = vec2(v.x + n * .06 * wave, shore + d * 1.15 + n * .10 * wave);
        vec3 s = mix(sky(vec2(up.x, max(up.y, .21)), asp), range(up + vec2(far, 0.), farH, farA, farF, farLit, farDark, snow, farHaze, 0.).rgb, range(up + vec2(far, 0.), farH, farA, farF, farLit, farDark, snow, farHaze, 0.).a);
        vec3 b = mix(s, waterC, .32 + .35 * smoothstep(0., .14, d));
        float gl = pow(clamp(f2(w * vec2(1.6, 2.)) * 1.25, 0., 1.), 7.) * 5.;
        b += sun * gl * glow * exp(-abs(v.x - sunX * asp / 1.778) * 3.2) * .8;
        c = mix(b, haze, .35 * exp(-d * 60.));
      }
    }
    r = range(v + vec2(middle, 0.), midH, midA, midF, midLit, midDark, snow * .35, midHaze, 1.);
    c = mix(c, r.rgb, r.a);
    if (town > 0.) {
      for (int k = 0; k < 3; k++) {
        float q = float(k), w = mix(.05, .13, q / 2.), x = v.x + scroll * mix(.1, .34, q / 2.) + seed + q * 9.;
        float id = floor(x / w), hh = town * mix(.42, .5, q / 2.) * pow(h1(id * 3. + q * 77.), 1.5) + .27;
        float in1 = fract(x / w) * w;
        if (v.y < hh && in1 > w * .04 * h1(id + 5.)) {
          vec3 b = mix(mix(haze, townC, .45 + .25 * q), townC * 1.6, smoothstep(.2, .6, v.y) * .4);
          vec2 cell = vec2(in1, v.y) / vec2(w / (3. + floor(h1(id * 9.) * 3.)), .017 + .007 * q);
          vec2 fc = fract(cell); float on = step(.52, h2(floor(cell) + id * 13.)) * step(.2, fc.x) * step(fc.x, .8) * step(.25, fc.y) * step(fc.y, .78);
          b += on * mix(lamps, vec3(.45, .9, .95), step(.7, h1(id * 5. + q))) * (.35 + .75 * h2(floor(cell) * 3. + id)) * mix(.5, 1., q / 2.);
          float sign = step(.62, h1(id * 17. + q)) * step(1., q) * smoothstep(.012, .008, abs(in1 - w * .16)) * step(.32, v.y) * step(v.y, hh - .04);
          b += sign * (h1(id * 23.) > .5 ? vec3(1., .22, .3) : vec3(.1, .9, .85)) * (.8 + .4 * step(.3, fract(v.y * 26.)));
          c = b;
        }
      }
    }
    if (trees > 0.) for (int k = 0; k < 2; k++) {
      float q = float(k), w = mix(.035, .07, q), x = v.x + scroll * mix(.3, .42, q) + seed * 3. + q * 5., foot = .24 + .02 * n1(x * 3.);
      float best = 0., side1 = 0.;
      for (int j = -1; j <= 1; j++) {
        float id = floor(x / w) + float(j), cx = (id + .5 + .5 * (h1(id * 3. + q) - .5)) * w, hh = mix(.12, .27, q) * (.55 + .6 * h1(id * 7. + q));
        float y = (v.y - foot) / hh; if (y > 1. || y < -.3) continue;
        float half1 = w * .62 * (1. - y) * (.62 + .38 * fract(y * 6.5 + .2 * h1(id))) ;
        float a = smoothstep(half1 + px, half1 - px, abs(x - cx)); if (a > best) best = a, side1 = (x - cx) / max(half1, .001);
      }
      vec3 b = mix(treeC, treeLit, smoothstep(.1, .9, side1 * side * .5 + .35 + .3 * n2(v * 90.)) * .8);
      c = mix(c, mix(b, haze, .3 * (1. - q)), best);
    }
    if (puffs > 0.) for (int k = 0; k < 2; k++) {
      // round trees in bloom, or in autumn
      float q = float(k), w = mix(.21, .42, q), x = v.x + scroll * mix(.28, .42, q) + seed * 3. + q * 5.;
      for (int j = -1; j <= 1; j++) {
        float id = floor(x / w) + float(j), cx = (id + .5 + .5 * (h1(id * 3. + q) - .5)) * w, rr = mix(.075, .165, q) * (.75 + .5 * h1(id * 7. + q)), cy = .24 + rr * 1.5;
        vec2 o = vec2(x - cx, v.y - cy);
        float stem = smoothstep(px, -px, abs(o.x + .012 * sin(v.y * 30. + id)) - rr * .075 * (1.3 - (v.y - .2) * 2.)) * step(v.y, cy) * step(.2, v.y);
        c = mix(c, mix(vec3(.12, .06, .05), haze, .25 * (1. - q)), stem);
        // a crown of round clumps
        float lump = 9.;
        for (int m = 0; m < 7; m++) { float n = float(m), an = n * 2.4 + id; vec2 oc = vec2(cos(an) * 1.05, sin(an) * .62 + .12) * rr * sqrt((n + .3) / 7.) * .95; lump = min(lump, length((o - oc) * vec2(.95, 1.08)) / (rr * (.5 + .16 * h1(id * 5. + n)))); }
        lump += .5 * (.5 - f2(vec2(x, v.y) * mix(60., 34., q) + id));
        float a = smoothstep(1. + px / rr, 1. - px / rr, lump);
        float leaf = f2(vec2(x, v.y) * mix(110., 66., q) + id * 3.), le = f2(vec2(x + .006 * side, v.y + .009) * mix(110., 66., q) + id * 3.);
        float l = clamp(.44 + (o.y / rr) * .34 + side * -.2 * o.x / rr + (leaf - le) * 2.1, 0., 1.);
        vec3 b = mix(puffC * .62, puffLit, smoothstep(.1, 1., l)); b = mix(b, puffC, .3);
        c = mix(c, mix(b, haze, .34 * (1. - q)), a);
      }
    }
    // the ground it runs on
    float gy = .205 + .012 * n1(v.x * 2.2 + scroll * 2.2 * 1. + seed) ;
    float a = below(v.y, gy);
    if (a > 0.) {
      float d = gy - v.y, z = 1. / (.06 + d * 1.0);
      vec2 g = vec2((v.x + scroll) * 7. , z * 1.4 + seed);
      vec2 s = vec2((v.x - asp * .5) * (1. + d * 1.6) + scroll * (1. + d * .9), d * 2.6);
      float n = f2(s * vec2(7., 26.) + seed), m = f2(s * vec2(7., 26.) + seed + vec2(.3 * side, .5));
      float l = clamp(.5 + (n - m) * 3.4 * rough + .34 * exp(-d * 26.) - d * 1.1, 0., 1.);
      vec3 b = mix(ground, groundLit, l);
      if (wet > 0.) {
        vec2 up = vec2(v.x + (n - .5) * .05, gy + d * 1.4);
        float id = floor((up.x + scroll * .34 + seed + 18.) / .13);
        vec3 lampy = mix(lamps, h1(id * 23.) > .5 ? vec3(1., .22, .3) : vec3(.1, .9, .85), step(.5, h1(id * 17. + 2.)));
        b += lampy * wet * .42 * pow(n1((up.x + scroll * .34) * 14.), 3.) * exp(-d * 5.) * (.5 + n);
      }
      b = mix(b, haze, .3 * exp(-d * 34.));
      c = mix(c, b, a);
    }
    if (flakes > 0.) for (int k = 0; k < 4; k++) {
      // what falls there: snow, petals, leaves, rain
      float q = float(k), big = mix(26., 9., q / 3.);
      vec2 w = vec2(v.x + scroll * (.3 + .3 * q) + .02 * sin(time * 1.3 + v.y * 9. + q * 2.) * step(flakeL, 2.) - time * flakeV * .35 + v.y * .12 * step(2., flakeL), v.y + time * flakeV * (1. + .35 * q)) * big;
      w.y /= flakeL;
      float n = h2(w + q * 57.); vec2 o = fract(w) - .5 - .6 * (vec2(h2(w + 13. + q), h2(w + 31. + q)) - .5);
      float an = time * (1. + n * 2.) + n * 40.; o = mat2(cos(an), sin(an), -sin(an), cos(an)) * (flakeL > 2. ? o * vec2(5., .0) + vec2(0., o.y) : o);
      if (flakeL > 2.) { o = fract(w) - .5; o.x = (o.x - .6 * (h2(w + 13. + q) - .5)) * 5.; o.y *= .8; }
      float a = step(1. - flakes * .55, n) * smoothstep(.13 + px * big, .13 - px * big, length(o * vec2(1., flakeL > 2. ? .35 : 1.7)));
      c = mix(c, flakeC * (.75 + .25 * q / 3.), a * (flakeL > 2. ? .35 : .9));
    }
    return c;
  }
  float box(vec2 q, vec2 b, float r) { vec2 d = abs(q) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
  void main() {
    vec2 at = sheet - size * .5;
    float d = box(at, size * .5, round), aa = fwidth(d) * .75 + 1e-5;
    float shape1 = smoothstep(aa, -aa, d);
    if (mode == 1) { vec4 t = texture(art, pan.xy + vec2(p.x, 1. - p.y) * pan.zw); color = vec4(t.rgb * t.rgb / max(t.a, .004) * light, t.a) * alpha; return; }
    if (mode == 2) { float s = 1. - smoothstep(-edge, edge, box(at, size * .5 - edge, round + edge * .5)); color = vec4(0., 0., 0., s * alpha); return; }
    float asp = (size.x - edge * 2.) / (size.y - edge * 2.);
    vec2 v = (sheet - edge) / (size.y - edge * 2.);
    float inner = edge > 0. ? smoothstep(aa, -aa, box(at, size * .5 - edge, round * .5)) : 1.;
    vec3 c = place(clamp(v, vec2(0.), vec2(asp, 1.)), asp);
    if (actorAt.z > 0.) {
      vec2 k = (v - actorAt.xy) / actorAt.zw + vec2(.5, 0.), kx = dFdx(k) * vec2(1., -1.) * actorUV.zw, ky = dFdy(k) * vec2(1., -1.) * actorUV.zw;
      // its shadow lies on the ground
      vec2 sh = (v - vec2(actorAt.x + actorAt.z * .06, .195)) / (actorAt.zw * vec2(.3, .06));
      c *= 1. - .45 * actorOn * exp(-dot(sh, sh) * 1.4);
      if (k.x > 0. && k.x < 1. && k.y > 0. && k.y < 1.) { vec4 t = textureGrad(actor, actorUV.xy + vec2(k.x, 1. - k.y) * actorUV.zw, kx, ky); c = mix(c, t.rgb * t.rgb * actorTint / max(t.a * t.a, .01), t.a * actorOn); }
    }
    vec2 q = p - .5; c *= 1. - .5 * dot(q, q) * (edge > 0. ? 1. : .9);
    c *= light;
    vec3 rim = paper * (.6 + .4 * light);
    c = mix(rim, c, inner);
    color = vec4(c * dim, 1.) * shape1 * alpha;
  }`

  // ---- the page ----
  let main, W, H, S, scale, gl, prog, at, sum, target
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    S = Math.min(W, H)
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    main = c.getContext('2d')
    startGl(c.width, c.height)
    return { W, H, S }
  }
  const startGl = (w, h) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
    gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true })
    if (!gl) throw new Error('This Style paints its places with WebGL 2, which this computer does not have')
    gl.getExtension('EXT_color_buffer_float')
    gl.getExtension('EXT_float_blend')
    const make = (vs, fs) => {
      const p = gl.createProgram()
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type)
        gl.shaderSource(s, src)
        gl.compileShader(s)
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
        gl.attachShader(p, s)
      }
      gl.bindAttribLocation(p, 0, 'q')
      gl.linkProgram(p)
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
      const u = {}
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const { name } = gl.getActiveUniform(p, i)
        u[name] = gl.getUniformLocation(p, name)
      }
      return { p, u }
    }
    prog = make(VERT, FRAG)
    prog.show = make(`#version 300 es
      in vec2 q; out vec2 p; void main() { p = q; gl_Position = vec4(q * 2. - 1., 0., 1.); }`, `#version 300 es
      precision highp float; in vec2 p; out vec4 color; uniform sampler2D map; uniform float k, grain; uniform int last;
      void main() { vec4 c = texture(map, p) * k; if (last == 1) { vec3 v = c.a > 0. ? c.rgb / c.a : vec3(0.); v = v * (1. + v * .1) / (1. + v * .3); v = mix(12.92 * v, 1.055 * pow(max(v, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, v)); float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + grain) * 43758.5453) - .5; c.rgb = clamp(v + n * .022 * (1. - .6 * v), 0., 1.) * c.a; } color = c; }`)
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const buffer = () => {
      const tex = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
      const fb = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
      return { tex, fb }
    }
    ;[target, sum] = [buffer(), buffer()]
    gl.viewport(0, 0, w, h)
  }
  const textures = new Map()
  /** A canvas as a texture, sent once (or again when its version changes). */
  const texture = (canvas) => {
    let t = textures.get(canvas)
    if (t?.version === (canvas.version ?? 0)) return t.tex
    t ??= { tex: gl.createTexture() }
    t.version = canvas.version ?? 0
    textures.set(canvas, t)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, t.tex)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    return t.tex
  }

  // ---- the lens: one unit is the picture's height at distance 1 ----
  const FOV = 1 // tan of half the view, up and down, times 2, at distance 1
  const times = (a, b) => {
    const o = new Float32Array(16)
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]
    return o
  }
  const move = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1])
  const turn = (axis, a) => {
    const [c, s] = [Math.cos(a), Math.sin(a)]
    return new Float32Array(axis === 'x' ? [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1] : axis === 'y' ? [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1] : [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
  }
  /** cam: { x, y, z, yaw, pitch, roll }: at z the picture shows a height of z. */
  const lens = (cam, jx = 0, jy = 0) => {
    const [n, f, a] = [0.02, 60, W / H]
    const p = new Float32Array([2 / (FOV * a), 0, 0, 0, 0, 2 / FOV, 0, 0, jx, jy, -(f + n) / (f - n), -1, 0, 0, (-2 * f * n) / (f - n), 0])
    let v = move(-cam.x, -cam.y, -cam.z)
    if (cam.yaw) v = times(turn('y', -cam.yaw), v)
    if (cam.pitch) v = times(turn('x', -cam.pitch), v)
    if (cam.roll) v = times(turn('z', -cam.roll), v)
    return times(p, v)
  }
  /** Where a place in the room is in the picture: [x, y, how big one unit is there]. */
  const spot = (cam, x, y, z = 0) => {
    const m = lens(cam)
    const w = m[3] * x + m[7] * y + m[11] * z + m[15]
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W, (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * H, H / w]
  }

  /**
   * list: what is drawn, far to near. A place: { land, x, y, z, w, h, yaw, pitch, roll, edge, round, scroll, time, light, dim, alpha, actor, digits, shade };
   * painted art: { art: canvas, x, y, z, w, h, pan: [x, y, w, h] }.
   */
  const quads = (list, cam, jx, jy) => {
    const { u } = prog
    gl.useProgram(prog.p)
    const view = lens(cam, jx, jy)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    for (const n of [2, 1, 0]) gl.activeTexture(gl.TEXTURE0 + n), gl.bindTexture(gl.TEXTURE_2D, null) // what is drawn into is not read
    gl.uniform1i(u.actor, 1)
    gl.uniform1i(u.digits, 2)
    gl.uniform1i(u.art, 0)
    for (const q of list) {
      if (!q || q.alpha <= 0) continue
      let m = move(q.x, q.y, q.z ?? 0)
      if (q.yaw) m = times(m, turn('y', q.yaw))
      if (q.pitch) m = times(m, turn('x', q.pitch))
      if (q.roll) m = times(m, turn('z', q.roll))
      if (q.shade) {
        // the soft shadow it throws on what hangs behind it
        const e = q.h * 0.09
        gl.uniform1i(u.mode, 2)
        gl.uniformMatrix4fv(u.m, false, times(times(view, m), move(0.03 * q.h, -0.06 * q.h, -0.001)))
        gl.uniform2f(u.size, q.w + e * 4, q.h + e * 4)
        gl.uniform1f(u.edge, e * 2)
        gl.uniform1f(u.round, 0)
        gl.uniform1f(u.alpha, 0.5 * q.shade * (q.alpha ?? 1))
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
      gl.uniformMatrix4fv(u.m, false, times(view, m))
      gl.uniform2f(u.size, q.w, q.h)
      gl.uniform1f(u.round, q.round ?? 0)
      gl.uniform1f(u.edge, q.edge ?? 0)
      gl.uniform1f(u.light, q.light ?? 1)
      gl.uniform1f(u.dim, q.dim ?? 1)
      gl.uniform1f(u.alpha, q.alpha ?? 1)
      if (q.art) {
        texture(q.art)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, texture(q.art))
        gl.uniform1i(u.mode, 1)
        gl.uniform4f(u.pan, ...(q.pan ?? [0, 0, 1, 1]))
      } else {
        gl.uniform1i(u.mode, 0)
        gl.uniform3f(u.paper, ...lin(q.paper ?? '#efe9dc'))
        gl.uniform1f(u.time, q.time ?? 0)
        gl.uniform1f(u.scroll, q.scroll ?? 0)
        const land = { ...LAND, ...(typeof q.land === 'string' ? LANDS[q.land] : q.land) }
        NAMES.forEach((n, i) => (IS_COLOR[i] ? gl.uniform3f(u[n], ...lin(land[n])) : gl.uniform1f(u[n], land[n])))
        const a = q.actor
        gl.uniform4f(u.actorAt, a?.x ?? 0, a?.y ?? 0, a?.w ?? 0, a?.h ?? 0)
        if (a) {
          const t = texture(a.art)
          gl.activeTexture(gl.TEXTURE1)
          gl.bindTexture(gl.TEXTURE_2D, t)
          gl.uniform4f(u.actorUV, ...a.uv)
          gl.uniform1f(u.actorOn, a.on ?? 1)
          gl.uniform3f(u.actorTint, ...lin(a.tint ?? '#ffffff'))
        }
        const d = q.digits
        gl.uniform4f(u.digitsAt, d?.x ?? 0, d?.y ?? 0, d?.w ?? 0, d?.h ?? 0)
        if (d) {
          const t = texture(d.art)
          gl.activeTexture(gl.TEXTURE2)
          gl.bindTexture(gl.TEXTURE_2D, t)
        }
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
  }
  const NOISE = Array.from({ length: 24 }, (_, i) => [((i * 0.754877666) % 1) - 0.5, ((i * 0.569840291) % 1) - 0.5])
  /** Several pictures of the same Frame, averaged: get(u) gives { list, cam } at u. */
  const shoot = (t, n, get, clear = [0, 0, 0, 0]) => {
    grain = Math.round(t * 30) % 7
    gl.bindFramebuffer(gl.FRAMEBUFFER, sum.fb)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    for (let i = 0; i < n; i++) {
      const u = Math.max(0, t - SHUTTER * (1 - (i + 0.5) / n))
      const { list, cam } = get(u)
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb)
      gl.clearColor(...clear)
      gl.clear(gl.COLOR_BUFFER_BIT)
      quads(list, cam, (NOISE[i][0] * 2) / main.canvas.width, (NOISE[i][1] * 2) / main.canvas.height)
      gl.bindFramebuffer(gl.FRAMEBUFFER, sum.fb)
      gl.useProgram(prog.show.p)
      gl.blendFunc(gl.ONE, gl.ONE)
      pass(target.tex, 1 / n, 0)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.useProgram(prog.show.p)
    gl.disable(gl.BLEND)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    pass(sum.tex, 1, 1)
    return gl.canvas
  }
  let grain = 0
  const pass = (tex, k, last) => {
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.uniform1i(prog.show.u.map, 0)
    gl.uniform1f(prog.show.u.k, k)
    gl.uniform1i(prog.show.u.last, last)
    gl.uniform1f(prog.show.u.grain, grain)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  // ---- what stands in the room, each painted once ----
  const canvas = (w, h, paint) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
    paint(c.getContext('2d'), w, h)
    return c
  }
  const kept = new Map()
  const once = (key, make) => (kept.has(key) || kept.set(key, make()), kept.get(key))
  const fade = (g, x0, y0, x1, y1, stops) => {
    const f = g.createLinearGradient(x0, y0, x1, y1)
    stops.forEach(([k, c]) => f.addColorStop(k, c))
    return f
  }
  const glow = (g, x, y, r, color, k, sy = 1) => {
    const [a, b, c] = rgb(color).map((v) => Math.round(v * 255))
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r)
    for (let i = 0; i <= 10; i++) f.addColorStop(i / 10, `rgba(${a},${b},${c},${k * (1 - smooth(i / 10))})`)
    g.save()
    g.translate(x, y)
    g.scale(1, sy)
    g.fillStyle = f
    g.fillRect(-r, -r, 2 * r, 2 * r)
    g.restore()
  }
  const WALL = { w: 8, h: 4.5, y: 1.35, z: -1.75 }
  const wall = (day) => once('wall' + day, () => canvas(2048, 1152, (g, w, h) => {
    const k = w / WALL.w
    const X = (x) => w / 2 + x * k
    const Y = (y) => h / 2 - (y - WALL.y) * k
    g.fillStyle = fade(g, 0, 0, 0, h, day ? [[0, '#4d3029'], [0.6, '#6f4836'], [1, '#54342a']] : [[0, '#160d0b'], [0.6, '#2a1712'], [1, '#1d100d']])
    g.fillRect(0, 0, w, h)
    // boards, each a little different
    for (let i = 0; i < 22; i++) {
      const x = (i * w) / 22
      g.fillStyle = `rgba(${i % 2 ? '255,205,160' : '0,0,0'},${0.035 * hash(i + 3)})`
      g.fillRect(x, 0, w / 22, h)
      g.fillStyle = 'rgba(0,0,0,.34)'
      g.fillRect(x, 0, 2.5, h)
      g.fillStyle = 'rgba(255,214,170,.05)'
      g.fillRect(x + 2.5, 0, 1.5, h)
    }
    if (!day) glow(g, X(-1.35), Y(0.75), 1.9 * k, '#ff9a3c', 0.62)
    if (!day) glow(g, X(-1.35), Y(0.55), 0.95 * k, '#ffc67a', 0.5)
    if (day) {
      glow(g, X(1.7), Y(1.2), 3.0 * k, '#ffb98a', 0.42)
      // the first sun falls through the window onto the boards
      g.save()
      g.filter = 'blur(7px)'
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const [x, y] = [X(-1.72) + a * 0.86 * k, Y(1.62) + b * 0.62 * k + a * 0.16 * k]
        g.fillStyle = 'rgba(255,196,128,.6)'
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + 0.8 * k, y + 0.15 * k)
        g.lineTo(x + 0.8 * k, y + 0.71 * k)
        g.lineTo(x, y + 0.56 * k)
        g.fill()
      }
      g.restore()
    }
    // the window
    const [x0, y0, ww, hh] = [X(1.02), Y(1.95), 1.36 * k, 1.28 * k]
    g.fillStyle = day ? '#c9a487' : '#0e0806'
    g.fillRect(x0 - 15, y0 - 15, ww + 30, hh + 34)
    g.fillStyle = day ? fade(g, 0, y0, 0, y0 + hh, [[0, '#7fa6c9'], [0.55, '#f3c9a8'], [0.8, '#ffdfae'], [1, '#e8a884']]) : fade(g, 0, y0, 0, y0 + hh, [[0, '#050a1c'], [0.7, '#10264a'], [1, '#1d3f63']])
    g.fillRect(x0, y0, ww, hh)
    g.save()
    g.beginPath()
    g.rect(x0, y0, ww, hh)
    g.clip()
    if (day) glow(g, x0 + ww * 0.34, y0 + hh * 0.7, 150, '#fff3cf', 1)
    else for (let i = 0; i < 40; i++) g.fillStyle = `rgba(220,235,255,${0.7 * hash(i)})`, g.fillRect(x0 + hash(i * 3.1) * ww, y0 + hash(i * 5.7) * hh * 0.6, 2, 2)
    for (let i = 0; i < 11; i++) {
      const [bx, bh] = [x0 + (i / 11) * ww, hh * (0.12 + 0.24 * hash(i * 7.7))]
      g.fillStyle = day ? '#8d6f77' : '#070d1a'
      g.fillRect(bx, y0 + hh - bh, ww / 11 + 1, bh)
      if (!day) for (let a = 0; a < 4; a++) for (let b = 0; b < 12; b++) if (hash(i * 31 + a * 7 + b * 3) > 0.62 && b * 9 < bh - 12) g.fillStyle = 'rgba(255,200,120,.8)', g.fillRect(bx + 4 + a * 7, y0 + hh - bh + 7 + b * 9, 3.6, 4.6)
    }
    if (!day) glow(g, x0 + ww * 0.7, y0 + hh * 0.2, 60, '#dfeaff', 0.25)
    g.restore()
    g.fillStyle = day ? '#d9b496' : '#1a0f0b'
    g.fillRect(x0 + ww / 2 - 5, y0, 10, hh)
    g.fillRect(x0, y0 + hh * 0.46, ww, 10)
    g.fillStyle = day ? '#ecc9a8' : '#2a1811'
    g.fillRect(x0 - 26, y0 + hh + 12, ww + 52, 17)
    // the corners stay dark
    g.fillStyle = fade(g, 0, 0, 0, h, [[0, 'rgba(6,3,3,.55)'], [0.35, 'rgba(6,3,3,0)'], [1, 'rgba(6,3,3,0)']])
    g.fillRect(0, 0, w, h)
  }))
  const DESK = { w: 8, h: 4.4, z: 0.5 }
  const desk = (day) => once('desk' + day, () => canvas(2048, 1126, (g, w, h) => {
    g.fillStyle = day ? '#7d4c30' : '#4a2917'
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 420; i++) {
      const y = hash(i * 1.7) * h
      const [x, l] = [hash(i * 2.9) * w - 200, 200 + 900 * hash(i * 4.3)]
      g.strokeStyle = hash(i * 9.1) > 0.55 ? 'rgba(255,190,130,.06)' : 'rgba(20,6,0,.13)'
      g.lineWidth = 1 + 4 * hash(i * 6.1)
      g.beginPath()
      g.moveTo(x, y)
      g.bezierCurveTo(x + l / 3, y + 9 * (hash(i) - 0.5), x + (2 * l) / 3, y + 9 * (hash(i + 50) - 0.5), x + l, y)
      g.stroke()
    }
    for (const y of [0.24, 0.5, 0.76]) g.fillStyle = 'rgba(10,3,0,.5)', g.fillRect(0, h * y, w, 3)
    const k = w / DESK.w
    const [X, Y] = [(x) => w / 2 + x * k, (z) => h / 2 + (z - DESK.z) * k]
    if (day) glow(g, X(1.3), Y(-0.6), 2.2 * k, '#ffc890', 0.6)
    else glow(g, X(-1.0), Y(-0.1), 1.7 * k, '#ffb25a', 0.62), glow(g, X(-1.0), Y(-0.3), 0.7 * k, '#ffdf9e', 0.45)
    g.globalCompositeOperation = 'multiply'
    const v = g.createRadialGradient(X(0), Y(0.1), 0.8 * k, X(0), Y(0.1), 3.4 * k)
    v.addColorStop(0, '#ffffff')
    v.addColorStop(1, day ? '#4a3029' : '#1a0f0c')
    g.fillStyle = v
    g.fillRect(0, 0, w, h)
  }))
  const blob = () => once('blob', () => canvas(256, 256, (g) => glow(g, 128, 128, 128, '#050201', 1)))
  const shine = () => once('shine', () => canvas(256, 256, (g) => glow(g, 128, 128, 128, '#ffbf6a', 0.75)))
  const lamp = () => once('lamp', () => canvas(520, 760, (g) => {
    const metal = (x0, x1) => fade(g, x0, 0, x1, 0, [[0, '#2a0c08'], [0.3, '#b23a22'], [0.55, '#7c2415'], [1, '#210806']])
    g.fillStyle = fade(g, 170, 0, 350, 0, [[0, '#2a1a10'], [0.35, '#d9a35c'], [0.6, '#8a5a2a'], [1, '#1c0f08']])
    g.fillRect(252, 230, 16, 480)
    g.beginPath()
    g.ellipse(260, 716, 104, 26, 0, 0, 7)
    g.fill()
    g.fillStyle = metal(120, 400)
    g.beginPath()
    g.moveTo(196, 70)
    g.quadraticCurveTo(260, 20, 324, 70)
    g.quadraticCurveTo(420, 130, 446, 262)
    g.quadraticCurveTo(260, 300, 74, 262)
    g.quadraticCurveTo(100, 130, 196, 70)
    g.fill()
    g.fillStyle = '#fff0c4'
    g.beginPath()
    g.ellipse(260, 268, 178, 19, 0, 0, 7)
    g.fill()
    g.strokeStyle = 'rgba(255,190,130,.5)'
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(190, 92)
    g.quadraticCurveTo(122, 140, 104, 240)
    g.stroke()
  }))

  // ---- the counter: four drums behind a brass edge, the last one in orange ----
  const COUNTER = { w: 0.92, h: 0.335, d: 0.3 }
  const FACE = (size, weight = 800) => `${weight} ${size}px 'Year Sans'`
  let front
  const counter = (from, to, r, color, day) => {
    const [w, h] = [1380, 502]
    const body = once('body', () => canvas(w, h, (g) => {
      const round = (x, y, a, b, q) => (g.beginPath(), g.roundRect(x, y, a, b, q))
      round(0, 0, w, h, 54)
      g.fillStyle = fade(g, 0, 0, 0, h, [[0, '#5c8b7a'], [0.05, '#2f5d50'], [0.5, '#21493f'], [0.93, '#143029'], [1, '#0a1a16']])
      g.fill()
      g.save()
      g.clip()
      glow(g, 60, 90, 620, '#ffcf8a', 0.4)
      for (let i = 0; i < 2600; i++) g.fillStyle = `rgba(${hash(i) > 0.5 ? '255,240,210' : '0,0,0'},.045)`, g.fillRect(hash(i * 1.3) * w, hash(i * 2.7) * h, 3, 3)
      g.restore()
      round(66, 62, w - 132, h - 124, 40)
      g.fillStyle = fade(g, 0, 62, 0, h - 62, [[0, '#fbe2a4'], [0.1, '#c8923f'], [0.5, '#8a5c22'], [0.9, '#c08a3c'], [1, '#54340f']])
      g.fill()
      round(86, 82, w - 172, h - 164, 26)
      g.fillStyle = '#050404'
      g.fill()
      for (const [x, y] of [[36, 36], [w - 36, 36], [36, h - 36], [w - 36, h - 36]]) {
        g.fillStyle = fade(g, x - 12, y - 12, x + 12, y + 12, [[0, '#ffe3a6'], [1, '#6e4517']])
        g.beginPath()
        g.arc(x, y, 12, 0, 7)
        g.fill()
        g.strokeStyle = '#3a220a'
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(x - 7, y - 5)
        g.lineTo(x + 7, y + 5)
        g.stroke()
      }
    }))
    front ??= canvas(w, h, () => {})
    const g = front.getContext('2d')
    g.clearRect(0, 0, w, h)
    g.drawImage(body, 0, 0)
    const [x0, y0, ww, hh] = [96, 92, w - 192, h - 184]
    const one = ww / 4
    const R = hh * 0.66
    for (let i = 0; i < 4; i++) {
      const x = x0 + i * one + 5
      const last = i === 3
      g.save()
      g.beginPath()
      g.roundRect(x, y0, one - 10, hh, 14)
      g.clip()
      g.fillStyle = last ? color : '#1b1917'
      g.fillRect(x, y0, one, hh)
      const turned = from[i] === to[i] ? 0 : r
      const [a, b] = [Number(from[i]), Number(to[i])]
      for (let n = -1; n <= 2; n++) {
        const ch = n === 0 ? from[i] : n === 1 ? to[i] : Number.isNaN(a + b) || from[i] === ' ' ? '' : String((n < 0 ? a + 9 : b + 1) % 10)
        const q = (n - turned) * 58 * RAD
        if (Math.abs(q) > 1.5) continue
        g.save()
        g.translate(x + one / 2 - 5, y0 + hh / 2 + R * Math.sin(q))
        g.scale(1, Math.max(0.02, Math.cos(q)))
        g.font = FACE(hh * 0.98)
        g.textAlign = 'center'
        g.fillStyle = last ? '#fff6e6' : '#f4ead6'
        g.fillText(ch, 0, hh * 0.345)
        g.fillStyle = 'rgba(0,0,0,.28)'
        g.fillRect(-one, hh * 0.56, 2 * one, 5)
        g.restore()
      }
      g.fillStyle = fade(g, 0, y0, 0, y0 + hh, [[0, 'rgba(0,0,0,.93)'], [0.16, 'rgba(0,0,0,.5)'], [0.36, 'rgba(0,0,0,.05)'], [0.44, 'rgba(255,238,205,.12)'], [0.55, 'rgba(0,0,0,0)'], [0.8, 'rgba(0,0,0,.5)'], [1, 'rgba(0,0,0,.95)']])
      g.fillRect(x, y0, one, hh)
      g.restore()
    }
    // the glass
    g.save()
    g.beginPath()
    g.roundRect(86, 82, w - 172, h - 164, 26)
    g.clip()
    g.fillStyle = day ? 'rgba(255,226,190,.09)' : 'rgba(255,205,140,.06)'
    g.beginPath()
    g.moveTo(130, 82)
    g.lineTo(420, 82)
    g.lineTo(190, h)
    g.lineTo(-100, h)
    g.fill()
    g.restore()
    front.version = `${from}${to}${r.toFixed(4)}${color}${day > 0.5}`
    return front
  }
  const lid = () => once('lid', () => canvas(1380, 450, (g, w, h) => {
    g.beginPath()
    g.roundRect(0, 0, w, h, 34)
    g.fillStyle = fade(g, 0, 0, w, 0, [[0, '#a5c29a'], [0.25, '#5b8f7c'], [1, '#2a5347']])
    g.fill()
    g.fillStyle = 'rgba(255,246,220,.4)'
    g.fillRect(20, h - 9, w - 40, 6)
    g.fillStyle = '#c8923f'
    g.beginPath()
    g.roundRect(330, 70, w - 660, 84, 42)
    g.fill()
    g.fillStyle = '#050302'
    g.beginPath()
    g.roundRect(344, 82, w - 688, 60, 30)
    g.fill()
  }))

  // ---- an actor of this film's own, in Wispy's place ----
  const mine = {}
  /** Wispy, or the actor given to motion.yours, in the same box and with the same hops, lean and squash. more: what else the actor is told. */
  const player = (g, u, part, act, more = {}) => {
    if (!mine.actor) return wispy.draw(g, u, part, act)
    const at = wispy.where(u, part, act)
    const [o, x, y] = [[0, 0], [1, 0], [0, 1]].map(at.out)
    const list = Array.isArray(act.pose) ? act.pose : [[-9, act.pose]]
    const [since, pose] = list.reduce((last, k) => (u >= k[0] ? k : last), list[0])
    const look = [1, 2].map((n) => along(u, (act.look ?? [[-9, 0, 0]]).map((k) => [k[0], k[n], 120, 16])))
    const blink = (act.blink ?? []).some((b) => u >= b && u < b + 0.12)
    g.save()
    g.transform(x[0] - o[0], x[1] - o[1], y[0] - o[0], y[1] - o[1], o[0], o[1])
    g.lineJoin = g.lineCap = 'round'
    mine.actor(g, { pose, since: u - since, now: u, look, blink, ...more })
    g.restore()
    return at
  }
  /**
   * What this film brings instead of Wispy. Call it once in every Scene, before motion.year, with the same function.
   * actor(g, { pose, since, now, look, blink, runs, step }): draws it in a box 200 wide and 186 high, its soles in the middle of the lower
   * edge (100, 186), its body from 38 to 162, its eyes at (70, 64) and (130, 64). pose: the name the film gives for this moment, look:
   * [x, y], where it looks, -1 to 1. The film moves, leans and squashes it. runs: true while it runs to the right, step: where it is in its run, 1 for each two strides.
   */
  const yours = (all) => Object.assign(mine, all)

  // ---- the ghost ----
  const GHOST = 640 // one side of its canvas; the body is 330 high in it and stands 80 above the lower edge
  let ghostArt
  /** v: { pose, look, move, reach, float, light, shade }, all of them as wispy.draw takes them. */
  const ghost = (u, v) => {
    ghostArt ??= canvas(GHOST, GHOST, () => {})
    const g = ghostArt.getContext('2d')
    g.clearRect(0, 0, GHOST, GHOST)
    const run = v.run ?? (() => 0)
    if (mine.actor) {
      player(g, u, { x: 320 - 128.5, y: 560 - 330, w: 257, h: 330 }, v, { runs: Boolean(v.reach), step: v.step ?? 0 })
      ghostArt.version = u
      return ghostArt
    }
    g.save()
    g.translate(-run(u), 0)
    wispy.draw(g, u, { x: 320 - 128.5, y: 560 - 330, w: 257, h: 330, color: v.color }, { ...v, move: (s) => { const m = v.move?.(s) ?? {}; return { ...m, x: (m.x ?? 0) + run(s) } } })
    g.restore()
    ghostArt.version = u
    return ghostArt
  }
  /** Eight still moments of a run on one sheet, for the pictures of the year. */
  const runs = () => once('runs', () => canvas(1024, 512, (g) => {
    for (let i = 0; i < 8; i++) {
      const q = i / 8
      g.save()
      g.beginPath()
      g.rect((i % 4) * 256, i > 3 ? 256 : 0, 256, 256)
      g.clip()
      g.translate((i % 4) * 256 - 1000, i > 3 ? 256 : 0)
      const up = Math.abs(Math.sin(q * Math.PI * 2))
      if (mine.actor) player(g, 1, { x: 1000 + 128 - 58, y: 226 - 150 - 26 * up, w: 116, h: 150 }, { pose: i % 4 === 2 ? 'cheer' : 'ready', float: 0, look: [[-9, 0.7, i % 3 ? 0 : -0.5]], move: () => ({ r: 9 - 7 * q }) }, { runs: true, step: q * 2 })
      else wispy.draw(g, 1, { x: 1000 + 128 - 58, y: 226 - 150 - 26 * up, w: 116, h: 150 }, { pose: i % 4 === 2 ? 'cheer' : 'ready', float: 0, seed: i, look: [[-9, 0.7, i % 3 ? 0 : -0.5]], move: (s) => ({ x: 420 * (s - 1), r: 9 - 7 * q, sx: 1 - 0.1 * up, sy: 1 + 0.1 * up }) })
      g.restore()
    }
  }))
  /** A word as wide as it wants to be, 512 high, to stand behind the mountains. */
  const word = (text) => once('word' + text, () => {
    const pen = document.createElement('canvas').getContext('2d')
    pen.font = FACE(600, 850)
    const w = Math.ceil(pen.measureText(text).width) + 20
    return canvas(w, 450, (g) => {
      g.font = FACE(600, 850)
      g.fillStyle = '#ffffff'
      g.fillText(text, 10, 436)
    })
  })
  /** The largest hole in the letters of a word (in an O, an R): its middle in parts of the word's picture from its lower left, r in parts of its height. */
  const hole = (text) => once('hole' + text, () => {
    const art = word(text.trim())
    const [w, h] = [Math.ceil(art.width / 3), Math.ceil(art.height / 3)]
    const small = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')
    small.drawImage(art, 0, 0, w, h)
    const { data } = small.getImageData(0, 0, w, h)
    const seen = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] > 127) seen[i] = 1
    let best = null
    for (let i = 0; i < w * h; i++) {
      if (seen[i]) continue
      const todo = [i]
      seen[i] = 1
      let [x0, x1, y0, y1, n] = [w, 0, h, 0, 0]
      while (todo.length) {
        const c = todo.pop()
        const [x, y] = [c % w, Math.floor(c / w)]
        ;[x0, x1, y0, y1, n] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y), n + 1]
        for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (a >= 0 && b >= 0 && a < w && b < h && !seen[b * w + a]) (seen[b * w + a] = 1), todo.push(b * w + a)
      }
      if (x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1) continue // open to the outside
      if (n > 40 && n > (best?.n ?? 0)) best = { n, x: (x0 + x1 + 1) / 2 / w, y: 1 - (y0 + y1 + 1) / 2 / h, r: Math.min(x1 - x0 + 1, y1 - y0 + 1) / 2 / h }
    }
    return best
  })
  const behind = (text, asp, y, h) => {
    const art = word(text.trim())
    const w = Math.min((h * art.width) / art.height, asp * 0.9)
    return { art, w, h: (w * art.height) / art.width, x: (asp - w) / 2, y }
  }

  // ---- the year: twelve places, and what falls in them ----
  const YEAR = [
    { ...LANDS.snow, flakes: 0.7, flakeC: '#e8f4ff', flakeV: 0.12 },
    { ...LANDS.ridge, flakes: 0.35, flakeC: '#ffffff', flakeV: 0.1 },
    { ...LANDS.spring, flakes: 0.55, flakeC: '#ff9db8', flakeV: 0.09 },
    { ...LANDS.town, flakes: 0.8, flakeC: '#9fd0dc', flakeV: 1.7, flakeL: 5 },
    { ...LANDS.spring, puffC: '#3d8a4c', puffLit: '#cfe58a', top: '#2f86b8', mid: '#8fcfe0', sunX: 1.35, seed: 19 },
    { ...LANDS.sea },
    { ...LANDS.dunes },
    { ...LANDS.sea, top: '#38356e', mid: '#d8717c', low: '#ffc27a', sun: '#ffe9b0', sunX: 0.5, sunY: 0.45, sunR: 0.075, cloudLit: '#ff9a7a', haze: '#e79a86', waterC: '#5a4a80', farLit: '#a8637a', farDark: '#4a3a66', ground: '#6a3f4c', groundLit: '#d99a7a', seed: 29 },
    { ...LANDS.ridge, top: '#5a86a8', mid: '#a9c3c9', low: '#f0dcc0', sun: '#fff4da', farLit: '#b9b4a8', farDark: '#4d6478', snow: 0.4, snowC: '#f4f2ee', haze: '#c9d2cf', ground: '#4c4a34', groundLit: '#a79a5a', midLit: '#8f8a5a', midDark: '#3e4a3c', seed: 61 },
    { ...LANDS.autumn, flakes: 0.55, flakeC: '#ffb04a', flakeV: 0.13 },
    { ...LANDS.ridge, water: 0, trees: 1, treeC: '#10222c', treeLit: '#5b8088', top: '#24404e', mid: '#6d8f96', low: '#c9cdbd', sunR: 0, glow: 0.15, farLit: '#8aa3a6', farDark: '#38545e', snow: 0.5, snowC: '#dfe8e6', haze: '#a9bcb9', cloud: 0.8, cloudLit: '#c9d2cc', ground: '#24322f', groundLit: '#6d8276', flakes: 0.7, flakeC: '#cfe0e0', flakeV: 1.5, flakeL: 5, seed: 71 },
    { ...LANDS.fire },
  ]
  const RING = { r: 1.06, y: 0.37, w: 0.51, h: 0.3 } // the ground in its pictures is 0.06 above their lower edge
  const STEP = 30 * RAD
  const FLOOR = RING.y - RING.h / 2 + 0.06
  /** A smooth curve through points [[t, v], ...], its speed carried over from one to the next. */
  const through = (u, pts) => {
    if (u <= pts[0][0]) return pts[0][1]
    let i = pts.findIndex((p) => p[0] > u)
    if (i < 0) return pts[pts.length - 1][1]
    const slope = (n) => (n <= 0 || n >= pts.length - 1 ? 0 : (pts[n + 1][1] - pts[n - 1][1]) / (pts[n + 1][0] - pts[n - 1][0]))
    const [[a, p], [b, q]] = [pts[i - 1], pts[i]]
    const [d, k] = [b - a, (u - a) / (b - a)]
    return (2 * k ** 3 - 3 * k * k + 1) * p + (k ** 3 - 2 * k * k + k) * d * slope(i - 1) + (3 * k * k - 2 * k ** 3) * q + (k ** 3 - k * k) * d * slope(i)
  }

  // the moments of the film
  const AT = { burst: 0.7, each: 0.185, jam: 4.75, stomp: 5.95, ring: 6.5, leap: 7.35, land: 8.05, clunk: 15.1, quiet: 16.0, rise: 17.5, back: 20.6, home: 21.55, hang: 21.4, sleep: 22.6 }
  const LAP = [[AT.land, 0], [9.2, 0.75], [9.95, 1.7], [10.6, 2.75], [11.15, 3.8], [11.65, 4.85], [12.15, 5.95], [12.65, 7.1], [13.15, 8.3], [13.65, 9.5], [14.15, 10.6], [14.6, 11.45], [AT.clunk, 12.06], [15.5, 12]]
  /** How many pictures have gone by. The ring turns in pushes: a picture lingers in front, then the next one swings in. */
  const lap = (u) => {
    const p = through(u, LAP)
    return p - ((0.62 * smooth(p / 0.5) * (1 - 0.6 * smooth((p - 6.5) / 2)) * smooth((12 - p) / 0.8)) / (2 * Math.PI)) * Math.sin(2 * Math.PI * p)
  }
  const PLACES = 20 // the ring's twelve, and eight more that only fly past
  /** Where picture i hangs in the storm: spread over the picture round the counter, near and far. */
  const HUNG = [[0.6, 0.27, 1.45], [-0.64, 0.12, 1.9], [0.44, -0.3, 1.75], [-0.3, 0.36, 2.1], [-0.47, -0.27, 1.6], [0.37, 0.14, 2.6], [-0.74, 0.38, 1.3], [0.02, -0.4, 1.5], [0.72, -0.07, 1.9], [-0.76, -0.12, 1.5], [0.17, 0.42, 1.9], [0.84, -0.36, 1.2],
    [-0.37, 0.1, 2.9], [0.32, -0.06, 3], [-0.55, -0.45, 1.1], [0.55, 0.04, 2.5], [-0.1, 0.46, 1.7], [0.36, -0.48, 1.2], [-0.86, 0.17, 1.4], [0.82, 0.12, 1.6]]
  const hung = (i) => ({ sx: HUNG[i][0], sy: HUNG[i][1], near: HUNG[i][2] })
  const LENS = { y: 0.47, z: 2.2 }
  const picture = (i, u, year) => {
    const born = AT.burst + i * AT.each
    if (u < born) return null
    const mine = i < 12
    const s = u - born
    const k = out(s / 0.9, 4)
    // time in the storm runs slow once the counter jams
    const drift = u < AT.jam ? s : AT.jam - born + 0.35 * (1 - Math.exp(-(u - AT.jam) / 0.35)) + 0.03 * (u - AT.jam)
    const { sx, sy, near } = hung(i)
    const d = near - 0.05 * drift
    const at = { x: sx * d, y: LENS.y + sy * d, z: LENS.z - d }
    const jolt = ring(u - AT.stomp, 21, 6) * 0.02 * (i % 2 ? 1 : -1)
    const q = {
      x: mix(0, at.x, k), y: mix(0.3, at.y, k) + 0.35 * Math.sin(Math.PI * clamp(s / 0.7)) * (1 - k) + jolt, z: mix(-0.1, at.z, k),
      w: RING.w * mix(0.12, 1, out(s / 0.5)), h: RING.h * mix(0.12, 1, out(s / 0.5)),
      yaw: -0.22 * sx + 1.6 * (1 - k), pitch: 0.1 * Math.sin(drift * 0.7 + i), roll: (hash(i * 9.7) - 0.5) * 0.16 + 0.03 * Math.sin(drift * 0.9 + i * 2) + 5 * (1 - k) * (i % 2 ? 1 : -1),
      alpha: clamp(s / 0.06), light: 0.92, on: 1,
    }
    if (u > AT.ring) {
      if (!mine) {
        // the rest rushes past the lens
        const go = into((u - AT.ring - 0.03 * (i - 12)) / 1.15, 2)
        if (go >= 1) return null
        q.z += (3.4 - q.z) * go
        q.x += q.x * 1.6 * go
        q.y += (q.y - LENS.y) * 1.6 * go
        return q
      }
      const m = smoother((u - AT.ring - 0.035 * i) / 0.95)
      const p = lap(u)
      const a = (i - p) * STEP + 0.02 * ring(u - AT.clunk - 0.4, 11, 4)
      const whole = Math.atan2(Math.sin(a), Math.cos(a))
      const bob = 0.006 * Math.sin(u * 1.7 + i) * (1 - smooth(Math.abs(Math.cos(a / 2)) * 4 - 3)) + 0.02 * ring(u - AT.clunk, 24, 7) * (1 - Math.cos(a)) * 0.5
      const to = { x: RING.r * Math.sin(a), y: RING.y + bob, z: RING.r * Math.cos(a), yaw: whole }
      const lift = Math.sin(Math.PI * m)
      q.x = mix(q.x, to.x, m) * (1 + 0.35 * lift)
      q.y = mix(q.y, to.y, m) + 0.2 * lift
      q.z = mix(q.z, to.z, m)
      q.yaw = mix(q.yaw, to.yaw, m)
      q.pitch *= 1 - m
      q.roll *= 1 - m
      q.on = 1 - smooth((u - 7.3) / 0.5)
      q.scroll = -whole * 0.55
      q.spun = whole
    }
    if (i === 0 && u > 12) q.dawn = true
    // the year goes back into the counter; the new picture stays, then hangs on the wall
    if (u > AT.back) {
      if (i > 0) {
        const m = clamp((u - AT.back - 0.035 * ((i * 5) % 12)) / 0.62)
        if (m >= 1) return null
        const [e, l] = [into(m, 2), Math.sin(Math.PI * m)]
        Object.assign(q, { x: mix(q.x, 0, e), y: mix(q.y, 0.3, e) + 0.45 * l, z: mix(q.z, -0.1, e), w: q.w * mix(1, 0.14, e), h: q.h * mix(1, 0.14, e), roll: 3 * e * (i % 2 ? 1 : -1), yaw: q.yaw * (1 - e) })
      } else {
        const m = smoother((u - AT.hang) / 1.0)
        Object.assign(q, { x: mix(q.x, HANGS.x, m), y: mix(q.y, HANGS.y, m) + 0.34 * Math.sin(Math.PI * m), z: mix(q.z, HANGS.z + 0.02, m), w: mix(q.w, HANGS.w, m), h: mix(q.h, HANGS.h, m), roll: -0.12 * Math.sin(Math.PI * m) + 0.05 * ring(u - AT.hang - 0.98, 9, 2.6) })
      }
    }
    return q
  }
  const HANGS = { x: -0.62, y: 1.2, z: WALL.z + 0.03, w: 0.92, h: 0.54 }

  /** The lens. */
  const eye = (u) => {
    const R = RING.r
    const z = along(u, [[0, 1.28], [0.62, 1.62, 26, 9], [1.0, LENS.z, 7, 5.2], [AT.jam + 0.15, LENS.z - 0.12, 9, 6], [AT.ring, LENS.z + 0.25, 20, 8.6], [AT.leap + 0.12, R + 0.3, 30, 10.4], [9.0, R + 0.36, 6, 4.8], [10.6, R + 0.315, 6, 4.8], [12.35, 2.16, 9, 5.8], [14.0, 1.98, 5, 4.4], [AT.clunk + 0.55, R + 0.275, 14, 7.4], [AT.quiet + 0.4, R + 0.248, 5, 4.4], [AT.back - 0.15, 1.95, 11, 6.6], [AT.home + 0.2, 1.28, 6, 4.9]])
    const y = along(u, [[0, 0.41], [0.62, 0.47, 12, 7], [AT.ring, 1.0, 14, 7.4], [AT.leap + 0.12, RING.y, 30, 10.4], [12.35, 1.2, 9, 5.8], [AT.clunk + 0.55, RING.y, 14, 7.4], [AT.back - 0.15, 0.55, 11, 6.6], [AT.home + 0.2, 0.41, 6, 4.9]])
    const high = clamp((y - 0.6) / 0.6)
    const push = ring(u - AT.stomp, 26, 7) * 0.006 + ring(u - AT.clunk, 27, 6) * 0.016 + ring(u - AT.jam, 30, 9) * 0.006
    const running = smooth((u - AT.land) / 0.4) * (1 - smooth((u - 12.3) / 0.5))
    return { x: 0.02 * Math.sin(u * 0.5) * (1 - running) * (1 - smooth((u - AT.clunk) / 0.8)) + 0.022 * running * Math.sin(u * 1.6), y: y + push + 0.006 * running * Math.sin(lap(u) * 4 * Math.PI), z, pitch: -0.41 * smooth(high), roll: 0.012 * Math.sin(u * 0.7) * (u < AT.leap ? 1 : 0) + 0.018 * running * Math.sin(lap(u) * Math.PI) + push * 0.4 }
  }

  /** How far the last drum has turned from the old year to the new one. */
  const turn1 = (u) => {
    let r = 0
    for (let i = 0; i < PLACES; i++) r += (0.47 / PLACES) * spring(u - AT.burst - i * AT.each + 0.05, 900, 26)
    r += 0.035 * ring(u - AT.jam, 34, 6) + 0.07 * ring(u - AT.stomp, 26, 5)
    r += 0.012 * Math.sin(u * 47) * smooth((u - AT.jam) / 0.1) * (1 - smooth((u - AT.jam - 0.75) / 0.2))
    r += 0.13 * smooth((lap(u) - 7) / 4.6)
    return mix(r, 1, spring(u - AT.clunk + 0.06, 520, 21))
  }

  /** The ghost at u: where, how big, and how it holds itself. */
  const soul = (u) => {
    const top = COUNTER.h - 0.004
    const p = lap(u)
    const runs1 = smooth((u - AT.land) / 0.25) * (1 - smooth((u - AT.clunk - 0.05) / 0.4))
    const deep = smooth((u - AT.quiet - 0.5) / 0.4) * (1 - smooth((u - AT.back + 0.75) / 0.35)) // it steps back into the picture to see all of it
    const onFloor = { x: 0, y: FLOOR + 0.006 * deep, z: RING.r / Math.cos(((p + 0.5) % 1 - 0.5) * STEP) + 0.014, size: mix(0.092, 0.066, deep) }
    let at = { x: 0, y: top, z: 0.03, size: 0.2 }
    const passes = u >= AT.home - 0.31 ? 0 : u >= (AT.leap + AT.land) / 2 ? RING.r + 0.04 : 0 // over the picture in front, or behind it
    const arc = (a, b, k, h) => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) + 4 * h * k * (1 - k), z: mix(a.z, b.z, k), size: mix(a.size, b.size, k) })
    if (u >= AT.leap) at = arc(at, onFloor, clamp((u - AT.leap) / (AT.land - AT.leap)), 0.24)
    if (u >= AT.home - 0.62) at = arc(onFloor, { x: 0, y: top, z: 0.03, size: 0.2 }, clamp((u - AT.home + 0.62) / 0.62), 0.3)
    // four beats a picture... two bounds: a small one inside it, a high one over the gap to the next
    const bound = Math.abs(Math.cos(2 * Math.PI * p))
    const high = Math.sin(Math.PI * p) ** 2
    const hop = runs1 * bound * mix(0.013, 0.05, high) * mix(1, 0.75, smooth((u - 12) / 1))
    const drop = (t, h, d) => (u < t || u > t + d ? 0 : 4 * h * ((u - t) / d) * (1 - (u - t) / d))
    const wakes = drop(AT.burst + 0.06, 0.09, 0.36) + drop(AT.stomp - 0.5, 0.17, 0.5) + drop(AT.stomp + 0.05, 0.03, 0.2) + drop(2.35, 0.05, 0.3)
    at.y += hop + (u < AT.leap ? wakes : 0) + drop(AT.quiet + 0.5, 0.028, 0.4) + drop(AT.quiet + 2.45, 0.014, 0.3) + drop(AT.back - 0.75, 0.022, 0.35)
    const land = (t, k) => k * (u < t ? 0 : Math.exp(-9 * (u - t)) * Math.cos(26 * (u - t)))
    const crouch = (t, d, k) => k * smooth((u - t + d) / (d * 0.7)) * (1 - smooth((u - t) / 0.06))
    const press = land(AT.burst + 0.42, 0.12) + land(AT.stomp, 0.3) + land(2.65, 0.12) + land(AT.land, 0.22) * (1 - runs1) + land(AT.home, 0.24) + crouch(AT.stomp - 0.5, 0.22, 0.16) + crouch(AT.leap, 0.26, 0.24) + crouch(AT.home - 0.62, 0.24, 0.2) + runs1 * (0.13 * (1 - bound) ** 3 - 0.09 * bound) + land(AT.clunk + 0.3, 0.1)
    const air = (a, b) => (u > a && u < b ? Math.sin(Math.PI * clamp((u - a) / (b - a))) : 0)
    const stretch = 0.14 * air(AT.leap, AT.land) + 0.12 * air(AT.home - 0.62, AT.home)
    const [sx, sy] = [(1 + press * 0.75) * (1 - stretch * 0.7), (1 - press) * (1 + stretch)]
    const dash = clamp((lap(u + 0.02) - lap(u - 0.02)) / 0.04 / 2.3)
    const lean = runs1 * (3 + 7 * dash) + 9 * air(AT.leap, AT.land) - 9 * air(AT.home - 0.62, AT.home) - 5 * ring(u - AT.clunk - 0.12, 10, 4)
    const goes = runs1 > 0.02
    const arms = (side) => {
      const sign = side === 'R' ? 1 : -1
      const swing = Math.cos(2 * Math.PI * p) * sign
      return [[-9, (side === 'R' ? 164 : 36) + 9 * swing, 128 - 16 * swing - 16 * high]]
    }
    return {
      ...at, order: Math.max(at.z, passes),
      art: ghost(u, {
        pose: [[-9, 'sleep'], [AT.burst + 0.04, 'fright'], [1.35, 'idle'], [2.3, 'cheer'], [3.3, 'idle'], [AT.jam + 0.25, 'ready'], [AT.stomp - 0.72, 'stern'], [AT.stomp + 0.02, 'squeeze'], [AT.stomp + 0.34, 'droopy'], [AT.ring + 0.12, 'fright'], [AT.leap - 0.3, 'ready'], [AT.leap, 'cheer'], [AT.land + 0.1, 'ready'], [12.4, 'proud'], [AT.clunk + 0.1, 'fright'], [AT.quiet - 0.1, 'idle'], [AT.rise + 0.7, 'proud'], [AT.back - 0.1, 'ready'], [AT.home - 0.6, 'cheer'], [AT.home + 0.45, 'yawn'], [AT.sleep, 'sleep']],
        look: [[-9, 0, 0], [AT.burst + 0.1, 0.2, -0.9], [1.25, -0.8, -0.5], [1.9, 0.8, -0.6], [2.8, -0.7, 0], [3.5, 0.9, -0.2], [4.2, -0.5, -0.7], [AT.jam + 0.12, 0.35, 1], [AT.stomp - 0.72, 0.2, 0.8], [AT.stomp + 0.35, 0.45, 1], [AT.ring + 0.1, -0.7, -0.4], [AT.ring + 0.45, 0.7, 0], [AT.leap - 0.25, 0.1, 0.8], [AT.land, 0.85, 0], [AT.quiet - 0.1, 0.3, -0.5], [AT.rise - 0.2, 0, -0.9], [19.3, 0, 0], [AT.back - 0.3, 0, 0.3], [AT.home - 0.7, 0, -0.5], [AT.home + 0.4, -0.2, 0]],
        blink: [1.2, 3.35, AT.jam + 0.6, AT.stomp + 0.75, AT.quiet + 0.55, AT.quiet + 1.25, 19.25],
        reach: goes ? { L: arms('L'), R: arms('R') } : undefined,
        run: (s) => 330 * 1.7 * lap(s),
        step: 2 * p,
        move: () => ({ r: lean, sx, sy }),
        float: 0, seed: 3,
        color: undefined,
        light: u > AT.quiet - 0.6 && u < AT.back + 0.5 ? { color: '#ffb27c', x: 0.1, y: -0.8, k: 0.4 * smooth((u - AT.quiet) / 2) } : u < AT.leap + 0.4 || u > AT.back ? { color: u > AT.back ? '#ffd9a6' : '#ff9a3c', x: u > AT.back ? 0.9 : -0.9, y: -0.2, k: 0.55 } : undefined,
        shade: u < AT.leap + 0.4 ? 0.62 : 0.3,
      }),
    }
  }

  /** All that is seen at u, far to near. */
  const world = (u, p) => {
    const day = smooth((u - AT.clunk) / 4.5)
    const list = []
    const flat = (art, x, y, z, w, h, more) => list.push({ art, x, y, z, w, h, ...more })
    const dive = smooth((u - AT.leap) / 0.6) * (1 - smooth((u - 12.2) / 0.8)) + smooth((u - AT.clunk - 0.5) / 0.6) * (1 - smooth((u - AT.back + 0.2) / 0.6))
    const room = 1 - 0.55 * dive
    flat(wall(false), 0, WALL.y, WALL.z, WALL.w, WALL.h, { light: room, order: -9 })
    if (day > 0) flat(wall(true), 0, WALL.y, WALL.z, WALL.w, WALL.h, { light: room, alpha: day, order: -9 })
    flat(desk(false), 0, 0, DESK.z, DESK.w, DESK.h, { pitch: -Math.PI / 2, light: room, order: -8 })
    if (day > 0) flat(desk(true), 0, 0, DESK.z, DESK.w, DESK.h, { pitch: -Math.PI / 2, light: room, alpha: day, order: -8 })
    // the picture of the last new year, which the next one will cover
    list.push({ land: { ...LANDS.dawn, sunY: 0.5, sunR: 0 }, ...HANGS, edge: 0.022, digits: behind(p.old.text, 1.75, 0.42, 0.34), light: mix(0.42, 0.8, day) * room, order: -7, shade: 0.8, time: 2 })
    const shake = 0.011 * ring(u - AT.clunk, 38, 7) + 0.006 * ring(u - AT.stomp, 36, 8)
    const sag = 0.014 * Math.max(0, ring(u - AT.stomp, 30, 8)) + 0.012 * Math.max(0, ring(u - AT.home, 30, 8))
    flat(blob(), 0, 0.002, 0.02, 1.5, 0.95, { pitch: -Math.PI / 2, order: -6, alpha: 0.85 })
    flat(shine(), -1.0, 0.5, -0.47, 1.3, 1.0, { order: -5.7, alpha: (1 - day) * room })
    flat(lamp(), -1.0, 0.37, -0.45, 0.52, 0.76, { order: -5.5, light: mix(1, 0.75, day) * room })
    const lit = mix(1.05, 1.2, day) * mix(1, 0.7, dive)
    flat(lid(), shake, COUNTER.h - sag, -0.03, COUNTER.w, COUNTER.d, { pitch: -Math.PI / 2, light: lit, order: -0.05 })
    flat(counter(p.old.text, p.year.text, turn1(u), p.year.color, day), shake, COUNTER.h / 2 - sag / 2, 0.12, COUNTER.w, COUNTER.h - sag, { light: lit, order: 0.12 })
    const cam = eye(u)
    const months = p.months.text.split(/\s+/)
    for (let i = 0; i < PLACES; i++) {
      const q = picture(i, u, p)
      if (!q) continue
      const n = i % 12
      // seen from its edge it is a line that breaks up: gone before that
      const [vx, vy, vz] = [cam.x - q.x, cam.y - q.y, cam.z - q.z]
      q.alpha *= smooth(Math.abs(vx * Math.sin(q.yaw) + vz * Math.cos(q.yaw)) / Math.hypot(vx, vy, vz) / 0.07 - 0.25)
      const asp = (q.w - 0.018) / (q.h - 0.018)
      const edge = 0.009 * (q.h / RING.h)
      const live = q.dawn
      const grow = smooth((u - AT.quiet) / 4)
      // the sun comes up inside the hole of a letter, when the new word is not a year with a zero in the usual place
      const gap = live && mine.actor ? hole(p.year.text) : null
      const stands = gap && behind(p.year.text, asp, 0.42, 0.4)
      const sun = gap ? { sunX: ((stands.x + gap.x * stands.w) * 1.778) / asp, sunR: Math.min(0.043, gap.r * stands.h * 0.86) } : { sunX: 0.735, sunR: 0.043 }
      const sunTop = gap ? stands.y + gap.y * stands.h : 0.635
      const land = live ? { ...LANDS.dawn, ...sun, sunY: mix(0.2, sunTop, smooth((u - AT.quiet - 0.4) / 3.1)), glow: mix(0.3, 0.8, grow), stars: mix(0.9, 0, grow), top: blend('#0d1c40', '#2f6296', grow), mid: blend('#3d5588', '#e58f74', grow), low: blend('#e58a6c', '#ffd58c', grow), farLit: blend('#b98390', '#ffb890', grow), snowC: blend('#d9b4bc', '#ffe6cc', grow), midLit: blend('#565276', '#b8787a', grow), groundLit: blend('#3a3048', '#8a5a58', grow), haze: blend('#a5748a', '#ffb888', grow) } : i < 12 ? YEAR[n] : { ...YEAR[(n * 5 + 3) % 12], seed: 80 + i }
      const rise = live ? smoother((u - AT.rise) / 1.5) : 1
      const text = live ? p.year.text : (months[i < 12 ? n : (n * 5 + 3) % 12] ?? '')
      const h = live ? 0.4 : 0.36
      list.push({
        ...q, land, edge, time: u * 0.9 + i * 3.1, scroll: (q.scroll ?? 0) + i * 0.31, shade: 0.5 * (1 - smooth((Math.abs(q.spun ?? 0) - 1) / 1)),
        light: q.light * mix(1, 1.12, dive) * (live ? mix(0.5, 1, smooth((u - AT.quiet + 0.4) / 3)) : 1),
        digits: rise > 0 && text ? behind(text, asp, mix(0.42 - h * 1.15, land.puffs ? 0.55 : 0.42, rise), h) : undefined,
        actor: q.on > 0 ? { art: runs(), uv: [((i * 3) % 4) * 0.25, (i * 3) % 8 > 3 ? 0.5 : 0, 0.25, 0.5], x: asp * (0.3 + 0.35 * hash(i * 5.1)), y: 0.155, w: 0.46, h: 0.46, on: q.on, tint: i % 12 === 0 || i % 12 === 3 || i % 12 === 11 ? '#c4d2ea' : '#fff4e2' } : undefined,
        order: q.z,
      })
      if (q.z > -0.4 && Math.abs(q.z) < 2) flat(blob(), q.x * 1.02, 0.004, q.z, q.w * 1.1, 0.2, { pitch: -Math.PI / 2, yaw: 0, order: -6, alpha: 0.38 * clamp(1.2 - q.y) })
    }
    const me = soul(u)
    const side = me.size * (GHOST / 330)
    if (u < AT.leap + 0.2 || u > AT.home - 0.15) flat(blob(), me.x, COUNTER.h - sag + 0.002, me.z, 0.2, 0.09, { pitch: -Math.PI / 2, order: me.order - 0.001, alpha: 0.55 * clamp(1 - (me.y - COUNTER.h) * 6) })
    else if (Math.abs(me.y - FLOOR) < 0.12) flat(blob(), me.x + 0.004, FLOOR - 0.004, me.z, me.size * 1.05, me.size * 0.15, { order: me.order - 0.001, alpha: 0.6 * clamp(1 - (me.y - FLOOR) * 14) })
    flat(me.art, me.x, me.y - (u < AT.leap || u >= AT.home ? sag : 0) + side * 0.375, me.z, side, side, { order: me.order, light: mix(1.12, 0.95, dive) * (u > AT.clunk + 0.4 && u < AT.back ? mix(0.72, 1.05, smooth((u - AT.quiet) / 3)) : 1) })
    for (const q of kicks(u)) flat(...q)
    return { list: list.sort((a, b) => a.order - b.order), cam }
  }
  /** What its feet throw up: a few grains of the ground, left behind as the ring turns. */
  const grain1 = (c) => once('grain' + c, () => canvas(32, 32, (g) => ((g.fillStyle = c), g.beginPath(), g.arc(16, 16, 13, 0, 7), g.fill())))
  const DUST = ['#e8f4ff', '#d9b9b0', '#ff9db8', '#9fd0dc', '#b8dc84', '#f6dcab', '#f2b46a', '#f0b48e', '#c8b878', '#ffa03c', '#a9c4bc', '#a89ce0']
  const STEPS = Array.from({ length: 24 }, (_, i) => 0.25 + i / 2).map((p) => {
    let [a, b] = [AT.land, AT.clunk]
    for (let i = 0; i < 26; i++) lap((a + b) / 2) < p ? (a = (a + b) / 2) : (b = (a + b) / 2)
    return [a, p]
  })
  const kicks = (u) => {
    const all = []
    for (const [t, p] of STEPS) {
      const s = u - t
      if (s <= 0 || s > 0.55) continue
      for (let i = 0; i < 9; i++) {
        const [a, b, c] = [hash(p * 31 + i), hash(p * 57 + i * 3), hash(p * 11 + i * 7)]
        const y = FLOOR + 0.002 + (0.1 + 0.26 * a) * s - 0.75 * s * s
        if (y < FLOOR - 0.012) continue
        const turned = (lap(u) - p) * STEP
        const size = (0.004 + 0.006 * c) * (1 - s / 0.6)
        all.push([grain1(DUST[Math.floor(p + 0.5) % 12]), -RING.r * Math.sin(turned) - 0.02 + (b - 0.62) * 0.3 * s, y, RING.r * Math.cos(turned) + 0.02 + 0.02 * c, size, size, { order: RING.r + 0.035 }])
      }
    }
    return all
  }

  /** The whole film as one take; a Scene shows it from the second `start` on. p: old, year, months, line (Parts). */
  const year = (start) => (t, p) => {
    const T = t + start
    // more pictures for one Frame when more moves
    const fast = T > 8.6 && T < 13 ? 20 : T > AT.burst && T < AT.jam + 0.2 ? 8 : (T > AT.stomp - 0.5 && T < AT.quiet) || (T > AT.back - 0.2 && T < 23) ? 12 : 4
    const c = shoot(T, fast, (u) => world(u, p))
    main.setTransform(1, 0, 0, 1, 0, 0)
    main.drawImage(c, 0, 0)
    main.setTransform(scale, 0, 0, scale, 0, 0)
    if (p.line?.on) said(main, t, p.line)
  }
  /** One line, each letter pressed up from the ground by the one before. */
  const said = (g, t, line) => {
    g.save()
    g.font = `${650} ${line.size}px 'Year Sans'`
    g.textBaseline = 'alphabetic'
    const letters = [...line.text]
    const all = g.measureText(line.text).width
    const x0 = line.x + (line.w - all) / 2
    const base = line.y + line.h * 0.76
    g.fillStyle = line.color
    letters.forEach((c, i) => {
      const s = t - line.from - i * 0.028
      const k = out(s / 0.5, 4)
      const go = into((t - line.to + 0.4 + (letters.length - i) * 0.006) / 0.32, 2)
      g.globalAlpha = clamp(s / 0.12) * (1 - go) * (line.opacity ?? 1)
      g.fillText(c, x0 + g.measureText(line.text.slice(0, i)).width, base + line.size * (0.55 * (1 - k) - 0.35 * go))
    })
    g.restore()
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  return { ready: face.load(), page, LANDS, LAND, clamp, mix, smooth, smoother, out, into, hash, spring, ring, along, blend, shoot, spot, year, yours, still, SHUTTER, RAD, get main() { return main }, get scale() { return scale } }
})()
