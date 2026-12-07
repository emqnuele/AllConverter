// the scene's shapes as real 3d objects, lit by the same studio as the devices, so they belong in the same shot
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { ShapeFinish, ShapeKind } from "./types";

export interface ShapeRender {
  kind: ShapeKind;
  finish: ShapeFinish;
  colors: [string, string];
  /** seeds the blob's outline */
  seed: number;
  /** degrees on top of the shape's own resting angle */
  rx: number;
  ry: number;
  rz: number;
  /** pixels across */
  px: number;
}

/** each kind at an angle that shows it is solid: a cube on its corner, a torus leaning back */
const REST: Record<ShapeKind, [number, number, number]> = {
  sphere: [0, 0, 0],
  torus: [62, 0, 0],
  cube: [-28, 45, 0],
  pill: [18, -20, 0],
  blob: [0, 0, 0],
  cone: [16, 0, 0],
  star: [10, -18, 0],
  ring: [24, 0, 0],
  capsule: [14, 0, 0],
  wave: [22, 0, 0],
};

function star(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.21 : 0.5;
    if (i) s.lineTo(Math.cos(t) * r, Math.sin(t) * r);
    else s.moveTo(Math.cos(t) * r, Math.sin(t) * r);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: 8, curveSegments: 4 });
}

function wave(): THREE.BufferGeometry {
  const pts = Array.from({ length: 48 }, (_, i) => {
    const t = i / 47;
    return new THREE.Vector3(t - 0.5, Math.sin(t * Math.PI * 3) * 0.13, 0);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, 0.065, 32, false);
}

/** a sphere pushed in and out by a few smooth waves; the seed picks which */
function blob(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.5, 40);
  const p = g.getAttribute("position") as THREE.BufferAttribute;
  const r = mulberry(Math.floor(seed * 1e6));
  // few, slow waves give a soft pebble; more read as crumpled paper
  const waves = Array.from({ length: 3 }, () => ({ d: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), f: 0.7 + r() * 0.7, ph: r() * 6.28, a: 0.07 + r() * 0.06 }));
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let k = 1;
    for (const w of waves) k += Math.sin(v.dot(w.d) * w.f * Math.PI + w.ph) * w.a;
    v.multiplyScalar(0.5 * k);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function build(kind: ShapeKind, seed: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry;
  switch (kind) {
    case "sphere":
      g = new THREE.SphereGeometry(0.5, 96, 64);
      break;
    case "torus":
      g = new THREE.TorusGeometry(0.33, 0.15, 64, 160);
      break;
    case "cube":
      g = new RoundedBoxGeometry(0.62, 0.62, 0.62, 8, 0.09);
      break;
    case "pill":
      g = new THREE.CapsuleGeometry(0.17, 0.52, 16, 48).rotateZ(Math.PI / 2);
      break;
    case "capsule":
      g = new THREE.CapsuleGeometry(0.16, 0.5, 16, 48);
      break;
    case "blob":
      g = blob(seed);
      break;
    case "cone":
      g = new THREE.ConeGeometry(0.38, 0.8, 128, 1);
      break;
    case "star":
      g = star();
      break;
    case "ring":
      g = new THREE.TorusGeometry(0.45, 0.04, 32, 200);
      break;
    case "wave":
      g = wave();
      break;
  }
  // every kind fills the same ball, so a size means the same thing whatever the shape
  g.center();
  g.computeBoundingSphere();
  const k = 0.5 / (g.boundingSphere?.radius || 0.5);
  g.scale(k, k, k);
  g.computeBoundingBox();
  return g;
}

function material(finish: ShapeFinish): THREE.MeshPhysicalMaterial {
  const base = { vertexColors: true, color: 0xffffff };
  switch (finish) {
    case "matte":
      // like painted clay: no shine, a soft sheen at the edges
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.82, metalness: 0, sheen: 0.7, sheenRoughness: 0.7, sheenColor: new THREE.Color(0xffffff) });
    case "glass":
      // see-through body, bright rim: the reflections stay strong while the colour thins out
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.42, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.8, iridescenceIOR: 1.3, specularIntensity: 1, ior: 1.6, envMapIntensity: 2.2, depthWrite: false });
    case "chrome":
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.14, metalness: 1, clearcoat: 0.4 });
    case "pearl":
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.28, metalness: 0.15, clearcoat: 0.7, clearcoatRoughness: 0.12, iridescence: 1, iridescenceIOR: 1.4, iridescenceThicknessRange: [180, 620] });
    case "gloss":
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06 });
  }
}

/** a light tone at the top fading into the shade colour below, in the shape's own space so it turns with it */
function paint(g: THREE.BufferGeometry, [a, b]: [string, string], finish: ShapeFinish) {
  const top = new THREE.Color(a);
  const bottom = new THREE.Color(b);
  // a chrome surface shows the room in it, so its tint stays light or it turns to lead
  if (finish === "chrome") {
    top.lerp(new THREE.Color(0xffffff), 0.45);
    bottom.lerp(new THREE.Color(0xffffff), 0.3);
  }
  const p = g.getAttribute("position") as THREE.BufferAttribute;
  const box = g.boundingBox!;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  const span = Math.max(1e-6, box.max.y - box.min.y);
  for (let i = 0; i < p.count; i++) {
    // a slight diagonal reads more natural than a flat top to bottom split
    const t = Math.min(1, Math.max(0, (box.max.y - p.getY(i)) / span * 0.85 + (p.getX(i) - box.min.x) / span * 0.15));
    c.copy(top).lerp(bottom, t * t * (3 - 2 * t));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
}

export class ShapeKit {
  readonly root = new THREE.Group();
  private readonly mesh: THREE.Mesh;
  // one painted geometry per kind and colouring, oldest dropped first, so two shapes of a kind never repaint each other every frame
  private readonly geos = new Map<string, THREE.BufferGeometry>();
  private readonly mats = new Map<ShapeFinish, THREE.MeshPhysicalMaterial>();

  constructor() {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material("gloss"));
    this.mesh.rotation.order = "YXZ";
    this.root.add(this.mesh);
    this.root.visible = false;
  }

  /** puts the shape in the scene, ready for the camera; returns how far it reaches */
  pose(r: ShapeRender): number {
    const key = `${r.kind}|${r.kind === "blob" ? r.seed.toFixed(6) : ""}|${r.colors.join()}|${r.finish === "chrome"}`;
    let g = this.geos.get(key);
    if (g) this.geos.delete(key);
    else {
      g = build(r.kind, r.seed);
      paint(g, r.colors, r.finish);
      if (this.geos.size >= 40) {
        const [old, og] = this.geos.entries().next().value!;
        og.dispose();
        this.geos.delete(old);
      }
    }
    this.geos.set(key, g);
    let mat = this.mats.get(r.finish);
    if (!mat) this.mats.set(r.finish, (mat = material(r.finish)));
    this.mesh.geometry = g;
    this.mesh.material = mat;
    const [bx, by, bz] = REST[r.kind];
    const d = THREE.MathUtils.degToRad;
    this.mesh.rotation.set(d(bx + r.rx), d(by + r.ry), d(bz));
    // the turn is a roll in the picture plane, so it sits outside the shape's own tilt
    this.root.rotation.z = d(-r.rz);
    return 0.5;
  }
}

function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
