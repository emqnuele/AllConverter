import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { FIXTURES, WORK, ffmpeg } from "./media";

/** Mixes steady hiss into the clean voice and wraps it in the containers the tests feed the app. */
export default function setup() {
  mkdirSync(WORK, { recursive: true });
  const speech = join(FIXTURES, "speech.flac");
  const clean = join(WORK, "clean.wav");
  ffmpeg("-i", speech, "-af", "apad=pad_dur=1", "-ar", "48000", "-ac", "1", clean);
  const noisy = join(WORK, "voice.wav");
  ffmpeg("-i", clean, "-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.06:seed=3:sample_rate=48000", "-filter_complex", "[0][1]amix=inputs=2:duration=first:normalize=0", "-c:a", "pcm_s16le", noisy);
  const picture = ["-f", "lavfi", "-i", "testsrc2=size=320x240:rate=25"];
  ffmpeg(...picture, "-i", noisy, "-shortest", "-c:v", "libvpx-vp9", "-b:v", "300k", "-deadline", "realtime", "-c:a", "libopus", "-b:a", "96k", join(WORK, "talk.webm"));
  ffmpeg(...picture, "-i", noisy, "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", join(WORK, "talk.mp4"));
  // a still white screen where only a small dark pointer moves, near the top left
  ffmpeg("-f", "lavfi", "-i", "color=white:size=640x360:rate=25:duration=8", "-f", "lavfi", "-i", "color=black:size=10x14:rate=25", "-filter_complex", "[0][1]overlay=x='40+60*mod(t,2)':y='50+30*mod(t,1.5)':enable='between(t,1,6)':shortest=1", "-c:v", "libvpx-vp9", "-b:v", "200k", "-deadline", "realtime", join(WORK, "screen.webm"));
  ffmpeg("-i", noisy, "-c:a", "wmav2", "-b:a", "128k", join(WORK, "voice.wma"));
}
