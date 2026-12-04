import { Eye, EyeOff, LockOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { pools } from "@/engine";
import { LocalUnsupported } from "@/engine/types";
import type { FieldValue, FormField, MetadataFields } from "@/engine/workers/pdfedit";
import { convertOnServer } from "@/engine/server";
import { zipBlobs } from "@/lib/zip";
import Select from "../../ui/Select";
import Toggle from "../../ui/Toggle";
import { useStudio } from "../studio";
import { Apply, Choice, Note, Row, Scope, Stack, Switch, inputClass, useScopePages, type ScopeValue } from "./ui";

function ServerOff() {
  return <Note tone="bad">This tool needs the server, which is turned off in settings.</Note>;
}

export function ProtectPanel() {
  const s = useStudio();
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [perm, setPerm] = useState({ print: true, copy: true, modify: true });
  const mismatch = again.length > 0 && pw !== again;
  return (
    <>
      <Stack label="Password" hint="Anyone opening the PDF will need it. It can't be recovered if you forget it.">
        <div className="relative">
          <input type={show ? "text" : "password"} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className={`${inputClass} pr-9`} aria-label="New password" />
          <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="press absolute top-1/2 right-1.5 -translate-y-1/2 rounded-md p-1 text-faint hover:text-ink">
            {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
        </div>
      </Stack>
      <Stack label="Repeat password">
        <input type={show ? "text" : "password"} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={inputClass} aria-label="Repeat password" />
      </Stack>
      {mismatch && <Note tone="bad">The passwords don't match.</Note>}
      <p className="pt-3 text-[0.82rem] font-medium text-ink-2">People with the password can</p>
      <Switch label="Print it" checked={perm.print} onChange={(print) => setPerm({ ...perm, print })} />
      <Switch label="Copy text and images" checked={perm.copy} onChange={(copy) => setPerm({ ...perm, copy })} />
      <Switch label="Change it" checked={perm.modify} onChange={(modify) => setPerm({ ...perm, modify })} />
      {!s.allowServer && <ServerOff />}
      <Apply
        disabled={!pw || pw !== again || !s.allowServer}
        onClick={() =>
          s.run("Encrypting", async ({ progress }) => {
            const doc = await s.assemble();
            const r = await convertOnServer(doc, `${s.baseName}.pdf`, "pdf", "protect", { new_password: pw, allow_print: perm.print, allow_copy: perm.copy, allow_modify: perm.modify }, progress);
            return { kind: "file", blob: r.blob, name: `${s.baseName}-protected.pdf`, note: "Encrypted with AES-256" };
          })
        }
      >
        Protect PDF
      </Apply>
      <Note>Encryption runs on the server, because browsers can't encrypt PDFs. The file is deleted right after.</Note>
    </>
  );
}

export function UnlockPanel() {
  const s = useStudio();
  const files = s.ws.sources.filter((x) => !x.hidden);
  const locked = files.filter((x) => x.locked);
  const restricted = files.filter((x) => x.encrypted && !x.locked);
  if (!s.allowServer) return <ServerOff />;
  if (!locked.length && !restricted.length) return <Note>None of these files has a password or restrictions, so there is nothing to unlock.</Note>;
  return (
    <>
      {locked.length > 0 && <Note>Type the password in the bar above the pages for each locked file. You need to know it: passwords can't be removed without it.</Note>}
      {restricted.map((f) => (
        <div key={f.id} className="flex items-center gap-2 py-2">
          <span className="min-w-0 flex-1 truncate text-[0.82rem] text-ink-2">{f.name}</span>
          <button type="button" disabled={s.busy} onClick={() => void s.unlock(f.id, "")} className="press flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 text-[0.78rem] font-medium text-canvas disabled:opacity-40">
            <LockOpen className="h-3.5 w-3.5" /> Remove restrictions
          </button>
        </div>
      ))}
      {restricted.length > 0 && <Note>These files open without a password but stop other apps from changing them. Removing the restrictions lets every tool here work on them.</Note>}
    </>
  );
}

const date = (t?: number) => (t ? new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "unknown");

export function MetadataPanel() {
  const s = useStudio();
  const [meta, setMeta] = useState<MetadataFields | null>(null);
  const [strip, setStrip] = useState(false);
  const pagesKey = s.ws.pages.map((p) => p.key).join();
  useEffect(() => {
    let live = true;
    void s
      .assemble()
      .then((doc) => pools.pdftools.run((api) => api.readMetadata(doc)))
      .then((m) => live && setMeta(m))
      .catch(() => live && s.fail("The metadata of this PDF could not be read."));
    return () => void (live = false);
    // the pages identify the document; assemble changes identity on every render
  }, [pagesKey]);
  if (!meta) return <Note>Reading metadata…</Note>;
  const field = (key: "title" | "author" | "subject" | "keywords" | "creator", label: string, hint?: string) => (
    <Stack key={key} label={label} hint={hint}>
      <input value={meta[key]} onChange={(e) => setMeta({ ...meta, [key]: e.target.value })} disabled={strip} className={`${inputClass} disabled:opacity-40`} aria-label={label} />
    </Stack>
  );
  return (
    <>
      {field("title", "Title", "Shown in browser tabs and search results instead of the file name.")}
      {field("author", "Author")}
      {field("subject", "Subject")}
      {field("keywords", "Keywords", "Separated by commas.")}
      {field("creator", "Created with")}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 py-2 text-[0.76rem]">
        <dt className="text-faint">Produced by</dt>
        <dd className="truncate text-mute">{meta.producer || "unknown"}</dd>
        <dt className="text-faint">Created</dt>
        <dd className="text-mute">{date(meta.created)}</dd>
        <dt className="text-faint">Modified</dt>
        <dd className="text-mute">{date(meta.modified)}</dd>
      </dl>
      <Switch label="Remove all metadata" hint="Clears every field, dates and the hidden XMP copy." checked={strip} onChange={setStrip} />
      <Apply
        onClick={() =>
          s.run("Saving metadata", async () => {
            const doc = await s.assemble();
            return { kind: "pdf", blob: await pools.pdftools.run((api) => api.writeMetadata(doc, meta, strip)), note: strip ? "Metadata removed" : "Metadata saved" };
          })
        }
      >
        {strip ? "Remove metadata" : "Save metadata"}
      </Apply>
    </>
  );
}

export function CompressPanel() {
  const s = useStudio();
  const [level, setLevel] = useState<"high" | "balanced" | "small">("balanced");
  return (
    <>
      <Stack label="Compression">
        <Choice
          label="Compression"
          value={level}
          onChange={setLevel}
          options={[
            { value: "small", label: "Smallest" },
            { value: "balanced", label: "Balanced" },
            { value: "high", label: "Best quality" },
          ]}
        />
      </Stack>
      <Note>Images inside are recompressed and scaled to a resolution that still prints cleanly. Text and fonts are untouched.</Note>
      <Apply
        onClick={() =>
          s.run("Compressing", async ({ progress }) => {
            const doc = await s.assemble();
            const { compress } = await import("@/engine/compress");
            const r = await compress({
              file: new File([doc], `${s.baseName}.pdf`, { type: "application/pdf" }),
              settings: { mode: "level", level, target: 0, imageFormat: "same" },
              allowServer: s.allowServer,
              progress,
              signal: new AbortController().signal,
            });
            if (r.kept) throw new Error("This PDF is already as small as it gets.");
            return { kind: "pdf", blob: r.blob, note: "Compressed", before: doc.size };
          })
        }
      >
        Compress PDF
      </Apply>
    </>
  );
}

export function RepairPanel() {
  const s = useStudio();
  const files = s.ws.sources.filter((x) => !x.hidden && !x.locked);
  const broken = files.filter((x) => x.error);
  return (
    <>
      <Note>
        {broken.length
          ? `${broken.length} file${broken.length === 1 ? "" : "s"} could not be opened. Repair rebuilds ${broken.length === 1 ? "it" : "them"} from every object that can still be read.`
          : "Repair rewrites each file from scratch, which fixes broken indexes and most errors other apps report."}
      </Note>
      <Apply
        disabled={!files.length}
        onClick={() =>
          s.run("Repairing", async ({ remote, progress }) => {
            let server = 0;
            for (const [i, f] of files.entries()) {
              let fixed: Blob;
              try {
                fixed = await pools.pdftools.run((api) => api.repair(f.blob, remote));
              } catch (e) {
                if (!(e instanceof LocalUnsupported || (e as Error).name === "LocalUnsupported") || !s.allowServer) throw new Error(`${f.name} is too damaged to repair in the browser.${s.allowServer ? "" : " Turning on the server in settings may help."}`);
                fixed = (await convertOnServer(f.blob, f.name, "pdf", "repair", {}, (p) => progress((i + p) / files.length))).blob;
                server++;
              }
              await s.ws.replaceSource(f.id, fixed);
            }
            return { kind: "file", blob: await s.assemble(), name: `${s.baseName}-repaired.pdf`, note: server ? "Repaired, partly on the server" : "Repaired" };
          })
        }
      >
        Repair {files.length > 1 ? `${files.length} files` : "PDF"}
      </Apply>
    </>
  );
}

export function FlattenPanel() {
  const s = useStudio();
  return (
    <>
      <Note>Form fields become ordinary page content showing their current answers, so they look the same in every reader and can't be edited.</Note>
      <Apply
        onClick={() =>
          s.run("Flattening", async () => {
            const doc = await s.assemble();
            return { kind: "pdf", blob: await pools.pdftools.run((api) => api.flatten(doc)), note: "Form flattened" };
          })
        }
      >
        Flatten PDF
      </Apply>
    </>
  );
}

export function ImagesPanel() {
  const s = useStudio();
  const [format, setFormat] = useState<"jpg" | "png" | "webp">("jpg");
  const [dpi, setDpi] = useState(150);
  const [scope, setScope] = useState<ScopeValue>("all");
  const pages = useScopePages(scope);
  return (
    <>
      <Row label="Format">
        <Choice label="Image format" value={format} onChange={setFormat} options={[{ value: "jpg", label: "JPG" }, { value: "png", label: "PNG" }, { value: "webp", label: "WebP" }]} />
      </Row>
      <Row label="Resolution" hint={dpi >= 300 ? "Print quality, large files." : dpi >= 150 ? "Sharp on any screen." : "Small, for previews."}>
        <Select value={dpi} onChange={(e) => setDpi(Number(e.target.value))} aria-label="Resolution" className="w-28">
          <option value={72}>72 dpi</option>
          <option value={150}>150 dpi</option>
          <option value={220}>220 dpi</option>
          <option value={300}>300 dpi</option>
        </Select>
      </Row>
      <Scope value={scope} onChange={setScope} />
      <Apply
        onClick={() =>
          s.run("Rendering pages", async ({ progress }) => {
            const doc = await s.assemble();
            const { convertPdf } = await import("@/engine/pdf");
            const r = await convertPdf(doc, `${s.baseName}.pdf`, format, { dpi, pages: pages?.map((i) => i + 1).join(",") }, progress);
            const n = pages?.length ?? s.ws.pages.length;
            return { kind: "file", blob: r.blob, name: `${s.baseName}${n === 1 ? "" : "-pages"}.${r.ext ?? format}`, note: `${n} image${n === 1 ? "" : "s"}` };
          })
        }
      >
        Save as {format.toUpperCase()}
      </Apply>
    </>
  );
}

export function ExtractImagesPanel() {
  const s = useStudio();
  return (
    <>
      <Note>Pictures come out at the resolution they were stored in. JPEGs are copied byte for byte; everything else is saved as PNG, keeping transparency.</Note>
      <Apply
        onClick={() =>
          s.run("Extracting images", async ({ remote }) => {
            const doc = await s.assemble();
            const files = await pools.pdftools.run((api) => api.extractImages(doc, s.baseName, remote));
            if (files.length === 1) return { kind: "file", blob: files[0]!.blob, name: files[0]!.name, note: "1 image" };
            return { kind: "file", blob: await zipBlobs(files), name: `${s.baseName}-images.zip`, note: `${files.length} images in a ZIP` };
          })
        }
      >
        Extract images
      </Apply>
    </>
  );
}

function FieldInput({ f, value, onChange }: { f: FormField; value: FieldValue; onChange(v: FieldValue): void }) {
  const label = f.name.split(".").pop() || f.name;
  if (f.type === "check")
    return (
      <Row label={label}>
        <Toggle checked={Boolean(value)} onChange={onChange} label={label} />
      </Row>
    );
  if (f.type === "radio" || f.type === "dropdown")
    return (
      <Stack label={label}>
        <Select value={String(value)} onChange={(e) => onChange(e.target.value)} aria-label={label} className="w-full" disabled={f.readOnly}>
          <option value="">None</option>
          {f.options!.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>
      </Stack>
    );
  if (f.type === "list")
    return (
      <Stack label={label} hint="Hold Ctrl or ⌘ to pick several.">
        <select multiple value={value as string[]} onChange={(e) => onChange([...e.target.selectedOptions].map((o) => o.value))} className="w-full rounded-lg border border-line bg-surface p-1 text-[0.82rem]" aria-label={label}>
          {f.options!.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </Stack>
    );
  return (
    <Stack label={label}>
      {f.multiline ? (
        <textarea value={String(value)} onChange={(e) => onChange(e.target.value)} rows={3} disabled={f.readOnly} className={`${inputClass} h-auto resize-y py-1.5`} aria-label={label} />
      ) : (
        <input value={String(value)} onChange={(e) => onChange(e.target.value)} disabled={f.readOnly} className={`${inputClass} disabled:opacity-50`} aria-label={label} />
      )}
    </Stack>
  );
}

export function FillPanel() {
  const s = useStudio();
  const [fields, setFields] = useState<FormField[] | null>(null);
  const [values, setValues] = useState<Record<string, FieldValue>>({});
  const [flatten, setFlatten] = useState(false);
  const pagesKey = s.ws.pages.map((p) => p.key).join();
  useEffect(() => {
    let live = true;
    void s
      .assemble()
      .then((doc) => pools.pdftools.run((api) => api.formFields(doc)))
      .then((f) => {
        if (!live) return;
        setFields(f);
        setValues(Object.fromEntries(f.map((x) => [x.name, x.value])));
      })
      .catch(() => live && setFields([]));
    return () => void (live = false);
    // the pages identify the document; assemble changes identity on every render
  }, [pagesKey]);
  if (!fields) return <Note>Looking for form fields…</Note>;
  if (!fields.length)
    return <Note>This PDF has no fillable fields. Use Edit to type anywhere on the page instead, or Sign to add a signature.</Note>;
  const editable = fields.filter((f) => !f.readOnly);
  return (
    <>
      <Note>
        {editable.length} field{editable.length === 1 ? "" : "s"} to fill.
      </Note>
      <div className="-mx-1 max-h-[26rem] overflow-y-auto px-1">
        {editable.map((f) => (
          <FieldInput key={f.name} f={f} value={values[f.name] ?? ""} onChange={(v) => setValues((x) => ({ ...x, [f.name]: v }))} />
        ))}
      </div>
      <Switch label="Flatten" hint="Lock the answers into the page so they can't be changed." checked={flatten} onChange={setFlatten} />
      <Apply
        onClick={() =>
          s.run("Filling form", async ({ remote }) => {
            const doc = await s.assemble();
            return { kind: "pdf", blob: await pools.pdftools.run((api) => api.fillForm(doc, values, flatten, remote)), note: flatten ? "Form filled and flattened" : "Form filled" };
          })
        }
      >
        Fill form
      </Apply>
    </>
  );
}

