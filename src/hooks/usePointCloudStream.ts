import { useEffect, useRef, useCallback } from 'react';
import { decompress } from '../utils/zstd.js';
import { useAppStore } from '../store/useAppStore.js';
import { useWebSocket } from './useWebSocket.js';
import { parseCompressedFrame, parsePointCloudData, extractPositions, extractColors } from '../utils/pointCloudParser.js';
import { PointCloudDownsampler } from '../utils/pointCloudDownsampler.js';
import { AdaptiveBitrateController, FrameDropController } from '../utils/adaptiveControl.js';
import type { PerformanceMetrics, ConfigData } from '@shared/types.js';
import { DEFAULT_CLIENT_CONFIG } from '../../api/types.js';

interface StreamCallbacks {
  onFrame?: (positions: Float32Array, colors: Float32Array, pointCount: number) => void;
  onMetrics?: (metrics: PerformanceMetrics) => void;
  onConfigUpdate?: (config: ConfigData) => void;
}

export function usePointCloudStream(callbacks: StreamCallbacks = {}) {
  const {
    selectedDataset,
    streamConfig,
    setStreaming,
    setCurrentFrame,
    addMetrics,
    setStreamConfig,
    setDatasets,
    setClientId,
    incrementReceived,
    incrementDropped,
    resetStats,
    reset,
  } = useAppStore();

  const downsamplerRef = useRef<PointCloudDownsampler>(new PointCloudDownsampler({
    voxelSize: streamConfig.voxelSize,
    mode: streamConfig.downsampleMode,
    targetPointCount: streamConfig.targetPointCount,
  }));

  const frameDropControllerRef = useRef<FrameDropController>(new FrameDropController(30));
  const bitrateControllerRef = useRef<AdaptiveBitrateController | null>(null);
  
  const lastFrameTimeRef = useRef(0);
  const frameCountRef = useRef(0);
  const decodeTimesRef = useRef<number[]>([]);
  const renderTimesRef = useRef<number[]>([]);
  const latencyMeasurementsRef = useRef<Map<number, number>>(new Map());
  
  const statsIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const frameCountForStatsRef = useRef(0);
  const bytesReceivedRef = useRef(0);

  const handleTextMessage = useCallback((message: any) => {
    switch (message.type) {
      case 'welcome':
        setClientId(message.data.clientId);
        setDatasets(message.data.datasets);
        break;
      case 'joined':
        setStreaming(true);
        resetStats();
        bitrateControllerRef.current = new AdaptiveBitrateController(message.data.config);
        break;
      case 'config':
        setStreamConfig(message.data);
        callbacks.onConfigUpdate?.(message.data);
        break;
      case 'error':
        console.error('Server error:', message.data.message);
        break;
    }
  }, [setClientId, setDatasets, setStreaming, resetStats, setStreamConfig, callbacks]);

  const handleBinaryMessage = useCallback(async (data: Uint8Array) => {
    const receiveTime = performance.now();
    bytesReceivedRef.current += data.length;

    const frame = parseCompressedFrame(data);
    if (!frame) {
      incrementDropped();
      return;
    }

    if (frame.frameId % 30 === 0) {
      latencyMeasurementsRef.current.set(frame.frameId, frame.timestamp);
    }

    const added = frameDropControllerRef.current.addFrame(frame.frameId, frame);
    if (!added) {
      incrementDropped();
      return;
    }

    processNextFrame(receiveTime);
  }, [incrementDropped]);

  const processNextFrame = useCallback(async (receiveTime: number) => {
    const next = frameDropControllerRef.current.getNextFrame();
    if (!next) return;

    const { frameId, frame } = next;
    const decodeStart = performance.now();

    let decompressed: Uint8Array | null = null;
    let pointCloud: any = null;
    let downsampled: any = null;
    let positions: Float32Array | null = null;
    let colors: Float32Array | null = null;

    try {
      try {
        decompressed = await decompress(frame.data);
      } catch (e) {
        console.warn('Decompression failed, using raw data');
        decompressed = frame.data;
      }

      const decodeTime = performance.now() - decodeStart;
      decodeTimesRef.current.push(decodeTime);
      if (decodeTimesRef.current.length > 30) decodeTimesRef.current.shift();

      pointCloud = parsePointCloudData(decompressed, frame.pointCount);

      const downsampleStart = performance.now();
      const inputPoints = new Float32Array(
        pointCloud.points.buffer,
        pointCloud.points.byteOffset,
        pointCloud.points.length
      );
      
      downsampled = downsamplerRef.current.process(inputPoints, pointCloud.pointCount);
      const downsampleTime = performance.now() - downsampleStart;

      (inputPoints as any) = null;
      
      positions = extractPositions(downsampled.points);
      colors = extractColors(downsampled.points);
      const renderedPointCount = downsampled.count;

      (downsampled.points as any) = null;
      (downsampled as any) = null;
      (pointCloud.points as any) = null;
      (pointCloud as any) = null;
      (decompressed as any) = null;

      const renderStart = performance.now();
      setCurrentFrame({
        positions,
        colors,
        pointCount: renderedPointCount,
        frameId,
        timestamp: Date.now(),
      });
      callbacks.onFrame?.(positions, colors, renderedPointCount);

      const renderTime = performance.now() - renderStart;
      renderTimesRef.current.push(renderTime);
      if (renderTimesRef.current.length > 30) renderTimesRef.current.shift();

      incrementReceived(renderedPointCount);
      frameCountRef.current++;
      frameCountForStatsRef.current++;

      let latency = 0;
      if (latencyMeasurementsRef.current.has(frameId)) {
        const sentTimestamp = latencyMeasurementsRef.current.get(frameId)!;
        latency = (Date.now() * 1000 - sentTimestamp) / 1000;
        latencyMeasurementsRef.current.delete(frameId);
      }

      const now = performance.now();
      const frameInterval = now - lastFrameTimeRef.current;
      lastFrameTimeRef.current = now;

      const instantFps = frameInterval > 0 ? 1000 / frameInterval : 0;

      const avgDecodeTime = decodeTimesRef.current.reduce((a, b) => a + b, 0) / decodeTimesRef.current.length;
      const avgRenderTime = renderTimesRef.current.reduce((a, b) => a + b, 0) / renderTimesRef.current.length;

      const compressionRatio = frame.originalSize > 0 ? frame.compressedSize / frame.originalSize : 1;

      const metrics: PerformanceMetrics = {
        timestamp: Date.now(),
        renderFps: Math.round(instantFps * 10) / 10,
        networkFps: streamConfig.targetFps,
        decodeTime: Math.round((avgDecodeTime + downsampleTime) * 10) / 10,
        renderTime: Math.round(avgRenderTime * 10) / 10,
        latency: Math.round(latency),
        bitrate: 0,
        bufferLevel: frameDropControllerRef.current.getBufferLevel(),
        receivedPoints: frame.pointCount,
        renderedPoints: renderedPointCount,
        compressionRatio: Math.round(compressionRatio * 100) / 100,
      };

      addMetrics(metrics);
      callbacks.onMetrics?.(metrics);

      if (bitrateControllerRef.current) {
        const newConfig = bitrateControllerRef.current.update(metrics);
        if (newConfig.targetFps !== streamConfig.targetFps) {
          sendStats(metrics);
        }
      }

    } catch (error) {
      console.error('Error processing frame:', error);
      incrementDropped();
      
      (positions as any) = null;
      (colors as any) = null;
      (downsampled as any) = null;
      (pointCloud as any) = null;
      (decompressed as any) = null;
    }

    processNextFrame(receiveTime);
  }, [callbacks, setCurrentFrame, incrementReceived, incrementDropped, addMetrics, streamConfig.targetFps]);

  const { connect, disconnect, sendJson, isConnected } = useWebSocket({
    onBinaryMessage: handleBinaryMessage,
    onTextMessage: handleTextMessage,
  });

  const sendStats = useCallback((metrics: PerformanceMetrics) => {
    sendJson({
      type: 'stats',
      data: {
        renderFps: metrics.renderFps,
        decodeTime: metrics.decodeTime,
        networkLatency: metrics.latency,
        bufferLevel: metrics.bufferLevel,
        droppedFrames: frameDropControllerRef.current.getDroppedFrames(),
        receivedPoints: metrics.receivedPoints,
        renderedPoints: metrics.renderedPoints,
      },
    });
  }, [sendJson]);

  const startStreaming = useCallback((datasetId: string, config?: Partial<ConfigData>) => {
    if (!isConnected()) {
      connect();
      setTimeout(() => startStreaming(datasetId, config), 1000);
      return;
    }

    const joinConfig = { ...DEFAULT_CLIENT_CONFIG, ...config };
    
    downsamplerRef.current = new PointCloudDownsampler({
      voxelSize: joinConfig.voxelSize,
      mode: joinConfig.downsampleMode,
      targetPointCount: joinConfig.targetPointCount,
    });

    frameDropControllerRef.current.clear();
    lastFrameTimeRef.current = 0;
    frameCountRef.current = 0;
    decodeTimesRef.current = [];
    renderTimesRef.current = [];
    bytesReceivedRef.current = 0;
    frameCountForStatsRef.current = 0;

    sendJson({
      type: 'join',
      data: {
        datasetId,
        config: joinConfig,
      },
    });

    setStreamConfig(joinConfig);

    statsIntervalRef.current = setInterval(() => {
      const metrics = useAppStore.getState().latestMetrics;
      if (metrics && metrics.renderFps > 0) {
        sendStats(metrics);
      }
    }, 1000);

  }, [connect, isConnected, sendJson, setStreamConfig, sendStats]);

  const stopStreaming = useCallback(() => {
    if (statsIntervalRef.current) {
      clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = null;
    }

    sendJson({ type: 'leave' });
    setStreaming(false);
    setCurrentFrame(null);
    reset();
  }, [sendJson, setStreaming, setCurrentFrame, reset]);

  const sendRequest = useCallback((action: string, payload?: any) => {
    sendJson({
      type: 'request',
      data: {
        action,
        requestId: Math.random().toString(36).substr(2, 9),
        payload,
      },
    });
  }, [sendJson]);

  const updateDownsampleConfig = useCallback((config: {
    voxelSize?: number;
    mode?: string;
    targetPointCount?: number;
  }) => {
    if (config.voxelSize !== undefined) {
      downsamplerRef.current.setVoxelSize(config.voxelSize);
    }
    if (config.mode) {
      downsamplerRef.current.setMode(config.mode as any);
    }
    if (config.targetPointCount !== undefined) {
      downsamplerRef.current.setTargetPointCount(config.targetPointCount);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (statsIntervalRef.current) {
        clearInterval(statsIntervalRef.current);
      }
      disconnect();
    };
  }, [disconnect]);

  return {
    connect,
    disconnect,
    startStreaming,
    stopStreaming,
    sendRequest,
    sendStats,
    updateDownsampleConfig,
    isConnected,
    getBufferLevel: () => frameDropControllerRef.current.getBufferLevel(),
    getDropRate: () => frameDropControllerRef.current.getDropRate(),
  };
}
