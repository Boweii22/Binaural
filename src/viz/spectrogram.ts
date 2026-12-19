import { token } from './color';

const COLUMNS = 512;
const ROWS = 256;
const WINDOW_S = 6;
const STEP = WINDOW_S / COLUMNS;
const MAX_RIPPLES = 4;
const LOW_HZ = 80;
const HIGH_HZ = 14000;

const VERT = `attribute vec2 p; varying vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `precision highp float;
varying vec2 uv;
uniform sampler2D tex;
uniform float head, aspect;
uniform vec3 c0, c1, c2, c3;
uniform vec4 ripple[${MAX_RIPPLES}];   // x, y, age in s, strength
uniform vec3 tint[${MAX_RIPPLES}];
vec3 ramp(float v){
  vec3 a = mix(c0, c1, smoothstep(0., .42, v));
  a = mix(a, c2, smoothstep(.36, .74, v));
  return mix(a, c3, smoothstep(.72, 1., v));
}
void main(){
  vec2 q = uv;
  vec3 glow = vec3(0.);
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 r = ripple[i];
    if (r.w <= 0.) continue;
    vec2 d = (uv - r.xy) * vec2(aspect, 1.);
    float dist = length(d);
    float front = r.z * .62;
    float fade = exp(-r.z * 1.7) * r.w;
    float ring = exp(-pow((dist - front) * 26., 2.)) * fade;
    q -= normalize(d + 1e-5) * ring * .018 / vec2(aspect, 1.);
    glow += tint[i] * (ring * .85 + exp(-pow((dist - front * .72) * 34., 2.)) * fade * .3);
  }
  float v = texture2D(tex, vec2(fract(q.x + head), clamp(q.y, 0., 1.))).r;
  vec3 col = ramp(v) * smoothstep(0., .12, uv.x) + c0 * (1. - smoothstep(0., .12, uv.x));
  gl_FragColor = vec4(mix(col, glow / max(max(glow.r, max(glow.g, glow.b)), .001), clamp(max(glow.r, max(glow.g, glow.b)), 0., .9)), 1.);
}`;

interface Ripple {
  /** When the ripple began, and the moment in the recording it marks. Seconds. */
  at: number;
  origin: number;
  y: number;
  color: [number, number, number];
  strength: number;
}

/** Scrolling WebGL spectrogram with shockwave ripples. Time runs right to left over six seconds. */
export class Spectrogram {
  private readonly gl: WebGLRenderingContext;
  private readonly uniforms: Record<string, WebGLUniformLocation | null> = {};
  private readonly column = new Uint8Array(ROWS);
  private bins: Uint8Array<ArrayBuffer> | null = null;
  private written = 0;
  private start = performance.now() / 1000;
  private ripples: Ripple[] = [];

  /** Throws if WebGL is unavailable; the caller then shows the waveform alone. */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;
    const program = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VERT],
      [gl.FRAGMENT_SHADER, FRAG],
    ] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Spectrogram shader failed to link');
    gl.useProgram(program);
    for (const u of ['head', 'aspect', 'c0', 'c1', 'c2', 'c3', 'ripple', 'tint']) {
      this.uniforms[u] = gl.getUniformLocation(program, u);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.LUMINANCE,
      COLUMNS,
      ROWS,
      0,
      gl.LUMINANCE,
      gl.UNSIGNED_BYTE,
      new Uint8Array(COLUMNS * ROWS),
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.theme();
  }

  /** Re-read the palette after a theme change. */
  theme(): void {
    const u = (name: string, c: number[]) =>
      this.gl.uniform3fv(
        this.uniforms[name]!,
        c.map((v) => v / 255),
      );
    const ink = token('ink');
    const glass = token('glass');
    u('c0', ink);
    u(
      'c1',
      ink.map((v, i) => v * 0.72 + glass[i]! * 0.28),
    );
    u('c2', glass);
    u('c3', token('text'));
  }

  /** Start a shockwave at a frequency, `secondsAgo` back along the time axis. */
  ripple(hz: number, secondsAgo: number, color: [number, number, number], strength: number): void {
    const y = Math.log(Math.max(LOW_HZ, Math.min(HIGH_HZ, hz)) / LOW_HZ) / Math.log(HIGH_HZ / LOW_HZ);
    const now = performance.now() / 1000;
    this.ripples = [...this.ripples, { at: now, origin: now - secondsAgo, y, color, strength }].slice(-MAX_RIPPLES);
  }

  /** Render one frame, writing as many columns as real time requires. */
  draw(analyser: AnalyserNode | null): void {
    const gl = this.gl;
    const now = performance.now() / 1000;
    const due = Math.floor((now - this.start) / STEP);
    if (this.written < due) {
      this.read(analyser);
      if (due - this.written > COLUMNS) this.written = due - COLUMNS;
      for (; this.written < due; this.written++) {
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          this.written % COLUMNS,
          0,
          1,
          ROWS,
          gl.LUMINANCE,
          gl.UNSIGNED_BYTE,
          this.column,
        );
      }
    }
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(this.canvas.clientWidth * dpr);
    const h = Math.round(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.uniform1f(this.uniforms['head']!, ((this.written % COLUMNS) + 0.5) / COLUMNS);
    gl.uniform1f(this.uniforms['aspect']!, w / Math.max(1, h));
    const r = new Float32Array(MAX_RIPPLES * 4);
    const t = new Float32Array(MAX_RIPPLES * 3);
    this.ripples.forEach((p, i) => {
      r.set([1 - (now - p.origin) / WINDOW_S, p.y, now - p.at, now - p.at < 3 ? p.strength : 0], i * 4);
      t.set(
        p.color.map((v) => v / 255),
        i * 3,
      );
    });
    gl.uniform4fv(this.uniforms['ripple']!, r);
    gl.uniform3fv(this.uniforms['tint']!, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Resample the analyser's linear bins onto a log-frequency column. */
  private read(analyser: AnalyserNode | null): void {
    if (!analyser) {
      this.column.fill(0);
      return;
    }
    const n = analyser.frequencyBinCount;
    if (this.bins?.length !== n) this.bins = new Uint8Array(n);
    analyser.getByteFrequencyData(this.bins);
    const perHz = n / (analyser.context.sampleRate / 2);
    for (let i = 0; i < ROWS; i++) {
      const at = (f: number) => LOW_HZ * (HIGH_HZ / LOW_HZ) ** (f / ROWS) * perHz;
      const from = Math.floor(at(i));
      const to = Math.max(from + 1, Math.ceil(at(i + 1)));
      let m = 0;
      for (let j = from; j < to; j++) m = Math.max(m, this.bins[j] ?? 0);
      this.column[i] = m;
    }
  }
}
