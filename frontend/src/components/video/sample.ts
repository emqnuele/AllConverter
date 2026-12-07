// a short made-up screen recording, so the editor can be tried without a video at hand: a window with a chart that grows,
// a pointer that moves and clicks, and a voice-like sound with pauses between "sentences" for the smart cut to find

const W = 1280;
const H = 720;
const FPS = 30;
const SECONDS = 9;
const RATE = 48000;
/** when the "voice" speaks; the gaps between are what Find the pauses removes */
const SPEECH: [number, number][] = [
  [0.3, 2.1],
  [3.2, 5.0],
  [6.3, 8.6],
];

const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** where the pointer is: it travels between the places it clicks */
const STOPS: [number, number, number][] = [
  [0, 300, 560],
  [1.6, 760, 250],
  [3.6, 1010, 250],
  [5.4, 560, 470],
  [7.4, 880, 560],
  [SECONDS, 880, 560],
];
function pointer(t: number): { x: number; y: number; click: number } {
  let i = 0;
  while (i < STOPS.length - 2 && t > STOPS[i + 1]![0]) i++;
  const [t0, x0, y0] = STOPS[i]!;
  const [t1, x1, y1] = STOPS[i + 1]!;
  const k = ease((t - t0) / Math.max(0.01, (t1 - t0) * 0.6));
  // a click lands shortly after each arrival
  const since = t - (t0 + (t1 - t0) * 0.6);
  return { x: lerp(x0, x1, k), y: lerp(y0, y1, k), click: since > 0 && since < 0.35 ? 1 - since / 0.35 : 0 };
}

function round(x: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, px: number, py: number, w: number, h: number, r: number) {
  x.beginPath();
  x.roundRect(px, py, w, h, r);
}

function frame(x: OffscreenCanvasRenderingContext2D, t: number) {
  const bg = x.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#1d2a44");
  bg.addColorStop(1, "#3b2a55");
  x.fillStyle = bg;
  x.fillRect(0, 0, W, H);

  // the app window
  const wx = 140, wy = 80, ww = W - 280, wh = H - 160;
  x.save();
  x.shadowColor = "rgb(0 0 0 / 0.45)";
  x.shadowBlur = 40;
  x.shadowOffsetY = 14;
  x.fillStyle = "#f7f8fb";
  round(x, wx, wy, ww, wh, 18);
  x.fill();
  x.restore();
  x.fillStyle = "#e7e9f0";
  round(x, wx, wy, ww, 44, 18);
  x.fill();
  x.fillRect(wx, wy + 26, ww, 18);
  ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => {
    x.fillStyle = c;
    x.beginPath();
    x.arc(wx + 26 + i * 22, wy + 22, 7, 0, Math.PI * 2);
    x.fill();
  });
  x.fillStyle = "#1f2433";
  x.font = "600 30px system-ui, sans-serif";
  x.fillText("Quarterly sales", wx + 48, wy + 104);
  x.fillStyle = "#7a8094";
  x.font = "400 18px system-ui, sans-serif";
  x.fillText("Sample recording, made on your device", wx + 48, wy + 134);

  // two buttons the pointer clicks
  ([["Month", 700, 1.8], ["Year", 950, 3.8]] as const).forEach(([label, bx, from]) => {
    const on = t > from;
    x.fillStyle = on ? "#2f6fed" : "#e7e9f0";
    round(x, bx - 60, 228, 120, 44, 12);
    x.fill();
    x.fillStyle = on ? "#ffffff" : "#1f2433";
    x.font = "600 18px system-ui, sans-serif";
    x.textAlign = "center";
    x.fillText(label, bx, 256);
    x.textAlign = "left";
  });

  // the chart grows, and grows again after the second click
  const base = wy + wh - 50;
  const values = [0.35, 0.55, 0.42, 0.7, 0.62, 0.88, 0.76];
  const grow = (0.3 + 0.7 * ease(t / 1.6)) * (0.6 + 0.4 * ease((t - 3.8) / 1.2));
  values.forEach((v, i) => {
    const bh = v * 260 * grow;
    const bx = wx + 70 + i * 110;
    const g = x.createLinearGradient(0, base - bh, 0, base);
    g.addColorStop(0, i === 5 && t > 5.6 ? "#f59e0b" : "#5b8cff");
    g.addColorStop(1, i === 5 && t > 5.6 ? "#f97316" : "#2f6fed");
    x.fillStyle = g;
    round(x, bx, base - bh, 70, bh, 10);
    x.fill();
  });
  if (t > 5.6) {
    const a = ease((t - 5.6) / 0.4);
    x.globalAlpha = a;
    x.fillStyle = "#1f2433";
    round(x, wx + 560, base - 300, 170, 46, 10);
    x.fill();
    x.fillStyle = "#fff";
    x.font = "600 18px system-ui, sans-serif";
    x.fillText("Best month +42%", wx + 574, base - 270);
    x.globalAlpha = 1;
  }

  // the pointer, with a ring where it clicks
  const p = pointer(t);
  if (p.click) {
    x.strokeStyle = `rgb(47 111 237 / ${p.click})`;
    x.lineWidth = 4;
    x.beginPath();
    x.arc(p.x, p.y, 34 - p.click * 18, 0, Math.PI * 2);
    x.stroke();
  }
  x.save();
  x.translate(p.x, p.y);
  x.fillStyle = "#111";
  x.strokeStyle = "#fff";
  x.lineWidth = 2;
  x.beginPath();
  x.moveTo(0, 0);
  x.lineTo(0, 26);
  x.lineTo(7, 20);
  x.lineTo(12, 31);
  x.lineTo(17, 29);
  x.lineTo(12, 18);
  x.lineTo(21, 18);
  x.closePath();
  x.fill();
  x.stroke();
  x.restore();
}

/** a voice-like hum: a gliding pitch with syllables, only while it "speaks" */
function voice(): AudioBuffer {
  const n = SECONDS * RATE;
  const buf = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: RATE });
  const d = buf.getChannelData(0);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const on = SPEECH.find(([a, b]) => t >= a && t < b);
    if (!on) continue;
    const f = 150 + 40 * Math.sin(t * 2.1) + 25 * Math.sin(t * 7.3);
    phase += (2 * Math.PI * f) / RATE;
    const syllable = 0.55 + 0.45 * Math.sin(t * Math.PI * 4.2) ** 2;
    const edge = Math.min(1, (t - on[0]) / 0.05, (on[1] - t) / 0.05);
    d[i] = 0.28 * edge * syllable * (Math.sin(phase) + 0.45 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase));
  }
  return buf;
}

export async function sampleVideo(): Promise<File> {
  const { Output, BufferTarget, WebMOutputFormat, Mp4OutputFormat, CanvasSource, AudioBufferSource, QUALITY_HIGH, canEncodeVideo, canEncodeAudio } = await import("mediabunny");
  const webm = await canEncodeVideo("vp9", { width: W, height: H });
  const mp4 = !webm && (await canEncodeVideo("avc", { width: W, height: H }));
  if (!webm && !mp4) throw new Error("This browser cannot make the sample video.");
  const audioCodec = webm ? "opus" : "aac";
  const withSound = await canEncodeAudio(audioCodec, { numberOfChannels: 1, sampleRate: RATE });
  const c = new OffscreenCanvas(W, H);
  const x = c.getContext("2d")!;
  const output = new Output({ format: webm ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const video = new CanvasSource(c, { codec: webm ? "vp9" : "avc", bitrate: QUALITY_HIGH, keyFrameInterval: 1 });
  output.addVideoTrack(video, { frameRate: FPS });
  const audio = withSound ? new AudioBufferSource({ codec: audioCodec, bitrate: QUALITY_HIGH }) : null;
  if (audio) output.addAudioTrack(audio);
  await output.start();
  if (audio) await audio.add(voice());
  for (let i = 0; i < SECONDS * FPS; i++) {
    frame(x, i / FPS);
    await video.add(i / FPS, 1 / FPS);
  }
  await output.finalize();
  const ext = webm ? "webm" : "mp4";
  return new File([output.target.buffer!], `sample-screen-recording.${ext}`, { type: `video/${ext}` });
}
