import {
  Smartphone,
  Tablet,
  Laptop,
  Monitor,
  Watch,
  AppWindow,
  Store,
  Clapperboard,
  MonitorSmartphone,
  Share2,
  Aperture,
  ArrowLeftRight,
  AudioLines,
  Bandage,
  Blend,
  Crop,
  Captions,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Film,
  Focus,
  Frame,
  Gauge,
  Images,
  Layers,
  MapPinOff,
  Minimize2,
  Palette,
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
  QrCode,
  Globe,
  LayoutGrid,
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
  curves: Aperture,
  filters: Palette,
  layers: Layers,
  retouch: Bandage,
  wand: Wand2,
  blur: ScanFace,
  metadata: MapPinOff,
};

export const VIDEO_ICON: Record<VideoToolId, LucideIcon> = {
  trim: Scissors,
  crop: Crop,
  rotate: RotateCw,
  resize: Scaling,
  colour: SunMedium,
  text: Type,
  speed: Gauge,
  audio: Volume2,
  zoom: Focus,
  style: Palette,
  layers: Layers,
  motion: Blend,
};

const MOCKUP_ICON: Record<string, LucideIcon> = {
  "ipad-mockup": Tablet,
  "macbook-mockup": Laptop,
  "monitor-mockup": Monitor,
  "apple-watch-mockup": Watch,
  "browser-mockup": AppWindow,
  "screenshot-beautifier": Frame,
  "app-store-screenshots": Store,
  "video-mockup": Clapperboard,
  "responsive-mockup": MonitorSmartphone,
  "social-media-mockup": Share2,
};

const FILE_ICON: Record<string, LucideIcon> = { image: FileImage, video: FileVideo, audio: FileAudio, document: FileText, data: FileSpreadsheet, subtitle: Captions, font: Type, archive: FileArchive };

export function iconFor(id: string): LucideIcon {
  const [kind, rest = ""] = id.split(":");
  if (kind === "pdf") return TOOL_ICON[rest as PdfToolId] ?? FileText;
  if (kind === "mockup") return MOCKUP_ICON[rest] ?? Smartphone;
  if (kind === "image") return IMAGE_ICON[rest as ImageToolId] ?? FileImage;
  if (kind === "video") return VIDEO_ICON[rest as VideoToolId] ?? FileVideo;
  if (kind === "make") return ({ qr: QrCode, favicon: Globe, gif: Film, collage: LayoutGrid } as Record<string, LucideIcon>)[rest] ?? Images;
  if (kind === "ai") return rest === "image" ? Wand2 : AudioLines;
  if (kind === "compress") return rest === "Images" ? Minimize2 : rest === "Video and audio" ? FileArchive : Minimize2;
  return FILE_ICON[categoryOf(rest)] ?? FileText;
}

export const CAT_ICON: Record<ToolCat, LucideIcon> = {
  pdf: FileText,
  image: Images,
  video: Film,
  mockup: Smartphone,
  ai: Sparkles,
  compress: Minimize2,
  convert: ArrowLeftRight,
};
