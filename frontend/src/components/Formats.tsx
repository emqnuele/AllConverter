const GROUPS: { title: string; body: string; formats: string }[] = [
  { title: "Images", body: "Encoded with the same codecs browsers and image tools use, right on your device. Camera raw photos are developed with LibRaw, and any picture can be traced into an SVG.", formats: "JPG, PNG, WebP, AVIF, HEIC, GIF, TIFF, BMP, ICO, SVG, PDF, DNG, CR2, CR3, NEF, ARW, RAF, ORF" },
  { title: "Video and audio", body: "Uses your device's hardware encoders. Changing container without re-encoding takes seconds, even for long videos.", formats: "MP4, WebM, MOV, MKV, GIF, MP3, M4A, AAC, Opus, OGG, FLAC, WAV" },
  { title: "Documents and ebooks", body: "Word, Markdown and HTML to PDF or back. PDF to text, Markdown, images or editable Word. Ebooks for every reader through Calibre.", formats: "PDF, DOCX, ODT, RTF, Markdown, HTML, TXT, EPUB, MOBI, AZW3, FB2" },
  { title: "Spreadsheets and data", body: "Workbooks with every sheet, CSV with any delimiter, JSON and XML with nested fields flattened.", formats: "XLSX, XLS, ODS, Numbers, CSV, TSV, JSON, XML" },
  { title: "Subtitles", body: "Subtitle files from one player to another with every timing kept, shifted, translated or written from the sound by AI.", formats: "SRT, WebVTT, ASS, SSA, SBV, TXT" },
  { title: "Fonts", body: "Desktop fonts for the web and back, with kerning and ligatures kept.", formats: "TTF, OTF, WOFF, WOFF2" },
  { title: "Archives", body: "Opened with libarchive on your device, password protected ones included, and packed as ZIP or TAR.", formats: "ZIP, RAR, 7z, TAR, TAR.GZ, ISO, CAB" },
];

export default function Formats() {
  return (
    <section className="mt-20" aria-labelledby="formats-title">
      <h2 id="formats-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        What it converts
      </h2>
      <dl className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-2">
        {GROUPS.map((g) => (
          <div key={g.title}>
            <dt className="text-[0.95rem] font-semibold text-ink-2">{g.title}</dt>
            <dd className="mt-1 text-[0.86rem] leading-relaxed text-mute">{g.body}</dd>
            <dd className="mt-2 text-[0.78rem] leading-relaxed text-faint">{g.formats}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
