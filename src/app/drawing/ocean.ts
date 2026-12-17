import {
  BackSide, Color, EqualStencilFunc, NotEqualStencilFunc, DataTexture, LinearMipmapLinearFilter, LinearFilter, Mesh, MeshBasicMaterial, CircleGeometry, RepeatWrapping,
  ShaderMaterial, Shape, ShapeGeometry, SphereGeometry, Vector3,
} from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';

const HORIZON = { day: new Color('#cfe0e6'), night: new Color('#15263a') };
export const HULL_STENCIL = 1;
const DEEP = { day: new Color('#0b3f52'), night: new Color('#04141f') };
const GLINT = { day: new Color('#fff1d6'), night: new Color('#a9c0e6') }, RADIUS = 2400;
/** Parıltı kameranın karşısından gelsin diye güneş ufka yakın ve arkadadır. Gece aynı yerde ay durur. */
const SUN = new Vector3(-0.38, 0.42, -0.82).normalize();

/** Gerçekçi deniz ve gökyüzü: ayna yansıması, güneş parıltısı, bulutlar. Dışarıdan resim yüklemez. */
export class Ocean {
  /** Ufuk rengi; sis de bunu kullanır. */
  readonly horizon = HORIZON.day.clone();
  private readonly dark = { value: 0 };
  readonly water: Water;
  private readonly overHull: Mesh;
  readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  readonly floor: Mesh<CircleGeometry, MeshBasicMaterial>;

  constructor(reflection = 768) {
    this.water = new Water(new ShapeGeometry(), {
      textureWidth: reflection, textureHeight: reflection, waterNormals: normalMap(), sunDirection: SUN,
      sunColor: GLINT.day.getHex(), waterColor: DEEP.day.getHex(), distortionScale: 5, fog: true,
    });
    const m = this.water.material as ShaderMaterial;
    m.transparent = true;
    m.uniforms['size'].value = 2.4;
    m.uniforms['dark'] = this.dark;
    m.fragmentShader = ('uniform float dark;\n' + m.fragmentShader)
      .replace('vec3( 0.1 ) + reflectionSample', 'vec3( 0.1 ) * ( 1.0 - 0.94 * dark ) + reflectionSample')
      .replace('vec3 scatter = max( 0.0, dot( surfaceNormal, eyeDirection ) ) * waterColor;', `
        float slope = length(surfaceNormal.xz);
        vec3 scatter = waterColor * (0.55 + 0.6 * theta) + vec3(0.008, 0.05, 0.055) * (1.0 - 0.85 * dark) * smoothstep(0.1, 0.6, slope);`)
      .replace('( sunColor * diffuseLight * 0.3 + scatter ) * getShadowMask()', 'scatter * (0.72 + 0.28 * getShadowMask())');
    // Gövdenin göründüğü pikseller şablonda 1'dir: orada su berrak, geri kalan her yerde opak çizilir.
    Object.assign(m, { stencilWrite: true, stencilRef: HULL_STENCIL, stencilFunc: NotEqualStencilFunc });
    // clone() yansıma dokusunu kopyalamaya çalışır; uniform'lar ortak kalsın diye elle kuruluyor.
    const clear = new ShaderMaterial({
      uniforms: { ...m.uniforms, alpha: { value: 0.34 } },
      vertexShader: m.vertexShader, fragmentShader: m.fragmentShader,
      lights: m.lights, fog: m.fog, side: m.side, transparent: true,
      stencilWrite: true, stencilRef: HULL_STENCIL, stencilFunc: EqualStencilFunc,
    });
    this.overHull = new Mesh(this.water.geometry, clear);
    this.overHull.renderOrder = 3;
    this.overHull.receiveShadow = true;
    this.water.add(this.overHull);
    this.water.rotation.x = -Math.PI / 2;
    this.water.receiveShadow = true;
    this.water.renderOrder = 2;

    this.sky = new Mesh(new SphereGeometry(RADIUS + 100, 32, 24), new ShaderMaterial({
      side: BackSide, depthWrite: false, uniforms: { time: { value: 0 }, sun: { value: SUN }, horizon: { value: this.horizon }, dark: this.dark },
      vertexShader: `varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float time; uniform float dark; uniform vec3 sun; uniform vec3 horizon; varying vec3 dir;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
        void main() {
          vec3 d = normalize(dir);
          float h = max(d.y, 0.0);
          vec3 c = mix(horizon, mix(vec3(0.10, 0.30, 0.62), vec3(0.003, 0.008, 0.026), dark), pow(smoothstep(0.0, 0.75, h), 0.62));
          float glow = max(dot(d, sun), 0.0);
          c += vec3(1.0, 0.86, 0.62) * (1.0 - dark) * (0.28 * pow(glow, 10.0) + 2.5 * smoothstep(0.9994, 0.9998, glow));
          vec2 cell = vec2(atan(d.z, d.x) * 90.0, d.y * 130.0), at = fract(cell) - 0.5;
          float star = step(0.94, hash(floor(cell))) * smoothstep(0.22, 0.04, length(at)) * hash(floor(cell) + 7.0);
          c += dark * (vec3(0.9, 0.95, 1.0) * star * smoothstep(0.04, 0.3, h)
            + vec3(0.30, 0.40, 0.58) * 0.22 * pow(glow, 24.0) + vec3(1.3, 1.35, 1.4) * smoothstep(0.9992, 0.9995, glow));
          vec2 p = d.xz / (h + 0.16) * 1.5 + time * 0.006;
          float cloud = smoothstep(0.50, 0.80, fbm(p)) * smoothstep(0.015, 0.16, h);
          vec3 puff = mix(vec3(0.72, 0.78, 0.83), vec3(1.0), smoothstep(0.45, 0.85, fbm(p + 0.25)));
          c = mix(c, mix(puff, puff * vec3(0.03, 0.045, 0.075), dark), cloud * 0.85);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.sky.renderOrder = -1;
    // Berraklaşan suyun altında da koyu deniz görünsün
    this.floor = new Mesh(new CircleGeometry(RADIUS, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: DEEP.day, fog: false }));
    this.floor.position.y = -1.2;
  }

  /** Gövdenin su kesiti denizde boş bırakılır, yoksa ambarın içi su dolu görünür. */
  fit(hole: Shape['holes'][number], level: number) {
    const shape = new Shape().absarc(0, 0, RADIUS, 0, Math.PI * 2);
    shape.holes.push(hole);
    this.water.geometry.dispose();
    this.water.geometry = this.overHull.geometry = new ShapeGeometry(shape, 48);
    this.water.position.y = level;
  }

  /** 0 gündüz, 1 gece. */
  set night(k: number) {
    const u = (this.water.material as ShaderMaterial).uniforms;
    this.dark.value = k;
    this.horizon.lerpColors(HORIZON.day, HORIZON.night, k);
    u['waterColor'].value.lerpColors(DEEP.day, DEEP.night, k);
    u['sunColor'].value.lerpColors(GLINT.day, GLINT.night, k);
    this.floor.material.color.copy(u['waterColor'].value);
  }

  set time(t: number) {
    (this.water.material as ShaderMaterial).uniforms['time'].value = t;
    this.sky.material.uniforms['time'].value = t;
  }

  dispose() {
    for (const m of [this.water, this.overHull, this.sky, this.floor]) { m.geometry.dispose(); (m.material as ShaderMaterial).dispose(); }
  }
}

let cached: DataTexture | null = null;

/** Rüzgâr yönünde dağılmış dalgaların toplamından, kenarları birbirine oturan dalga eğimi dokusu üretir. */
function normalMap() {
  if (cached) return cached;
  const N = 512, waves = 64, gx = new Float32Array(N * N), gy = new Float32Array(N * N);
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const cos = Float32Array.from({ length: N }, (_, i) => Math.cos((i / N) * Math.PI * 2));
  for (let w = 0; w < waves; w++) {
    const k = 3 * Math.pow(22, w / waves), angle = 0.55 + (random() + random() + random() - 1.5) * 1.5;
    const kx = Math.round(Math.cos(angle) * k), ky = Math.round(Math.sin(angle) * k), phase = Math.floor(random() * N);
    const length = Math.hypot(kx, ky);
    if (!length) continue;
    const amplitude = Math.pow(length, -0.22), ax = (amplitude * kx) / length, ay = (amplitude * ky) / length;
    for (let y = 0, i = 0; y < N; y++) {
      let p = (ky * y + phase) & (N - 1);
      for (let x = 0; x < N; x++, i++) { const c = cos[p]; gx[i] += ax * c; gy[i] += ay * c; p = (p + kx) & (N - 1); }
    }
  }
  let sum = 0;
  for (let i = 0; i < gx.length; i++) sum += gx[i] ** 2 + gy[i] ** 2;
  const scale = 0.34 / Math.sqrt(sum / gx.length), data = new Uint8Array(N * N * 4);
  for (let i = 0; i < gx.length; i++) {
    const x = -gx[i] * scale, y = -gy[i] * scale, l = Math.sqrt(x * x + y * y + 1);
    const o = i * 4;
    data[o] = (x / l) * 127.5 + 127.5; data[o + 1] = (y / l) * 127.5 + 127.5; data[o + 2] = 127.5 / l + 127.5; data[o + 3] = 255;
  }
  cached = new DataTexture(data, N, N);
  cached.wrapS = cached.wrapT = RepeatWrapping;
  cached.magFilter = LinearFilter; cached.minFilter = LinearMipmapLinearFilter;
  cached.generateMipmaps = true; cached.anisotropy = 8; cached.needsUpdate = true;
  return cached;
}
