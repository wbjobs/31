import type { ConfigData, DatasetInfo, StatsData } from '../shared/types.js';
import type { WebSocket } from 'ws';

export interface ServerConfig {
  port: number;
  dataDir: string;
  defaultCompressionLevel: number;
  defaultTargetFps: number;
  maxPointsPerFrame: number;
  maxClients: number;
  enableAdaptiveControl: boolean;
}

export interface ClientSession {
  id: string;
  socket: WebSocket;
  dataChannel: any;
  datasetId: string;
  config: ConfigData;
  connectedAt: number;
  lastStats: StatsData | null;
  bytesSent: number;
  framesSent: number;
  state: 'idle' | 'streaming' | 'paused' | 'disconnected';
}

export interface FrameData {
  frameId: number;
  pointCount: number;
  points: Buffer;
  timestamp: number;
  isKeyFrame: boolean;
  fileIndex: number;
}

export interface CompressionStats {
  originalSize: number;
  compressedSize: number;
  compressionTime: number;
  ratio: number;
}

export interface StreamingSession {
  datasetId: string;
  frameIndex: number;
  targetFps: number;
  compressionLevel: number;
  isPlaying: boolean;
  frameScheduler: any;
  clients: Set<string>;
}

export const DEFAULT_SERVER_CONFIG: ServerConfig = {
  port: 3001,
  dataDir: './data',
  defaultCompressionLevel: 3,
  defaultTargetFps: 30,
  maxPointsPerFrame: 100000,
  maxClients: 10,
  enableAdaptiveControl: true,
};

export const DEFAULT_CLIENT_CONFIG: ConfigData = {
  targetFps: 30,
  compressionLevel: 3,
  maxPointsPerFrame: 100000,
  downsampleMode: 'voxel',
  voxelSize: 0.01,
  targetPointCount: 50000,
};

export interface DatasetFile {
  path: string;
  name: string;
  size: number;
  index: number;
}

export interface Dataset {
  id: string;
  name: string;
  info: DatasetInfo;
  files: DatasetFile[];
  preloadedFrames: Map<number, FrameData>;
}
