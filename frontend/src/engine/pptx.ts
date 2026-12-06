// a powerpoint file written by hand: one picture per slide, the page's text in the speaker notes
import { strToU8, zipSync, type Zippable } from "fflate";
import { canvasBlob, closePdf, openPdf, pdfParagraphs, renderPage } from "./pdf";

const EMU = 12700; // per point
const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

function rels(list: { id: string; type: string; target: string }[]) {
  return `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map((r) => `<Relationship Id="${r.id}" Type="${REL}/${r.type}" Target="${r.target}"/>`)
    .join("")}</Relationships>`;
}

const THEME = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="AllConverter"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2937"/></a:dk2><a:lt2><a:srgbClr val="F3F4F6"/></a:lt2><a:accent1><a:srgbClr val="0E7C8F"/></a:accent1><a:accent2><a:srgbClr val="E5484D"/></a:accent2><a:accent3><a:srgbClr val="16A34A"/></a:accent3><a:accent4><a:srgbClr val="8B5CF6"/></a:accent4><a:accent5><a:srgbClr val="3B82F6"/></a:accent5><a:accent6><a:srgbClr val="F59E0B"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;

const CLR_MAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
const EMPTY_TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

const MASTER = `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld>${CLR_MAP}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;
const LAYOUT = `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

function notesMaster(w: number, h: number) {
  return `${XML}<p:notesMaster ${NS}><p:cSld><p:spTree>${EMPTY_TREE}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(w * 0.1)}" y="${Math.round(h * 0.45)}"/><a:ext cx="${Math.round(w * 0.8)}" cy="${Math.round(h * 0.45)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp></p:spTree></p:cSld>${CLR_MAP}</p:notesMaster>`;
}

function slide(n: number, x: number, y: number, cx: number, cy: number) {
  return `${XML}<p:sld ${NS}><p:cSld><p:spTree>${EMPTY_TREE}<p:pic><p:nvPicPr><p:cNvPr id="2" name="Page ${n}" descr="Page ${n}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

function notesSlide(paras: string[]) {
  const body = paras.length ? paras.map((t) => `<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${esc(t)}</a:t></a:r></a:p>`).join("") : '<a:p><a:endParaRPr lang="en-US"/></a:p>';
  return `${XML}<p:notes ${NS}><p:cSld><p:spTree>${EMPTY_TREE}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${body}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
}

export async function pdfToPptx(file: Blob, opts: { dpi: number; notes: boolean; title: string }, progress: (p: number) => void): Promise<Blob> {
  const doc = await openPdf(file);
  const files: Zippable = {};
  try {
    const first = await doc.getPage(1);
    const vp = first.getViewport({ scale: 1 });
    // the slide takes the first page's shape, at the width of a standard widescreen deck
    const W = 12192000;
    const H = Math.round((W * vp.height) / vp.width);
    const n = doc.numPages;
    const paras = opts.notes ? await pdfParagraphs(file) : [];
    for (let p = 1; p <= n; p++) {
      const page = await doc.getPage(p);
      const v = page.getViewport({ scale: 1 });
      const k = Math.min(W / (v.width * EMU), H / (v.height * EMU));
      const cx = Math.round(v.width * EMU * k);
      const cy = Math.round(v.height * EMU * k);
      const canvas = await renderPage(doc, p, opts.dpi);
      const jpg = new Uint8Array(await (await canvasBlob(canvas, "image/jpeg", 0.9)).arrayBuffer());
      files[`ppt/media/image${p}.jpeg`] = [jpg, { level: 0 }];
      files[`ppt/slides/slide${p}.xml`] = strToU8(slide(p, Math.round((W - cx) / 2), Math.round((H - cy) / 2), cx, cy));
      const slideRels = [
        { id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" },
        { id: "rId2", type: "image", target: `../media/image${p}.jpeg` },
      ];
      if (opts.notes) {
        slideRels.push({ id: "rId3", type: "notesSlide", target: `../notesSlides/notesSlide${p}.xml` });
        files[`ppt/notesSlides/notesSlide${p}.xml`] = strToU8(notesSlide(paras[p - 1] ?? []));
        files[`ppt/notesSlides/_rels/notesSlide${p}.xml.rels`] = strToU8(
          rels([
            { id: "rId1", type: "notesMaster", target: "../notesMasters/notesMaster1.xml" },
            { id: "rId2", type: "slide", target: `../slides/slide${p}.xml` },
          ]),
        );
      }
      files[`ppt/slides/_rels/slide${p}.xml.rels`] = strToU8(rels(slideRels));
      progress(p / n);
    }

    const slides = Array.from({ length: n }, (_, i) => i + 1);
    files["[Content_Types].xml"] = strToU8(
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${
        opts.notes
          ? '<Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>' +
            slides.map((i) => `<Override PartName="/ppt/notesSlides/notesSlide${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`).join("")
          : ""
      }${slides.map((i) => `<Override PartName="/ppt/slides/slide${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`,
    );
    files["_rels/.rels"] = strToU8(
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`,
    );
    const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    files["docProps/core.xml"] = strToU8(
      `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(opts.title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
    );
    files["docProps/app.xml"] = strToU8(
      `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>AllConverter</Application><Slides>${n}</Slides></Properties>`,
    );
    const presRels = [
      { id: "rId1", type: "slideMaster", target: "slideMasters/slideMaster1.xml" },
      { id: "rId2", type: "theme", target: "theme/theme1.xml" },
      ...slides.map((i) => ({ id: `rId${i + 10}`, type: "slide", target: `slides/slide${i}.xml` })),
    ];
    if (opts.notes) presRels.push({ id: "rId3", type: "notesMaster", target: "notesMasters/notesMaster1.xml" });
    files["ppt/_rels/presentation.xml.rels"] = strToU8(rels(presRels));
    files["ppt/presentation.xml"] = strToU8(
      `${XML}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${opts.notes ? '<p:notesMasterIdLst><p:notesMasterId r:id="rId3"/></p:notesMasterIdLst>' : ""}<p:sldIdLst>${slides
        .map((i) => `<p:sldId id="${255 + i}" r:id="rId${i + 10}"/>`)
        .join("")}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    );
    files["ppt/slideMasters/slideMaster1.xml"] = strToU8(MASTER);
    files["ppt/slideMasters/_rels/slideMaster1.xml.rels"] = strToU8(
      rels([
        { id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" },
        { id: "rId2", type: "theme", target: "../theme/theme1.xml" },
      ]),
    );
    files["ppt/slideLayouts/slideLayout1.xml"] = strToU8(LAYOUT);
    files["ppt/slideLayouts/_rels/slideLayout1.xml.rels"] = strToU8(rels([{ id: "rId1", type: "slideMaster", target: "../slideMasters/slideMaster1.xml" }]));
    files["ppt/theme/theme1.xml"] = strToU8(THEME);
    if (opts.notes) {
      files["ppt/theme/theme2.xml"] = strToU8(THEME);
      files["ppt/notesMasters/notesMaster1.xml"] = strToU8(notesMaster(6858000, 9144000));
      files["ppt/notesMasters/_rels/notesMaster1.xml.rels"] = strToU8(rels([{ id: "rId1", type: "theme", target: "../theme/theme2.xml" }]));
    }
  } finally {
    await closePdf(doc);
  }
  // the content types part first, as office expects to find it
  const ordered: Zippable = { "[Content_Types].xml": files["[Content_Types].xml"]!, "_rels/.rels": files["_rels/.rels"]!, ...files };
  const zip = zipSync(ordered, { level: 6 });
  return new Blob([zip as Uint8Array<ArrayBuffer>], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}
