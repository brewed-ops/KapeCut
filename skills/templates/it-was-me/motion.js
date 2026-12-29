// The motion helper of this Style: a small crime film, painted by one shader, and the night room with the laptop it plays on.
// A Scene loads it after kc-parts.js and wispy.js.
//
//   window.renderAt = kcParts(parts, motion.show(4.2))   // one long take; a Scene shows it from that second on
//
// The film in the film is film(f): what the lens sees at its second f. The room and the way in and out of the screen are in world().
// Several pictures are taken while the lens is open and averaged, so all of it works from u, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Night Serif', `url("${new URL('fonts/night-serif.woff2', here).href}")`)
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
  /** A smooth curve through points [[t, v], ...] or [[t, [v, v, v]], ...], its speed carried over from one to the next. */
  const through = (u, pts) => {
    if (Array.isArray(pts[0][1])) return pts[0][1].map((_, n) => through(u, pts.map(([t, v]) => [t, v[n]])))
    if (u <= pts[0][0]) return pts[0][1]
    const i = pts.findIndex((p) => p[0] > u)
    if (i < 0) return pts[pts.length - 1][1]
    const slope = (n) => (n <= 0 || n >= pts.length - 1 ? 0 : (pts[n + 1][1] - pts[n - 1][1]) / (pts[n + 1][0] - pts[n - 1][0]))
    const [[a, p], [b, q]] = [pts[i - 1], pts[i]]
    const [d, k] = [b - a, (u - a) / (b - a)]
    return (2 * k ** 3 - 3 * k * k + 1) * p + (k ** 3 - 2 * k * k + k) * d * slope(i - 1) + (3 * k * k - 2 * k ** 3) * q + (k ** 3 - k * k) * d * slope(i)
  }

  const blend = (a, b, k) => {
    const [p, q] = [a, b].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
    return '#' + p.map((v, i) => Math.round(mix(v, q[i], clamp(k))).toString(16).padStart(2, '0')).join('')
  }

  // ---- the film, painted by a shader that feels its way along each ray ----
  const QUAD = `#version 300 es
  in vec2 q; out vec2 p; void main() { p = q; gl_Position = vec4(q * 2. - 1., 0., 1.); }`
  const FILM = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 p; out vec4 color;
uniform float asp, f, grain, lensOpen; uniform vec2 jit; uniform sampler3D cloud; uniform sampler2D words; uniform int kind; uniform vec3 look0, look1; uniform float fov, focus, split, shade, torch, lift, eyes, chew;
#define PI 3.14159265
float h1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
float h3(vec3 v) { return fract(sin(dot(v, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
vec3 h33(vec3 v) { return fract(sin(vec3(dot(v, vec3(127.1, 311.7, 74.7)), dot(v, vec3(269.5, 183.3, 246.1)), dot(v, vec3(113.5, 271.9, 124.6)))) * 43758.5453); }
float n3(vec3 v) { vec3 i = floor(v), g = v - i; g = g * g * (3. - 2. * g); return textureLod(cloud, (i + g + .5) / 32., 0.).r; }
float fbm(vec3 v) { return n3(v) * .55 + n3(v * 2.1 + 7.) * .28 + n3(v * 4.3 + 3.) * .17; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float box(vec3 q, vec3 b, float r) { vec3 d = abs(q) - b + r; return length(max(d, 0.)) + min(max(d.x, max(d.y, d.z)), 0.) - r; }
const vec4 CHIP[13] = vec4[13](vec4(.12, .27, .2, .15), vec4(-.38, .25, .34, .13), vec4(.5, .24, .28, .14), vec4(-.2, .26, -.32, .16), vec4(.36, .25, -.34, .12), vec4(-.66, .2, -.08, .13), vec4(.02, .21, .68, .13), vec4(.74, .19, -.1, .11), vec4(-.5, .21, -.56, .12), vec4(.14, .21, -.72, .12), vec4(.44, .2, .62, .1), vec4(-.44, .19, .68, .1), vec4(-.06, .27, -.02, .09));
float M; // what is nearest: 1 dough, 2 chocolate, 3 table or floor, 4 sheet, 5 eye, 6 crumb, 7 blush, 8 melted chocolate
/** One cookie at rest on y = 0; side: -1, 1 keeps that half of a broken one, 0 the whole. */
float cookie(vec3 q, float side, bool fine) {
  float r = length(q.xz), bound = max(r - 1.12, max(q.y - .46, -q.y - .1));
  if (bound > .25) return bound;
  float lump = fbm(q * 5.) - .5;
  float top = .245 - .11 * r * r + lump * .13;
  vec2 d = vec2(r - 1. - .07 * (n3(vec3(q.xz * 2.4, 3.)) - .5), abs(q.y - top * .5) - top * .5) + .1;
  float a = min(max(d.x, d.y), 0.) + length(max(d, 0.)) - .1;
  // it cracked as it baked
  float crack = abs(n3(vec3(q.xz * 5.5, 11.)) - .5);
  a += .035 * smoothstep(.055, .0, crack) * smoothstep(.1, .2, q.y);
  if (fine) a += (fbm(q * 21.) - .5) * .03;
  float m = 1.;
  if (side != 0.) {
    float cut = side * (q.x + .10 * (n3(vec3(q.yz * 6., 5.)) - .5) + .07 * (n3(vec3(q.yz * 15., 9.)) - .5) + .12 * sin(q.z * 3.));
    a = max(a, -cut);
  }
  if (a < .34) for (int i = 0; i < 13; i++) {
    vec4 c = CHIP[i];
    if (side != 0. && c.x * side < -.12) continue;
    vec3 o = q - c.xyz;
    if (dot(o, o) > .16) continue;
    float t = h1(float(i)) * 6.; o.xz *= rot(t); o.xy *= rot(.5 * h1(float(i) + 4.) - .25);
    float b = box(o, vec3(c.w, c.w * .62, c.w * .82), .035) + (fine ? (n3(o * 9.) - .5) * .012 : 0.);
    if (b < a) a = b, m = 2.;
  }
  M = m;
  return a;
}
/** Crumbs: one in some cells of a grid. */
float crumbs(vec3 q, float cell, float much, float size) {
  vec3 id = floor(q / cell), o = q - (id + .5) * cell, r = h33(id);
  if (r.x > much) return cell * .4;
  o -= (r.yzx - .5) * cell * .5;
  float s = cell * size * (.35 + .65 * r.y);
  return max(length(o * vec3(1., 1.2, .9)) - s + (n3(o / s * 2.2 + r * 20.) - .5) * s * .8, 0. - 1.);
}
float ghost(vec3 q) {
  // the sheet: a dome with a wavy hem
  float r = length(q.xz), an = atan(q.z, q.x), hem = .06 + .06 * sin(an * 7. + .6);
  float grow = .5 + .06 * smoothstep(1., .0, q.y) + .018 * sin(an * 7. + .6) * smoothstep(.7, .0, q.y);
  float a = q.y > .86 ? length(q - vec3(0., .86, 0.)) - grow : r - grow;
  a = max(a, hem - q.y);
  // it chews: the cheeks go in and out
  float ch = length(vec3(abs(q.x) - .3, q.y - .8, q.z - .33)) - .13 - .035 * chew;
  a = smin(a, ch, .16);
  M = 4.;
  vec3 k = vec3(abs(q.x), q.yz);
  float paw = length((k - vec3(.3, .52, .56)) * vec3(1., 1., 1.)) - .115;
  a = smin(a, paw, .03);
  vec3 e = (k - vec3(.2, 1.02, .45)) / vec3(1., mix(1.35, 1.6, eyes), .6); 
  float eye = (length(e) - mix(.078, .098, eyes)) * .6;
  if (eye < a) a = eye, M = 5.;
  return a;
}
float map(vec3 q, bool fine) {
  float a = 1e3, m = 0.;
  if (kind == 0) {
    a = q.y; m = 3.;
    float c = cookie(q, 0., fine); if (c < a) a = c, m = M;
    // some that fell off
    if (q.y < .16) { float b = crumbs(vec3(q.x, q.y - .03, q.z) + vec3(0., .16, 0.), .3, .22 * smoothstep(2.4, 1.1, length(q.xz)), .13); if (b < a) a = b, m = 6.; }
  } else if (kind == 1) {
    for (float s = -1.; s < 2.; s += 2.) {
      vec3 o = q; o.x -= s * split * .62; o.y -= .12 * split; o.xy *= rot(s * split * .42); o.yz *= rot(1.0 + .1 * split * s);
      float c = cookie(o, s, fine); if (c < a) a = c, m = M;
    }
    // chocolate that will not let go
    if (split < 1.2) for (int i = 0; i < 4; i++) {
      float n = float(i), w = split * .62; vec3 o = q - vec3(0., .16 + .12 * split - .16 * n + .1 * h1(n), .16 - .1 * n);
      float k = clamp(o.x / max(w, .02), -1., 1.), sag = (1. - k * k) * split * (.12 + .16 * h1(n + 3.));
      float thin = mix(.05, .008, smoothstep(.05, .75 + .3 * h1(n + 8.), split)) + .05 * k * k * k * k;
      float gone = smoothstep(.62 + .25 * h1(n + 8.), .7 + .25 * h1(n + 8.), split) * (1. - pow(abs(k), 3.)) * .1;
      float c = max(length(vec2(o.y + sag, o.z)) - thin + gone, abs(o.x) - w - .06) * .8;
      if (c < a) { float b = smin(a, c, .03); a = b; m = 8.; }
    }
    // crumbs fly from the crack
    float e = 1. + split * 2.6; vec3 o = (q - vec3(0., .12, .1)); o.y += split * split * .35; float far = length(o);
    if (split > .01 && far < e * .95 && q.z < 1.25) { vec3 z = o / e; z.xy *= rot(split * .15); float c = crumbs(z + 9., .11, .5 * smoothstep(.95, .2, length(z)), .17) * e * .8; if (c < a) a = c, m = 6.; }
  } else {
    a = q.y; m = 3.;
    float way = .22 * sin(q.z * .9) + .1 * sin(q.z * 2.3);
    if (q.y < .2) {
      float off = abs(q.x - way);
      float b = crumbs(q + vec3(0., .1, 0.), .2, .75 * smoothstep(.55, .1, off) + .04, .16);
      if (b < a) a = b, m = 6.;
    }
    vec3 g = q - vec3(0., 0., -9.);
    if (length(g - vec3(0., .7, 0.)) < 1.5) {
      float c = ghost(g); if (c < a) a = c, m = M;
      vec3 k = g - vec3(0., .56, .6); k.xz *= rot(.0); k.yz *= rot(1.3); k /= .36;
      // what is left of it, with a bite
      float r = cookie(k, 0., fine) ;
      float bite = .0; bite = min(length(k.xz - vec2(.0, -.95)) - .42, min(length(k.xz - vec2(.5, -.75)) - .32, length(k.xz - vec2(-.5, -.75)) - .32));
      float mm = M; r = max(r, -bite) * .36;
      if (r < a) a = r, m = mm;
    } else a = min(a, max(length(g - vec3(0., .7, 0.)) - 1.3, .2));
  }
  M = m;
  return a;
}
float soft(vec3 o, vec3 d, float far, float k) {
  float s = 1., t = .03;
  for (int i = 0; i < (kind == 1 ? 13 : 22); i++) { float h = map(o + d * t, false); s = min(s, k * h / t); t += clamp(h, .025, .22); if (s < .01 || t > far) break; }
  s = clamp(s, 0., 1.); return s * s * (3. - 2. * s);
}
/** The shape of the thief in the window's light: 1 where its shadow lies. */
float thief(vec3 q) {
  if (kind != 0) return 0.;
  vec2 v = vec2(q.x + q.y * .565, q.z + q.y * 1.45);
  v.x -= mix(-.7, -.05, shade); v.y += mix(6.6, 1.75, shade);
  v /= 1.3;
  float r = .86 + .05 * sin(v.y * 5. + f * 2.);
  float d = v.y > 1.7 ? length(v - vec2(0., 1.7)) - .86 : abs(v.x) - r;
  // two paws, up
  vec2 w = vec2(abs(v.x) - 1.06, v.y - 1.75 - .25 * smoothstep(.5, 1., shade)); 
  d = min(d, max(length(w * vec2(1., .72)) - .26, -10.));
  return smoothstep(.1, -.1, d) * smoothstep(.0, .06, shade);
}
void main() {
  vec2 v = (p - .5) * vec2(asp, 1.);
  float seed = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 w = normalize(look1 - look0), u = normalize(cross(w, vec3(0., 1., 0.))), up = cross(u, w);
  float an = 6.2832 * fract(seed + jit.x), rr = sqrt(fract(seed * 7.13 + jit.y)) * lensOpen;
  vec3 dir = normalize(w + (u * v.x + up * v.y) * fov);
  vec3 at = look0 + dir * (focus / dot(dir, w));
  vec3 o = look0 + (u * cos(an) + up * sin(an)) * rr; dir = normalize(at - o);
  float t = .0, m = 0., d = 1.;
  float far = kind == 2 ? 16. : 12.;
  t = .05 * fract(seed * 3.7 + jit.x);
  for (int i = 0; i < 90; i++) { d = map(o + dir * t, false); if (d < .0012 * (1. + t) || t > far) break; t += d * .82; }
  vec3 c = vec3(0.);
  // the window's light from behind, a warm lamp far to the right; or only the torch
  vec3 sunD = normalize(vec3(-.35, .62, -.9)), sunC = vec3(.62, .82, 1.25) * 2.3;
  vec3 warmD = normalize(vec3(.9, .35, .35)), warmC = vec3(1.5, .62, .2) * .62;
  if (kind == 1) sunD = normalize(vec3(-.5, .55, -.75)), sunC *= 1.15, warmD = normalize(vec3(.8, .1, .6)), warmC *= 2.2;
  vec3 spot = look0 + vec3(.3, .5, .2);
  vec3 q0 = o + dir * t;
  if (t < far) {
    vec3 q = q0; map(q, true); m = M;
    vec2 e = vec2(.0025 * (1. + t * .6), 0.);
    float z = map(q, true);
    vec3 n = normalize(vec3(map(q + e.xyy, true), map(q + e.yxy, true), map(q + e.yyx, true)) - z);
    vec3 al = vec3(.5); float gloss = 24., spec = .1, wrap = 0.;
    if (m == 1. || m == 6.) {
      float k = fbm(q * 9. + 4.), g = n3(q * 34.);
      al = mix(vec3(.42, .19, .06), vec3(.78, .46, .19), smoothstep(.3, .72, k * .7 + g * .35)); if (m == 6.) al *= 1.1;
      wrap = .25; spec = .07; gloss = 12.;
    } else if (m == 2. || m == 8.) al = vec3(.055, .02, .009), spec = .9, gloss = m == 8. ? 160. : 60.;
    else if (m == 3.) {
      float g = n3(vec3(q.x * 1.6, q.z * 16., 2.)) * .6 + n3(vec3(q.x * 5., q.z * 60., 7.)) * .4;
      if (kind == 2) g = n3(vec3(q.x * 16., q.z * 1.6, 2.)) * .6 + n3(vec3(q.x * 60., q.z * 5., 7.)) * .4;
      al = mix(vec3(.045, .02, .012), vec3(.17, .082, .04), g); spec = kind == 0 ? .16 : .35; gloss = 30. + 60. * g;
      if (kind == 2) {
        // three words painted on the boards
        vec2 k = vec2(q.x / 1.66 + .5, (-q.z - .55) / 7.2);
        if (k.x > 0. && k.x < 1. && k.y > 0. && k.y < 1.) { float a = textureLod(words, vec2(k.x, 1. - k.y), 0.).a * (.72 + .5 * smoothstep(.3, .6, g)); al = mix(al, vec3(.86, .8, .68), clamp(a, 0., 1.) * .92); spec *= 1. - .6 * a; }
        float gap = smoothstep(.016, .0, abs(fract(q.x * 1.6 + .5) - .5) - .0); al *= 1. - .8 * gap;
      }
    } else if (m == 4.) { al = vec3(.86, .87, .92); wrap = .4; spec = .05; float b = length(vec3(abs(q.x) - .33, q.y - .86, 0.) * vec3(1., 1.5, 1.)); al = mix(al, vec3(.95, .5, .42), .6 * smoothstep(.13, .02, b) * step(-9., q.z)); vec2 mo = vec2(q.x, q.y - .84); al = mix(al, vec3(.2, .06, .05), smoothstep(.052, .04, length(mo * vec2(1., 1.0))) * step(-8.8, q.z)); }
    else if (m == 5.) al = vec3(.004, .002, .002), spec = .1, gloss = 500.;
    float ao = 1.; { float s = 0., k = 1.; for (int i = 1; i < 5; i++) { float h = .035 * float(i * i) * .6; s += (h - map(q + n * h, false)) * k; k *= .6; } ao = clamp(1. - 2.6 * s, 0., 1.); }
    vec3 light = vec3(0.), sp = vec3(0.);
    if (kind < 2) {
      float bars = 1.;
      if (kind == 0) { vec2 k = vec2(q.x + q.y * .39, q.z - q.y * 1.45); bars = smoothstep(.02, .16, abs(fract(k.y * .62 + .2 + .06 * k.x) - .5) * 2. - .18) * smoothstep(.02, .07, abs(k.x + .9 + k.y * .12) - .03); }
      float s = soft(q + n * .01, sunD, 3.5, 11.) * mix(.05, 1., bars) * (1. - .985 * thief(q));
      float nl = clamp((dot(n, sunD) + wrap) / (1. + wrap), 0., 1.);
      light += sunC * nl * s; sp += sunC * s * pow(max(dot(reflect(dir, n), sunD), 0.), gloss) * spec * (gloss * .06 + .5);
      // the edge of what stands against the light glows a little
      light += sunC * .16 * s * pow(1. - max(dot(n, -dir), 0.), 3.);
      float s2 = soft(q + n * .01, warmD, 3., 7.) * (1. - .8 * thief(q));
      nl = clamp((dot(n, warmD) + wrap) / (1. + wrap), 0., 1.);
      light += warmC * nl * s2; sp += warmC * s2 * pow(max(dot(reflect(dir, n), warmD), 0.), gloss) * spec * (gloss * .05 + .5);
      light += vec3(.05, .075, .13) * ao * (.6 + .4 * n.y) + vec3(.05, .022, .01) * ao;
      if (kind == 0) { float fr = pow(1. - max(dot(n, -dir), 0.), 4.); sp += vec3(.2, .3, .5) * fr * spec * .5; }
    } else {
      vec3 L = spot - q; float dd = length(L); L /= dd;
      vec3 aimD = normalize(vec3(.22 * sin(torch * .9) + .1 * sin(torch * 2.3) * step(-8., torch), lift, torch) - spot);
      float cone = dot(-L, aimD), ring = smoothstep(.90, .965, cone) * (.72 + .28 * smoothstep(.975, .955, cone)) + .06 * smoothstep(.7, .95, cone);
      float s = soft(q + n * .012, L, min(dd, 3.), 14.);
      vec3 lc = vec3(1.25, 1.08, .82) * 13. / (1.6 + dd * dd) * ring;
      float nl = clamp((dot(n, L) + wrap) / (1. + wrap), 0., 1.);
      light += lc * nl * s + vec3(.012, .02, .04) * ao; sp += lc * s * pow(max(dot(reflect(dir, n), L), 0.), gloss) * spec * (gloss * .04 + .4);
      light += vec3(.10, .17, .34) * pow(1. - max(dot(n, -dir), 0.), 2.) * ao * (.25 + lift) * step(3.5, m) * step(m, 4.5);
    }
    c = al * light * mix(.35, 1., ao) + sp * mix(.3, 1., ao);
    if (kind == 0) c = mix(c, vec3(.012, .018, .035), smoothstep(3., 9., t));
    if (kind == 2) c = mix(c, vec3(.002, .003, .006), mix(smoothstep(5., 13., t), smoothstep(3.4, 6.2, t) * (1. - lift / .72), step(3.5, q0.z < -7.8 ? 9. : m)));
  } 
  if (t >= far || kind == 1 && m == 0.) {
    c = vec3(.006, .008, .016);
    if (kind == 1) { c = mix(vec3(.008, .01, .02), vec3(.05, .075, .13), smoothstep(.9, -.2, length((v - vec2(-.25, .3)) * vec2(1., .8)))) + vec3(.09, .03, .008) * smoothstep(.8, 0., length(v - vec2(.55, -.35))); }
  }
  if (kind == 0 || kind == 1) {
    // dust in the window's light
    float s = 0.;
    for (int i = 0; i < 5; i++) { float k = float(i), dd = .7 + k * .75; if (dd > t) break; vec3 q = o + dir * dd; vec3 b = q * 4.2 + vec3(f * .05, -f * .08, f * .03) + k * 7.; vec3 id = floor(b); vec3 r = h33(id); vec3 oo = fract(b) - .5 - (r - .5) * .5; s += step(.8, r.x) * smoothstep(.035, .0, length(oo - dir * dot(oo, dir))) * r.y; }
    c += vec3(.5, .7, 1.) * s * .5 * (1. - .8 * shade * float(kind == 0));
  }
  if (kind == 2) {
    // the beam in the air
    vec3 aimD = normalize(vec3(.22 * sin(torch * .9) + .1 * sin(torch * 2.3) * step(-8., torch), lift, torch) - spot); float s = 0.;
    for (int i = 0; i < 6; i++) { float dd = (float(i) + fract(seed * 5.3 + jit.y)) * .7; if (dd > t) break; vec3 q = o + dir * dd - spot; float l = length(q); s += smoothstep(.93, .985, dot(q / l, aimD)) / (1. + l * l); }
    c += vec3(1., .85, .62) * s * .035;
  }
  color = vec4(c.x >= 0. && c.x < 60. ? c : vec3(0.), 1.); // no number, no light
}`
  const CUT = { crack: 5.4, floor: 9.6, found: 14.4 }
  /** What the lens of the film sees at its second f. */
  const film = (f) => {
    if (f < CUT.crack) {
      const k = [[0, [0.95, 0.52, 0.62]], [1.6, [0.5, 0.62, 0.98]], [3.0, [0.1, 1.1, 1.9]], [CUT.crack, [0, 1.5, 2.6]]]
      const a = [[0, [0.3, 0.22, 0.1]], [1.6, [0, 0.2, -0.05]], [3.0, [0, 0.14, -0.1]], [CUT.crack, [0, 0.1, -0.2]]]
      const [look0, look1] = [through(f, k), through(f, a)]
      return { kind: 0, look0, look1, fov: 0.95, focus: through(f, [[0, 0.62], [1.6, 0.86], [2.4, 1.05], [3, 1.6], [CUT.crack, 2.2]]), lens: through(f, [[0, 0.045], [1.6, 0.05], [3, 0.04], [CUT.crack, 0.03]]), shade: smooth((f - 2.7) / 2.3), split: 0, dark: 1 - smooth((f - 4.95) / 0.42), up: smooth(f / 0.5) }
    }
    if (f < CUT.floor) {
      const s = f - CUT.crack
      const split = 0.16 * spring(s - 0.3, 700, 30) + 0.98 * clamp((s - 0.3) / 4) ** 1.15
      const shake = ring(s - 0.3, 60, 9) * 0.02
      return { kind: 1, look0: [mix(0.5, -0.35, smooth(s / 4.2)) + shake, 0.35 + shake, mix(2.7, 2.35, smooth(s / 4.2))], look1: [0, mix(0.02, -0.02, s / 4), 0], fov: 1.02, focus: 2.35, lens: 0.05, split, shade: 0, dark: smooth(s / 0.25) * (1 - smooth((s - 3.75) / 0.42)), up: 1 }
    }
    const s = f - CUT.floor
    const go = through(s, [[0, 0], [1.4, 2.0], [2.8, 4.3], [4.0, 6.1], [5.0, 7.35], [8, 7.75]])
    const lift = smoother((s - 4.35) / 0.55)
    return { kind: 2, wide: 1.6 - 0.35 * lift, look0: [0.12 * Math.sin(s * 1.1) * (1 - lift), mix(0.62, 0.8, lift) + 0.018 * Math.sin(s * 5.2) * (1 - lift), 1.6 - go], look1: [0.1 * Math.sin(s * 0.8 + 1) * (1 - lift), mix(0, 0.72, lift), mix(-0.9 - go, -9, lift)], fov: 1.0, focus: mix(1.9, through(s, [[4.3, 3.6], [5, 2.75], [8, 2.35]]), lift), lens: 0.028, torch: mix(-1.05 - go * 1.06, -9, smoother((s - 3.6) / 1.0)), lift: 0.72 * smoother((s - 4.25) / 0.6), eyes: smooth((s - 5.0) / 0.08), chew: (s < 5 ? Math.sin(s * 15) : 0) * smooth((s - 4.3) / 0.1), split: 0, shade: 0, dark: smooth(s / 0.4), up: 1 }
  }
  // ---- the page ----
  let main, W, H, S, scale, gl, eye1, show, quad, cloud, words
  const buffers = {}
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
  const program = (vs, fs) => {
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
  const buffer = (w, h, mips) => {
    const tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
    if (mips) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    const fb = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    return { tex, fb, w, h }
  }
  const TONE = `vec3 tone(vec3 v) { v = max(v, vec3(0.)); v = (v * (2.51 * v + .03)) / (v * (2.43 * v + .59) + .14); v = clamp(v, 0., 1.); return mix(12.92 * v, 1.055 * pow(v, vec3(1. / 2.4)) - .055, step(.0031308, v)); }`
  const startGl = (w, h) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
    gl = c.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true })
    if (!gl) throw new Error('This Style paints its film with WebGL 2, which this computer does not have')
    gl.getExtension('EXT_color_buffer_float')
    gl.getExtension('EXT_float_blend')
    gl.getExtension('OES_texture_half_float_linear')
    eye1 = program(QUAD, FILM)
    show = program(QUAD, `#version 300 es
      precision highp float; in vec2 p; out vec4 color; uniform sampler2D map; uniform float k, grain, soft; uniform vec2 part; uniform int last;
      ${TONE}
      void main() {
        vec4 c = texture(map, p * part) * k;
        if (last == 1) {
          // light spills a little over the edges of what is bright
          vec3 b = vec3(0.); float turn = 6.2832 * fract(sin(dot(gl_FragCoord.xy, vec2(39.35, 11.13)) + grain) * 24634.63); for (int i = 0; i < 16; i++) { float a = float(i) * 2.4 + turn, r = .012 * sqrt(float(i) + .5) * 1.5; b += max(textureLod(map, (p + vec2(cos(a), sin(a) * .56) * r) * part, 5.5).rgb * k - .55, vec3(0.)); }
          c.rgb += b * soft * .5 / 16.;
          vec3 v = tone(c.rgb);
          float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + grain) * 43758.5453) - .5;
          c = vec4(clamp(v + n * .03 * (1. - .6 * v), 0., 1.), 1.);
        }
        color = c;
      }`)
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    // a block of noise that repeats
    const N = 32
    const data = new Float32Array(N ** 3)
    for (let i = 0; i < data.length; i++) data[i] = hash(i * 0.731 + 5)
    cloud = gl.createTexture()
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_3D, cloud)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R16F, N, N, N, 0, gl.RED, gl.FLOAT, data)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.REPEAT)
  }
  /** The words that lie on the floor, the last one farthest away. */
  const floorWords = (text) => {
    if (words?.text === text) return
    const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 3510 })
    const g = c.getContext('2d')
    const list = text.split(/\s+/).slice(0, 3)
    list.forEach((w, i) => {
      g.font = "1000px 'Night Serif'"
      const m = g.measureText(w)
      g.save()
      g.translate(512, 3510 - 60 - i * 1190)
      g.scale(Math.min(980 / m.width, 1.5), 1.28)
      g.textAlign = 'center'
      g.fillStyle = '#fff'
      g.fillText(w, 0, 0)
      g.restore()
    })
    words ??= { tex: gl.createTexture() }
    words.text = text
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, words.tex)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
  }
  /** The same for a film that is drawn: n moments of mine.reel, put in the light the lens expects, so its colours come out as painted. */
  let reelArt, reelTex, reelShow
  const painted = (f, w, h, n) => {
    reelArt ??= document.createElement('canvas')
    if (reelArt.width !== w || reelArt.height !== h) (reelArt.width = w), (reelArt.height = h)
    reelShow ??= program(QUAD, `#version 300 es
      precision highp float; in vec2 p; out vec4 color; uniform sampler2D map;
      void main() {
        vec3 c = texture(map, vec2(p.x, 1. - p.y)).rgb;
        vec3 y = min(mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)), vec3(.93));
        vec3 a = 2.51 - 2.43 * y, b = .59 * y - .03;
        color = vec4((b + sqrt(b * b + .56 * a * y)) / (2. * a), 1.);
      }`)
    reelTex ??= gl.createTexture()
    const g = reelArt.getContext('2d')
    gl.useProgram(reelShow.p)
    gl.uniform1i(reelShow.u.map, 0)
    gl.blendColor(1 / n, 1 / n, 1 / n, 1 / n)
    for (let i = 0; i < n; i++) {
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.fillStyle = '#000'
      g.fillRect(0, 0, w, h)
      g.setTransform(h / 1000, 0, 0, h / 1000, w / 2, h / 2)
      g.save()
      mine.reel(g, Math.max(0, f - SHUTTER * (1 - (i + 0.5) / n)), (1000 * w) / h)
      g.restore()
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, reelTex)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, reelArt)
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
  }
  /** The film at its second f as a texture, w by h, n pictures averaged. */
  const FILM_SIZE = [1540, 1540]
  const develop = (f, w, h, n) => {
    const b = (buffers.film ??= buffer(FILM_SIZE[0], FILM_SIZE[1], true))
    ;[w, h] = [Math.min(FILM_SIZE[0], Math.round(w)), Math.min(FILM_SIZE[1], Math.round(h))]
    b.part = [w / b.w, h / b.h]
    gl.bindFramebuffer(gl.FRAMEBUFFER, b.fb)
    gl.viewport(0, 0, w, h)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.enable(gl.BLEND)
    gl.blendColor(1 / n, 1 / n, 1 / n, 1 / n)
    gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE)
    if (mine.reel) painted(f, w, h, Math.min(n, 4))
    const { p, u } = eye1
    gl.useProgram(p)
    gl.uniform1i(u.cloud, 1)
    gl.uniform1i(u.words, 2)
    gl.uniform1f(u.asp, w / h)
    for (let i = 0; i < (mine.reel ? 0 : n); i++) {
      const at = Math.max(0, f - SHUTTER * (1 - (i + 0.5) / n))
      const v = film(at)
      gl.uniform1i(u.kind, v.kind)
      gl.uniform3f(u.look0, ...v.look0)
      gl.uniform3f(u.look1, ...v.look1)
      for (const [k, x] of Object.entries({ f: at, fov: v.fov * mix(1, v.wide ?? 1.3, clamp((1.6 - w / h) / 1.04)), focus: v.focus, lensOpen: v.lens, split: v.split, shade: v.shade, torch: v.torch ?? 0, lift: v.lift ?? 0, eyes: v.eyes ?? 0, chew: v.chew ?? 0 })) gl.uniform1f(u[k], x)
      gl.uniform2f(u.jit, (i * 0.618034) % 1, (i * 0.7548777) % 1)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    gl.disable(gl.BLEND)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, b.tex)
    gl.generateMipmap(gl.TEXTURE_2D)
    b.dark = film(f).dark * film(f).up
    b.asp = w / h
    return b
  }
  const print = (b, k, grain, soft = 1) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height)
    gl.useProgram(show.p)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, b.tex)
    gl.uniform1i(show.u.map, 0)
    gl.uniform1i(show.u.last, 1)
    gl.uniform2f(show.u.part, ...(b.part ?? [1, 1]))
    for (const [n, v] of Object.entries({ k, grain, soft })) gl.uniform1f(show.u[n], v)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    return gl.canvas
  }
  const probe = (f, n = 8, text = 'WHO ATE IT?') => {
    floorWords(text)
    const b = develop(f, gl.canvas.width, gl.canvas.height, n)
    main.drawImage(print(b, b.dark, 0), 0, 0)
  }

  // ---- the room ----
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
  const glow = (g, x, y, r, c, k, sy = 1) => {
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r)
    for (let i = 0; i <= 10; i++) f.addColorStop(i / 10, `rgba(${c},${k * (1 - smooth(i / 10))})`)
    g.save()
    g.translate(x, y)
    g.scale(1, sy)
    g.fillStyle = f
    g.fillRect(-r, -r, 2 * r, 2 * r)
    g.restore()
  }
  /** The room far behind, out of focus: a warm lamp on a dark red wall, a shelf, a few lights. */
  const back = () => once('back', () => canvas(1400, 1400, (g, w, h) => {
    g.fillStyle = fade(g, 0, 0, 0, h, [[0, '#070304'], [0.45, '#1f0c0a'], [0.8, '#2b110c'], [1, '#120706']])
    g.fillRect(0, 0, w, h)
    glow(g, 1010, 640, 620, '255,96,32', 0.42)
    glow(g, 330, 560, 420, '120,40,24', 0.35)
    g.filter = 'blur(16px)'
    g.fillStyle = 'rgba(8,3,3,.8)'
    g.fillRect(120, 470, 520, 22)
    for (let i = 0; i < 9; i++) g.fillStyle = ['#3b1712', '#4a2318', '#241013', '#5a2c1a'][i % 4], g.fillRect(140 + i * 50, 470 - 90 - 60 * hash(i), 38, 90 + 60 * hash(i))
    g.filter = 'blur(5px)'
    for (let i = 0; i < 12; i++) {
      const [x, y, r] = [560 + 760 * hash(i * 3.1), 360 + 330 * hash(i * 7.7), 16 + 26 * hash(i * 1.9)]
      g.fillStyle = `rgba(255,${150 + 60 * hash(i)},70,${0.1 + 0.16 * hash(i * 5)})`
      g.beginPath()
      g.arc(x, y, r, 0, 7)
      g.fill()
    }
    g.filter = 'none'
    glow(g, 1080, 560, 210, '255,196,110', 0.85)
  }))
  const desk = () => once('desk', () => canvas(1400, 1000, (g, w, h) => {
    g.fillStyle = '#3a1a0e'
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 300; i++) {
      const [x, y, l] = [hash(i * 2.9) * w - 200, hash(i * 1.7) * h, 200 + 700 * hash(i * 4.3)]
      g.strokeStyle = hash(i * 9.1) > 0.55 ? 'rgba(255,170,110,.07)' : 'rgba(10,2,0,.2)'
      g.lineWidth = 1 + 3 * hash(i * 6.1)
      g.beginPath()
      g.moveTo(x, y)
      g.bezierCurveTo(x + l / 3, y + 8 * (hash(i) - 0.5), x + (2 * l) / 3, y + 8 * (hash(i + 50) - 0.5), x + l, y)
      g.stroke()
    }
    glow(g, 1050, 260, 620, '255,150,70', 0.5)
    g.globalCompositeOperation = 'multiply'
    const v = g.createRadialGradient(w * 0.55, h * 0.4, 260, w * 0.55, h * 0.4, 900)
    v.addColorStop(0, '#fff')
    v.addColorStop(1, '#0c0504')
    g.fillStyle = v
    g.fillRect(0, 0, w, h)
  }))
  const DECK = { w: 1.72, d: 1.16 }
  const deck = () => once('deck', () => canvas(1720, 1160, (g, w, h) => {
    g.beginPath()
    g.roundRect(0, 0, w, h, 46)
    g.save()
    g.clip()
    g.fillStyle = fade(g, 0, 0, w, h, [[0, '#6d6a70'], [0.5, '#8d8078'], [1, '#c99a68']])
    g.fillRect(0, 0, w, h)
    glow(g, w / 2, -40, 900, '150,185,255', 0.5, 0.55)
    g.fillStyle = 'rgba(0,0,0,.6)'
    g.fillRect(0, 0, w, 26)
    // the keys
    g.fillStyle = 'rgba(10,8,10,.75)'
    g.beginPath()
    g.roundRect(118, 66, w - 236, 566, 22)
    g.fill()
    const rows = [['esc', ...Array(12).fill(''), ''], [...'1234567890-=', 'del'], ['tab', ...'QWERTYUIOP[]'], ['caps', ...'ASDFGHJKL;', 'enter'], ['shift', ...'ZXCVBNM,./', 'shift'], ['', '', '', 'space', '', '', '']]
    rows.forEach((row, j) => {
      const wide = { tab: 1.5, caps: 1.8, enter: 1.9, shift: 2.3, del: 1.5, space: 5.6, esc: 1.5 }
      const all = row.reduce((a, k) => a + (wide[k] ?? 1), 0)
      const [hh, y] = [j ? 88 : 56, j ? 146 + (j - 1) * 96 : 82]
      let x = 130
      const one = (w - 260) / all
      for (const k of row) {
        const kw = (wide[k] ?? 1) * one
        g.fillStyle = '#050406'
        g.beginPath()
        g.roundRect(x + 3, y + 4, kw - 8, hh - 4, 12)
        g.fill()
        g.fillStyle = fade(g, 0, y, 0, y + hh, [[0, '#2c2a31'], [0.12, '#1b191e'], [1, '#141216']])
        g.beginPath()
        g.roundRect(x + 4, y + 2, kw - 10, hh - 9, 11)
        g.fill()
        if (k && k !== 'space') {
          g.fillStyle = 'rgba(255,226,190,.72)'
          g.font = `${k.length > 1 ? 20 : 34}px 'Night Serif'`
          g.textAlign = 'center'
          g.fillText(k, x + kw / 2 - 1, y + hh / 2 + (k.length > 1 ? 3 : 8))
        }
        x += kw
      }
    })
    g.beginPath()
    g.roundRect(w / 2 - 330, 690, 660, 420, 26)
    g.fillStyle = 'rgba(40,30,28,.35)'
    g.fill()
    g.strokeStyle = 'rgba(255,220,190,.25)'
    g.lineWidth = 3
    g.stroke()
    g.restore()
    // what it left there
    if (mine.crumbs === null) return
    const crumb = (x, y, r, i) => {
      g.fillStyle = 'rgba(0,0,0,.5)'
      g.beginPath()
      g.ellipse(x - r * 0.35, y + r * 0.55, r * 1.15, r * 0.8, 0, 0, 7)
      g.fill()
      g.beginPath()
      for (let a = 0; a < 9; a++) {
        const [q, k] = [(a / 9) * 6.283, r * (0.72 + 0.42 * hash(i * 7 + a))]
        g.lineTo(x + Math.cos(q) * k, y + Math.sin(q) * k * 0.86)
      }
      g.fillStyle = fade(g, x - r, y + r, x + r, y - r, mine.crumbs ? [[0, mine.crumbs[0]], [1, mine.crumbs[1]]] : hash(i * 3.7) > 0.84 ? [[0, '#120705'], [1, '#4a2213']] : [[0, '#7a4316'], [0.5, '#c07c34'], [1, '#f3c27c']])
      g.fill()
    }
    for (let i = 0; i < 130; i++) {
      const [a, d] = [hash(i * 1.3) * 6.283, Math.pow(hash(i * 2.1), 0.8) * 560]
      const [x, y] = [w * 0.6 + Math.cos(a) * d * 1.15, 560 + Math.sin(a) * d * 0.8]
      if (y < 60 || y > h - 40 || x > w - 40 || x < 40) continue
      crumb(x, y, 4 + 20 * Math.pow(hash(i * 5.3), 2.4), i)
    }
  }))
  const LID = { w: 1.72, h: 1.12 }
  const lidFront = () => once('lidFront', () => canvas(1720, 1120, (g, w, h) => {
    g.beginPath()
    g.roundRect(0, 0, w, h, [46, 46, 14, 14])
    g.fillStyle = '#6b5a52'
    g.fill()
    g.beginPath()
    g.roundRect(7, 7, w - 14, h - 14, [40, 40, 10, 10])
    g.fillStyle = '#060507'
    g.fill()
  }))
  /** The outside of the lid, with the one sticker its owner would have. */
  const lidBack = () => once('lidBack', () => canvas(1720, 1120, (g, w, h) => {
    g.beginPath()
    g.roundRect(0, 0, w, h, [46, 46, 14, 14])
    g.fillStyle = fade(g, 0, 0, w, h, [[0, '#54484a'], [0.45, '#7d6a60'], [1, '#d39c62']])
    g.fill()
    g.strokeStyle = 'rgba(255,224,190,.6)'
    g.lineWidth = 5
    g.stroke()
    if (mine.sticker) return g.translate(w / 2, h / 2), mine.sticker(g)
    // a cookie
    const [x, y, r] = [w / 2, h / 2, 118]
    g.fillStyle = '#d9954a'
    g.beginPath()
    g.arc(x, y, r, 0, 7)
    g.fill()
    g.fillStyle = '#3a1a10'
    for (const [a, b, c] of [[-40, -46, 20], [30, -20, 24], [-52, 24, 18], [8, 48, 22], [62, 44, 14]]) g.beginPath(), g.arc(x + a, y + b, c, 0, 7), g.fill()
    // bitten
    g.fillStyle = '#8f7663'
    for (const [a, b, c] of [[92, -74, 44], [52, -108, 36], [124, -30, 34]]) g.beginPath(), g.arc(x + a, y + b, c, 0, 7), g.fill()
  }))
  const soft = (c) => once('soft' + c, () => canvas(256, 256, (g) => glow(g, 128, 128, 128, c, 1)))

  // ---- quads in the room ----
  const textures = new Map()
  const texture = (c) => {
    let t = textures.get(c)
    gl.activeTexture(gl.TEXTURE0)
    if (t && t.version === (c.version ?? 0)) return gl.bindTexture(gl.TEXTURE_2D, t.tex)
    t ??= { tex: gl.createTexture() }
    t.version = c.version ?? 0
    textures.set(c, t)
    gl.bindTexture(gl.TEXTURE_2D, t.tex)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    const more = gl.getExtension('EXT_texture_filter_anisotropic')
    if (more) gl.texParameterf(gl.TEXTURE_2D, more.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
  }
  const times = (a, b) => {
    const o = new Float32Array(16)
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]
    return o
  }
  const move = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1])
  const tip = (a) => new Float32Array([1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1])
  const roll = (a) => new Float32Array([Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
  const minus = (a, b) => a.map((v, i) => v - b[i])
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l) }
  /** The lens at `at`, turned to `to`: at a distance of 1 the picture is 1 high. */
  const lens = ({ at, to, roll: r }, jx, jy) => {
    const [n, f, a] = [0.05, 40, W / H]
    const z = unit(minus(at, to))
    const x = unit(cross([0, 1, 0], z))
    const y = cross(z, x)
    const dot = (p) => -(p[0] * at[0] + p[1] * at[1] + p[2] * at[2])
    const view = new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, dot(x), dot(y), dot(z), 1])
    return times(new Float32Array([2 / a, 0, 0, 0, 0, 2, 0, 0, jx, jy, -(f + n) / (f - n), -1, 0, 0, (-2 * f * n) / (f - n), 0]), times(roll(-(r ?? 0)), view))
  }
  /** list: far to near: { art or film, m: where its middle is, w, h, light, alpha }. */
  const place = (list, cam, jx, jy) => {
    quad ??= program(`#version 300 es
      in vec2 q; uniform mat4 m; uniform vec2 size; out vec2 p; void main() { p = q; gl_Position = m * vec4((q - .5) * size, 0., 1.); }`, `#version 300 es
      precision highp float; in vec2 p; out vec4 color; uniform sampler2D map; uniform vec3 light; uniform float alpha, k; uniform vec2 part; uniform int isFilm;
      void main() {
        if (isFilm == 1) { vec3 c = texture(map, p * part).rgb * k; color = vec4(c * alpha, alpha); return; }
        vec4 t = texture(map, vec2(p.x, 1. - p.y)); color = vec4(t.rgb * t.rgb / max(t.a, .004) * light, t.a) * alpha;
      }`)
    gl.useProgram(quad.p)
    gl.uniform1i(quad.u.map, 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const view = lens(cam, jx, jy)
    for (const q of list) {
      if (!q || q.alpha <= 0) continue
      gl.uniformMatrix4fv(quad.u.m, false, times(view, q.m))
      gl.uniform2f(quad.u.size, q.w, q.h)
      gl.uniform3f(quad.u.light, ...(q.light ?? [1, 1, 1]))
      gl.uniform1f(quad.u.alpha, q.alpha ?? 1)
      gl.uniform1i(quad.u.isFilm, q.film ? 1 : 0)
      if (q.film) {
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, q.film.tex)
        gl.uniform2f(quad.u.part, ...q.film.part)
        gl.uniform1f(quad.u.k, q.film.dark)
      } else texture(q.art)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    gl.disable(gl.BLEND)
  }

  // ---- the moments ----
  const AT = { start: 3.25, seen: 4.25, dive: 7.3, full: 8.75, back: 19.15, home: 20.6, peek: 20.45, up: 21.45, down: 22.45, shut: 23.2, treat: 24.1, bite: 24.72 }
  const SCREEN = { w: 1.6, h: 1, y: 0.56 }
  const OPEN = -0.2
  /** How far the lid leans: a little back, or flat on the keys. */
  const lean = (u) => {
    const s = u - AT.shut
    return s < 0 ? OPEN : mix(OPEN, Math.PI / 2 - 0.01, into(s / 0.42, 2.2)) - (s > 0.42 ? 0.05 * Math.max(0, ring(s - 0.42, 26, 9)) : 0)
  }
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
   * What this film brings instead of Wispy and the cookie. Call it once in every Scene, before motion.show, with the same things.
   * actor(g, { pose, since, now, look, blink, eyes }): draws it in a box 200 wide and 186 high, its soles in the middle of the lower
   * edge (100, 186), its body from 38 to 162, its eyes at (70, 64) and (130, 64). pose: the name the film gives for this moment, look:
   * [x, y], where it looks, -1 to 1. The film moves, leans and squashes it. eyes: false in the first shot: leave them out
   * there, the film paints them itself, black, with the laptop in them.
   * paw: the colour of its hands; hands(g): one hand in place of the paw, its middle at 0, 0, about 34 wide.
   * reel(g, f, wide): the film on the laptop at its second f, 0 to 16. 0, 0 is the middle of the picture, it is 1000 high and `wide` wide:
   * 562 when it is alone, up to 1600 on the screen. Paint all of the ground. It goes black by itself at 5.4 and at 9.6, between its shots.
   * treat(g, bitten): what is left of the thing, in its hand at the end, its middle at 0, 0, 54 wide.
   * crumbs: [dark, light], the colours of what it left behind, or null for none. sticker(g): on the lid, its middle at 0, 0, 236 wide.
   */
  const yours = (all) => Object.assign(mine, all)
  /** A paw: two lie on the mouth when it is caught, and two hold the lid. In art units, its middle at 0, 0. */
  const paw = (g, turn, sheet = '#f3f2f6') => {
    if (mine.paw) sheet = mine.paw
    g.save()
    g.rotate(turn * RAD)
    if (mine.hands) return mine.hands(g), g.restore()
    g.beginPath()
    g.ellipse(0, 0, 17, 13.5, 0, 0, 7)
    g.fillStyle = sheet
    g.fill()
    g.strokeStyle = '#5c4033'
    g.lineWidth = 5.5
    g.stroke()
    g.lineWidth = 3
    g.lineCap = 'round'
    g.beginPath()
    for (const y of [-4, 3.5]) g.moveTo(turn > 0 ? -12 : 12, y), g.lineTo(turn > 0 ? -5 : 5, y * 0.8)
    g.stroke()
    g.restore()
  }
  /** Both paws at the mouth of a drawn Wispy; low: 0 over it, 1 down at its sides. */
  const hush = (g, at, low, sheet) => {
    for (const side of [1, -1]) {
      const [x, y] = at.out([100 + side * mix(12.5, 48, low), mix(101, 142, low)])
      g.save()
      g.translate(x, y)
      g.scale(at.s, at.s)
      paw(g, side * mix(52, 40, low), sheet)
      g.restore()
    }
  }
  const pawArt = () => once('paw', () => canvas(200, 200, (g) => (g.translate(100, 100), g.scale(4.4, 4.4), g.rotate(Math.PI), paw(g, 90))))
  /** What is left of the cookie, in art units. */
  const treat = (g, bites) => {
    if (mine.treat) return mine.treat(g, bites)
    const c = once('treat' + bites, () => canvas(240, 240, (q) => {
      q.translate(120, 120)
      q.beginPath()
      q.arc(0, 0, 104, 0, 7)
      q.fillStyle = fade(q, -90, 90, 90, -90, [[0, '#a8622a'], [1, '#f0b266']])
      q.fill()
      q.strokeStyle = '#5c3318'
      q.lineWidth = 14
      q.stroke()
      q.fillStyle = '#3a1a10'
      for (const [x, y, r] of [[-46, -34, 20], [6, 2, 22], [-40, 44, 18], [34, 56, 17], [58, 6, 16], [-4, -62, 15]]) q.beginPath(), q.arc(x, y, r, 0, 7), q.fill()
      q.globalCompositeOperation = 'destination-out'
      for (const [x, y, r] of [[78, -86, 46], [34, -112, 34], [112, -44, 34], ...(bites ? [[-52, -104, 44], [-4, -96, 44], [40, -72, 42], [-92, -70, 36]] : [])]) q.beginPath(), q.arc(x, y, r, 0, 7), q.fill()
    }))
    g.drawImage(c, -27, -27, 54, 54)
  }
  const eyeAt = (u) => {
    const n = [0, -Math.sin(OPEN), Math.cos(OPEN)]
    const c = [0, SCREEN.y * Math.cos(OPEN), SCREEN.y * Math.sin(OPEN)]
    const near = { at: c.map((v, i) => v + n[i] * 0.985), to: c, roll: 0 }
    const s = u - AT.seen
    const first = { at: [0.34 - 0.05 * s, 1.18 - 0.03 * s, 2.86 - 0.1 * s], to: [0.02, 0.42, 0], roll: 0.09 - 0.008 * s }
    const close = smoother((u - AT.shut - 0.1) / 1.0)
    const last = { at: [0, mix(1.36, 1.3, close), 3.3 - 0.03 * (u - AT.home) - 0.62 * close], to: [0, mix(0.76, 0.56, close), 0], roll: 0 }
    const k = u < 14 ? smoother((u - AT.dive) / (AT.full - AT.dive)) : 1 - smoother((u - AT.back) / (AT.home - AT.back))
    const other = u < 14 ? first : last
    const hit = ring(u - AT.shut - 0.42, 30, 9) * 0.012
    // the way in runs along the light of the screen
    return { at: other.at.map((v, i) => mix(v, near.at[i], k) + (i === 1 ? hit : 0)), to: other.to.map((v, i) => mix(v, near.to[i], k) + (i === 1 ? hit : 0)), roll: mix(other.roll, 0, k), near: k }
  }
  const GHOST = 900
  let art
  const put1 = (g, x, y, k, draw) => (g.save(), g.translate(x, y), g.scale(k, k), draw(), g.restore())
  /** Wispy on a canvas of its own: its body is 460 high and stands 120 above the lower edge. */
  const actor = (u, act, more) => {
    art ??= canvas(GHOST, GHOST, () => {})
    const g = art.getContext('2d')
    g.clearRect(0, 0, GHOST, GHOST)
    const at = player(g, u, { x: GHOST / 2 - 179, y: GHOST - 120 - 460, w: 358, h: 460 }, act)
    if (mine.actor && act.hold) {
      const [x, y] = at.paws.R
      put1(g, x, y, at.s, () => (act.hold.R(g), paw(g, 0)))
    }
    more(g, at)
    art.version = u
    return art
  }
  const room = (u, reel) => {
    const list = []
    const on = 1 - smooth((u - AT.shut) / 0.4)
    const flick = (0.75 + 0.12 * Math.sin(u * 7) + 0.1 * Math.sin(u * 11.7)) * (0.35 + 0.65 * reel.dark) * on
    list.push({ art: back(), m: move(0.1, 1.2, -2.6), w: 6.4, h: 6.4, light: [0.9, 0.9, 0.9] })
    list.push({ art: desk(), m: times(move(0.1, -0.035, 0.5), tip(-Math.PI / 2)), w: 5.6, h: 4, light: [0.95, 0.95, 0.95] })
    // the ghost behind the lid; it floats, one's own actor stands on the table
    if (u > 14) {
      const y = along(u, [[0, -0.75], [AT.peek, 0.4, 210, 17], [AT.up, 0.64, 170, 14], [AT.shut - 0.35, 0.66, 200, 16], [AT.shut + 0.12, mine.actor ? -0.03 : 0.09, 120, 14]])
      const chew = smooth((u - AT.up - 0.25) / 0.1) * (1 - smooth((u - AT.down - 0.35) / 0.1))
      const gulp = u - AT.down - 0.45
      const squash = 0.035 * chew * Math.sin(u * 17) + 0.1 * ring(gulp, 17, 6) + 0.09 * ring(u - AT.peek, 18, 6) + 0.07 * ring(u - AT.shut - 0.42, 22, 7) + 0.09 * ring(u - AT.bite, 24, 7) + 0.03 * smooth((u - AT.bite - 0.2) / 0.1) * Math.sin(u * 19)
      const act = {
        pose: [[-9, 'idle'], [AT.peek - 0.2, 'fright'], [AT.down + 0.05, 'droopy'], [AT.down + 0.5, 'idle'], [AT.shut - 0.3, 'squeeze'], [AT.shut + 0.55, 'idle'], [AT.treat, 'talk'], [AT.bite + 0.06, 'proud']],
        look: [[-9, 0, 0], [AT.peek + 0.2, -0.95, 0.1], [AT.peek + 0.55, 0.95, 0.1], [AT.up - 0.02, 0, 0], [AT.down + 0.1, 0.3, 0.9], [AT.down + 0.5, 0, 0], [AT.shut - 0.35, 0, 0.9], [AT.shut + 0.55, 0, 0]],
        behind: u < AT.shut + 0.1 ? ['L', 'R'] : undefined,
        reach: u < AT.shut + 0.1 ? { L: [[-90, 100, 120]], R: [[-90, 100, 120]] } : { R: [[AT.treat, 146, 122], [AT.bite - 0.14, 128, 108], [AT.bite + 0.3, 144, 124]] },
        hold: u < AT.treat + 0.02 ? undefined : { R: (g) => (g.save(), g.translate(-6, -14), g.rotate(-0.3), treat(g, u > AT.bite), g.restore()) },
        blink: [AT.up + 0.5, AT.down + 0.62, AT.shut + 0.7],
        move: () => ({ sx: 1 - squash * 0.6, sy: 1 + squash }),
        light: { color: on > 0.4 ? '#a9c4ff' : '#ffb06a', x: on > 0.4 ? 0 : 0.9, y: on > 0.4 ? 0.9 : -0.1, k: on > 0.4 ? 0.5 * flick : 0.55 }, shade: 0.5, float: 0, seed: 5,
      }
      const k = 1.02
      const side = (k * GHOST) / 460
      list.push({ art: soft('4,1,1'), m: times(move(0, -0.03, -0.36), tip(-Math.PI / 2)), w: 1.15, h: 0.5, alpha: 0.75 * clamp(1.2 - y * 2.4) })
      list.push({ art: actor(u, act, (g, at) => {
        // the proof sticks to its face
        for (let i = 0; i < (mine.crumbs === null ? 0 : 9); i++) {
          const [x, y] = at.out([100 + (hash(i * 4.1) - 0.5) * 54, 101 + 15 * hash(i * 2.3) - Math.abs(hash(i * 4.1) - 0.5) * 14])
          g.save()
          g.translate(x, y)
          g.rotate(i)
          g.drawImage(soft1(), -8, -8, 13 + 6 * hash(i), 13 + 6 * hash(i))
          g.restore()
        }
        if (u < AT.shut + 0.1) hush(g, at, smooth((u - AT.down) / 0.22))
      }), m: move(0, y + side / 2 - (120 / GHOST) * side, -0.42), w: side, h: side, light: [0.62 + 0.25 * flick, 0.58 + 0.28 * flick, 0.56 + 0.4 * flick] })
      // crumbs drop from it while it chews
      for (let i = 0; i < (mine.crumbs === null ? 0 : 16); i++) {
        const s = u - (i < 10 ? AT.up + 0.2 + i * 0.09 : AT.shut + 0.43)
        if (s <= 0 || s > 0.7) continue
        const [a, b] = [hash(i * 3.3) - 0.5, hash(i * 5.1)]
        list.push({ art: soft1(), m: times(move(a * 0.34 + a * s * 0.5, y + 0.5 + (0.3 + 0.5 * b) * s - 2.2 * s * s, -0.36), roll(i + s * 6)), w: 0.02 + 0.022 * b, h: 0.02 + 0.02 * b, light: [0.8, 0.8, 0.8] })
      }
    }
    const a = lean(u)
    const lid = tip(a)
    const at = (y, z) => times(lid, move(0, y, z))
    const facing = a < 1.02
    const flatK = smooth((a - 0.6) / 0.9)
    list.push({ art: soft('4,1,1'), m: times(move(0, -0.03, 0.55), tip(-Math.PI / 2)), w: 2.5, h: 1.9, alpha: 0.8 })
    list.push({ art: deck(), m: times(move(0, 0, 0.58), tip(-Math.PI / 2)), w: DECK.w, h: DECK.d, light: [0.42 + 0.34 * flick, 0.4 + 0.4 * flick, 0.38 + 0.56 * flick] })
    list.push({ art: once('edge', () => canvas(8, 8, (g) => ((g.fillStyle = '#d8a878'), g.fillRect(0, 0, 8, 8)))), m: move(0, -0.015, 1.16), w: DECK.w - 0.08, h: 0.03, light: [0.6, 0.5, 0.42] })
    if (facing) {
      list.push({ art: lidFront(), m: at(LID.h / 2, 0), w: LID.w, h: LID.h, light: [0.9, 0.8, 0.75] })
      list.push({ film: reel, m: at(SCREEN.y, 0.002), w: SCREEN.h * reel.asp, h: SCREEN.h, alpha: 1 })
    } else list.push({ art: lidBack(), m: times(at(LID.h / 2, -0.012), new Float32Array([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])), w: LID.w, h: LID.h, light: [0.3 + 0.45 * flatK, 0.28 + 0.42 * flatK, 0.28 + 0.4 * flatK] })
    // its paws come over the edge and push
    const grip = spring(u - AT.shut + 0.32, 420, 22) * (1 - smooth((u - AT.shut - 0.16) / 0.12))
    if (grip > 0.02) for (const x of [-0.42, 0.42]) list.push({ art: pawArt(), m: at(LID.h - 0.16 + 0.15 * Math.min(1.1, grip), 0.02), x, w: 0.2, h: 0.2, alpha: clamp(grip * 3) }), (list[list.length - 1].m = times(list[list.length - 1].m, move(x, 0, 0)))
    return list
  }
  const soft1 = () => once('crumb', () => canvas(64, 64, (g) => {
    g.beginPath()
    for (let a = 0; a < 9; a++) g.lineTo(32 + Math.cos(a * 0.698) * (20 + 9 * hash(a)), 32 + Math.sin(a * 0.698) * (20 + 9 * hash(a + 5)))
    g.fillStyle = fade(g, 0, 64, 64, 0, mine.crumbs ? [[0, mine.crumbs[0]], [1, mine.crumbs[1]]] : [[0, '#8a4c1a'], [1, '#f0bd78']])
    g.fill()
  }))

  /** The laptop, or the film alone, at T: a canvas as large as the picture. */
  const shoot = (T) => {
    const f = T < AT.start ? 5.9 + T * 0.6 : T - AT.start // before it all begins again, its end is in the eyes
    const cam = eyeAt(T)
    const grain = Math.round(T * 30) % 7
    if (cam.near > 0.9995) {
      const v = film(f)
      const b = develop(f, (v.kind === 1 ? 792 : 864) * Math.min(1, scale * 1.6), (v.kind === 1 ? 1408 : 1536) * Math.min(1, scale * 1.6), v.kind === 1 ? 8 : 12)
      return print(b, b.dark, grain)
    }
    // what can be seen of the screen
    const far = Math.hypot(...minus(cam.at, [0, 0.55, -0.1]))
    const asp = clamp((far * W * 1.25) / H + 0.12, W / H, 1.6)
    const tiny = T < 2.9 // still small in an eye
    const high = tiny ? 200 : clamp((1.05 * H * scale) / far, 260, 1500)
    const n = tiny ? 3 : 10
    const reel = develop(f, high * asp, high, high * asp * high > 9e5 ? 8 : n)
    const b = (buffers.room ??= buffer(gl.canvas.width, gl.canvas.height, true))
    const c = (buffers.one ??= buffer(gl.canvas.width, gl.canvas.height, false))
    gl.bindFramebuffer(gl.FRAMEBUFFER, b.fb)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    const N = tiny ? 2 : 8
    for (let i = 0; i < N; i++) {
      const u = Math.max(0, T - SHUTTER * (1 - (i + 0.5) / N))
      const list = room(u, reel)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, c.fb)
      gl.viewport(0, 0, c.w, c.h)
      gl.clearColor(0.004, 0.002, 0.002, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      place(list, eyeAt(u), ((((i * 0.7549) % 1) - 0.5) * 2) / c.w, ((((i * 0.5698) % 1) - 0.5) * 2) / c.h)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.fb)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.useProgram(show.p)
      gl.bindTexture(gl.TEXTURE_2D, c.tex)
      gl.uniform1i(show.u.map, 0)
      gl.uniform1i(show.u.last, 0)
      gl.uniform2f(show.u.part, 1, 1)
      gl.uniform1f(show.u.k, 1 / N)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.disable(gl.BLEND)
    }
    gl.bindTexture(gl.TEXTURE_2D, b.tex)
    gl.generateMipmap(gl.TEXTURE_2D)
    return print(b, 1, grain)
  }

  // ---- the first shot: the one who watches ----
  const turned = (x, y, [gx, gy]) => {
    const b = clamp(Math.asin(clamp((x - 100) / 72, -1, 1)) + gx * 0.27, -1.2, 1.2)
    return [100 + 72 * Math.sin(b), y + gy * 11 + Math.abs(gx) * 1.2]
  }
  const watcher = (g, T, seen) => {
    const body = { x: W / 2 - S * 0.245, y: H * 0.78 - S * 0.63, w: S * 0.49, h: S * 0.63 }
    const flick = 0.75 + 0.12 * Math.sin(T * 7) + 0.1 * Math.sin(T * 11.7)
    const calm = 1 - smooth((T - 1.9) / 0.5)
    const act = {
      pose: 'fright', float: 0, seed: 2.2,
      look: [[-9, 0, 0.2], [0.35, 0.1, -0.1], [1.0, -0.25, 0.25], [1.7, 0, 0]],
      behind: ['L', 'R'], reach: { L: [[-90, 100, 120]], R: [[-90, 100, 120]] },
      move: (s) => ({ y: -S * 0.03 * ring(s - 0.1, 11, 4.5), r: 2.2 * Math.sin(s * 1.6) * calm, sy: 1 + 0.07 * ring(s - 0.1, 15, 5), sx: 1 - 0.04 * ring(s - 0.1, 15, 5) }),
      light: { color: '#a9c4ff', x: 0, y: 0.95, k: 0.62 * flick }, shade: 0.7,
    }
    const at = wispy.where(T, body, act)
    const look = [0, 1].map((n) => along(T, act.look.map(([t, x, y]) => [t, n ? y : x, 120, 16])))
    const eye = (x) => at.out(turned(x, 61, look))
    const goal = eye(130)
    // the lens falls into its right eye
    const k = smoother((T - 1.95) / (AT.seen - 1.95))
    const end = 1.5 * Math.hypot(W / 2 / (10.4 * at.s), H / 2 / (14.3 * at.s))
    const Z = Math.exp(Math.log(end) * (0.75 * k + 0.25 * k * k) + 0.03 * T * (1 - k))
    const pull = 1 - (1 - smooth((T - 1.9) / 1.1)) ** 1
    const c = [mix(W / 2, goal[0], pull), mix(H / 2, goal[1], pull)]
    g.save()
    // the room, less moved by the lens than what is near
    const zb = Math.pow(Z, 0.55)
    g.drawImage(back(), W / 2 - H * 0.62 * zb - (c[0] - W / 2) * 0.4 * zb, H * 0.46 - H * 0.55 * zb - (c[1] - H / 2) * 0.4 * zb, H * 1.24 * zb, H * 1.24 * zb)
    g.translate(W / 2, H / 2)
    g.scale(Z, Z)
    g.translate(-c[0], -c[1])
    glow(g, W / 2, H * 0.74, S * 0.75, '120,160,255', 0.42 * flick, 0.8)
    player(g, T, body, act, { eyes: false })
    // the picture in the eye has no edge until it is all there is
    const glass = once('glass', () => canvas(540, 960, () => {}))
    const q = glass.getContext('2d')
    q.globalCompositeOperation = 'source-over'
    q.clearRect(0, 0, 540, 960)
    if (k < 0.9) {
      q.drawImage(seen, 0, 0, 540, 960)
      q.globalCompositeOperation = 'destination-in'
      const e = 0.3 * (1 - smooth((k - 0.72) / 0.18)) + 0.001
      for (const [x, y] of [[540, 0], [0, 960]]) q.fillStyle = fade(q, 0, 0, x, y, [[0, 'rgba(0,0,0,0)'], [e, '#000'], [1 - e, '#000'], [1, 'rgba(0,0,0,0)']]), q.fillRect(0, 0, 540, 960)
    }
    const face1 = (x) => {
      const [ex, ey] = eye(x)
      const [rx, ry] = [10.6 * at.s, 14.6 * at.s]
      g.save()
      g.beginPath()
      g.ellipse(ex, ey - at.s, rx, ry, 0, 0, 7)
      g.fillStyle = '#1c100c'
      g.fill()
      g.clip()
      // what it sees
      const fill = mix(1 / end, 1 / Z, smooth((k - 0.66) / 0.24))
      const [w, h] = [W * fill, H * fill]
      g.globalAlpha = 0.95
      g.drawImage(k < 0.9 ? glass : seen, ex - w / 2, ey - h / 2, w, h)
      g.globalAlpha = 1
      g.restore()
      const dim = 1 - smooth((k - 0.45) / 0.3)
      g.fillStyle = `rgba(255,255,255,${dim})`
      for (const [a, b, r] of [[2.6, -7.4, 3.6], [-3.2, 4, 1.7]]) g.beginPath(), g.arc(ex + a * at.s, ey + b * at.s, r * at.s, 0, 7), g.fill()
    }
    face1(70)
    face1(130)
    hush(g, at, 1 - spring(T - 0.12, 300, 17) + 0.03 * Math.sin(T * 3.1), blend('#b9c4ea', '#dfe6ff', flick))
    // the paw lies over the mouth, so it is painted by wispy above it; the lid of the laptop stands in front
    const [lx, ly, lw] = [W / 2 - S * 0.4, H * 0.735, S * 0.8]
    g.fillStyle = fade(g, 0, ly, 0, ly + S * 0.5, [[0, '#2a2226'], [0.5, '#151014'], [1, '#080506']])
    g.beginPath()
    g.roundRect(lx, ly, lw, S * 0.52, [S * 0.022, S * 0.022, 0, 0])
    g.fill()
    g.save()
    g.clip()
    glow(g, lx + lw, ly + S * 0.1, S * 0.6, '255,140,70', 0.3)
    g.drawImage(once('sticker', () => canvas(260, 260, (q) => (q.drawImage(lidBack(), 730, 430, 260, 260, 0, 0, 260, 260), (q.globalCompositeOperation = 'destination-in'), q.beginPath(), q.arc(130, 130, 118, 0, 7), q.fill()))), W / 2 - S * 0.07, ly + S * 0.15, S * 0.14, S * 0.14)
    g.restore()
    g.fillStyle = fade(g, lx, 0, lx + lw, 0, [[0, '#7f94c8'], [0.5, '#d5e2ff'], [1, '#e8b48c']])
    g.fillRect(lx + S * 0.02, ly - S * 0.002, lw - S * 0.04, S * 0.0045)
    g.fillStyle = fade(g, 0, ly + S * 0.5, 0, H, [[0, '#2a120b'], [1, '#090303']])
    g.fillRect(-W, ly + S * 0.52, W * 3, H)
    g.restore()
    // the corners of the picture stay dark
    const v = g.createRadialGradient(W / 2, H * 0.52, S * 0.35, W / 2, H * 0.52, H * 0.62)
    v.addColorStop(0, 'rgba(4,1,1,0)')
    v.addColorStop(1, `rgba(4,1,1,${0.8 * (1 - smooth((k - 0.4) / 0.4))})`)
    g.fillStyle = v
    g.fillRect(0, 0, W, H)
  }

  /** A line that stands over all of it: its letters drop in and are knocked out again. */
  const said = (g, t, p, knock) => {
    if (!p?.on) return
    g.save()
    g.font = `${p.size}px 'Night Serif'`
    const all = g.measureText(p.text).width
    const x0 = p.x + (p.w - all) / 2
    const letters = [...p.text]
    letters.forEach((c, i) => {
      const s = t - p.from - i * 0.022
      const o = t - p.to + 0.42 - (knock ? 0.012 * i : 0)
      const k = p.from <= 0 ? 1 : spring(s, 420, 19)
      const x = x0 + g.measureText(p.text.slice(0, i)).width
      const w = g.measureText(c).width
      g.save()
      g.globalAlpha = (p.from <= 0 ? 1 : clamp(s / 0.06)) * (1 - smooth((o - 0.1) / 0.3)) * (p.opacity ?? 1)
      g.translate(x + w / 2, p.y + p.h * 0.74 - p.size * 0.6 * (1 - k) + (o > 0 ? p.size * 5 * o * o : 0))
      g.rotate((o > 0 ? o * 2.4 * (hash(i * 3.1) - 0.5) : 0) + (1 - k) * 0.2 * (i % 2 ? 1 : -1))
      g.shadowColor = 'rgba(0,0,0,.55)'
      g.shadowBlur = p.size * 0.22 * scale
      g.shadowOffsetY = p.size * 0.04 * scale
      g.fillStyle = p.color
      g.textAlign = 'center'
      g.fillText(c, 0, 0)
      g.restore()
    })
    g.restore()
  }

  /** The whole film as one take; a Scene shows it from the second `start` on. p: claim, floor, truth (Parts). */
  const run = (start) => (t, p) => {
    const T = t + start
    if (p.floor) floorWords(p.floor.text)
    const seen = shoot(T)
    if (T < AT.seen) {
      main.setTransform(scale, 0, 0, scale, 0, 0)
      watcher(main, T, seen)
    } else {
      main.setTransform(1, 0, 0, 1, 0, 0)
      main.drawImage(seen, 0, 0)
      main.setTransform(scale, 0, 0, scale, 0, 0)
    }
    said(main, t, p.claim, true)
    said(main, t, p.truth, false)
  }
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  return { ready: face.load(), page, film, probe, show: run, yours, still, get W() { return W } }
})()
