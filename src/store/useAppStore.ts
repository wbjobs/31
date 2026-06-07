import { create } from 'zustand';
import type { 
  ConnectionStatus, 
  PerformanceMetrics, 
  ConfigData, 
  RenderSettings,
  DatasetInfo,
  DownsampleMode,
  LODConfig,
  CameraInfo,
  LODResult
} from '@shared/types.js';
import { DEFAULT_CLIENT_CONFIG } from '../../api/types.js';
import { DEFAULT_LOD_CONFIG } from '@shared/types.js';

interface PointCloudData {
  positions: Float32Array;
  colors: Float32Array;
  pointCount: number;
  frameId: number;
  timestamp: number;
}

interface AppState {
  connection: ConnectionStatus;
  clientId: string | null;
  datasets: DatasetInfo[];
  selectedDataset: string | null;
  streamConfig: ConfigData;
  renderSettings: RenderSettings;
  currentFrame: PointCloudData | null;
  metrics: PerformanceMetrics[];
  latestMetrics: PerformanceMetrics | null;
  isStreaming: boolean;
  isPaused: boolean;
  showControlPanel: boolean;
  showStatsPanel: boolean;
  autoReconnect: boolean;
  serverUrl: string;
  statsInterval: number;
  totalPointsReceived: number;
  totalFramesReceived: number;
  totalFramesDropped: number;
  
  lodConfig: LODConfig;
  cameraInfo: CameraInfo | null;
  lodResult: LODResult | null;
  isOctreeBuilt: boolean;
  octreeBuildTime: number;
  lodEnabled: boolean;
  
  setConnection: (status: Partial<ConnectionStatus>) => void;
  setClientId: (id: string | null) => void;
  setDatasets: (datasets: DatasetInfo[]) => void;
  setSelectedDataset: (id: string | null) => void;
  setStreamConfig: (config: Partial<ConfigData>) => void;
  setRenderSettings: (settings: Partial<RenderSettings>) => void;
  setCurrentFrame: (frame: PointCloudData | null) => void;
  addMetrics: (metrics: PerformanceMetrics) => void;
  setStreaming: (streaming: boolean) => void;
  setPaused: (paused: boolean) => void;
  setShowControlPanel: (show: boolean) => void;
  setShowStatsPanel: (show: boolean) => void;
  setAutoReconnect: (auto: boolean) => void;
  setServerUrl: (url: string) => void;
  incrementReceived: (points: number) => void;
  incrementDropped: () => void;
  resetStats: () => void;
  reset: () => void;
  
  setLODConfig: (config: Partial<LODConfig>) => void;
  setCameraInfo: (camera: CameraInfo) => void;
  setLODResult: (result: LODResult | null) => void;
  setIsOctreeBuilt: (built: boolean) => void;
  setOctreeBuildTime: (time: number) => void;
  setLODEnabled: (enabled: boolean) => void;
}

const initialRenderSettings: RenderSettings = {
  pointSize: 0.02,
  useVertexColors: true,
  autoRotate: false,
  showGrid: true,
  showAxes: true,
  bloomEffect: false,
  background: 'dark',
};

const initialMetrics: PerformanceMetrics = {
  timestamp: 0,
  renderFps: 0,
  networkFps: 0,
  decodeTime: 0,
  renderTime: 0,
  latency: 0,
  bitrate: 0,
  bufferLevel: 0,
  receivedPoints: 0,
  renderedPoints: 0,
  compressionRatio: 0,
};

export const useAppStore = create<AppState>((set, get) => ({
  connection: {
    state: 'disconnected',
    latency: 0,
    bandwidth: 0,
  },
  clientId: null,
  datasets: [],
  selectedDataset: null,
  streamConfig: { ...DEFAULT_CLIENT_CONFIG },
  renderSettings: initialRenderSettings,
  currentFrame: null,
  metrics: [],
  latestMetrics: initialMetrics,
  isStreaming: false,
  isPaused: false,
  showControlPanel: true,
  showStatsPanel: true,
  autoReconnect: true,
  serverUrl: 'ws://localhost:3001/ws',
  statsInterval: 1000,
  totalPointsReceived: 0,
  totalFramesReceived: 0,
  totalFramesDropped: 0,
  
  lodConfig: { ...DEFAULT_LOD_CONFIG },
  cameraInfo: null,
  lodResult: null,
  isOctreeBuilt: false,
  octreeBuildTime: 0,
  lodEnabled: true,

  setConnection: (status) => set((state) => ({
    connection: { ...state.connection, ...status },
  })),

  setClientId: (id) => set({ clientId: id }),

  setDatasets: (datasets) => set({ datasets }),

  setSelectedDataset: (id) => set({ selectedDataset: id }),

  setStreamConfig: (config) => set((state) => ({
    streamConfig: { ...state.streamConfig, ...config },
  })),

  setRenderSettings: (settings) => set((state) => ({
    renderSettings: { ...state.renderSettings, ...settings },
  })),

  setCurrentFrame: (frame) => set((state) => {
    if (state.currentFrame) {
      (state.currentFrame.positions as any) = null;
      (state.currentFrame.colors as any) = null;
      (state.currentFrame as any) = null;
    }
    return { currentFrame: frame };
  }),

  addMetrics: (metrics) => set((state) => {
    const newMetrics = [...state.metrics, metrics];
    if (newMetrics.length > 100) {
      newMetrics.shift();
    }
    return {
      metrics: newMetrics,
      latestMetrics: metrics,
    };
  }),

  setStreaming: (streaming) => set({ isStreaming: streaming }),

  setPaused: (paused) => set({ isPaused: paused }),

  setShowControlPanel: (show) => set({ showControlPanel: show }),

  setShowStatsPanel: (show) => set({ showStatsPanel: show }),

  setAutoReconnect: (auto) => set({ autoReconnect: auto }),

  setServerUrl: (url) => set({ serverUrl: url }),

  incrementReceived: (points) => set((state) => ({
    totalPointsReceived: state.totalPointsReceived + points,
    totalFramesReceived: state.totalFramesReceived + 1,
  })),

  incrementDropped: () => set((state) => ({
    totalFramesDropped: state.totalFramesDropped + 1,
  })),

  resetStats: () => set({
    metrics: [],
    latestMetrics: initialMetrics,
    totalPointsReceived: 0,
    totalFramesReceived: 0,
    totalFramesDropped: 0,
  }),

  reset: () => set({
    connection: { state: 'disconnected', latency: 0, bandwidth: 0 },
    clientId: null,
    isStreaming: false,
    isPaused: false,
    currentFrame: null,
    streamConfig: { ...DEFAULT_CLIENT_CONFIG },
    lodResult: null,
    isOctreeBuilt: false,
    octreeBuildTime: 0,
  }),

  setLODConfig: (config) => set((state) => ({
    lodConfig: { ...state.lodConfig, ...config },
  })),

  setCameraInfo: (camera) => set({ cameraInfo: camera }),

  setLODResult: (result) => set((state) => {
    if (state.lodResult) {
      (state.lodResult.positions as any) = null;
      (state.lodResult.colors as any) = null;
      (state.lodResult as any) = null;
    }
    return { lodResult: result };
  }),

  setIsOctreeBuilt: (built) => set({ isOctreeBuilt: built }),

  setOctreeBuildTime: (time) => set({ octreeBuildTime: time }),

  setLODEnabled: (enabled) => set({ lodEnabled: enabled }),
}));
