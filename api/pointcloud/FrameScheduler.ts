import type { PointCloudReader } from './PointCloudReader.js';
import type { ZstdCompressor } from './ZstdCompressor.js';
import type { FrameData } from '../types.js';
import { buildFrameHeader } from '../../shared/protocol.js';

export interface SchedulerConfig {
  targetFps: number;
  compressionLevel: number;
  maxPointsPerFrame: number;
  enableFrameSkip: boolean;
}

export interface FrameSchedulerStats {
  framesSent: number;
  framesSkipped: number;
  currentFps: number;
  avgCompressionTime: number;
  avgCompressionRatio: number;
}

export type FrameCallback = (frameData: Uint8Array, frameId: number) => void;

export class FrameScheduler {
  private reader: PointCloudReader;
  private compressor: ZstdCompressor;
  private datasetId: string;
  private frameIndex: number = 0;
  private config: SchedulerConfig;
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning: boolean = false;
  private callbacks: Set<FrameCallback> = new Set();
  private stats: FrameSchedulerStats = {
    framesSent: 0,
    framesSkipped: 0,
    currentFps: 0,
    avgCompressionTime: 0,
    avgCompressionRatio: 0,
  };
  private lastFrameTime: number = 0;
  private fpsWindow: number[] = [];
  private keyFrameInterval: number = 30;

  constructor(
    reader: PointCloudReader,
    compressor: ZstdCompressor,
    datasetId: string,
    config: SchedulerConfig
  ) {
    this.reader = reader;
    this.compressor = compressor;
    this.datasetId = datasetId;
    this.config = config;
    this.compressor.setCompressionLevel(config.compressionLevel);
  }

  start(): void {
    if (this.isRunning) return;
    
    this.isRunning = true;
    this.scheduleNextFrame();
    console.log(`FrameScheduler started for dataset: ${this.datasetId} at ${this.config.targetFps} fps`);
  }

  stop(): void {
    this.isRunning = false;
    if (this.intervalId) {
      clearTimeout(this.intervalId);
      this.intervalId = null;
    }
    console.log(`FrameScheduler stopped for dataset: ${this.datasetId}`);
  }

  setConfig(config: Partial<SchedulerConfig>): void {
    this.config = { ...this.config, ...config };
    
    if (config.compressionLevel !== undefined) {
      this.compressor.setCompressionLevel(config.compressionLevel);
    }
    
    if (this.isRunning && config.targetFps !== undefined) {
      this.restart();
    }
  }

  getConfig(): SchedulerConfig {
    return { ...this.config };
  }

  getStats(): FrameSchedulerStats {
    const avgFps = this.fpsWindow.length > 0 
      ? this.fpsWindow.reduce((a, b) => a + b, 0) / this.fpsWindow.length 
      : 0;
    
    const compStats = this.compressor.getAverageStats();
    
    return {
      ...this.stats,
      currentFps: Math.round(avgFps * 10) / 10,
      avgCompressionTime: compStats.compressionTime,
      avgCompressionRatio: compStats.ratio,
    };
  }

  getFrameIndex(): number {
    return this.frameIndex;
  }

  addCallback(callback: FrameCallback): void {
    this.callbacks.add(callback);
  }

  removeCallback(callback: FrameCallback): void {
    this.callbacks.delete(callback);
  }

  private restart(): void {
    if (this.intervalId) {
      clearTimeout(this.intervalId);
      this.intervalId = null;
    }
    if (this.isRunning) {
      this.scheduleNextFrame();
    }
  }

  private scheduleNextFrame(): void {
    if (!this.isRunning) return;

    const frameInterval = 1000 / this.config.targetFps;
    const now = Date.now();
    const delay = Math.max(0, this.lastFrameTime + frameInterval - now);

    this.intervalId = setTimeout(() => {
      this.processFrame().catch(err => {
        console.error('Error processing frame:', err);
      }).finally(() => {
        this.scheduleNextFrame();
      });
    }, delay);
  }

  private async processFrame(): Promise<void> {
    if (!this.isRunning) return;

    const frameStartTime = Date.now();
    const frameData = this.reader.getFrame(this.datasetId, this.frameIndex);

    if (!frameData) {
      console.warn(`Frame ${this.frameIndex} not found, skipping`);
      this.frameIndex++;
      this.stats.framesSkipped++;
      return;
    }

    const limitedFrame = this.limitPoints(frameData);
    const isKeyFrame = this.frameIndex % this.keyFrameInterval === 0;

    const { data: compressedData, stats } = await this.compressor.compress(limitedFrame.points);

    const header = buildFrameHeader(
      this.frameIndex,
      Date.now() * 1000,
      limitedFrame.points.length,
      compressedData.length,
      limitedFrame.pointCount,
      isKeyFrame
    );

    const fullFrame = new Uint8Array(header.length + compressedData.length);
    fullFrame.set(header, 0);
    fullFrame.set(new Uint8Array(compressedData.buffer, compressedData.byteOffset, compressedData.length), header.length);

    this.notifyCallbacks(fullFrame, this.frameIndex);

    const frameTime = Date.now() - frameStartTime;
    this.updateFpsStats(frameTime);

    this.stats.framesSent++;
    this.lastFrameTime = Date.now();
    this.frameIndex++;
  }

  private limitPoints(frame: FrameData): FrameData {
    if (frame.pointCount <= this.config.maxPointsPerFrame) {
      return frame;
    }

    const targetCount = this.config.maxPointsPerFrame;
    const step = Math.floor(frame.pointCount / targetCount);
    const limitedBuffer = Buffer.alloc(targetCount * 24);

    let targetIdx = 0;
    for (let i = 0; i < targetCount; i++) {
      const sourceIdx = i * step * 24;
      limitedBuffer.writeFloatLE(frame.points.readFloatLE(sourceIdx), targetIdx);
      limitedBuffer.writeFloatLE(frame.points.readFloatLE(sourceIdx + 4), targetIdx + 4);
      limitedBuffer.writeFloatLE(frame.points.readFloatLE(sourceIdx + 8), targetIdx + 8);
      limitedBuffer.writeFloatLE(frame.points.readFloatLE(sourceIdx + 12), targetIdx + 12);
      limitedBuffer.writeFloatLE(frame.points.readFloatLE(sourceIdx + 16), targetIdx + 16);
      limitedBuffer.writeFloatLE(frame.points.readFloatLE(sourceIdx + 20), targetIdx + 20);
      targetIdx += 24;
    }

    return {
      ...frame,
      pointCount: targetCount,
      points: limitedBuffer,
    };
  }

  private notifyCallbacks(frameData: Uint8Array, frameId: number): void {
    for (const callback of this.callbacks) {
      try {
        callback(frameData, frameId);
      } catch (err) {
        console.error('Error in frame callback:', err);
      }
    }
  }

  private updateFpsStats(frameTime: number): void {
    const instantFps = 1000 / Math.max(1, frameTime);
    this.fpsWindow.push(instantFps);
    if (this.fpsWindow.length > 30) {
      this.fpsWindow.shift();
    }
  }

  reset(): void {
    this.frameIndex = 0;
    this.stats = {
      framesSent: 0,
      framesSkipped: 0,
      currentFps: 0,
      avgCompressionTime: 0,
      avgCompressionRatio: 0,
    };
    this.fpsWindow = [];
    this.lastFrameTime = 0;
  }

  sendKeyFrame(): Promise<void> {
    const currentIndex = this.frameIndex;
    this.frameIndex = Math.max(0, currentIndex - (currentIndex % this.keyFrameInterval));
    return this.processFrame();
  }

  destroy(): void {
    this.stop();
    this.callbacks.clear();
  }
}
