/// <reference lib="webworker" />
// RNNoise (BSD-3, Xiph) is a small recurrent network trained to keep speech and drop everything else.
// It works on 10 ms frames of 48 kHz audio, one channel at a time.
import { AudioSample } from "mediabunny";
import type { DenoiseStrength } from "../types";

export const DENOISE_RATE = 48000;
const FRAME = 480;
// the network answers two frames after it hears them; the dry signal is delayed to match
const LATENCY = 2 * FRAME;
// how much of the untouched signal is mixed back in: a little keeps the room sound natural
const DRY: Record<DenoiseStrength, number> = { light: 0.3, balanced: 0.1, strong: 0 };
// rnnoise expects samples on the 16-bit integer scale
const SCALE = 32768;

type Rnnoise = Awaited<ReturnType<typeof import("@shiguredo/rnnoise-wasm").Rnnoise.load>>;
type DenoiseState = ReturnType<Rnnoise["createDenoiseState"]>;

let loaded: Promise<Rnnoise> | null = null;
const rnnoise = () => (loaded ??= import("@shiguredo/rnnoise-wasm").then((m) => m.Rnnoise.load()));

/** A growable float queue; samples enter in whatever sizes the decoder hands out and leave in frames. */
class Fifo {
  buf = new Float32Array(FRAME * 8);
  length = 0;
  push(data: Float32Array) {
    if (this.length + data.length > this.buf.length) {
      const next = new Float32Array(Math.max(this.buf.length * 2, this.length + data.length));
      next.set(this.buf.subarray(0, this.length));
      this.buf = next;
    }
    this.buf.set(data, this.length);
    this.length += data.length;
  }
  take(n: number): Float32Array {
    const out = this.buf.slice(0, n);
    this.buf.copyWithin(0, n, this.length);
    this.length -= n;
    return out;
  }
}

interface Channel {
  state: DenoiseState;
  input: Fifo;
  output: Fifo;
  /** the input as it was, for the dry share of the mix */
  dry: Fifo;
  /** leading output samples still to drop so the result lines up with the picture */
  skip: number;
}

export interface Denoiser {
  process(sample: AudioSample): AudioSample | null;
  /** fraction of 10 ms frames the network judged to hold a voice */
  voiceShare(): number;
  close(): void;
}

/** A stateful process callback for a mediabunny conversion, fed audio already resampled to 48 kHz. */
export async function createDenoiser(strength: DenoiseStrength): Promise<Denoiser> {
  const rn = await rnnoise();
  const dryGain = DRY[strength];
  const wetGain = 1 - dryGain;
  let channels: Channel[] = [];
  let start: number | null = null;
  let emitted = 0;
  let frames = 0;
  let voiced = 0;
  const frame = new Float32Array(FRAME);

  const setup = (count: number) => {
    channels.forEach((c) => c.state.destroy());
    channels = Array.from({ length: count }, () => {
      const dry = new Fifo();
      dry.push(new Float32Array(LATENCY));
      return { state: rn.createDenoiseState(), input: new Fifo(), output: new Fifo(), dry, skip: LATENCY };
    });
  };

  return {
    process(sample) {
      const count = sample.numberOfChannels;
      if (channels.length !== count) setup(count);
      start ??= sample.timestamp;
      const n = sample.numberOfFrames;
      const plane = new Float32Array(n);
      for (let c = 0; c < count; c++) {
        sample.copyTo(plane, { planeIndex: c, format: "f32-planar" });
        channels[c]!.input.push(plane);
        channels[c]!.dry.push(plane);
      }
      sample.close();

      for (let c = 0; c < count; c++) {
        const ch = channels[c]!;
        while (ch.input.length >= FRAME) {
          const raw = ch.input.take(FRAME);
          for (let i = 0; i < FRAME; i++) frame[i] = raw[i]! * SCALE;
          const vad = ch.state.processFrame(frame);
          if (c === 0) {
            frames++;
            if (vad > 0.5) voiced++;
          }
          const dry = ch.dry.take(FRAME);
          for (let i = 0; i < FRAME; i++) frame[i] = (frame[i]! / SCALE) * wetGain + dry[i]! * dryGain;
          if (ch.skip >= FRAME) {
            ch.skip -= FRAME;
            continue;
          }
          ch.output.push(ch.skip ? frame.subarray(ch.skip) : frame);
          ch.skip = 0;
        }
      }

      const ready = Math.min(...channels.map((ch) => ch.output.length));
      if (!ready) return null;
      const data = new Float32Array(ready * count);
      for (let c = 0; c < count; c++) data.set(channels[c]!.output.take(ready), c * ready);
      const out = new AudioSample({ data, format: "f32-planar", numberOfChannels: count, sampleRate: DENOISE_RATE, timestamp: start + emitted / DENOISE_RATE });
      emitted += ready;
      return out;
    },
    voiceShare: () => (frames ? voiced / frames : 0),
    close() {
      channels.forEach((c) => c.state.destroy());
      channels = [];
    },
  };
}
