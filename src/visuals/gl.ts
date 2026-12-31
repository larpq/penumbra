/** Just enough WebGL 2 for the visuals: programs, textures to draw into, full-screen passes and batches of quads. */

export type GL = WebGL2RenderingContext;
export type Value = number | ArrayLike<number> | { tex: WebGLTexture };
export type Target = { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number };

/** Null when the graphics driver can't do it, so the app just stays without visuals. */
export function context(canvas: HTMLCanvasElement): GL | null {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
  if (!gl?.getExtension("EXT_color_buffer_float")) return null;
  gl.disable(gl.DITHER);
  return gl;
}

const HEAD = "#version 300 es\nprecision highp float;\nprecision highp sampler2D;\n";
/** One triangle that covers everything. */
const SCREEN = "void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }";

export class Program {
  readonly id: WebGLProgram;
  private at = new Map<string, { loc: WebGLUniformLocation; type: number; unit: number }>();

  constructor(private gl: GL, frag: string, vert = SCREEN) {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, HEAD + src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      if (import.meta.env.DEV && !gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s), "\n" + src);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("visuals: " + gl.getProgramInfoLog(p));
    this.id = p;
    let unit = 0;
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const u = gl.getActiveUniform(p, i)!;
      this.at.set(u.name.replace("[0]", ""), { loc: gl.getUniformLocation(p, u.name)!, type: u.type, unit: u.type === gl.SAMPLER_2D ? unit++ : 0 });
    }
  }

  use(values: Record<string, Value>) {
    const gl = this.gl;
    gl.useProgram(this.id);
    for (const k in values) {
      const u = this.at.get(k);
      if (!u) continue;
      const v = values[k];
      if (typeof v === "number") u.type === gl.INT ? gl.uniform1i(u.loc, v) : gl.uniform1f(u.loc, v);
      else if ("tex" in v) {
        gl.activeTexture(gl.TEXTURE0 + u.unit);
        gl.bindTexture(gl.TEXTURE_2D, v.tex);
        gl.uniform1i(u.loc, u.unit);
      } else if (u.type === gl.FLOAT) gl.uniform1fv(u.loc, v as Float32List);
      else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.loc, v as Float32List);
      else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.loc, v as Float32List);
      else gl.uniform4fv(u.loc, v as Float32List);
    }
  }
}

/** Half-float textures keep the liquid's thickness smooth enough to light it. */
export function target(gl: GL, w: number, h: number, format: number, linear = true, mips = false): Target {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, mips ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1, format, w, h);
  const f = linear ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return { tex, fb, w, h };
}

export function free(gl: GL, t?: Target) {
  if (!t) return;
  gl.deleteTexture(t.tex);
  gl.deleteFramebuffer(t.fb);
}

export function drawTo(gl: GL, t: Target | null, clear = false) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t?.fb ?? null);
  gl.viewport(0, 0, t?.w ?? gl.drawingBufferWidth, t?.h ?? gl.drawingBufferHeight);
  if (clear) {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
}

export const fullscreen = (gl: GL) => gl.drawArrays(gl.TRIANGLES, 0, 3);

/** Many quads in one call. Each has eight numbers, which reach the shader as `a` and `b`. */
export class Quads {
  readonly data: Float32Array<ArrayBuffer>;
  n = 0;
  private vao: WebGLVertexArrayObject;
  private buf: WebGLBuffer;

  constructor(private gl: GL, readonly max: number) {
    this.data = new Float32Array(max * 8);
    this.vao = gl.createVertexArray()!;
    this.buf = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  add(a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) {
    if (this.n >= this.max) return;
    const o = this.n++ * 8;
    const q = this.data;
    q[o] = a; q[o + 1] = b; q[o + 2] = c; q[o + 3] = d;
    q[o + 4] = e; q[o + 5] = f; q[o + 6] = g; q[o + 7] = h;
  }

  /** Draws what was added and starts over. Shapes that bend need more than four corners. */
  draw(keep = false, corners = 4) {
    if (!this.n) return;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * 8);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, corners, this.n);
    gl.bindVertexArray(null);
    if (!keep) this.n = 0;
  }
}

/** Shader code every pass shares: noise, and going from window pixels to the screen. */
export const NOISE = `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float noise(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.; a *= .5; } return s; }
`;

/** Behind writing bright light is held back so it can be read. Dark places stay as they are: no shadows. */
export const HUSH = `
vec3 hush(vec3 c, float q) { float m = dot(c, vec3(.2126, .7152, .0722)) + 1e-4; return c * mix(1., .2 * (1. - exp(-m / .2)) / m, q); }
`;
