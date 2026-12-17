import {
  AdditiveBlending, HalfFloatType, NeutralToneMapping, PointLight, Points, PointsMaterial, WebGLRenderTarget, BoxGeometry, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  ExtrudeGeometry, Float32BufferAttribute, Fog, FrontSide, Group, HemisphereLight, InstancedMesh, Line, LineBasicMaterial, Material,
  Matrix4, Mesh, MeshStandardMaterial, Object3D, PCFShadowMap, Path, PerspectiveCamera, Plane, Raycaster, ReplaceStencilOp, Scene, Shape,
  ShapeGeometry, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Texture, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Segment, StowagePlan } from '../core/models';
import { NEST, rowFill } from '../core/stowage-engine';
import { StudioLight, studioLight } from './studio-light';
import { HULL_STENCIL, Ocean } from './ocean';

const AFT = 14, FORE = 13, HOLD_GAP = 1.8, DOUBLE_BOTTOM = 1.3, COIL_CORE = 0.38;
const GREEN = '#2f5d53', RED = '#b4523f', INK = '#17211e', LABELS = 1;
const WARM = '#ffc980', DAYLIGHT = new Color('#fffaf0'), MOONLIGHT = new Color('#9dbbec');

export type ViewName = 'genel' | 'yan' | 'ust' | 'bas';
interface Tween { from: Vector3; to: Vector3; look: Vector3; lookTo: Vector3; start: number; }
export interface SceneInput { plan: StowagePlan; name: string; draft: number; color: (s: Segment) => string; }
type P3 = [number, number, number];
type Region = 'aft' | 'mid' | 'fore';

interface Host { element: HTMLElement; compact: boolean; onLost: () => void; onPick: (no: number | null) => void; onFrame: (x: number, y: number) => void; }
/** Sayfa değişince sahne atılmaz, burada bekler: ekran kartı programları yeniden derlenmez, sonraki açılış hızlı olur. */
const idle: HullScene[] = [], MAX_IDLE = 1;
/** Çizim çözünürlüğünün üst sınırı. Ekran kartı yetişemezse düşer ve sayfa kapanana kadar öyle kalır. */
let sharpness = 2;

/** Planı üç boyutlu gemi olarak kurar. Birim metredir; x baş yönü, y yukarı, z enine eksendir. */
export class HullScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(28, 2, 1, 3000);
  private readonly controls: OrbitControls;
  private readonly env: Texture;
  private readonly sun = new DirectionalLight('#fffaf0', 2);
  private readonly sky = new HemisphereLight('#ffffff', '#9fc4c2', 0.5);
  /** Ambarları aydınlatan projektörler. Sayıları sabittir ve gündüz de sahnededir, yoksa programlar yeniden derlenir. */
  private readonly floods = [0, 1, 2].map(() => new PointLight('#ffe2b8', 0, 70));
  /** Gece yanan malzemeler: k 0 (gündüz) ile 1 (gece) arasındadır. */
  private lamps: ((k: number) => void)[] = [];
  private dusk = 0;
  private duskTo = 0;
  private readonly resize: ResizeObserver;
  private ship = new Group();
  private pickables: Object3D[] = [];
  private tags = new Map<number, Sprite>();
  private cargo = new Map<number, MeshStandardMaterial>();
  private length = 90;
  private depth = 9.5;
  private frame = 0;
  private busyUntil = 0;
  private tween: Tween | null = null;
  private view: ViewName | null = 'genel';
  private active: number | null = null;
  private readonly ocean = new Ocean();
  private seaTime = 0;
  private readonly visibility: IntersectionObserver;
  private visible = true;
  private seaMoves = true;
  private lastDraw = 0;
  private lastAsk = 0;
  private slowFrames = 0;
  private down = new Vector2();
  private readonly home = new Vector3();
  private readonly focus = new Vector3();
  private zoomLeft = 0;
  private pageScrolled = -1e4;
  private host: Host | null = null;
  private ready = false;
  private turn = 0;
  private readonly canvas = document.createElement('canvas');
  private readonly mirror = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  private readonly onScroll = () => { this.pageScrolled = performance.now(); };

  static open(host: Host, light: StudioLight) {
    let scene = idle.pop();
    while (scene && scene.renderer.getContext().isContextLost()) { scene.dispose(); scene = idle.pop(); }
    scene ??= new HullScene(light);
    scene.attach(host);
    return scene;
  }

  private constructor(light: StudioLight) {
    const canvas = this.canvas;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, stencil: true, preserveDrawingBuffer: true });
    this.renderer.debug.checkShaderErrors = false; // Hata sorgusu derlemenin bitmesini bekletir
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false; // Yük yalnızca plan değişince değişir
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.setClearColor(this.ocean.horizon);

    this.env = studioLight(light);
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.4;
    this.scene.add(this.sky, ...this.floods, this.sun, this.sun.target, this.ocean.sky, this.ocean.floor, this.ocean.water);
    this.camera.layers.enable(LABELS); // Numaralar suya yansımasın diye ayrı katmanda
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.enableZoom = false; // Tekerlek aşağıda ele alınır: imlecin olduğu yere yaklaşır.
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.addEventListener('start', () => { this.tween = null; this.view = null; });
    this.controls.addEventListener('change', () => this.wake(400));
    canvas.style.touchAction = 'pan-y';
    canvas.addEventListener('pointerdown', e => { this.down.set(e.clientX, e.clientY); this.wake(1500); });
    canvas.addEventListener('pointermove', e => { if (e.buttons) this.wake(1500); });
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    canvas.addEventListener('webglcontextlost', () => this.host?.onLost());
    canvas.addEventListener('pointerup', e => this.pick(e));

    this.resize = new ResizeObserver(() => this.fit());
    this.visibility = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.lastAsk = 0; this.wake(); });
  }

  private attach(host: Host) {
    this.host = host;
    this.canvas.setAttribute('role', 'img');
    host.element.prepend(this.canvas);
    // Karşılaştırmada üç sahne birden açıktır; küçük görünümde çözünürlük bellek için düşük tutulur.
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, host.compact ? 1.5 : 2, sharpness));
    const shadow = host.compact ? 1024 : 2048;
    if (this.sun.shadow.mapSize.x !== shadow) { this.sun.shadow.mapSize.set(shadow, shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.view = 'genel'; this.active = null; this.tween = null; this.zoomLeft = 0;
    this.seaMoves = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.visible = true; this.lastAsk = 0; this.slowFrames = 0;
    this.fit();
    addEventListener('scroll', this.onScroll, { passive: true });
    this.resize.observe(host.element);
    this.visibility.observe(this.canvas);
  }

  /** Sahneyi sayfadan ayırır ve sonraki sayfa için saklar. */
  close() {
    this.turn++; this.ready = false; this.host = null;
    cancelAnimationFrame(this.frame); this.frame = 0;
    removeEventListener('scroll', this.onScroll);
    this.resize.disconnect();
    this.visibility.disconnect();
    this.canvas.remove();
    if (idle.length < MAX_IDLE && !this.renderer.getContext().isContextLost()) idle.push(this); else this.dispose();
  }

  set label(text: string) { this.canvas.setAttribute('aria-label', text); }

  /** Gemiyi kurar; ilk kare çizildiğinde biter. Bu sırada yeni bir çağrı gelirse eskisi false döner. */
  async build(input: SceneInput) {
    const turn = ++this.turn, firstLength = this.length, old = this.ship;
    this.ready = false;
    this.scene.remove(old);
    this.ship = new Group(); this.pickables = []; this.tags.clear(); this.cargo.clear(); this.lamps = [];
    this.assemble(input, firstLength);
    await this.compile();
    if (turn === this.turn) { this.ready = true; this.lastAsk = 0; this.lastDraw = performance.now(); this.draw(); this.wake(); }
    // Eski gemi en son silinir ki ortak kullanılan programlar bellekte kalsın
    discard(old);
    return turn === this.turn;
  }

  /** Programları sayfayı dondurmadan derler: önce yansıma, sonra ekran için. */
  private async compile() {
    this.renderer.setRenderTarget(this.mirror);
    const reflection = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    await Promise.all([reflection, this.renderer.compileAsync(this.scene, this.camera)]);
  }

  private assemble(input: SceneInput, firstLength: number) {
    const { plan } = input;
    const holdsLength = plan.holds.reduce((s, h) => s + h.length, 0) + HOLD_GAP * Math.max(0, plan.holds.length - 1);
    const maxHeight = Math.max(2, ...plan.holds.map(h => h.hold.height));
    const half = Math.max(2, ...plan.holds.map(h => h.hold.breadth)) / 2 + 1.3;
    const depth = maxHeight + DOUBLE_BOTTOM, bow = AFT + holdsLength, total = bow + FORE;
    this.length = total; this.depth = depth;
    const water = Math.min(depth - 0.8, Math.max(1.5, input.draft || 0));
    const X = (u: number) => u - total / 2;

    /** Gövde yüzeyinde bir nokta: bölge içinde s (0-1), omurgadan h metre yukarıda. */
    const hull = (region: Region, s: number, h: number, side: 1 | -1, out = 0): P3 => {
      const k = h / depth;
      const bilge = h >= 1.5 ? 1 : 0.84 + 0.16 * Math.sqrt(1 - (1 - h / 1.5) ** 2);
      if (region === 'mid') return [X(AFT + holdsLength * s), h, side * (half * bilge + out)];
      if (region === 'aft') {
        const start = 4.5 * Math.max(0, 1 - k) ** 1.6;
        const taper = (0.08 + 0.55 * (1 - k) ** 1.5) * (1 - s) ** 2.2;
        return [X(start + (AFT - start) * s), h, side * (half * bilge * (1 - taper) + out)];
      }
      const reach = FORE * (0.6 + 0.4 * k);
      return [X(bow + reach * s), h + 1.9 * k * k * s ** 1.5, side * (half * bilge * Math.max(0, 1 - s ** 2.1) ** 0.85 + out)];
    };
    const steel = (color: string, extra = {}) => new MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, side: DoubleSide, ...extra });
    const green = steel(GREEN), red = steel(RED), white = steel('#f7f9f8'), inner = steel('#eef3f1', { side: FrontSide, roughness: 0.8 });
    const glassGreen = steel(GREEN, { transparent: true, opacity: 0.16, depthWrite: false });
    const glassRed = steel(RED, { transparent: true, opacity: 0.2, depthWrite: false });

    const shell = (region: Region, from: number, to: number, material: Material, out = 0) => {
      for (const side of [1, -1] as const) {
        const m = this.mesh(surface(region === 'mid' ? 2 : 28, 10, (a, b) => hull(region, a, from + (to - from) * b, side, out)), material);
        m.castShadow = region !== 'mid';
      }
    };
    for (const region of ['aft', 'fore'] as const) {
      shell(region, 0, water, red); shell(region, water, depth, green);
      shell(region, water - 0.12, water + 0.12, white, 0.03);
    }
    // Ambar bölgesinde yan saçlar saydamdır, yük her açıdan görünür.
    shell('mid', 0, DOUBLE_BOTTOM, red); shell('mid', DOUBLE_BOTTOM, water, glassRed);
    shell('mid', water, depth - 0.55, glassGreen); shell('mid', depth - 0.55, depth, green);
    shell('mid', water - 0.08, water + 0.08, white, 0.03);
    for (const region of ['aft', 'mid', 'fore'] as const)
      this.mesh(surface(region === 'mid' ? 2 : 28, 1, (a, b) => hull(region, a, 0, b ? 1 : -1)), red);
    for (const [lo, hi, m] of [[0, water, red], [water, depth, green]] as const)
      this.mesh(surface(1, 10, (a, b) => { const p = hull('aft', 0, lo + (hi - lo) * b, 1); return [p[0], p[1], a ? p[2] : -p[2]]; }), m);
    const bulb = this.mesh(new SphereGeometry(1, 24, 16), red);
    bulb.scale.set(3.4, 1.35, 1.25); bulb.position.set(X(bow + FORE * 0.6), 1.75, 0);

    /** Verilen yükseklikteki yatay kesit; baş tarafta gövde yükseldiği için h'yi ona göre bulur. */
    const outline = (level: number) => {
      const pts: Vector2[] = [];
      const add = (side: 1 | -1, reverse: boolean) => {
        const line: Vector2[] = [];
        for (const region of ['aft', 'mid', 'fore'] as const) for (let i = 0; i <= 28; i++) {
          let h = level;
          if (region === 'fore') for (let n = 0; n < 6; n++) h = level - 1.9 * (h / depth) ** 2 * (i / 28) ** 1.5;
          const p = hull(region, i / 28, h, side); line.push(new Vector2(p[0], p[2]));
        }
        pts.push(...(reverse ? line.reverse() : line));
      };
      add(1, false); add(-1, true);
      return pts;
    };

    // Güverte, ambar ağızları açık
    const deck = new Shape(outline(depth));
    let at = AFT;
    const holds = plan.holds.map(h => {
      const x0 = at; at += h.length + HOLD_GAP;
      const edge = [new Vector2(X(x0), h.hold.breadth / 2)];
      for (const s of h.spans) edge.push(new Vector2(X(x0 + s.x), h.hold.breadth / 2), new Vector2(X(x0 + s.x + s.length), (s.section.endBreadth || h.hold.breadth) / 2));
      const unique = edge.filter((p, i) => !i || p.distanceTo(edge[i - 1]) > 1e-3);
      return { h, x0, rim: [...unique, ...unique.map(p => new Vector2(p.x, -p.y)).reverse()] };
    }).filter(o => o.h.length > 0.1);
    holds.forEach(o => deck.holes.push(new Path(o.rim)));
    this.mesh(flat(deck, depth), steel('#3f7466', { roughness: 0.8 })).receiveShadow = true;

    for (const { h, x0, rim } of holds) {
      const centre = new Vector3(X(x0 + h.length / 2), 0, 0);
      const floorY = DOUBLE_BOTTOM;
      this.mesh(flat(new Shape(rim), floorY), steel('#dfe8e4', { roughness: 0.85 })).receiveShadow = true;
      rim.forEach((p, i) => {
        const q = rim[(i + 1) % rim.length];
        if (p.distanceTo(q) < 1e-3) return;
        this.mesh(wall(p, q, floorY, depth, centre), inner).receiveShadow = true;
        const lip = this.mesh(new BoxGeometry(p.distanceTo(q) + 0.18, 0.9, 0.18), green);
        lip.position.set((p.x + q.x) / 2, depth + 0.45, (p.y + q.y) / 2);
        lip.rotation.y = -Math.atan2(q.y - p.y, q.x - p.x);
        lip.castShadow = true;
      });
      for (const s of h.spans) if (s.section.blocked && s.length > 0) {
        const b = this.mesh(new BoxGeometry(s.length, h.hold.height, s.breadth - 0.04), steel('#8fa39b', { transparent: true, opacity: 0.22, depthWrite: false }));
        b.position.set(X(x0 + s.x + s.length / 2), floorY + h.hold.height / 2, 0);
      }
      for (const seg of h.segments) this.addCargo(seg, X(x0 + seg.x), floorY, depth, input.color(seg));
    }

    this.addHouse(X, depth, half, white);
    const label = nameTexture(input.name);
    for (const side of [1, -1] as const) {
      const lo = water + (depth - water) * 0.2, hi = water + (depth - water) * 0.8;
      const height = hi - lo, span = Math.min(0.74, (height * label.ratio) / AFT);
      const geometry = surface(40, 6, (a, b) => {
        const s = 0.58 + (side === 1 ? a - 0.5 : 0.5 - a) * span;
        return hull('aft', s, lo + height * b, side, 0.14);
      });
      const paint = new MeshStandardMaterial({ map: label.texture, emissiveMap: label.texture, emissive: '#ffffff', emissiveIntensity: 0, transparent: true, side: DoubleSide, roughness: 0.7 });
      this.lamps.push(k => paint.emissiveIntensity = k * 0.55);
      this.mesh(geometry, paint);
    }

    // Küpeşte boyunca güverte lambaları ve seyir fenerleri: sancak (+z) yeşil, iskele kırmızı
    const rail: P3[] = [];
    for (const side of [1, -1] as const) {
      for (const s of [0.25, 0.75]) rail.push(hull('aft', s, depth, side, -0.2));
      const n = Math.round(holdsLength / 6);
      for (let i = 0; i <= n; i++) rail.push(hull('mid', i / n, depth, side, -0.2));
      for (const s of [0.3, 0.6]) rail.push(hull('fore', s, depth, side, -0.2));
    }
    this.addGlow(rail.map(([x, y, z]): P3 => [x, y + 0.7, z]), rail.map(() => WARM), 11);
    this.addGlow([[X(8.6), depth + 7, half + 0.3], [X(8.6), depth + 7, -half - 0.3], [X(9.4), depth + 13.2, 0], [X(total - FORE * 0.55), depth + 6.6, 0], [X(0.2), depth + 2, 0]],
      ['#2bff8a', '#ff3b30', '#ffffff', '#ffffff', '#ffffff'], 20);
    this.floods.forEach((l, i) => l.position.set(X(AFT + holdsLength * (i + 0.5) / 3), depth + 9, 0));

    // Deniz, gemi gövdesinin olduğu yer boş bırakılır
    this.ocean.fit(new Path(outline(water)), water);
    this.ship.traverse(o => {
      const m = (o as Mesh).material as Material | undefined;
      if (m && !m.transparent) Object.assign(m, { stencilWrite: true, stencilRef: HULL_STENCIL, stencilZPass: ReplaceStencilOp });
    });

    this.scene.add(this.ship);
    this.light(this.dusk);
    this.renderer.shadowMap.needsUpdate = true;
    const reach = total * 0.62;
    this.sun.position.set(total * 0.25, total * 0.75, total * 0.42);
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: total * 2 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.home.set(0, depth * 0.6, 0);
    if (this.view || Math.abs(firstLength - total) > 0.5) this.show(this.view ?? 'genel', false);
  }

  select(no: number | null) {
    this.active = no;
    for (const [n, sprite] of this.tags) {
      const on = n === no;
      sprite.material.map?.dispose();
      sprite.material.map = tagTexture(n, sprite.userData['color'], on);
    }
    for (const [n, m] of this.cargo) m.emissiveIntensity = n === no ? 0.45 : 0;
    this.wake();
  }

  /** Gece ile gündüz arasında yumuşak geçer; sahne henüz çizilmediyse hemen değişir. */
  set night(on: boolean) {
    this.duskTo = on ? 1 : 0;
    if (!this.ready || matchMedia('(prefers-reduced-motion: reduce)').matches) this.light(this.duskTo);
    this.wake();
  }

  private light(k: number) {
    this.dusk = k;
    this.ocean.night = k;
    this.renderer.setClearColor(this.ocean.horizon);
    this.scene.fog?.color.copy(this.ocean.horizon);
    this.scene.environmentIntensity = 0.4 - 0.33 * k;
    this.sky.intensity = 0.5 - 0.38 * k;
    this.sun.color.lerpColors(DAYLIGHT, MOONLIGHT, k);
    this.sun.intensity = 2 - 1.6 * k;
    // Lambalar hava kararmaya başladıktan sonra yanar
    const on = Math.max(0, k * 1.6 - 0.6);
    for (const l of this.floods) l.intensity = 440 * on;
    for (const lamp of this.lamps) lamp(on);
  }

  show(view: ViewName, animate = true) {
    this.view = view;
    const dir = { genel: [0.34, 0.6, 1], yan: [0, 0.16, 1], ust: [0, 1, 0.012], bas: [1, 0.42, 0.5] }[view] as P3;
    const aspect = Math.max(0.4, this.camera.aspect);
    const distance = this.length * { genel: 1.12, yan: 1.1, ust: 1.08, bas: 1.32 }[view] * Math.max(1, 2.05 / aspect);
    const to = new Vector3(...dir).normalize().multiplyScalar(distance).add(this.home);
    this.zoomLeft = 0;
    this.controls.minDistance = this.length * 0.16;
    this.controls.maxDistance = distance * 1.6;
    this.scene.fog = new Fog(this.ocean.horizon, distance * 1.7, distance * 9);
    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.tween = { from: this.camera.position.clone(), to, look: this.controls.target.clone(), lookTo: this.home.clone(), start: performance.now() };
      this.wake(1200);
    } else { this.tween = null; this.camera.position.copy(to); this.controls.target.copy(this.home); this.controls.update(); this.wake(); }
  }

  zoom(factor: number) {
    const t = this.controls.target, offset = this.camera.position.clone().sub(t);
    offset.setLength(Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, offset.length() * factor)));
    this.view = null;
    this.tween = { from: this.camera.position.clone(), to: offset.add(t), look: t.clone(), lookTo: t.clone(), start: performance.now() - 450 };
    this.wake(900);
  }

  /** Yakınlaşma sınırına gelince veya sayfa zaten kayarken tekerlek sayfaya bırakılır. */
  private wheel(e: WheelEvent) {
    const pixels = e.deltaY * (e.deltaMode === 1 ? 33 : 1), distance = this.controls.getDistance();
    const atLimit = pixels > 0 ? distance >= this.controls.maxDistance * 0.98 : distance <= this.controls.minDistance * 1.02;
    if (!pixels || atLimit || performance.now() - this.pageScrolled < 250) return;
    e.preventDefault();
    this.tween = null; this.view = null;
    this.zoomLeft = Math.max(-1, Math.min(1, this.zoomLeft + Math.max(-240, Math.min(240, pixels)) * (e.ctrlKey ? 0.008 : 0.0016)));
    const r = this.canvas.getBoundingClientRect(), ray = new Raycaster();
    ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
    if (!ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -this.home.y), this.focus)) this.focus.copy(this.controls.target);
    this.focus.x = Math.max(-this.length / 2, Math.min(this.length / 2, this.focus.x));
    this.focus.z = Math.max(-8, Math.min(8, this.focus.z));
    this.wake(300);
  }

  /** İmlecin altındaki nokta yerinde kalacak şekilde yaklaşır; uzaklaşırken gemi yeniden ortalanır. */
  private stepZoom() {
    const step = Math.abs(this.zoomLeft) < 0.004 ? this.zoomLeft : this.zoomLeft * 0.2;
    this.zoomLeft -= step;
    const target = this.controls.target, offset = this.camera.position.clone().sub(target), distance = offset.length();
    const next = Math.max(this.controls.minDistance, Math.min(this.controls.maxDistance, distance * Math.exp(step))), f = next / distance;
    if (Math.abs(f - 1) < 1e-5) { this.zoomLeft = 0; return; }
    if (f < 1) target.sub(this.focus).multiplyScalar(f).add(this.focus);
    else target.lerp(this.home, Math.min(1, (f - 1) * 2.5));
    this.camera.position.copy(target).add(offset.setLength(next));
  }

  private dispose() {
    this.controls.dispose();
    discard(this.ship);
    this.env.dispose();
    this.mirror.dispose();
    this.ocean.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private addCargo(seg: Segment, x: number, floor: number, depth: number, color: string) {
    const coil = seg.family === 'rulo', plate = seg.family === 'levha';
    const step = seg.length / seg.rows, at: { p: P3; tier: number }[] = [];
    const columns = plate ? Math.max(1, Math.floor(seg.breadth / 2.1)) : seg.across;
    const width = plate ? (seg.breadth - 0.2) / columns : seg.unitWidth;
    let top = floor;
    rowFill(seg).forEach((tiers, row) => tiers.forEach((n, t) => {
      const y = floor + (coil ? seg.unitHeight / 2 + t * NEST * seg.unitHeight : (t + 0.5) * seg.unitHeight);
      top = Math.max(top, y + seg.unitHeight / 2);
      for (let i = 0; i < (plate ? columns : n); i++)
        at.push({ tier: t, p: [x + row * step + (plate ? seg.length : coil ? step : seg.unitLength) / 2, y, (i - (columns - (coil ? t : 0)) / 2 + 0.5) * width] });
    }));
    const geometry = coil ? coilGeometry(seg.unitWidth / 2, step * 0.95)
      : plate ? new BoxGeometry(seg.length * 0.985, seg.unitHeight * 0.8, width * 0.95)
        : bundleGeometry(seg.unitLength, seg.unitWidth, seg.unitHeight);
    const material = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.42, metalness: 0.35, emissive: color, emissiveIntensity: 0 });
    const mesh = new InstancedMesh(geometry, material, at.length);
    const matrix = new Matrix4(), tone = new Color();
    at.forEach(({ p, tier }, i) => {
      mesh.setMatrixAt(i, matrix.makeTranslation(...p));
      mesh.setColorAt(i, tone.set(color).offsetHSL(0, 0, 0.01 + ((i * 37) % 7) * 0.008 + (tier % 2) * 0.015));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData['no'] = seg.no;
    this.cargo.set(seg.no, material);

    const sprite = new Sprite(new SpriteMaterial({ map: tagTexture(seg.no, color, false), depthTest: false, transparent: true, fog: false }));
    sprite.position.set(x + seg.length / 2, depth + 4.2, 0);
    sprite.renderOrder = 10;
    sprite.userData = { no: seg.no, color };
    this.tags.set(seg.no, sprite);
    const leader = new Line(new BufferGeometry().setFromPoints([new Vector3(sprite.position.x, top, 0), sprite.position]), new LineBasicMaterial({ color }));
    sprite.layers.set(LABELS); leader.layers.set(LABELS);
    this.ship.add(mesh, sprite, leader);
    this.pickables.push(mesh, sprite);
  }

  private addHouse(X: (u: number) => number, deck: number, half: number, white: Material) {
    const glass = new MeshStandardMaterial({ color: '#26423c', roughness: 0.15, metalness: 0.5, emissive: '#ffffff', emissiveMap: windowTexture(), emissiveIntensity: 0 });
    this.lamps.push(k => glass.emissiveIntensity = k * 1.8);
    const orange = new MeshStandardMaterial({ color: '#d9702c', roughness: 0.5 });
    const funnelPaint = new MeshStandardMaterial({ color: RED, roughness: 0.5 });
    const put = (g: BufferGeometry, m: Material, x: number, y: number, z = 0) => {
      const o = this.mesh(g, m); o.position.set(X(x), deck + y, z); o.castShadow = o.receiveShadow = true; return o;
    };
    const tiers = [[7, 9.2, 1.5, 0], [7.2, 8.2, 1.4, 2.8], [7.6, 6.6, 1.3, 5.6]]; // merkez, boy, en oranı, taban yüksekliği
    for (const [x, length, breadth, y] of tiers) {
      put(new RoundedBoxGeometry(length, 2.8, half * breadth, 4, 0.35), white, x, y + 1.4);
      put(new BoxGeometry(length * 0.82, 0.62, half * breadth + 0.06), glass, x, y + 1.65);
      put(new BoxGeometry(length + 0.06, 0.62, half * breadth * 0.84), glass, x, y + 1.65);
    }
    put(new RoundedBoxGeometry(3.4, 0.35, half * 1.95, 3, 0.15), white, 8.6, 5.75);
    put(new RoundedBoxGeometry(7.2, 0.3, half * 1.42, 3, 0.14), white, 7.6, 8.5);
    const funnel = put(new CylinderGeometry(1, 1.15, 3.4, 28), funnelPaint, 5.4, 10.1); funnel.scale.z = 1.35;
    const band = put(new CylinderGeometry(1.07, 1.09, 0.7, 28), white, 5.4, 10.5); band.scale.z = 1.35;
    put(new CylinderGeometry(0.09, 0.14, 4.6, 10), white, 9.4, 10.8);
    put(new BoxGeometry(0.16, 0.16, 2.8), white, 9.4, 12);
    for (const side of [1, -1]) put(new CapsuleGeometry(0.72, 2.8, 6, 14).rotateZ(Math.PI / 2), orange, 5.4, 3.9, side * half * 0.86);
    const foremast = this.mesh(new CylinderGeometry(0.1, 0.18, 6.5, 10), white);
    foremast.position.set(X(this.length - FORE * 0.55), deck + 3.2, 0); foremast.castShadow = true;
  }

  /** Verilen noktalara yalnızca gece görünen ışık haleleri koyar; suya da yansırlar. */
  private addGlow(at: P3[], colors: string[], size: number) {
    const g = new BufferGeometry(), tone = new Color();
    g.setAttribute('position', new Float32BufferAttribute(at.flat(), 3));
    g.setAttribute('color', new Float32BufferAttribute(colors.flatMap(c => tone.set(c).toArray()), 3));
    const m = new PointsMaterial({ size, map: haloTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
    const points = new Points(g, m);
    points.renderOrder = 5;
    this.lamps.push(k => { m.opacity = k; points.visible = k > 0; });
    this.ship.add(points);
  }

  private mesh(geometry: BufferGeometry, material: Material) {
    const m = new Mesh(geometry, material);
    this.ship.add(m);
    return m;
  }

  private pick(e: PointerEvent) {
    if (this.down.distanceTo(new Vector2(e.clientX, e.clientY)) > 5) return;
    const r = this.canvas.getBoundingClientRect(), ray = new Raycaster();
    ray.layers.enable(LABELS);
    ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
    const hits = ray.intersectObjects(this.pickables, false);
    const hit = hits.find(h => h.object instanceof Sprite) ?? hits[0];
    this.host?.onPick(hit ? hit.object.userData['no'] : null);
  }

  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host?.element ?? { clientWidth: 0, clientHeight: 0 };
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.view) this.show(this.view, false);
    this.draw();
  }

  /** Kamera hareketinde her karede, yalnızca deniz oynarken saniyede yaklaşık 30 kare çizer; görünmüyorsa durur. */
  private wake(ms = 60) {
    this.busyUntil = Math.max(this.busyUntil, performance.now() + ms);
    this.ask();
  }

  private ask() {
    if (this.ready && !this.frame) this.frame = requestAnimationFrame(now => { this.frame = 0; this.tick(now); });
  }

  private tick(now: number) {
    let busy = !!this.tween || this.dusk !== this.duskTo || !!this.zoomLeft || performance.now() < this.busyUntil;
    const sea = this.seaMoves && this.visible;
    // Üst üste yavaş kare gelirse (zayıf ekran kartı) önce çözünürlük düşer; deniz ancak en düşükte de çok yavaşsa durur.
    if (sea && this.lastAsk) {
      const ratio = this.renderer.getPixelRatio(), limit = ratio > 1 ? 55 : 250;
      this.slowFrames = now - this.lastAsk > limit ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 0.25);
      if (this.slowFrames > 10) {
        this.slowFrames = 0;
        if (ratio > 1) { sharpness = Math.max(1, ratio - 0.25); this.renderer.setPixelRatio(sharpness); this.busyUntil = performance.now() + 60; }
        else this.seaMoves = false;
      }
    }
    this.lastAsk = now;
    busy ||= performance.now() < this.busyUntil; // Çözünürlük değişince tuval silinir, aynı karede yeniden çizilir
    if (busy || (sea && now - this.lastDraw > 30)) {
      if (this.tween) this.advance(this.tween);
      if (this.zoomLeft) this.stepZoom();
      if (this.dusk !== this.duskTo) {
        const step = Math.min(0.05, (now - this.lastDraw) / 1000) / 1.1;
        this.light(this.duskTo > this.dusk ? Math.min(1, this.dusk + step) : Math.max(0, this.dusk - step));
      }
      if (sea) this.ocean.time = this.seaTime += Math.min(0.1, (now - this.lastDraw) / 1000);
      this.lastDraw = now;
      this.controls.update();
      this.draw();
    }
    if (busy || sea) this.ask(); else this.lastAsk = 0;
  }

  private advance(tween: Tween) {
    const t = Math.min(1, (performance.now() - tween.start) / 900), k = 1 - (1 - t) ** 3;
    const a = tween.from.clone().sub(tween.look), b = tween.to.clone().sub(tween.lookTo);
    const length = a.length() + (b.length() - a.length()) * k;
    this.controls.target.lerpVectors(tween.look, tween.lookTo, k);
    this.camera.position.copy(a.lerp(b, k).setLength(length).add(this.controls.target));
    if (t >= 1) this.tween = null;
  }

  private draw() {
    if (!this.ready) return;
    // Numaralar yakınlaşınca büyümez, ekranda hep aynı boyda kalır.
    for (const [n, t] of this.tags) t.scale.setScalar(this.camera.position.distanceTo(t.position) * (n === this.active ? 0.042 : 0.033));
    this.renderer.render(this.scene, this.camera);
    const tag = this.active === null ? null : this.tags.get(this.active);
    if (!tag) return;
    const p = tag.position.clone().project(this.camera);
    this.host?.onFrame(((p.x + 1) / 2) * this.canvas.clientWidth, ((1 - p.y) / 2) * this.canvas.clientHeight);
  }
}

function discard(ship: Group) {
  ship.traverse(o => {
    const m = o as Mesh;
    if (!(o instanceof Sprite)) m.geometry?.dispose();
    for (const x of m.material ? [m.material].flat() : []) { (x as MeshStandardMaterial).map?.dispose(); (x as MeshStandardMaterial).emissiveMap?.dispose(); x.dispose(); }
    if (o instanceof InstancedMesh) o.dispose();
  });
}

function surface(nu: number, nv: number, at: (a: number, b: number) => P3) {
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { position.push(...at(i / nu, j / nv)); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, c = a + nu + 1;
    index.push(a, a + 1, c + 1, a, c + 1, c);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** (x, z) düzlemindeki şekli verilen yüksekliğe, yüzü yukarı bakacak şekilde yatırır. */
function flat(shape: Shape, y: number) {
  const g = new ShapeGeometry(shape, 48).rotateX(Math.PI / 2).translate(0, y, 0);
  const index = g.getIndex()!;
  for (let i = 0; i < index.count; i += 3) { const a = index.getX(i); index.setX(i, index.getX(i + 1)); index.setX(i + 1, a); }
  g.computeVertexNormals();
  return g;
}

/** Yüzü ambarın içine bakan duvar. Dışarıdan bakınca çizilmez, yükü kapatmaz. */
function wall(p: Vector2, q: Vector2, bottom: number, top: number, centre: Vector3) {
  const normal = new Vector3(0, top - bottom, 0).cross(new Vector3(p.x - q.x, 0, p.y - q.y));
  const inward = normal.dot(new Vector3(centre.x - p.x, 0, centre.z - p.y)) > 0;
  const [a, b] = inward ? [p, q] : [q, p];
  return surface(1, 1, (s, t) => [a.x + (b.x - a.x) * s, bottom + (top - bottom) * t, a.y + (b.y - a.y) * s]);
}

function coilGeometry(radius: number, length: number) {
  const bevel = Math.min(0.05, length / 8);
  const ring = new Shape().absarc(0, 0, radius - bevel, 0, Math.PI * 2);
  ring.holes.push(new Path().absarc(0, 0, Math.min(COIL_CORE, radius * 0.6), 0, Math.PI * 2, true));
  return new ExtrudeGeometry(ring, { depth: length - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 18 })
    .translate(0, 0, -(length - 2 * bevel) / 2).rotateY(Math.PI / 2);
}

function bundleGeometry(length: number, width: number, height: number) {
  const r = Math.min(width, height) / 6.1, bars: BufferGeometry[] = [];
  for (let row = 0; row < 3; row++) for (let i = 0; i < 3; i++)
    bars.push(new CylinderGeometry(r, r, length, 6, 1).rotateZ(Math.PI / 2).translate(0, (row - 1) * (height / 3), (i - 1) * (width / 3)));
  return mergeGeometries(bars);
}

function canvas2d(width: number, height: number) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  return { c, g: c.getContext('2d')! };
}
const FONT = `"Figtree Variable", "Segoe UI", sans-serif`;

function tagTexture(no: number, color: string, on: boolean) {
  const { c, g } = canvas2d(128, 128);
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fillStyle = on ? INK : '#ffffff'; g.fill();
  g.beginPath(); g.arc(64, 64, on ? 46 : 52, 0, Math.PI * 2); g.fillStyle = color; g.fill();
  g.fillStyle = '#fff'; g.font = `700 58px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(no), 64, 68);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Parlak çekirdekli yumuşak ışık halesi. */
function haloTexture() {
  const { c, g } = canvas2d(64, 64), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, a] of [[0, 1], [0.1, 0.95], [0.2, 0.4], [0.45, 0.1], [1, 0]]) r.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

/** Üst yapının pencere şeridi: çoğu yanan, birkaçı karanlık pencere. */
function windowTexture() {
  const { c, g } = canvas2d(256, 32);
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 32);
  for (let i = 0; i < 10; i++) {
    g.fillStyle = i === 2 || i === 7 ? '#2a1c0c' : i % 3 ? '#ffc66e' : '#ffdda0';
    g.fillRect(i * 25.6 + 4, 3, 17.6, 26);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function nameTexture(name: string) {
  const font = `700 96px ${FONT}`;
  const probe = canvas2d(1, 1).g; probe.font = font;
  const width = Math.max(64, Math.ceil(probe.measureText(name).width) + 32);
  const { c, g } = canvas2d(width, 128);
  g.font = font; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, width / 2, 68);
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8;
  return { texture, ratio: width / 128 };
}
