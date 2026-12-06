import {
  ArrowLeftRight,
  AudioLines,
  Crop,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Film,
  Frame,
  Gauge,
  Images,
  MapPinOff,
  Minimize2,
  PenLine,
  RotateCw,
  Scaling,
  ScanFace,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  SunMedium,
  Stamp,
  Type,
  Volume2,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import type { ImageToolId } from "@/seo/image";
import type { PdfToolId } from "@/seo/pdf";
import type { ToolCat } from "@/seo/tools";
import type { VideoToolId } from "@/seo/video";
import { categoryOf } from "@/engine/formats";
import { TOOL_ICON } from "./pdf/studio";

export const IMAGE_ICON: Record<ImageToolId, LucideIcon> = {
  resize: Scaling,
  crop: Crop,
  rotate: RotateCw,
  adjust: SlidersHorizontal,
  text: Type,
  draw: PenLine,
  frame: Frame,
  watermark: Stamp,
  blur: ScanFace,
  metadata: MapPinOff,
};

export const VIDEO_ICON: Record<VideoToolId, LucideIcon> = { trim: Scissors, crop: Crop, rotate: RotateCw, resize: Scaling, colour: SunMedium, text: Type, speed: Gauge, audio: Volume2 };

const FILE_ICON: Record<string, LucideIcon> = { image: FileImage, video: FileVideo, audio: FileAudio, document: FileText, data: FileSpreadsheet };

export function iconFor(id: string): LucideIcon {
  const [kind, rest = ""] = id.split(":");
  if (kind === "pdf") return TOOL_ICON[rest as PdfToolId] ?? FileText;
  if (kind === "image") return IMAGE_ICON[rest as ImageToolId] ?? FileImage;
  if (kind === "video") return VIDEO_ICON[rest as VideoToolId] ?? FileVideo;
  if (kind === "ai") return rest === "image" ? Wand2 : AudioLines;
  if (kind === "compress") return rest === "Images" ? Minimize2 : rest === "Video and audio" ? FileArchive : Minimize2;
  return FILE_ICON[categoryOf(rest)] ?? FileText;
}

export const CAT_ICON: Record<ToolCat, LucideIcon> = {
  pdf: FileText,
  image: Images,
  video: Film,
  ai: Sparkles,
  compress: Minimize2,
  convert: ArrowLeftRight,
};
