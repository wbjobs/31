export const MAGIC_NUMBER = 0x5043;
export const PROTOCOL_VERSION = 1;
export const HEADER_SIZE = 27;

export const enum FrameFlags {
  KEY_FRAME = 0x01,
}

export interface PointCloudFrame {
  pointCount: number;
  points: Float32Array;
  timestamp: number;
  frameId: number;
}

export interface CompressedFrame {
  magic: number;
  version: number;
  frameId: number;
  timestamp: number;
  originalSize: number;
  compressedSize: number;
  pointCount: number;
  flags: number;
  data: Uint8Array;
}

export interface ControlMessage {
  type: 'stats' | 'request' | 'config';
  timestamp: number;
  data: StatsData | RequestData | ConfigData;
}

export interface StatsData {
  renderFps: number;
  decodeTime: number;
  networkLatency: number;
  bufferLevel: number;
  droppedFrames: number;
  receivedPoints: number;
  renderedPoints: number;
}

export interface ConfigData {
  targetFps: number;
  compressionLevel: number;
  maxPointsPerFrame: number;
  downsampleMode: 'voxel' | 'random' | 'none';
  voxelSize: number;
  targetPointCount: number;
}

export interface RequestData {
  requestId: string;
  action: 'start' | 'stop' | 'keyframe' | 'config';
  payload?: Partial<ConfigData>;
}

export interface ServerInfo {
  version: string;
  uptime: number;
  connectedClients: number;
  datasets: DatasetInfo[];
}

export interface DatasetInfo {
  id: string;
  name: string;
  frameCount: number;
  totalPoints: number;
  frameRate: number;
}

export interface ConnectionStatus {
  state: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';
  error?: string;
  latency: number;
  bandwidth: number;
}

export interface PerformanceMetrics {
  timestamp: number;
  renderFps: number;
  networkFps: number;
  decodeTime: number;
  renderTime: number;
  latency: number;
  bitrate: number;
  bufferLevel: number;
  receivedPoints: number;
  renderedPoints: number;
  compressionRatio: number;
}

export type DownsampleMode = 'voxel' | 'random' | 'none';

export interface LODConfig {
  enabled: boolean;
  maxDepth: number;
  minPointsPerNode: number;
  centerBias: number;
  distanceFactor: number;
  fov: number;
  targetPoints: number;
}

export const DEFAULT_LOD_CONFIG: LODConfig = {
  enabled: true,
  maxDepth: 6,
  minPointsPerNode: 50,
  centerBias: 2.0,
  distanceFactor: 0.15,
  fov: 60,
  targetPoints: 50000,
};

export interface CameraInfo {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  aspect: number;
  near: number;
  far: number;
}

export interface OctreeNode {
  id: string;
  depth: number;
  min: [number, number, number];
  max: [number, number, number];
  center: [number, number, number];
  size: number;
  pointIndices: Int32Array;
  children: OctreeNode[] | null;
  isLeaf: boolean;
  pointCount: number;
}

export interface OctreeData {
  root: OctreeNode;
  minBound: [number, number, number];
  maxBound: [number, number, number];
  totalPoints: number;
  maxDepth: number;
}

export interface LODResult {
  positions: Float32Array;
  colors: Float32Array;
  pointCount: number;
  octreeDepth: number;
  nodesVisited: number;
  buildTime: number;
  lodTime: number;
  selectedPointCounts: number[];
}

export type WorkerMessageType = 
  | 'build_octree'
  | 'update_camera'
  | 'compute_lod'
  | 'clear'
  | 'result'
  | 'error';

export interface WorkerMessage {
  type: WorkerMessageType;
  id: number;
  data?: any;
}

export interface BuildOctreeRequest {
  positions: Float32Array;
  colors: Float32Array;
  pointCount: number;
  maxDepth: number;
  minPointsPerNode: number;
}

export interface UpdateCameraRequest {
  camera: CameraInfo;
}

export interface ComputeLODRequest {
  camera: CameraInfo;
  lodConfig: LODConfig;
}

export interface LODResultMessage {
  result: LODResult;
  requestId: number;
}

export interface RenderSettings {
  pointSize: number;
  useVertexColors: boolean;
  autoRotate: boolean;
  showGrid: boolean;
  showAxes: boolean;
  bloomEffect: boolean;
  background: 'dark' | 'gradient' | 'stars';
}
