// the pro display model ships its panel fused with the frame, plus a floor cable and invisible helper planes
// usage: node scripts/prep-pro-display.mjs models-src/apple_pro_display_xdr.glb out.glb
// the result is then optimized for the web (meshopt, webp textures) before it goes in public/devices
import { NodeIO, getBounds } from "@gltf-transform/core";
import { prune } from "@gltf-transform/functions";

const [src, dst] = process.argv.slice(2);
const io = new NodeIO();
const doc = await io.read(src);
const root = doc.getRoot();
const byName = (n) => root.listNodes().find((x) => x.getName() === n);

// the trailing power cable and the invisible text planes would widen the framing far past the display
for (const n of ["Object_11", "Object_44", "Object_50", "Object_52", "Object_13", "Object_15", "Object_17", "Object_46", "Object_48"]) byName(n)?.dispose();

const front = byName("Object_20");
const prim = front.getMesh().listPrimitives()[0];
const pos = prim.getAttribute("POSITION");
const idx = prim.getIndices();
const world = front.getWorldMatrix();
const tf = (v) => [
  world[0] * v[0] + world[4] * v[1] + world[8] * v[2] + world[12],
  world[1] * v[0] + world[5] * v[1] + world[9] * v[2] + world[13],
  world[2] * v[0] + world[6] * v[1] + world[10] * v[2] + world[14],
];
const panel = [], rest = [];
const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
for (let i = 0; i < idx.getCount(); i += 3) {
  const t = [idx.getScalar(i), idx.getScalar(i + 1), idx.getScalar(i + 2)];
  const [p, q, r] = t.map((k) => tf(pos.getElement(k, [])));
  const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
  const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
  const len = Math.hypot(nx, ny, nz) || 1;
  // the glass is the flat face pointing forward, at the very front of the case
  const glass = nx / len > 0.98 && Math.min(p[0], q[0], r[0]) > -0.1045;
  (glass ? panel : rest).push(...t);
  if (glass) for (const w of [p, q, r]) (lo[0] = Math.min(lo[0], w[2])), (lo[1] = Math.min(lo[1], w[1])), (hi[0] = Math.max(hi[0], w[2])), (hi[1] = Math.max(hi[1], w[1]));
}
const Arr = idx.getArray().constructor;
idx.setArray(new Arr(rest));
const screenMat = doc.createMaterial("Screen").setBaseColorFactor([0, 0, 0, 1]);
const sp = doc.createPrimitive().setMaterial(screenMat).setIndices(doc.createAccessor().setType("SCALAR").setArray(new Arr(panel)).setBuffer(idx.getBuffer()));
for (const s of prim.listSemantics()) sp.setAttribute(s, prim.getAttribute(s));
const node = doc.createNode("Screen").setMesh(doc.createMesh("Screen").addPrimitive(sp));
front.addChild(node);
await doc.transform(prune());
const asset = root.getAsset();
asset.extras = { ...(asset.extras ?? {}), modified: "panel split from the frame, floor cable and helper planes removed" };
await io.write(dst, doc);
console.log("panel tris", panel.length / 3, "panel w/h", (hi[0] - lo[0]).toFixed(4), (hi[1] - lo[1]).toFixed(4), "rest", rest.length / 3, "bounds", JSON.stringify(getBounds(root.listScenes()[0])));
