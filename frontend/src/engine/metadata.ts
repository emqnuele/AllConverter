// reads what a photo gives away and cuts it out without touching the picture: jpg, png and webp

export interface MetaField {
  label: string;
  value: string;
  /** location and identity are the ones worth a warning */
  sensitive?: boolean;
}

export interface MetaReport {
  fields: MetaField[];
  gps: { lat: number; lon: number } | null;
  /** exif orientation, 1 when upright or unknown */
  orientation: number;
  /** blocks found, such as EXIF, XMP, IPTC, comments, text chunks */
  blocks: string[];
  /** the format can be cleaned without re-encoding */
  lossless: boolean;
}

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

interface Tiff {
  view: DataView;
  /** offset of the tiff header inside the view */
  base: number;
  le: boolean;
}

type Tag = { type: number; count: number; at: number };

function readIfd(t: Tiff, offset: number): Map<number, Tag> {
  const out = new Map<number, Tag>();
  const { view, base, le } = t;
  if (base + offset + 2 > view.byteLength) return out;
  const n = view.getUint16(base + offset, le);
  for (let i = 0; i < n; i++) {
    const e = base + offset + 2 + i * 12;
    if (e + 12 > view.byteLength) break;
    const tag = view.getUint16(e, le);
    const type = view.getUint16(e + 2, le);
    const count = view.getUint32(e + 4, le);
    const size = (TYPE_SIZE[type] ?? 1) * count;
    const at = size <= 4 ? e + 8 : base + view.getUint32(e + 8, le);
    if (at + size <= view.byteLength) out.set(tag, { type, count, at });
  }
  return out;
}

function str(t: Tiff, tag?: Tag): string {
  if (!tag) return "";
  let s = "";
  for (let i = 0; i < tag.count; i++) {
    const c = t.view.getUint8(tag.at + i);
    if (!c) break;
    s += String.fromCharCode(c);
  }
  return s.trim();
}

function num(t: Tiff, tag: Tag | undefined, i = 0): number {
  if (!tag) return NaN;
  const { view, le } = t;
  switch (tag.type) {
    case 1:
    case 7:
      return view.getUint8(tag.at + i);
    case 3:
      return view.getUint16(tag.at + i * 2, le);
    case 4:
      return view.getUint32(tag.at + i * 4, le);
    case 9:
      return view.getInt32(tag.at + i * 4, le);
    case 5: {
      const d = view.getUint32(tag.at + i * 8 + 4, le);
      return d ? view.getUint32(tag.at + i * 8, le) / d : NaN;
    }
    case 10: {
      const d = view.getInt32(tag.at + i * 8 + 4, le);
      return d ? view.getInt32(tag.at + i * 8, le) / d : NaN;
    }
    default:
      return NaN;
  }
}

function dms(t: Tiff, tag?: Tag): number {
  if (!tag || tag.count < 3) return NaN;
  return num(t, tag, 0) + num(t, tag, 1) / 60 + num(t, tag, 2) / 3600;
}

/** Parses a tiff block, as found in jpeg APP1, png eXIf and webp EXIF chunks. */
function parseTiff(view: DataView, base: number, into: MetaReport) {
  if (base + 8 > view.byteLength) return;
  const order = view.getUint16(base);
  const le = order === 0x4949;
  if (!le && order !== 0x4d4d) return;
  const t: Tiff = { view, base, le };
  const ifd0 = readIfd(t, view.getUint32(base + 4, le));
  const add = (label: string, value: string, sensitive = false) => value && into.fields.push({ label, value, sensitive });
  const make = str(t, ifd0.get(0x010f));
  const model = str(t, ifd0.get(0x0110));
  add("Camera", model.startsWith(make) ? model : [make, model].filter(Boolean).join(" "), true);
  add("Software", str(t, ifd0.get(0x0131)));
  add("Artist", str(t, ifd0.get(0x013b)), true);
  add("Copyright", str(t, ifd0.get(0x8298)));
  const o = num(t, ifd0.get(0x0112));
  if (o >= 1 && o <= 8) into.orientation = o;
  const exifPtr = ifd0.get(0x8769);
  if (exifPtr) {
    const ex = readIfd(t, num(t, exifPtr));
    add("Taken", str(t, ex.get(0x9003)) || str(t, ifd0.get(0x0132)));
    add("Lens", str(t, ex.get(0xa434)), true);
    add("Owner", str(t, ex.get(0xa430)), true);
    add("Serial number", str(t, ex.get(0xa431)), true);
    const exp = num(t, ex.get(0x829a));
    const f = num(t, ex.get(0x829d));
    const iso = num(t, ex.get(0x8827));
    const focal = num(t, ex.get(0x920a));
    const settings = [
      Number.isFinite(exp) ? (exp < 1 ? `1/${Math.round(1 / exp)} s` : `${exp} s`) : "",
      Number.isFinite(f) ? `f/${f.toFixed(1)}` : "",
      Number.isFinite(iso) ? `ISO ${iso}` : "",
      Number.isFinite(focal) ? `${Math.round(focal)} mm` : "",
    ].filter(Boolean);
    add("Settings", settings.join(" · "));
  } else add("Date", str(t, ifd0.get(0x0132)));
  const gpsPtr = ifd0.get(0x8825);
  if (gpsPtr) {
    const g = readIfd(t, num(t, gpsPtr));
    let lat = dms(t, g.get(2));
    let lon = dms(t, g.get(4));
    if (str(t, g.get(1)) === "S") lat = -lat;
    if (str(t, g.get(3)) === "W") lon = -lon;
    if (Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon)) {
      into.gps = { lat, lon };
      into.fields.unshift({ label: "Location", value: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, sensitive: true });
      const alt = num(t, g.get(6));
      if (Number.isFinite(alt)) add("Altitude", `${Math.round(alt)} m`, true);
    }
  }
}

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

function emptyReport(lossless: boolean): MetaReport {
  return { fields: [], gps: null, orientation: 1, blocks: [], lossless };
}

/** Walks jpeg segments up to the image data. */
function* jpegSegments(b: Uint8Array): Generator<{ marker: number; start: number; end: number; data: number }> {
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return;
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i++;
      continue;
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    yield { marker, start: i, end: i + 2 + len, data: i + 4 };
    if (marker === 0xda || marker === 0xd9) return;
    i += 2 + len;
  }
}

function addBlock(r: MetaReport, name: string) {
  if (!r.blocks.includes(name)) r.blocks.push(name);
}

export function readMetadata(buf: ArrayBuffer, ext: string): MetaReport {
  const b = new Uint8Array(buf);
  const view = new DataView(buf);
  if (ext === "jpg" && b[0] === 0xff && b[1] === 0xd8) {
    const r = emptyReport(true);
    for (const s of jpegSegments(b)) {
      if (s.marker === 0xe1 && ascii(b, s.data, 4) === "Exif") {
        addBlock(r, "EXIF");
        parseTiff(view, s.data + 6, r);
      } else if (s.marker === 0xe1 && ascii(b, s.data, 4) === "http") {
        addBlock(r, "XMP");
      } else if (s.marker === 0xed) addBlock(r, "IPTC");
      else if (s.marker === 0xfe) addBlock(r, "Comment");
      else if (s.marker === 0xe2 && ascii(b, s.data, 3) === "MPF") addBlock(r, "Extra pictures");
    }
    return r;
  }
  if (ext === "png" && ascii(b, 1, 3) === "PNG") {
    const r = emptyReport(true);
    for (let i = 8; i + 12 <= b.length; ) {
      const len = view.getUint32(i);
      const type = ascii(b, i + 4, 4);
      if (type === "eXIf") {
        addBlock(r, "EXIF");
        parseTiff(view, i + 8, r);
      } else if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
        addBlock(r, "Text");
        const key = ascii(b, i + 8, Math.min(len, 40)).split("\0")[0]!;
        if (type === "tEXt" && key && key !== "XML:com.adobe.xmp") {
          const value = new TextDecoder("latin1").decode(b.subarray(i + 8 + key.length + 1, i + 8 + len)).slice(0, 80);
          if (value) r.fields.push({ label: key, value });
        }
        if (key === "XML:com.adobe.xmp") addBlock(r, "XMP");
      } else if (type === "tIME") addBlock(r, "Date");
      i += 12 + len;
    }
    return r;
  }
  if (ext === "webp" && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") {
    const r = emptyReport(true);
    for (let i = 12; i + 8 <= b.length; ) {
      const type = ascii(b, i, 4);
      const len = view.getUint32(i + 4, true);
      if (type === "EXIF") {
        addBlock(r, "EXIF");
        parseTiff(view, ascii(b, i + 8, 4) === "Exif" ? i + 14 : i + 8, r);
      } else if (type === "XMP ") addBlock(r, "XMP");
      i += 8 + len + (len & 1);
    }
    return r;
  }
  return emptyReport(false);
}

/** A minimal EXIF block holding only the orientation, so a photo still opens the right way up. */
function orientationApp1(o: number): Uint8Array {
  const tiff = [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0, 0, 0];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = body.length + 2;
  return new Uint8Array([0xff, 0xe1, len >> 8, len & 0xff, ...body]);
}

const EOI = new Uint8Array([0xff, 0xd9]);

function stripJpeg(b: Uint8Array, orientation: number): Uint8Array {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let needOrientation = orientation !== 1;
  let i = 2;
  while (i + 2 <= b.length && b[i] === 0xff) {
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i++;
      continue;
    }
    // anything after the end of the image, such as depth maps and hidden copies, is dropped
    if (marker === 0xd9) break;
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 4 > b.length) break;
    const end = i + 2 + ((b[i + 2]! << 8) | b[i + 3]!);
    const keep =
      marker === 0xe0 || // JFIF
      (marker === 0xe2 && ascii(b, i + 4, 11) === "ICC_PROFILE") || // colour profile
      marker === 0xee || // Adobe colour transform
      (marker < 0xe0 && marker !== 0xfe) ||
      marker > 0xef;
    if (needOrientation && marker !== 0xe0) {
      parts.push(orientationApp1(orientation));
      needOrientation = false;
    }
    if (keep) parts.push(b.subarray(i, end));
    i = end;
    if (marker === 0xda) {
      // entropy coded data runs until the next marker that isn't a stuffed byte or a restart
      let j = end;
      while (j + 1 < b.length && !(b[j] === 0xff && b[j + 1] !== 0 && b[j + 1] !== 0xff && !(b[j + 1]! >= 0xd0 && b[j + 1]! <= 0xd7))) j++;
      parts.push(b.subarray(end, j));
      i = j;
    }
  }
  parts.push(EOI);
  return concat(parts);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const PNG_DROP = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);

function stripPng(b: Uint8Array): Uint8Array {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  for (let i = 8; i + 12 <= b.length; ) {
    const len = view.getUint32(i);
    const type = ascii(b, i + 4, 4);
    if (!PNG_DROP.has(type)) parts.push(b.subarray(i, i + 12 + len));
    i += 12 + len;
    if (type === "IEND") break;
  }
  return concat(parts);
}

function stripWebp(b: Uint8Array): Uint8Array {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts: Uint8Array[] = [];
  for (let i = 12; i + 8 <= b.length; ) {
    const type = ascii(b, i, 4);
    const len = view.getUint32(i + 4, true);
    const total = 8 + len + (len & 1);
    if (type !== "EXIF" && type !== "XMP ") {
      const chunk = b.slice(i, i + total);
      // the extended header announces exif and xmp; those flags must go with the chunks
      if (type === "VP8X") chunk[8] = chunk[8]! & ~0x0c;
      parts.push(chunk);
    }
    i += total;
  }
  const body = concat(parts);
  const head = new Uint8Array(12);
  head.set(b.subarray(0, 12));
  new DataView(head.buffer).setUint32(4, body.length + 4, true);
  return concat([head, body]);
}

/** The same picture without its metadata, or null when the format can only be cleaned by re-encoding. */
export function stripMetadata(buf: ArrayBuffer, ext: string): Uint8Array | null {
  const b = new Uint8Array(buf);
  try {
    if (ext === "jpg" && b[0] === 0xff && b[1] === 0xd8) return stripJpeg(b, readMetadata(buf, ext).orientation);
    if (ext === "png" && ascii(b, 1, 3) === "PNG") return stripPng(b);
    if (ext === "webp" && ascii(b, 0, 4) === "RIFF") return stripWebp(b);
  } catch {
    return null;
  }
  return null;
}
