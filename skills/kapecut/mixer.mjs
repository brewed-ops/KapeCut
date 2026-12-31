// Draws the pictures of a Frame that is more than one Scene's own: joins, effects and colour, on the graphics card (ADR 0032). KapeCut's Stage, its
// Play and its Export and check-scenes.mjs all draw with this file, so what plays is what is exported. What is asked of it, `drawn`, is what
// sceneLayout's drawnAt gives. No imports here: check-scenes.mjs runs it in a page. Types: src/renderer/viewer/joins.ts.
//
// Every size below is in the film's own pixels (px), whatever the size of the canvas, so 720p, 4K and the small pictures of Play look alike. Chance
// comes from whole numbers only, which every graphics card adds up alike, and from the Frame, never from a clock.

const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 v; out vec4 o;
uniform sampler2D S; // the picture so far; its colours are times its alpha
uniform vec2 px, res;
uniform float clear; // 1: past the picture's edge there is nothing, else it goes on mirrored
const float PI = 3.14159265;
uint stir(uint x) { x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }
float rnd(int x, int y, int z) { return float(stir(uint(x) + stir(uint(y) + stir(uint(z)))) >> 8) / 16777216.; }
float noise(vec2 p, int z) {
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(rnd(i.x, i.y, z), rnd(i.x + 1, i.y, z), f.x), mix(rnd(i.x, i.y + 1, z), rnd(i.x + 1, i.y + 1, z), f.x), f.y);
}
float cloud(vec2 p, int z) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * noise(p, z + i); p = p * 2.03 + 17.; a *= .5; } return s / .96875; }
vec2 fold(vec2 u) { return abs(mod(u + 1., 2.) - 1.); }
float inside(vec2 u) { vec2 e = step(vec2(0), u) * step(u, vec2(1)); return e.x * e.y; }
vec4 at(sampler2D T, vec2 u) { return textureLod(T, fold(u), 0.) * mix(1., inside(u), clear); }
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
vec4 whole(vec4 c) { return vec4(c.rgb / max(c.a, 1e-4), c.a); }
mat2 turn(float a) { float s = sin(a), c = cos(a); return mat2(c, s, -s, c); }
float box(vec2 c, vec2 half_, float r) { vec2 d = abs(c) - half_ + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; } // how far outside a box with round corners
// Smooth between the few points of a small picture, where the card's own way shows squares.
vec4 wide(sampler2D T, vec2 u) {
  vec2 n = vec2(textureSize(T, 0)), p = u * n - .5, f = fract(p); p -= f;
  vec2 a = f * f, b = a * f, w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * a + 3. * b) / 6., w3 = b / 6., w2 = 1. - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (p - .5 + w1 / g0) / n, h1 = (p + 1.5 + w3 / g1) / n;
  return mix(mix(textureLod(T, h1, 0.), textureLod(T, vec2(h0.x, h1.y), 0.), g0.x), mix(textureLod(T, vec2(h1.x, h0.y), 0.), textureLod(T, h0, 0.), g0.x), g0.y);
}
// Sharp where a picture is made larger.
vec4 fine(sampler2D T, vec2 u) {
  vec2 n = vec2(textureSize(T, 0)), p = u * n, c = floor(p - .5) + .5, f = p - c;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w = w1 + w2;
  vec2 a = (c - 1.) / n, b = (c + w2 / w) / n, d = (c + 2.) / n;
  vec4 s = at(T, vec2(b.x, a.y)) * w.x * w0.y + at(T, vec2(a.x, b.y)) * w0.x * w.y + at(T, b) * w.x * w.y + at(T, vec2(d.x, b.y)) * w3.x * w.y + at(T, vec2(b.x, d.y)) * w.x * w3.y;
  return max(s / (w.x * w0.y + w0.x * w.y + w.x * w.y + w3.x * w.y + w.x * w3.y), 0.);
}
`

// The passes that others are made of.
const PASSES = {
  finish: `uniform float film; void main() { vec4 c = textureLod(S, v, 0.); ivec2 g = ivec2(gl_FragCoord.xy); c.rgb += (rnd(g.x, g.y, 7) - .5) / 255.; o = film > .5 ? vec4(c.rgb, 1) : c; }`,
  half: `void main() { vec2 d = .5 / vec2(textureSize(S, 0)); o = .25 * (textureLod(S, v + d, 0.) + textureLod(S, v - d, 0.) + textureLod(S, v + vec2(d.x, -d.y), 0.) + textureLod(S, v + vec2(-d.x, d.y), 0.)); }`,
  gauss: `uniform vec2 way; uniform float sigma; void main() {
    vec4 s = textureLod(S, v, 0.); float all = 1.;
    for (int i = 1; i <= 12; i++) { float w = exp(-.5 * float(i * i) / (sigma * sigma)); s += w * (textureLod(S, v + way * float(i), 0.) + textureLod(S, v - way * float(i), 0.)); all += 2. * w; }
    o = s / all; }`,
  same: `void main() { o = wide(S, v); }`,
}

/**
 * The effects. S: the picture; soft: the same out of focus, by as much as SOFT says. k: the main slider, times how much of it is there. The other
 * sliders have their own names. t: seconds since it began. n: 30 a second, for what changes by chance.
 */
const EFFECT = {
  still: `uniform vec4 move[12]; uniform int many; void main() { // moved, turned (radians) and made larger: many times within one Frame, for the blur of it
    vec4 s = vec4(0);
    for (int i = 0; i < many; i++) { vec4 m = move[i]; vec2 c = turn(m.z) * ((v - .5) * px) / m.w - m.xy; vec2 u = c / px + .5; s += many == 1 ? fine(S, u) : at(S, u); }
    o = s / float(many); }`,
  blur: `void main() { o = wide(soft, v); }`,
  backdrop: `uniform float round, room; void main() {
    float size = 1. - .55 * k; vec2 c = (v - .5) * px, half_ = .5 * px * size; float r = round * .5 * min(half_.x, half_.y);
    vec4 back = whole(wide(soft, (v - .5) / 1.12 + .5)); back.rgb = mix(back.rgb, vec3(luma(back.rgb)), .12) * mix(1., .78, min(1., k * 4.));
    float d = box(c, half_, r), under = box(c - vec2(0, .012 * px.y), half_, r), one = px.x / res.x;
    back.rgb *= 1. - .42 * min(1., k * 4.) * exp(-max(under, 0.) / (.028 * px.y));
    o = mix(vec4(back.rgb, 1), vec4(at(S, c / size / px + .5)), clamp(.5 - d / one, 0., 1.)); }`,
  frame: `uniform float round; uniform vec3 color; void main() {
    float b = .11 * k * min(px.x, px.y), one = px.x / res.x; vec2 c = (v - .5) * px, half_ = .5 * px - b; float r = round * .4 * min(half_.x, half_.y);
    float size = max(half_.x / px.x, half_.y / px.y) * 2., d = box(c, half_, r);
    vec3 paper = color * (1. + .035 * (cloud(v * px / 3., 3) - .5) - .02 * smoothstep(b, 0., d));
    vec4 s = at(S, c / size / px + .5); s.rgb *= 1. - .3 * exp(min(d, 0.) / (.006 * px.x));
    o = mix(vec4(paper, 1), s, clamp(.5 - d / one, 0., 1.)); }`,
  hide: `uniform vec2 spot; void main() { // squares of one colour each, so that nobody can read back what was there
    float s = min(px.x, px.y), wide_ = mix(.08, .95, amount) * s, cell = max(.045 * s, wide_ / 9.); vec2 c = v * px - spot * px, half_ = vec2(.5, .3) * wide_, m = (floor(c / cell) + .5) * cell; vec4 b = vec4(0);
    for (int i = 0; i < 25; i++) b += at(S, (m + (vec2(i % 5, i / 5) - 2.) * cell / 5.) / px + spot);
    o = mix(at(S, v), b / 25., clamp(.5 - box(c, half_, .02 * s) * res.x / px.x, 0., 1.)); }`,
  spotlight: `uniform vec2 spot; void main() {
    float s = min(px.x, px.y), wide_ = mix(.12, 1., amount) * s; float d = box(v * px - spot * px, vec2(.5, .32) * wide_, .06 * s); vec4 c = at(S, v);
    o = vec4(c.rgb * mix(1., .26, on * smoothstep(-.004 * s, .03 * s, d)), c.a); }`,
  mirror: `uniform vec2 side; uniform float line; void main() {
    float x = dot(v, abs(side)), m = line, keep = side.x + side.y; if ((x - m) * keep < 0.) x = 2. * m - x;
    o = at(S, mix(v, vec2(x), abs(side))); }`,
  vignette: `uniform float size; void main() {
    vec4 c = at(S, v); vec2 d = (v - .5) * mix(vec2(1), px / min(px.x, px.y), .45); float r = length(d) * 1.35;
    float w = smoothstep(mix(.18, .62, size), mix(.75, 1.25, size), r); o = vec4(c.rgb * (1. - k * .92 * w), c.a); }`,
  sharpen: `void main() { vec4 c = at(S, v); float d = luma(c.rgb) - luma(wide(soft, v).rgb); o = vec4(max(c.rgb + clamp(d * 3.2 * k, -.22, .22) * c.a, 0.), c.a); }`,
  glow: `void main() {
    vec4 c = at(S, v); vec3 g = wide(soft, v).rgb, base = mix(c.rgb, g, .22 * k); g *= smoothstep(.12, .85, luma(g)) * 1.15;
    o = vec4(1. - (1. - min(base, 1.)) * (1. - clamp(g * .72 * k, 0., 1.)), c.a); }`,
  leak: `uniform float speed, hue; void main() {
    vec4 c = at(S, v); vec2 q = v * px / min(px.x, px.y); float s = t * mix(.08, .5, speed);
    float field = cloud(q * .8 + vec2(s * .7, -s * .35), 11), a = cloud(q * .55 - vec2(s * .4, s * .22) + 9., 23);
    float edge = pow(clamp(abs(v.x - .5 + .24 * sin(s * .9 + 1.)) * 1.9, 0., 1.), 1.7);
    float l = smoothstep(.42, .98, field * .75 + edge * .62) , core = smoothstep(.62, 1.5, field * .6 + edge * .85);
    vec3 one = mix(vec3(1., .42, .1), vec3(.98, .16, .42), smoothstep(0., .6, hue)); one = mix(one, vec3(.25, .45, 1.), smoothstep(.6, 1., hue));
    vec3 light = one * l * (.65 + .6 * a) + (one * .4 + vec3(.6, .52, .34)) * core * .8;
    o = vec4(1. - (1. - min(c.rgb, 1.)) * (1. - clamp(light * k * .95, 0., 1.) * c.a), c.a); }`,
  grain: `uniform float size; void main() {
    vec4 c = whole(at(S, v)); vec2 q = v * px / mix(1., 3.4, size);
    float g = noise(q, n * 3) + noise(q * 1.9 + 31., n * 3 + 1) - 1., l = luma(c.rgb);
    vec3 tint = vec3(noise(q + 71., n * 3 + 2), noise(q + 113., n * 3 + 2), noise(q + 171., n * 3 + 2)) - .5;
    o = vec4(clamp(c.rgb + (g + tint * .3) * k * .34 * (1. - .55 * abs(2. * l - 1.)), 0., 1.) * c.a, c.a); }`,
  film: `uniform float dirt, brown; void main() {
    int f = n * 16 / 30; float s = min(px.x, px.y);
    vec2 weave = (vec2(noise(vec2(float(f) * .37, 1.), 5), noise(vec2(float(f) * .41, 8.), 6)) - .5) * .009 * k;
    vec4 c = whole(at(S, (v - .5) * (1. - .012 * k) + .5 + weave)); vec2 q = v * px;
    float l = luma(c.rgb); vec3 old = mix(vec3(l), vec3(l * 1.07 + .035, l * .94 + .02, l * .72 + .012), brown);
    c.rgb = mix(c.rgb, old, min(1., k * 1.35)); c.rgb = mix(c.rgb, smoothstep(-.12, 1., c.rgb) * .93 + .05, k * .5);
    c.rgb *= 1. + (noise(vec2(float(f) * .53, 3.), 9) - .5) * .085 * k; // under a tenth, so it is no flash
    float g = noise(q / 1.7, f * 5) + noise(q / 3.1, f * 5 + 1) - 1.; c.rgb += g * .15 * k;
    float marks = 0.;
    for (int i = 0; i < 4; i++) { // scratches that stay a while and wander
      int life = (f + i * 5) / 13; float there = step(rnd(i, life, 31), .75 * dirt), x = rnd(i, life, 32) + .004 * (noise(vec2(float(f) * .6, float(i)), 33) - .5);
      marks += there * smoothstep(.0011, .0003, abs(v.x - x) * px.x / s) * (.35 + .65 * noise(vec2(float(i), v.y * 9. + float(f)), 34)) * (rnd(i, life, 35) < .7 ? .5 : -.45);
    }
    for (int i = 0; i < 9; i++) { // dust, another for each picture
      float there = step(rnd(i, f, 41), .42 * dirt); vec2 d = (v - vec2(rnd(i, f, 42), rnd(i, f, 43))) * px / s; d = turn(rnd(i, f, 44) * 6.3) * d; d.x *= mix(1., 3.5, rnd(i, f, 45));
      float r = mix(.0016, .0075, pow(rnd(i, f, 46), 3.)); marks += there * smoothstep(r, r * .55, length(d) + .0035 * (noise(d * 900., f + i) - .5)) * (rnd(i, f, 47) < .72 ? -.75 : .6);
    }
    c.rgb = clamp(c.rgb + marks * k, 0., 1.);
    float w = length((v - .5) * vec2(1.05, 1.)); c.rgb *= 1. - .6 * k * smoothstep(.36, .82, w);
    o = vec4(c.rgb * c.a, c.a); }`,
  tape: `uniform float lines; void main() {
    float rows = 300.; vec2 q = v * px; int row = int(floor(v.y * rows)), f = n / 2;
    float wob = (noise(vec2(v.y * 5., t * 2.2), 3) - .5) * .008 + (rnd(row, f, 4) - .5) * .0032, roll = fract(t * .11 + .2), d = v.y - roll; d -= floor(d + .5);
    float band = smoothstep(.055, 0., abs(d)) * k; wob = wob * k + band * (noise(vec2(v.y * 60., float(f)), 5) - .35) * .05;
    float foot = smoothstep(.965, 1., v.y); wob += foot * k * (.03 + .05 * noise(vec2(v.y * 90., float(f)), 6));
    vec2 u = v + vec2(wob, 0); vec4 c = at(S, u); float y = 0.; vec3 chroma = vec3(0); float far = .0105 * k;
    for (int i = 0; i < 9; i++) { float x = float(i) / 8. - .5; vec3 s = at(S, u + vec2(x * far * 3.2 - far * .8, .0012 * k)).rgb; chroma += s - luma(s); y += luma(at(S, u + vec2(x * .0032 * k, 0)).rgb); }
    vec3 rgb = y / 9. * mix(1., 1.02, k) + chroma / 9. * (1. - .12 * k); rgb = mix(rgb, rgb * vec3(1.03, .985, 1.045) * .93 + .036, k);
    rgb *= 1. - lines * k * .3 * (.5 + .5 * cos(2. * PI * v.y * rows));
    float hiss = noise(vec2(q.x / 3.4, float(row)), f * 3 + 1) - .5; rgb += hiss * (.1 * k + band * .42 + foot * k * .4);
    float drop = step(.9975, rnd(row / 2, f, 12)) * k * smoothstep(.0, .02, u.x - rnd(row / 2, f, 13)) * smoothstep(.22, .0, u.x - rnd(row / 2, f, 13)); rgb += drop * .55;
    o = vec4(clamp(rgb, 0., 1.) * c.a, c.a); }`,
  glitch: `uniform float often; void main() {
    float beat = t * 5.; int w = int(floor(beat)); float go = step(rnd(w, 1, 1), mix(.12, .75, often)) * (1. - .55 * fract(beat)); int f = int(floor(t * 15.));
    vec2 u = v; float shift = 0.;
    for (int i = 0; i < 5; i++) { float y = rnd(i, f, 21), h = mix(.008, .13, rnd(i, f, 22) * rnd(i, f, 23)); if (v.y > y && v.y < y + h) shift += (rnd(i, f, 24) - .5) * .32; }
    ivec2 cell = ivec2(floor(v * px / min(px.x, px.y) * vec2(6., 13.))); if (rnd(cell.x, cell.y, f + 90) < .07) u.y += (rnd(cell.x, cell.y, f + 91) - .5) * .12 * k * go;
    u.x += shift * k * go; float far = (.007 + .026 * abs(shift)) * k * go;
    vec4 c = at(S, u); o = vec4(at(S, u + vec2(far, 0)).r, c.g, at(S, u - vec2(far, 0)).b, c.a); }`,
  split: `uniform float turned; void main() {
    float a = turned * PI; vec2 d = vec2(cos(a), sin(a)) * .021 * k * min(px.x, px.y) / px; vec4 c = at(S, v); vec3 s = vec3(0), all = vec3(0);
    for (int i = 0; i < 9; i++) { float x = float(i) / 4. - 1.; vec3 w = vec3(max(0., -x) * 2. + .02, 1. - abs(x), max(0., x) * 2. + .02); s += at(S, v + d * x).rgb * w; all += w; }
    o = vec4(s / all, c.a); }`,
  pixel: `void main() {
    float cell = max(1., mix(4., .11 * min(px.x, px.y), k * k)); vec2 q = v * px - .5 * px, m = (floor(q / cell) + .5) * cell; vec4 s = vec4(0);
    for (int i = 0; i < 25; i++) s += at(S, (m + (vec2(i % 5, i / 5) - 2.) * cell / 5.) / px + .5);
    o = mix(at(S, v), s / 25., on); }`,
  posterize: `void main() {
    vec4 c = whole(at(S, v)); float many = mix(9., 2.6, k), l = luma(c.rgb), x = l * many, e = clamp((fract(x) - .5) / max(fwidth(x), .02) + .5, 0., 1.);
    float to = (floor(x) + e + .3 * k) / (many + .3 * k); vec3 flat_ = c.rgb * (to / max(l, .02)); float m = luma(flat_); flat_ = clamp(m + (flat_ - m) * mix(1., 1.45, k), 0., 1.);
    o = vec4(mix(c.rgb, flat_, on) * c.a, c.a); }`,
  flash: `uniform float lit; void main() { vec4 c = at(S, v); float f = lit * k * .82; vec3 b = c.rgb * (1. + 1.4 * f); o = vec4(1. - (1. - min(b, 1.)) * (1. - f * c.a), c.a); }`,
}

/** The colour of a Strip: its look first, then its sliders. Skin goes along less than the rest (ADR 0032). */
const COLOUR = `
uniform float exposure, contrast, saturation, warmth, tint, highlights, shadows, fade, strength, mono;
uniform vec3 lift, gamma_, gain, low, high; uniform vec2 more; // more: saturation and contrast of the look
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 gam(vec3 c) { c = max(c, 0.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
// 1 on the colours skin has, dark or light: from red to yellow, neither grey nor garish.
float skin(vec3 c) {
  float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b)), d = hi - lo, s = d / max(hi, .001);
  float hue = c.r >= c.g && c.g >= c.b ? (c.g - c.b) / max(d, .001) : c.r >= c.b && c.b > c.g ? -(c.b - c.g) / max(d, .001) : 9.;
  return smoothstep(-.22, .08, hue) * smoothstep(.98, .68, hue) * smoothstep(.08, .2, s) * smoothstep(.95, .72, s) * smoothstep(.03, .12, hi);
}
vec3 curve(vec3 c, float a) { vec3 x = clamp(c, 0., 1.); return a >= 0. ? mix(c, x * x * (3. - 2. * x), a) : mix(c, .5 + (c - .5) * .45, -a); }
void main() {
  vec4 full = whole(at(S, v)); vec3 c = full.rgb; float sk = skin(c);
  vec3 l = lin(c) * exp2(exposure * 1.7); float was = luma(l);
  l *= vec3(1. + .3 * warmth + .1 * tint, 1. + .03 * warmth - .16 * tint, 1. - .38 * warmth + .1 * tint); l *= was / max(luma(l), 1e-4);
  c = gam(l); float y = luma(c), dark = 1. - smoothstep(0., .62, y), light = smoothstep(.38, 1., y);
  float to = y + shadows * .23 * dark * (shadows > 0. ? smoothstep(-.12, .3, y) : y * 1.9) + highlights * .3 * light * (highlights > 0. ? 1.15 - y : 1.);
  c = c * (max(to, 0.) / max(y, .004)); c = mix(c, vec3(to), clamp(shadows * .25 * dark, 0., 1.)); c = mix(c, min(c, 1.) , .5);
  c = curve(c, contrast * .8); y = luma(c);
  c = y + (c - y) * (saturation < 0. ? 1. + saturation : 1. + saturation * .9 * (1. - .65 * sk));
  // The look
  vec3 g = pow(max(c * gain + lift * (1. - c), 0.), 1. / gamma_); float z = luma(g);
  g = curve(g, more.y); z = luma(g); g = z + (g - z) * mix(more.x, mix(1., more.x, .5), more.x > 1. ? sk : 0.);
  g += (low * (1. - smoothstep(0., .65, z)) + high * smoothstep(.3, 1., z)) * (1. - .6 * sk); g = mix(g, vec3(luma(g)), mono);
  c = mix(mix(c, vec3(luma(c)), mono * min(1., strength / .7)), g, strength * (mono > .5 ? 1. : 1. - .25 * sk)); // without colour from the strength it starts with
  c = mix(c, c * .8 + vec3(.105, .1, .11), fade);
  o = vec4(clamp(c, 0., 1.) * full.a, full.a);
}`
const LOOK = (over) => ({ lift: [0, 0, 0], gamma_: [1, 1, 1], gain: [1, 1, 1], low: [0, 0, 0], high: [0, 0, 0], more: [1, 0], mono: 0, ...over })
/** What each look of effects.mjs is. low, high: a colour in the shadows and in the light. */
const LOOKS_AS = {
  clear: LOOK({ gain: [1.03, 1.03, 1.035], more: [1.12, 0.28] }),
  'warm-day': LOOK({ gain: [1.07, 1.01, 0.9], gamma_: [1.05, 1.03, 1], high: [0.02, 0.008, -0.025], more: [1.08, 0.14] }),
  golden: LOOK({ gain: [1.12, 0.99, 0.78], gamma_: [1.08, 1.02, 0.96], low: [0.03, 0, -0.012], high: [0.035, 0.012, -0.05], more: [1.1, 0.12] }),
  cool: LOOK({ gain: [0.95, 1.005, 1.06], gamma_: [1.02, 1.05, 1.08], low: [-0.015, 0.002, 0.025], more: [0.92, 0.12] }),
  'soft-film': LOOK({ lift: [0.045, 0.04, 0.05], gain: [0.985, 0.965, 0.92], gamma_: [1.04, 1.03, 1.02], low: [-0.012, 0.008, 0.016], high: [0.018, 0.006, -0.02], more: [0.88, 0.12] }),
  faded: LOOK({ lift: [0.1, 0.095, 0.115], gain: [0.94, 0.93, 0.9], more: [0.7, -0.12] }),
  night: LOOK({ gain: [0.86, 0.9, 1.1], gamma_: [0.88, 0.88, 1.02], low: [0, -0.012, 0.06], high: [0.03, -0.004, 0.012], more: [1.05, 0.26] }),
  moody: LOOK({ gain: [0.93, 0.93, 0.9], gamma_: [0.86, 0.87, 0.88], low: [-0.01, 0.006, 0.01], high: [0.014, 0.004, -0.02], more: [0.66, 0.24] }),
  teal: LOOK({ gain: [1.04, 1, 0.97], low: [-0.05, 0.012, 0.04], high: [0.045, 0.01, -0.045], more: [1.06, 0.22] }),
  soft: LOOK({ lift: [0.05, 0.022, 0.04], gain: [1.04, 0.965, 0.98], low: [0.022, -0.008, 0.02], high: [0.012, -0.004, 0.004], more: [0.95, 0.02] }),
  punch: LOOK({ gain: [1.04, 1.02, 1.02], more: [1.36, 0.5] }),
  tasty: LOOK({ gain: [1.09, 1.0, 0.91], gamma_: [1.04, 1, 0.97], high: [0.02, 0.006, -0.02], more: [1.24, 0.2] }),
  mono: LOOK({ more: [1, 0.2], mono: 1 }),
  silver: LOOK({ lift: [0.02, 0.02, 0.022], gain: [1.05, 1.05, 1.05], more: [1, 0.72], mono: 1 }),
}

const JOIN_COMMON = `
uniform sampler2D A, B, softA, softB; uniform float p, near; uniform vec2 side; uniform vec3 color; uniform int many;
vec4 a(vec2 u) { return at(A, u); }
vec4 b(vec2 u) { return at(B, u); }
float soft_(float x) { x = clamp(x, 0., 1.); return x * x * x * (x * (x * 6. - 15.) + 10.); }
float swift(float x) { x = clamp(x, 0., 1.); return mix(x, x < .5 ? 4. * x * x * x : 1. - 4. * pow(1. - x, 3.), .94); }
float even_(float x) { return mix(x, x * x * (3. - 2. * x), .6); }
float settle(float x) { x = clamp(x, 0., 1.); return 1. - pow(1. - x, 3.4); }
float along(vec2 u) { return dot(u - .5, side) + .5; } // 0 on the side the old one leaves by, 1 where the new one comes from
float one() { return px.x / res.x; } // one point of the canvas, in the film's pixels
`
/** Joins: `vec4 show(vec2 v, float p)`, the picture when it is p of the way. blur: how many moments of one Frame are laid over each other, for true motion blur. */
const JOIN = {
  fade: { show: `return mix(a(v), b(v), p);` },
  dip: { show: `float x = 1. - abs(1. - 2. * p); return vec4(mix((p < .5 ? a(v) : b(v)).rgb, color, x), 1);` },
  push: { show: `float k = p < .5 ? 2. * p * p : 1. - 2. * (1. - p) * (1. - p); vec2 u = v + side * k; return along(u) < 1. ? a(u) : b(u - side);` },
  wipe: { show: `float k = p < .5 ? 2. * p * p : 1. - 2. * (1. - p) * (1. - p); return along(v) < 1. - k ? a(v) : b(v);` },
  slide: { blur: 14, show: `
    float k = settle(p), x = along(v) - (1. - k); if (x >= 0.) return b(v - side * (1. - k));
    vec4 c = a((v - .5) * (1. + .06 * k) + .5 + side * .22 * k); return vec4(c.rgb * (1. - .45 * k) * (1. - .5 * exp(x * 11.)), c.a);` },
  whip: { blur: 44, show: `
    float x = 3. * swift(p); vec2 u = v + side * x; float w = along(u); return w < 2. ? a(w < 1. ? u : fold(u)) : b(u - side * 3.);` },
  zoom: { blur: 40, show: `
    float e = swift(p), far = log(3.6); vec2 c = v - .5; vec4 one_ = a(c * exp(-far * e) + .5), two = b(c * exp(far * (1. - e)) + .5); return mix(one_, two, smoothstep(.36, .64, e));` },
  'zoom-out': { blur: 40, show: `
    float e = swift(p), far = log(3.6); vec2 c = v - .5; vec4 one_ = a(c * exp(far * e) + .5), two = b(c * exp(-far * (1. - e)) + .5); return mix(one_, two, smoothstep(.36, .64, e));` },
  spin: { blur: 44, show: `
    float e = swift(p), up = 1. + .5 * sin(PI * e); vec2 c = (v - .5) * px / up;
    return mix(a(turn(PI * e) * c / px + .5), b(turn(PI * (e - 1.)) * c / px + .5), smoothstep(.42, .58, e));` },
  flip: { blur: 10, show: `
    float e = even_(p), ang = PI * e; bool front = e < .5; if (!front) ang -= PI; float way = side.x + side.y; ang *= way;
    vec2 ax = abs(side), c = (v - .5) * px / mix(1., .8, sin(PI * e)); float w = dot(px, ax), D = 1.5 * w, x = dot(c, ax), y = dot(c, 1. - ax);
    float u = x * D / (D * cos(ang) - x * sin(ang)), deep = D + u * sin(ang); vec2 q = (ax * u + (1. - ax) * y * deep / D) / px + .5;
    vec4 back = vec4(mix(wide(softA, v), wide(softB, v), e).rgb * mix(1., .5, sin(PI * e)), 1);
    if (deep <= 0. || inside(q) < .5) return back; vec4 s = front ? a(q) : b(q); return vec4(s.rgb * mix(1., .55 + .45 * cos(ang), .8), 1);` },
  blur: { show: `float m = smoothstep(.34, .66, p); vec2 c = v - .5; return mix(wide(softA, c / (1. + .1 * soft_(p)) + .5), wide(softB, c / (1.1 - .1 * soft_(p)) + .5), m);` },
  flash: { show: `
    float f = p < .38 ? pow(p / .38, 2.6) : pow(1. - (p - .38) / .62, 2.4); vec3 c = p < .38 ? a(v).rgb : b(v).rgb, g = p < .38 ? wide(softA, v).rgb : wide(softB, v).rgb;
    c = 1. - (1. - min(c * (1. + 1.5 * f), 1.)) * (1. - min(g * f * 1.2, 1.)); return vec4(mix(c, color, clamp(f * 1.02, 0., 1.)), 1);` },
  circle: { blur: 8, show: `
    float e = soft_(p), r = e * .5 * length(px) * 1.03, d = length((v - .5) * px) - r; vec4 one_ = a((v - .5) / (1. + .12 * e) + .5), two = b((v - .5) / (1.22 - .22 * e) + .5);
    one_.rgb *= 1. - .5 * exp(-max(d, 0.) / (.05 * px.x)) * min(1., e * 6.); return mix(two, one_, clamp(d / (2. * one()) + .5, 0., 1.));` },
  doors: { blur: 10, show: `
    float e = even_(p), w = v.x < .5 ? -1. : 1., open = e * .5; vec2 u = v - vec2(w * open, 0); float d = (abs(v.x - .5) - open) * px.x;
    vec4 two = b((v - .5) / (1.16 - .16 * e) + .5); two.rgb *= 1. - .5 * exp(min(d, 0.) / (.05 * px.x)) * (1. - e); if (d < 0.) return two;
    vec4 c = a(u); return vec4(c.rgb * (1. - .3 * e), 1);` },
  clock: { blur: 24, show: `
    float e = mix(-.01, 1.01, even_(p)); vec2 c = (v - .5) * px; float ang = atan(c.x, -c.y); if (ang < 0.) ang += 2. * PI; float far = length(c), d = (ang - e * 2. * PI) * far, from = ang * far;
    vec4 one_ = a(v), two = b((v - .5) / (1.08 - .08 * e) + .5); one_.rgb *= 1. - .45 * exp(-max(d, 0.) / (.06 * px.x));
    float old = clamp(d / (2. * one()) + .5, 0., 1.); return mix(two, one_, mix(mix(1., old, smoothstep(0., .07, p)), 0., smoothstep(.9, 1., p)));` },
  stripes: { blur: 12, show: `
    vec2 ax = abs(side); float n = 7., i = floor(dot(v, 1. - ax) * n), late = .42 * i / (n - 1.), e = settle(clamp((p - late) / .58, 0., 1.)); float x = along(v) - (1. - e); if (x >= 0.) return b(v - side * (1. - e)); vec4 c = a(v + side * .12 * e); return vec4(c.rgb * (1. - .45 * exp(x * 13.) * min(1., e * 8.)), 1);` },
  page: { blur: 20, show: `
    float e = even_(p); vec2 g = turn(.2) * side, c = (v - .5) * px; float H = .5 * dot(abs(g), px), R = .17 * H, f = mix(H - 1.1 * R, -H - 1.02 * R, mix(p, e, .75)), s = dot(c, g), x = s - f;
    vec4 under = b(v); if (x > 0.) under.rgb *= 1. - .55 * exp(-max(x - R, 0.) / (.45 * R));
    if (x >= R) return under;
    float th = x > 0. ? PI - asin(x / R) : PI, arc = x > 0. ? R * th : PI * R - x; vec2 q = (c + g * (f + arc - s)) / px + .5; float out_ = length(max(abs(q - .5) - .5, 0.) * px);
    if (out_ <= 0.) { vec3 s3 = a(q).rgb; float lit = x > 0. ? .74 + .26 * -cos(th) + .16 * pow(sin(th), 6.) : 1.; return vec4(mix(s3, vec3(.965, .955, .93), .8) * lit, 1); }
    float shade = 1. - .42 * exp(-out_ / (.34 * R)) * step(x, R);
    if (x <= 0.) return vec4(a(v).rgb * shade, 1);
    float lo = asin(x / R); q = (c + g * (f + R * lo - s)) / px + .5; if (inside(q) > .5) return vec4(a(q).rgb * mix(1., .62, 1. - cos(lo)) * shade, 1); return vec4(under.rgb * shade, 1);` },
  paper: { blur: 12, show: `
    vec2 c = (v - .5) * px; float s = min(px.x, px.y), rip = clamp(p / .3, 0., 1.), go = even_(clamp((p - .16) / .84, 0., 1.)) * even_(clamp((p - .16) / .84, 0., 1.)), y = v.y;
    float open = go * .95 * px.x + rip * .012 * s * smoothstep(rip * 1.25, rip * 1.25 - .5, y); vec4 best = b(v); float shade = 0.; vec4 sheet = vec4(0);
    for (int i = 0; i < 2; i++) {
      float w = i == 0 ? -1. : 1.; vec2 q = turn(w * .16 * go) * (c - vec2(w * open * .86, go * go * .1 * px.y)); vec2 u = q / px + .5;
      // The ragged line is worked out only where it can be seen: this runs for each pixel, 12 times a Frame.
      float line = 0., fibre = .017 * s, torn = step(u.y, rip * 1.25); if (abs(q.x) < .33 * s) line = (cloud(vec2(q.y / s * 3.2, 3.), 51) - .5) * .26 * s;
      if (abs(q.x - line) < .19 * s) { line += (cloud(vec2(q.y / s * 26., 9.), 61) - .5) * .03 * s; fibre = (.006 + .022 * cloud(vec2(q.y / s * 9., float(i) * 5.), 71)) * s + (noise(q / 2.2, 73) - .5) * .004 * s; }
      float d = (q.x - line) * w;
      float in_ = d + (i == 0 ? fibre : 0.); float off = max(-in_, max(abs(q.y) - .5 * px.y, abs(q.x) - .5 * px.x)); if (torn < .5) off = max(-d, abs(q.y) - .5 * px.y);
      shade = max(shade, .5 * exp(-max(off, 0.) / (.03 * s)) * min(1., p * 8.));
      if (off <= 0.) { float white = torn * smoothstep(1.2, -1.2, d - (i == 0 ? 0. : fibre)); vec3 c = a(u).rgb; if (white > 0.) c = mix(c, vec3(.955, .945, .92) * (.93 + .1 * noise(q / 1.7, 75)), white); sheet = vec4(c, 1); }
    }
    return sheet.a > .5 ? sheet : vec4(best.rgb * (1. - shade), 1);` },
  ink: { show: `
    vec2 q = v * px / min(px.x, px.y); vec2 w = vec2(cloud(q * 1.7, 81), cloud(q * 1.7 + 40., 82)) - .5; float h = cloud(q * 1.35 + w * 1.5, 83) * .74 + length((v - .5) * vec2(1., .9)) * .5;
    float e = mix(.36, .99, mix(p, even_(p), .5)), d = e - h; float m = smoothstep(-.012, .05, d); vec4 one_ = a(v + w * .05 * p), two = b(v - w * .05 * (1. - p));
    one_.rgb *= 1. - .3 * smoothstep(-.16, .0, d); return mix(one_, two, m);` },
  burn: { show: `
    vec2 q = v * px / min(px.x, px.y); float h = noise(q * 1.25 + vec2(0., -p * .5), 91) * .7 + .16 * noise(q * 2.6 + 5., 92) + .05 * cloud(q * 7., 95) + .42 * abs(v.x - .3), e = mix(.08, 1.3, mix(p, even_(p), .6)), d = e - h;
    vec3 one_ = a(v + (cloud(q * 3., 97) - .5) * .03 * smoothstep(-.25, .05, d)).rgb, two = b(v).rgb; float warm = smoothstep(-.55, .02, d);
    one_ = 1. - (1. - one_ * mix(vec3(1), vec3(1.12, .86, .55), warm)) * (1. - vec3(.95, .33, .05) * warm * warm * .75); vec3 c = mix(one_, two, smoothstep(.1, .3, d));
    float hot = exp(-pow((d - .1) / .21, 2.)), core = .85 * exp(-pow((d - .12) / .13, 2.)), left = smoothstep(.75, .2, d) * smoothstep(.1, .3, d);
    c = 1. - (1. - clamp(c, 0., 1.)) * (1. - min(vec3(1., .5, .12) * hot, 1.)) * (1. - min(vec3(1., .92, .7) * core, 1.)) * (1. - vec3(.5, .16, .03) * left); return vec4(c, 1);` },
  glitch: { show: `
    float env = sin(PI * p); int f = int(floor(p * 9.)); vec2 g = v * px / min(px.x, px.y); ivec2 cell = ivec2(floor(g * vec2(5., 11.))), wide_ = ivec2(0, int(floor(g.y * 11.)));
    float when = mix(rnd(wide_.x, wide_.y, 101), rnd(cell.x, cell.y, 102), .55), k = step(when * .7 + .15, p), shift = 0.;
    for (int i = 0; i < 6; i++) { float y = rnd(i, f, 103), h = mix(.01, .16, rnd(i, f, 104) * rnd(i, f, 105)); if (v.y > y && v.y < y + h) shift += (rnd(i, f, 106) - .5) * .55 * env; }
    vec2 u = v + vec2(shift, 0); float far = (.012 + .05 * abs(shift)) * env; vec2 e = vec2(far, 0);
    return k < .5 ? vec4(a(u + e).r, a(u).g, a(u - e).b, 1) : vec4(b(u + e).r, b(u).g, b(u - e).b, 1);` },
}
const joinShader = ({ show }) => `${JOIN_COMMON}
vec4 show(vec2 v, float p) { ${show} }
void main() { vec4 s = vec4(0); float j = many > 8 ? rnd(int(gl_FragCoord.x), int(gl_FragCoord.y), 1) - .5 : 0.;
  for (int i = 0; i < many; i++) s += show(v, clamp(p + near * ((float(i) + .5 + .8 * j) / float(many) - .5), 0., 1.)); o = s / float(many); }`

const VERTEX = `#version 300 es
in vec2 corner; out vec2 v; uniform float up; void main() { v = corner * .5 + .5; gl_Position = vec4(corner.x, corner.y * up, 0, 1); }`
const SIDE = { right: [1, 0], left: [-1, 0], bottom: [0, 1], top: [0, -1] }
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const SHUTTER = 0.6 // of a Frame: how long the "camera" is open
/** Where a shake is, t seconds in: x, y in parts of the shorter side, and its turn. */
const shaken = (t, speed) => {
  const f = 2 * Math.PI * (0.7 + 4.3 * speed * speed + speed)
  const wave = (a, b, c) => 0.55 * Math.sin(f * t + a) + 0.3 * Math.sin(1.83 * f * t + b) + 0.15 * Math.sin(3.17 * f * t + c)
  return [wave(0.3, 1.9, 4.1), wave(2.2, 5.3, 0.7), wave(4.4, 0.9, 2.6)]
}
/** How far into a beat t is, in seconds. */
const sinceBeat = (t, bpm) => { const each = 60 / bpm, x = t + 1e-4; return x - Math.floor(x / each) * each }

/** The graphics card was taken away in the middle of a picture: it has to be drawn again. */
export class CardGone extends Error {}
/** What the graphics card says when it is full: without this the picture would come out black. */
const FULL = 'The graphics card has too little memory for a picture of this size. Pick a smaller size beside Export'

/**
 * A canvas and what draws on it, null when this computer has no graphics card for it. alpha: for a picture that lies over others, with clear edges
 * instead of mirrored ones; without it, what a Scene leaves clear is black, as in the Export.
 */
export function createPainter({ alpha = false } = {}) {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { alpha, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
  if (!gl) return null
  const deep = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float') // finer steps between passes, so no bands
  const gone = () => { if (gl.isContextLost()) throw new CardGone('The graphics card went away') }
  /** What goes wrong on a card that went away goes wrong because of that. */
  const onCard = (work) => {
    try {
      work()
    } catch (e) {
      gone()
      throw e
    }
  }
  const shader = (type, source) => {
    const s = gl.createShader(type)
    gl.shaderSource(s, source)
    gl.compileShader(s)
    return s
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)

  const programs = new Map()
  const source = (name) => {
    const [kind, key] = name.split(':')
    if (kind === 'pass') return PASSES[key]
    if (kind === 'join') return joinShader(JOIN[key])
    return key === 'colour' ? COLOUR : `uniform sampler2D soft; uniform float k, t, on, amount; uniform int n;\n${EFFECT[key]}`
  }
  const program = (name) => {
    let has = programs.get(name)
    if (has) return has
    const p = gl.createProgram()
    const f = shader(gl.FRAGMENT_SHADER, COMMON + source(name))
    gl.attachShader(p, shader(gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(p, f)
    gl.bindAttribLocation(p, 0, 'corner')
    gl.linkProgram(p)
    programs.set(name, (has = { p, f, at: null }))
    return has
  }
  /** Its uniforms, once it is there. */
  const ready = (name) => {
    const has = program(name)
    if (has.at) return has
    if (!gl.getProgramParameter(has.p, gl.LINK_STATUS)) { gone(); throw new Error(`${name} cannot be drawn: ${gl.getShaderInfoLog(has.f) || gl.getProgramInfoLog(has.p)}`) }
    has.at = new Map()
    for (let i = 0; i < gl.getProgramParameter(has.p, gl.ACTIVE_UNIFORMS); i++) {
      const { name: key, type } = gl.getActiveUniform(has.p, i)
      has.at.set(key.replace('[0]', ''), { type, spot: gl.getUniformLocation(has.p, key) })
    }
    return has
  }
  const texture = () => {
    const t = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value)
    return t
  }
  let pool = [] // what a pass draws on, used again for the next picture
  const target = (w, h) => {
    let t = pool.find((t) => !t.busy && t.w === w && t.h === h)
    if (!t) {
      t = { w, h, tex: texture(), frame: gl.createFramebuffer() }
      gl.texImage2D(gl.TEXTURE_2D, 0, deep ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, deep ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0)
      pool.push(t)
    }
    return Object.assign(t, { busy: true, used: true })
  }
  let size // of the picture being drawn, and of the film
  const run = (name, values, { w, h } = size, onCanvas = false) => {
    const { p, at } = ready(name)
    const to = onCanvas ? { w, h, frame: null } : target(w, h)
    gl.useProgram(p)
    let unit = 0
    for (const [key, value] of Object.entries({ px: [size.film.w, size.film.h], res: [w, h], up: onCanvas ? -1 : 1, clear: alpha ? 1 : 0, ...values })) {
      const u = at.get(key)
      if (!u || value === undefined) continue
      if (u.type === gl.SAMPLER_2D) {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(gl.TEXTURE_2D, value.tex)
        gl.uniform1i(u.spot, unit++)
      } else if (u.type === gl.INT) gl.uniform1i(u.spot, value)
      else if (typeof value === 'number') gl.uniform1f(u.spot, value)
      else gl[u.type === gl.FLOAT_VEC2 ? 'uniform2fv' : u.type === gl.FLOAT_VEC3 ? 'uniform3fv' : 'uniform4fv'](u.spot, value)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame)
    gl.viewport(0, 0, w, h)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    return to
  }
  /** It is not needed any more. A picture of a Scene stays. */
  const done = (...list) => { for (const t of list) if (t.frame) t.busy = false }
  /** The picture out of focus, sigma in the film's pixels: made small first, so a wide one costs no more. */
  const blurred = (from, sigma) => {
    let [now, s] = [from, sigma * (size.w / size.film.w)]
    if (s < 0.05) return run('pass:same', { S: from })
    let { w, h } = size
    while (s > 5 && Math.min(w, h) > 16) {
      ;[w, h, s] = [Math.ceil(w / 2), Math.ceil(h / 2), s / 2]
      const next = run('pass:half', { S: now }, { w, h })
      if (now !== from) done(now)
      now = next
    }
    const across = run('pass:gauss', { S: now, way: [1 / w, 0], sigma: s }, { w, h })
    if (now !== from) done(now)
    const both = run('pass:gauss', { S: across, way: [0, 1 / h], sigma: s }, { w, h })
    done(across)
    return both
  }

  const short = () => Math.min(size.film.w, size.film.h)
  /** How far out of focus an effect needs the picture. */
  const SOFT = { blur: ({ k }) => 0.045 * k ** 1.4, backdrop: ({ blur }) => 0.004 + 0.055 * blur, sharpen: () => 0.0014, glow: () => 0.026 }
  const effect = (from, placed) => {
    const { kind, amount, on, at: t, pr, side, color, turn: turned, x, y, bpm, speed, ...more } = placed
    const k = amount * on
    const go = (name, values) => run(`effect:${name}`, { S: from, k, t, on, amount, spot: [x ?? 0, y ?? 0], n: Math.floor(t * 30 + 1e-3), speed, ...more, ...values })
    const still = (moves) => go('still', { move: moves.flat(), many: moves.length })
    /** The same at several moments of this Frame. */
    const open = (move) => still(Array.from({ length: 12 }, (_, i) => move(t + ((i + 0.5) / 12 - 0.5) * (SHUTTER / 30))))
    if (kind === 'zoom-in' || kind === 'zoom-out') {
      const s = Math.max(1, (1 + 0.55 * amount) ** (kind === 'zoom-in' ? pr : 1 - pr))
      // The point it goes to stays where it is.
      return still([[((x - 0.5) * size.film.w * (1 - s)) / s, ((y - 0.5) * size.film.h * (1 - s)) / s, 0, s]])
    }
    if (kind === 'shake') {
      const far = 0.045 * k * short()
      return open((t) => { const [dx, dy, r] = shaken(t, speed); return [dx * far, dy * far, r * 0.02 * k, 1 + 0.13 * k] })
    }
    if (kind === 'punch') return open((t) => { const s = sinceBeat(t, bpm); const up = Math.min(1, s / 0.09); return [0, 0, 0, 1 + 0.36 * k * Math.exp(-s * 6) * up * up * (3 - 2 * up)] })
    if (kind === 'flash') { const s = sinceBeat(t, bpm); return go('flash', { lit: Math.exp(-s * 8) }) }
    const soft = SOFT[kind] && blurred(from, SOFT[kind]({ ...more, k }) * short())
    const to = go(kind, { soft, side: SIDE[side], line: amount, color: color && rgb(color), turned })
    if (soft) done(soft)
    return to
  }
  const dressed = (from, { color, effects }) => {
    let now = from
    const next = (to) => { done(now); now = to }
    if (color) {
      const { look, strength = 0.7, ...sliders } = color
      const has = { exposure: 0, contrast: 0, saturation: 0, warmth: 0, tint: 0, highlights: 0, shadows: 0, fade: 0, ...sliders }
      next(run('effect:colour', { S: now, ...has, ...(LOOKS_AS[look] ?? LOOK()), strength: look ? strength : 0 }))
    }
    for (const e of effects) next(effect(now, e))
    return now
  }
  /** For joins that need the two out of focus. */
  const JOIN_SOFT = { blur: (p) => [0.05 * Math.min(1, p * 1.7) ** 1.6, 0.05 * Math.min(1, (1 - p) * 1.7) ** 1.6], flash: () => [0.03, 0.03], flip: () => [0.05, 0.05] }
  const joined = (A, B, { join, p, step = 0 }) => {
    const { kind, side = 'right', color = kind === 'flash' ? '#ffffff' : '#000000' } = join
    const [softA, softB] = JOIN_SOFT[kind] ? JOIN_SOFT[kind](p).map((s, i) => blurred(i ? B : A, s * short())) : [A, B]
    const { blur = 1 } = JOIN[kind]
    const to = run(`join:${kind}`, { S: A, A, B, softA, softB, p, near: step * SHUTTER, side: SIDE[side], color: rgb(color), many: blur })
    if (softA !== A) done(softA, softB)
    return to
  }

  const pictures = {} // of the Scenes, by side
  return {
    canvas,
    /** Copies a Scene's picture, in the task that drew it (ADR 0001). side: 'out' or 'in'. */
    take(side, picture) {
      const t = (pictures[side] ??= { tex: texture() })
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, t.tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
    },
    /** Draws a Frame from the pictures it took. w, h: of the canvas. film: the film's own size. */
    paint: ({ mix, pictures: { out, in: into }, over }, { w, h, film }) => onCard(() => {
      if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
      size = { w, h, film }
      for (const t of pool) Object.assign(t, { busy: false, used: false })
      const b = dressed(pictures.in, into)
      const one = mix ? joined(dressed(pictures.out, out), b, mix) : b
      run('pass:finish', { S: dressed(one, { effects: over }), film: alpha ? 0 : 1 }, size, true)
      pool = pool.filter((t) => t.used || (gl.deleteFramebuffer(t.frame), gl.deleteTexture(t.tex), false))
      gone()
      // Once a picture: it has to wait for the card's answer. What is set stays set until it is asked for, so this is for all of the picture.
      const wrong = gl.getError()
      if (wrong === gl.OUT_OF_MEMORY || wrong === gl.INVALID_FRAMEBUFFER_OPERATION || gl.drawingBufferWidth < w || gl.drawingBufferHeight < h) throw new Error(FULL)
    }),
    /** Has what these need made now, so that the first Frame of one does not wait for it while the film plays. */
    prepare: (joins, effects, colour) => onCard(() => {
      const names = [...joins.filter((k) => JOIN[k]).map((k) => `join:${k}`), ...effects.map((k) => `effect:${EFFECT[k] ? k : 'still'}`), ...(colour ? ['effect:colour'] : [])]
      if (names.length) for (const name of [...names, ...Object.keys(PASSES).map((k) => `pass:${k}`)]) program(name)
    }),
    /** Gives the graphics card back: there are only a few canvases like this one at a time. */
    close: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  }
}
