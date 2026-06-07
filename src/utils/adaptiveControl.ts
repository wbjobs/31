import type { PerformanceMetrics, ConfigData } from '@shared/types.js';

type AdaptiveState = 'IDLE' | 'BUFFERING' | 'STEADY' | 'INCREASING' | 'DECREASING' | 'STALLING';

interface AdaptiveConfig {
  targetFps: number;
  minFps: number;
  maxFps: number;
  minCompression: number;
  maxCompression: number;
  minBufferFrames: number;
  maxBufferFrames: number;
  increaseThreshold: number;
  decreaseThreshold: number;
  latencyThreshold: number;
}

const DEFAULT_CONFIG: AdaptiveConfig = {
  targetFps: 30,
  minFps: 10,
  maxFps: 60,
  minCompression: 1,
  maxCompression: 12,
  minBufferFrames: 3,
  maxBufferFrames: 10,
  increaseThreshold: 1.1,
  decreaseThreshold: 0.8,
  latencyThreshold: 200,
};

interface PIDControllerState {
  integral: number;
  prevError: number;
  kp: number;
  ki: number;
  kd: number;
}

class PIDController {
  private state: PIDControllerState;

  constructor(kp: number = 0.5, ki: number = 0.1, kd: number = 0.05) {
    this.state = {
      integral: 0,
      prevError: 0,
      kp,
      ki,
      kd,
    };
  }

  update(error: number, dt: number): number {
    this.state.integral += error * dt;
    const derivative = (error - this.state.prevError) / dt;
    const output = 
      this.state.kp * error + 
      this.state.ki * this.state.integral + 
      this.state.kd * derivative;
    this.state.prevError = error;
    return output;
  }

  reset(): void {
    this.state.integral = 0;
    this.state.prevError = 0;
  }
}

interface WindowStatistics {
  windowSize: number;
  values: number[];
}

class MovingWindowStats {
  private windows: Map<string, WindowStatistics> = new Map();

  add(name: string, value: number, windowSize: number = 30): void {
    let window = this.windows.get(name);
    if (!window) {
      window = { windowSize, values: [] };
      this.windows.set(name, window);
    }
    window.values.push(value);
    if (window.values.length > window.windowSize) {
      window.values.shift();
    }
  }

  getAverage(name: string): number {
    const window = this.windows.get(name);
    if (!window || window.values.length === 0) return 0;
    return window.values.reduce((a, b) => a + b, 0) / window.values.length;
  }

  getMin(name: string): number {
    const window = this.windows.get(name);
    if (!window || window.values.length === 0) return 0;
    return Math.min(...window.values);
  }

  getMax(name: string): number {
    const window = this.windows.get(name);
    if (!window || window.values.length === 0) return 0;
    return Math.max(...window.values);
  }

  getTrend(name: string): 'increasing' | 'decreasing' | 'stable' {
    const window = this.windows.get(name);
    if (!window || window.values.length < 10) return 'stable';
    
    const firstHalf = window.values.slice(0, Math.floor(window.values.length / 2));
    const secondHalf = window.values.slice(Math.floor(window.values.length / 2));
    const firstAvg = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
    const secondAvg = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;
    
    if (secondAvg > firstAvg * 1.1) return 'increasing';
    if (secondAvg < firstAvg * 0.9) return 'decreasing';
    return 'stable';
  }
}

export class AdaptiveBitrateController {
  private config: AdaptiveConfig;
  private state: AdaptiveState = 'IDLE';
  private stats: MovingWindowStats = new MovingWindowStats();
  private fpsController: PIDController;
  private latencyController: PIDController;
  private lastUpdate: number = 0;
  private currentConfig: ConfigData;

  constructor(initialConfig: ConfigData, customConfig?: Partial<AdaptiveConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...customConfig };
    this.currentConfig = initialConfig;
    this.fpsController = new PIDController(0.3, 0.05, 0.02);
    this.latencyController = new PIDController(0.4, 0.1, 0.05);
    this.lastUpdate = performance.now();
  }

  update(metrics: PerformanceMetrics): ConfigData {
    const now = performance.now();
    const dt = Math.max(0.001, (now - this.lastUpdate) / 1000);
    this.lastUpdate = now;

    this.stats.add('renderFps', metrics.renderFps, 30);
    this.stats.add('latency', metrics.latency, 30);
    this.stats.add('bufferLevel', metrics.bufferLevel, 20);
    this.stats.add('bitrate', metrics.bitrate, 30);

    this.updateState(metrics);
    return this.calculateNewConfig(metrics, dt);
  }

  private updateState(metrics: PerformanceMetrics): void {
    const avgFps = this.stats.getAverage('renderFps');
    const avgLatency = this.stats.getAverage('latency');
    const avgBuffer = this.stats.getAverage('bufferLevel');

    switch (this.state) {
      case 'IDLE':
        this.state = 'BUFFERING';
        break;
      case 'BUFFERING':
        if (avgBuffer >= this.config.minBufferFrames) {
          this.state = 'STEADY';
        }
        break;
      case 'STEADY':
        if (avgFps > this.config.targetFps * this.config.increaseThreshold) {
          this.state = 'INCREASING';
        } else if (avgFps < this.config.targetFps * this.config.decreaseThreshold) {
          this.state = 'DECREASING';
        } else if (avgLatency > this.config.latencyThreshold * 2) {
          this.state = 'STALLING';
        }
        break;
      case 'INCREASING':
        if (avgFps >= this.config.targetFps && avgFps <= this.config.targetFps * this.config.increaseThreshold) {
          this.state = 'STEADY';
        } else if (avgFps < this.config.targetFps * this.config.decreaseThreshold) {
          this.state = 'DECREASING';
        }
        break;
      case 'DECREASING':
        if (avgFps >= this.config.targetFps * 0.95) {
          this.state = 'STEADY';
        } else if (avgLatency > this.config.latencyThreshold * 2 || avgBuffer < 1) {
          this.state = 'STALLING';
        }
        break;
      case 'STALLING':
        if (avgBuffer >= this.config.minBufferFrames && avgLatency < this.config.latencyThreshold) {
          this.state = 'DECREASING';
        }
        break;
    }
  }

  private calculateNewConfig(metrics: PerformanceMetrics, dt: number): ConfigData {
    const avgFps = this.stats.getAverage('renderFps');
    const avgLatency = this.stats.getAverage('latency');
    const avgBuffer = this.stats.getAverage('bufferLevel');
    const fpsTrend = this.stats.getTrend('renderFps');

    const fpsError = this.config.targetFps - avgFps;
    const latencyError = avgLatency - this.config.latencyThreshold;

    const fpsAdjustment = this.fpsController.update(fpsError, dt);
    const latencyAdjustment = this.latencyController.update(latencyError, dt);

    let newFps = this.currentConfig.targetFps;
    let newCompression = this.currentConfig.compressionLevel;

    switch (this.state) {
      case 'BUFFERING':
        newFps = Math.max(this.config.minFps, this.config.targetFps * 0.5);
        newCompression = Math.min(this.config.maxCompression, this.currentConfig.compressionLevel + 2);
        break;
      case 'INCREASING':
        if (fpsTrend === 'increasing' && avgBuffer > this.config.minBufferFrames + 2) {
          newFps = Math.min(this.config.maxFps, this.currentConfig.targetFps * 1.1);
          newCompression = Math.max(this.config.minCompression, this.currentConfig.compressionLevel - 1);
        }
        break;
      case 'DECREASING':
        if (fpsTrend === 'decreasing' || avgLatency > this.config.latencyThreshold) {
          newFps = Math.max(this.config.minFps, this.currentConfig.targetFps * 0.8);
          newCompression = Math.min(this.config.maxCompression, this.currentConfig.compressionLevel + 1);
        }
        break;
      case 'STALLING':
        newFps = Math.max(this.config.minFps, this.currentConfig.targetFps * 0.5);
        newCompression = Math.min(this.config.maxCompression, this.currentConfig.compressionLevel + 3);
        break;
      case 'STEADY':
        newFps += fpsAdjustment * 0.5;
        newCompression -= latencyAdjustment * 0.1;
        newFps = Math.max(this.config.minFps, Math.min(this.config.maxFps, newFps));
        newCompression = Math.max(this.config.minCompression, Math.min(this.config.maxCompression, newCompression));
        break;
    }

    if (avgBuffer < this.config.minBufferFrames) {
      newFps = Math.max(this.config.minFps, newFps * 0.7);
    } else if (avgBuffer > this.config.maxBufferFrames) {
      newFps = Math.min(this.config.maxFps, newFps * 1.2);
    }

    this.currentConfig = {
      ...this.currentConfig,
      targetFps: Math.round(newFps),
      compressionLevel: Math.round(newCompression),
    };

    return this.currentConfig;
  }

  getState(): AdaptiveState {
    return this.state;
  }

  reset(): void {
    this.state = 'IDLE';
    this.fpsController.reset();
    this.latencyController.reset();
  }

  getStats() {
    return {
      avgFps: this.stats.getAverage('renderFps'),
      avgLatency: this.stats.getAverage('latency'),
      avgBuffer: this.stats.getAverage('bufferLevel'),
      avgBitrate: this.stats.getAverage('bitrate'),
      fpsTrend: this.stats.getTrend('renderFps'),
      state: this.state,
    };
  }
}

export class FrameDropController {
  private maxBufferSize: number = 30;
  private minBufferSize: number = 3;
  private frameBuffer: Map<number, any> = new Map();
  private lastFrameId: number = -1;
  private droppedFrames: number = 0;
  private totalFrames: number = 0;

  constructor(maxBufferSize: number = 30) {
    this.maxBufferSize = maxBufferSize;
  }

  addFrame(frameId: number, frame: any): boolean {
    this.totalFrames++;
    
    if (frameId <= this.lastFrameId) {
      return false;
    }

    if (this.frameBuffer.size >= this.maxBufferSize) {
      const oldestKey = Math.min(...this.frameBuffer.keys());
      this.frameBuffer.delete(oldestKey);
      this.droppedFrames++;
    }

    this.frameBuffer.set(frameId, frame);
    return true;
  }

  getNextFrame(): { frameId: number; frame: any } | null {
    const nextFrameId = this.lastFrameId + 1;
    const frame = this.frameBuffer.get(nextFrameId);
    
    if (frame) {
      this.frameBuffer.delete(nextFrameId);
      this.lastFrameId = nextFrameId;
      return { frameId: nextFrameId, frame };
    }

    if (this.frameBuffer.size > this.minBufferSize * 2) {
      const keys = Array.from(this.frameBuffer.keys()).sort((a, b) => a - b);
      const skipCount = Math.floor(keys.length / 2);
      for (let i = 0; i < skipCount; i++) {
        this.frameBuffer.delete(keys[i]);
        this.droppedFrames++;
      }
      this.lastFrameId = keys[skipCount] - 1;
      return this.getNextFrame();
    }

    return null;
  }

  getBufferLevel(): number {
    return this.frameBuffer.size;
  }

  getDroppedFrames(): number {
    return this.droppedFrames;
  }

  getDropRate(): number {
    return this.totalFrames > 0 ? this.droppedFrames / this.totalFrames : 0;
  }

  hasFrame(frameId: number): boolean {
    return this.frameBuffer.has(frameId);
  }

  clear(): void {
    this.frameBuffer.clear();
    this.lastFrameId = -1;
  }
}
