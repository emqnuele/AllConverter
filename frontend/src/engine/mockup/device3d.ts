// real 3d models lit like a product shot; the picture is laid onto each model's own display surface
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { Variant } from "./frames";
import { ShapeKit, type ShapeRender } from "./shape3d";

export type ModelGroup = "iPhone" | "iPad" | "Mac" | "Display" | "Watch";

export interface ModelDef {
  id: string;
  label: string;
  group: ModelGroup;
  url: string;
  /** names of the meshes or materials that make up the lit display */
  screen: string[];
  /** materials that take the variant's colour */
  body: string[];
  /** opaque cover glass or placeholder parts that would hide the picture */
  hide?: string[];
  /** mirror-polished black parts that would flash white under the studio's ceiling light */
  matte?: string[];
  /** left, top, right and bottom bezel, as parts of a display mesh that also covers the black border around the panel */
  inset?: [number, number, number, number];
  /** euler fix, in degrees, so the display faces the camera with its top up */
  orient: [number, number, number];
  /** a phone or a tablet can lie on its side */
  turns: boolean;
  variants: Variant[];
}

const ORIGINAL: Variant = { id: "original", label: "Original", color: "" };

export const MODELS: ModelDef[] = [
  {
    id: "iphone-17-pro-max",
    label: "iPhone 17 Pro Max",
    group: "iPhone",
    url: "/devices/iphone-17-pro-max.glb",
    screen: ["screen.001"],
    body: [],
    orient: [0, 90, 0],
    turns: true,
    variants: [ORIGINAL],
  },
  {
    id: "iphone-15-pro-max",
    label: "iPhone 15 Pro Max",
    group: "iPhone",
    url: "/devices/iphone-15-pro-max.glb",
    screen: ["xXDHkMplTIDAXLN"],
    body: [],
    orient: [0, 180, 0],
    turns: true,
    variants: [ORIGINAL],
  },
  {
    id: "iphone-13-pro-max",
    label: "iPhone 13 Pro Max",
    group: "iPhone",
    url: "/devices/iphone-13-pro-max.glb",
    screen: ["Wallpaper"],
    body: [],
    hide: ["Screen_Glass"],
    orient: [0, 180, 0],
    turns: true,
    variants: [ORIGINAL],
  },
  {
    id: "ipad-mini",
    label: "iPad mini",
    group: "iPad",
    url: "/devices/ipad-mini.glb",
    screen: ["Screen"],
    body: [],
    orient: [0, 180, 0],
    turns: true,
    variants: [ORIGINAL],
  },
  {
    id: "macbook-pro-14",
    label: "MacBook Pro 14 OLED",
    group: "Mac",
    url: "/devices/macbook-pro.glb",
    screen: ["OLED"],
    body: [],
    // the model ships a nano-texture and a plain glass layer, both dark; the studio lays its own glass
    hide: ["Display_glass_nanotexture", "Display_glass"],
    orient: [0, 0, 0],
    turns: false,
    variants: [ORIGINAL],
  },
  {
    id: "macbook-pro-16",
    label: "MacBook Pro 16",
    group: "Mac",
    url: "/devices/macbook-pro-16.glb",
    screen: ["Object_123"],
    body: [],
    hide: ["Object_117"],
    orient: [0, 0, 0],
    turns: false,
    variants: [ORIGINAL],
  },
  {
    id: "macbook-air",
    label: "MacBook Air",
    group: "Mac",
    url: "/devices/macbook-air.glb",
    screen: ["Object_44"],
    body: [],
    matte: ["Material.003", "screen_black.001"],
    inset: [0.028, 0.025, 0.028, 0.045],
    orient: [0, 0, 0],
    turns: false,
    variants: [ORIGINAL],
  },
  {
    id: "pro-display-xdr",
    label: "Pro Display XDR",
    group: "Display",
    url: "/devices/pro-display-xdr.glb",
    // split out of the front glass by scripts/prep-pro-display.mjs
    screen: ["Screen"],
    body: [],
    // the glass runs edge to edge; the real panel leaves a thin black border
    inset: [0.0146, 0.0242, 0.0146, 0.0242],
    orient: [0, -90, 0],
    turns: false,
    variants: [ORIGINAL],
  },
  {
    id: "apple-watch",
    label: "Apple Watch",
    group: "Watch",
    url: "/devices/apple-watch.glb",
    screen: ["Object_27"],
    body: [],
    orient: [30, 0, 0],
    turns: false,
    variants: [ORIGINAL],
  },
];

export const MODEL_GROUPS: ModelGroup[] = ["iPhone", "iPad", "Mac", "Display", "Watch"];
export const modelDef = (id: string): ModelDef | undefined => MODELS.find((m) => m.id === id);

/** a loaded model, centred, with its display ready to take a picture */
interface Prepared {
  root: THREE.Object3D;
  screens: THREE.Mesh[];
  glass: THREE.Mesh[];
  bodies: { mat: THREE.MeshStandardMaterial; color: THREE.Color }[];
  /** the display mesh's width over its height, bezel included */
  panel: number;
  /** the lit picture's width over its height, inside the bezel */
  aspect: number;
  /** the larger of the model's width and height seen from the front */
  extent: number;
  /** the picture on the display; each model keeps its own, since a gpu texture keeps the size it was first made at */
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  painted: string;
}

export interface Render3D {
  model: string;
  variant: string;
  /** draws the picture into a canvas of the display's shape */
  paint(c: CanvasRenderingContext2D, w: number, h: number): void;
  /** a key that changes when the picture does, so its texture is only redrawn then */
  paintKey: string;
  rx: number;
  ry: number;
  rz: number;
  landscape: boolean;
  /** pixels the model's front extent takes */
  px: number;
  glare: number;
}

export interface Rendered3D {
  canvas: HTMLCanvasElement;
  /** below 1 when the device was drawn smaller than asked, past the largest canvas the gpu takes */
  scale: number;
  /** the side of the square the device was framed in, and where on it the canvas was cut out */
  size: number;
  x: number;
  y: number;
  /** where the model sits on the square, in its pixels */
  bounds: { x0: number; y0: number; x1: number; y1: number };
}

export const FOV = 16;
export const MARGIN = 1.5;
const SCREEN_TEX = 2048;

class Studio3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);
  private readonly turn = new THREE.Group();
  private readonly tilt = new THREE.Group();
  private readonly side = new THREE.Group();
  private readonly loader: GLTFLoader;
  private readonly loading = new Map<string, Promise<Prepared>>();
  private readonly ready = new Map<string, Prepared>();
  private readonly failed = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private readonly glassMat: THREE.MeshPhysicalMaterial;
  private readonly shapes = new ShapeKit();
  /** what the canvas holds now, so a device that did not change is not drawn again */
  private last: { key: string; out: Rendered3D } | null = null;
  readonly maxSize: number;

  constructor() {
    const canvas = document.createElement("canvas");
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true });
    canvas.addEventListener("webglcontextrestored", () => (this.last = null));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // neutral keeps a phone's colour what apple calls it, where filmic curves would shift it
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.maxSize = Math.min(4096, this.renderer.capabilities.maxTextureSize);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.9;
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-3, 4, 5);
    const rim = new THREE.DirectionalLight(0xffffff, 0.8);
    rim.position.set(4, 2, -3);
    this.scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.15));
    this.turn.add(this.tilt);
    this.tilt.add(this.side);
    this.scene.add(this.turn);
    this.scene.add(this.shapes.root);
    this.tilt.rotation.order = "YXZ";
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    // a black layer that only adds the room's reflection, so the glass catches light without greying the picture
    this.glassMat = new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.06, metalness: 0, clearcoat: 1, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  }

  onReady(f: () => void) {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  }

  status(id: string): "ready" | "loading" | "failed" {
    if (this.ready.has(id)) return "ready";
    if (this.failed.has(id)) return "failed";
    void this.load(id);
    return "loading";
  }

  /** the state without starting a download */
  peek(id: string): "ready" | "loading" | "failed" | "idle" {
    if (this.ready.has(id)) return "ready";
    if (this.failed.has(id)) return "failed";
    return this.loading.has(id) ? "loading" : "idle";
  }

  aspect(id: string): number | null {
    return this.ready.get(id)?.aspect ?? null;
  }

  load(id: string): Promise<Prepared> {
    const def = modelDef(id);
    if (!def) return Promise.reject(new Error(`unknown model ${id}`));
    let p = this.loading.get(id);
    if (!p) {
      p = this.loader.loadAsync(def.url).then(
        (g) => {
          const prep = prepare(def, g, this.glassMat, this.renderer.capabilities.getMaxAnisotropy());
          this.ready.set(id, prep);
          this.listeners.forEach((f) => f());
          return prep;
        },
        (e: unknown) => {
          this.failed.add(id);
          this.listeners.forEach((f) => f());
          throw e;
        },
      );
      this.loading.set(id, p);
    }
    return p;
  }

  /** Draws one device on a transparent canvas, cropped to the part of its square the device covers. */
  render(r: Render3D): Rendered3D | null {
    const def = modelDef(r.model);
    const prep = this.ready.get(r.model);
    if (!def || !prep) return null;
    const turns = def.turns && r.landscape;

    const key = `${turns}|${r.paintKey}`;
    const drawn = [r.model, r.variant, key, r.rx, r.ry, r.rz, r.px, r.glare].join("|");
    if (this.last?.key === drawn) return this.last.out;
    if (key !== prep.painted) {
      const tw = prep.canvas.width;
      const th = prep.canvas.height;
      const c = prep.canvas.getContext("2d")!;
      const [il, it, ir, ib] = def.inset ?? [0, 0, 0, 0];
      const x = Math.round(tw * il);
      const y = Math.round(th * it);
      const w = Math.round(tw * (1 - il - ir));
      const h = Math.round(th * (1 - it - ib));
      c.fillStyle = "#000";
      c.fillRect(0, 0, tw, th);
      c.save();
      c.beginPath();
      c.rect(x, y, w, h);
      c.clip();
      if (turns) {
        // the device lies a quarter turn anticlockwise, so its picture is laid a quarter turn clockwise
        c.translate(x + w, y);
        c.rotate(Math.PI / 2);
        r.paint(c, h, w);
      } else {
        c.translate(x, y);
        r.paint(c, w, h);
      }
      c.restore();
      prep.tex.needsUpdate = true;
      prep.painted = key;
    }

    for (const [, other] of this.ready) other.root.visible = other === prep;
    this.shapes.root.visible = false;
    this.turn.visible = true;
    if (prep.root.parent !== this.side) this.side.add(prep.root);
    this.glassMat.opacity = r.glare;
    for (const g of prep.glass) g.visible = r.glare > 0.01;
    const variant = def.variants.find((x) => x.id === r.variant);
    for (const b of prep.bodies) b.mat.color.copy(variant?.color ? new THREE.Color(variant.color) : b.color);

    this.side.rotation.z = turns ? Math.PI / 2 : 0;
    this.tilt.rotation.set(THREE.MathUtils.degToRad(r.rx), THREE.MathUtils.degToRad(r.ry), 0);
    this.turn.rotation.z = THREE.MathUtils.degToRad(-r.rz);

    let size = Math.ceil(r.px * MARGIN);
    let scale = 1;
    if (size > this.maxSize) {
      scale = this.maxSize / size;
      size = this.maxSize;
    }
    const visible = prep.extent * MARGIN;
    const dist = visible / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.camera.position.set(0, 0, dist);
    this.camera.near = dist / 10;
    this.camera.far = dist * 10;
    this.camera.aspect = 1;
    this.camera.updateProjectionMatrix();
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld();
    // the model's outline on the square, for its reflection, the hit box and the crop below
    const box = new THREE.Box3().setFromObject(prep.root, true);
    const lo = new THREE.Vector2(Infinity, Infinity);
    const hi = new THREE.Vector2(-Infinity, -Infinity);
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(this.camera);
      lo.set(Math.min(lo.x, v.x), Math.min(lo.y, v.y));
      hi.set(Math.max(hi.x, v.x), Math.max(hi.y, v.y));
    }
    const half = size / 2;
    const bounds = { x0: half + lo.x * half, x1: half + hi.x * half, y0: half - hi.y * half, y1: half - lo.y * half };
    // empty pixels around the device would still be shaded, copied and blurred for its shadow
    const edge = (n: number) => Math.max(0, Math.min(size, n));
    const x = edge(Math.floor(bounds.x0) - 2);
    const y = edge(Math.floor(bounds.y0) - 2);
    const w = Math.max(1, edge(Math.ceil(bounds.x1) + 2) - x);
    const h = Math.max(1, edge(Math.ceil(bounds.y1) + 2) - y);
    this.camera.setViewOffset(size, size, x, y, w, h);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.renderer.render(this.scene, this.camera);
    this.camera.clearViewOffset();
    const out = { canvas: this.renderer.domElement, scale, size, x, y, bounds };
    this.last = { key: drawn, out };
    return out;
  }

  /** Draws one scene shape on a transparent square canvas, `px` across, centred. */
  renderShape(r: ShapeRender): { canvas: HTMLCanvasElement; size: number } {
    this.last = null;
    this.turn.visible = false;
    this.shapes.root.visible = true;
    const reach = this.shapes.pose(r);
    // a little room round the shape so its bevels and the light on its edge are never clipped
    const size = Math.max(2, Math.min(this.maxSize, Math.ceil(r.px * 1.2)));
    const dist = (reach * 1.2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.camera.position.set(0, 0, dist);
    this.camera.near = dist / 10;
    this.camera.far = dist * 10;
    this.camera.aspect = 1;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(size, size, false);
    this.renderer.render(this.scene, this.camera);
    this.shapes.root.visible = false;
    this.turn.visible = true;
    return { canvas: this.renderer.domElement, size };
  }
}

function matches(names: string[], o: THREE.Object3D, mat: THREE.Material | undefined) {
  return names.some((n) => o.name === n || mat?.name === n);
}

function prepare(def: ModelDef, g: GLTF, glassMat: THREE.Material, anisotropy: number): Prepared {
  const root = new THREE.Group();
  const model = g.scene;
  model.rotation.set(...(def.orient.map((d) => THREE.MathUtils.degToRad(d)) as [number, number, number]));
  root.add(model);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const centre = box.getCenter(new THREE.Vector3());
  model.position.sub(centre);
  root.updateMatrixWorld(true);
  const size = box.getSize(new THREE.Vector3());

  const screens: THREE.Mesh[] = [];
  const glass: THREE.Mesh[] = [];
  const bodies: Prepared["bodies"] = [];
  const seen = new Set<THREE.Material>();
  const lo = new THREE.Vector2(Infinity, Infinity);
  const hi = new THREE.Vector2(-Infinity, -Infinity);
  // some models wind the display away from the viewer, so it is drawn from both sides
  const canvas = document.createElement("canvas");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  const screenMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide });
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = Array.isArray(o.material) ? o.material[0] : (o.material as THREE.Material);
    if (def.hide && matches(def.hide, o, mat)) {
      o.visible = false;
      return;
    }
    if (matches(def.screen, o, mat)) {
      screens.push(o);
      return;
    }
    if (mat instanceof THREE.MeshStandardMaterial && !seen.has(mat)) {
      seen.add(mat);
      if (def.matte && matches(def.matte, o, mat)) {
        mat.roughness = 1;
        mat.envMapIntensity = 0.15;
      }
      if (mat.map) mat.map.anisotropy = 8;
      if (matches(def.body, o, mat)) bodies.push({ mat, color: mat.color.clone() });
    }
  });

  // the display gets uvs of its own, laid flat along its face, so the picture fills it edge to edge whatever the model shipped with
  const n = new THREE.Vector3(0, 0, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3(1, 0, 0);
  const p = new THREE.Vector3();
  if (screens.length) {
    const acc = new THREE.Vector3();
    const tri = new THREE.Triangle();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    for (const s of screens) {
      const pos = s.geometry.getAttribute("position");
      const idx = s.geometry.getIndex();
      const count = idx ? idx.count : pos.count;
      for (let i = 0; i + 2 < count; i += 3) {
        const ia = idx ? idx.getX(i) : i;
        const ib = idx ? idx.getX(i + 1) : i + 1;
        const ic = idx ? idx.getX(i + 2) : i + 2;
        a.fromBufferAttribute(pos, ia).applyMatrix4(s.matrixWorld);
        b.fromBufferAttribute(pos, ib).applyMatrix4(s.matrixWorld);
        c.fromBufferAttribute(pos, ic).applyMatrix4(s.matrixWorld);
        tri.set(a, b, c);
        tri.getNormal(tmp);
        acc.addScaledVector(tmp, tri.getArea());
      }
    }
    if (acc.lengthSq() > 0) n.copy(acc.normalize());
    // every model is oriented to face the camera, so a display wound the other way must not mirror the picture
    if (n.z < 0) n.negate();
    // a laptop lid leans back, so "up" is the world's up laid onto the lid
    up.set(0, 1, 0).addScaledVector(n, -n.y);
    if (up.lengthSq() < 1e-6) up.set(0, 0, -1).addScaledVector(n, n.z);
    up.normalize();
    right.crossVectors(up, n).normalize();
    for (const s of screens) {
      const pos = s.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(s.matrixWorld);
        const u = p.dot(right);
        const v = p.dot(up);
        lo.set(Math.min(lo.x, u), Math.min(lo.y, v));
        hi.set(Math.max(hi.x, u), Math.max(hi.y, v));
      }
    }
    for (const s of screens) {
      const geo = s.geometry.clone();
      const pos = geo.getAttribute("position");
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(s.matrixWorld);
        uv[i * 2] = (p.dot(right) - lo.x) / (hi.x - lo.x);
        uv[i * 2 + 1] = (p.dot(up) - lo.y) / (hi.y - lo.y);
      }
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      s.geometry = geo;
      s.material = screenMat;
      const g2 = new THREE.Mesh(geo, glassMat);
      g2.name = "__glass";
      s.add(g2);
      glass.push(g2);
    }
  }
  const panel = screens.length ? (hi.x - lo.x) / (hi.y - lo.y) : size.x / size.y;
  const [l, t, r, b] = def.inset ?? [0, 0, 0, 0];
  const aspect = (panel * (1 - l - r)) / (1 - t - b);
  // the texture covers the whole display mesh, which stays upright whichever way the device lies
  canvas.width = panel >= 1 ? SCREEN_TEX : Math.round(SCREEN_TEX * panel);
  canvas.height = panel >= 1 ? Math.round(SCREEN_TEX / panel) : SCREEN_TEX;
  return { root, screens, glass, bodies, panel, aspect, extent: Math.max(size.x, size.y), canvas, tex, painted: "" };
}

let studio: Studio3D | null = null;

export function getStudio3D(): Studio3D {
  studio ??= new Studio3D();
  return studio;
}

/** Everything a model needs listed here, for the inspector that fills in a new model's names. */
export async function inspectModel(url: string) {
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const out: { mesh: string; material: string; tris: number; size: number[] }[] = [];
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    const b = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
    const idx = o.geometry.getIndex();
    out.push({ mesh: o.name, material: (mat as THREE.Material)?.name ?? "", tris: (idx ? idx.count : o.geometry.getAttribute("position").count) / 3, size: [b.x, b.y, b.z].map((x) => +x.toFixed(4)) });
  });
  return out;
}
