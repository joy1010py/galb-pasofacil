export type EditorTool =
  | 'select'
  | 'pin'
  | 'hand'
  | 'arrow'
  | 'rect'
  | 'text'
  | 'blur'
  | 'crop'
  | 'zoom';

export type SceneSensitivity = 'high' | 'medium' | 'low';

export type PdfLayoutMode = 'standard' | 'detailed' | 'compact';

export type StepKind = 'step' | 'tip' | 'section';

export interface PinAnnotation {
  id: string;
  type: 'pin';
  x: number; // Normalized 0..1 relative to cropped/displayed image
  y: number;
  color?: string;
  ocrText?: string;
}

export interface HandAnnotation {
  id: string;
  type: 'hand';
  x: number; // Fingertip target 0..1
  y: number;
  color?: string;
  ocrText?: string;
}

export interface ArrowAnnotation {
  id: string;
  type: 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: string;
}

export interface RectAnnotation {
  id: string;
  type: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  color?: string;
}

export interface BlurAnnotation {
  id: string;
  type: 'blur';
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextAnnotation {
  id: string;
  type: 'text';
  x: number;
  y: number;
  text: string;
  color?: string;
  fontSize?: number; // base size in px (16, 22, 30)
  withBackground?: boolean;
}

export type Annotation =
  | PinAnnotation
  | HandAnnotation
  | ArrowAnnotation
  | RectAnnotation
  | BlurAnnotation
  | TextAnnotation;

export interface CropRect {
  x: number; // 0..1 relative to original image
  y: number;
  w: number;
  h: number;
}

export interface Step {
  id: string;
  kind?: StepKind;
  title: string;
  description: string;
  /** Original compressed JPEG DataURL (kept untouched for non-destructive editing; empty string for tip/section blocks) */
  imageDataUrl: string;
  width: number;
  height: number;
  annotations: Annotation[];
  crop?: CropRect;
  sourceLabel?: string;
  createdAt: number;
}

export interface Project {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  appName?: string;
  steps: Step[];
  updatedAt: number;
}

export interface BrandConfig {
  author: string;
  supportContact: string;
  logoDataUrl?: string;
  accentColor?: string;
  theme: 'dark' | 'light';
}
