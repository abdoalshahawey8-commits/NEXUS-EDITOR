import { requireNativeModule } from 'expo-modules-core';

export type NexusLayer = {
  id: string;
  kind: 'image' | 'video' | 'text' | 'paper' | 'pin' | 'line';
  uri?: string;
  text?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  z: number;
  visible: boolean;
  locked: boolean;
  keyframes: {
    time: number;
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
    opacity: number;
  }[];
};

export type CollageExportOptions = {
  outputName: string;
  width: 720 | 1280 | 1080 | 1920;
  height: 720 | 1280 | 1080 | 1920;
  fps: 30 | 60;
  duration: number;
  audioUri?: string;
  background: string;
  cameraKeyframes: {
    time: number;
    x: number;
    y: number;
    scale: number;
  }[];
  layers: NexusLayer[];
};

type NexusRenderer = {
  exportCollage(options: CollageExportOptions): Promise<{ uri: string; width: number; height: number; duration: number }>;
  cutoutImage(options: { uri: string; outputName: string }): Promise<{ uri: string }>;
};

const module = requireNativeModule<NexusRenderer>('NexusRenderer');

export function exportCollage(options: CollageExportOptions) {
  return module.exportCollage(options);
}

export function cutoutImage(options: { uri: string; outputName: string }) {
  return module.cutoutImage(options);
}
