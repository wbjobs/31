import type { StatsData, ConfigData, PerformanceMetrics } from '../../shared/types.js';
import type { FrameScheduler } from '../pointcloud/FrameScheduler.js';

interface ControllerState {
  phase: 'ramp_up' | 'stable' | 'ramp_down' | 'emergency';
  consecutiveLowFps: number;
  consecutiveHighFps: number;
  lastAdjustment: number;
}

export class ServerBitrateController {
  private clientId: string;
  private config: ConfigData;
  private scheduler: FrameScheduler | null = null;
  private state: ControllerState = {
    phase: 'stable',
    consecutiveLowFps: 0,
    consecutiveHighFps: 0,
    lastAdjustment: 0,
  };
  private statsHistory: StatsData[] = [];
  private maxHistory: number = 60;
  private minFps: number = 15;
  private maxFps: number = 60;
  private minCompression: number = 1;
  private maxCompression: number = 12;
  private adjustmentCooldown: number = 2000;
  private targetLatency: number = 100;
  private emergencyLatency: number = 300;

  constructor(clientId: string, initialConfig: ConfigData) {
    this.clientId = clientId;
    this.config = { ...initialConfig };
  }

  setScheduler(scheduler: FrameScheduler): void {
    this.scheduler = scheduler;
  }

  updateClientStats(stats: StatsData): ConfigData {
    this.statsHistory.push(stats);
    if (this.statsHistory.length > this.maxHistory) {
      this.statsHistory.shift();
    }

    this.evaluateState(stats);
    const newConfig = this.calculateNewConfig(stats);
    
    if (newConfig.targetFps !== this.config.targetFps || 
        newConfig.compressionLevel !== this.config.compressionLevel ||
        newConfig.maxPointsPerFrame !== this.config.maxPointsPerFrame) {
      this.applyConfig(newConfig);
    }

    return this.config;
  }

  private evaluateState(stats: StatsData): void {
    const now = Date.now();
    
    if (stats.renderFps < this.minFps) {
      this.state.consecutiveLowFps++;
      this.state.consecutiveHighFps = 0;
    } else if (stats.renderFps > this.config.targetFps * 1.1) {
      this.state.consecutiveHighFps++;
      this.state.consecutiveLowFps = 0;
    } else {
      this.state.consecutiveLowFps = 0;
      this.state.consecutiveHighFps = 0;
    }

    if (stats.networkLatency > this.emergencyLatency || stats.bufferLevel < 1) {
      this.state.phase = 'emergency';
    } else if (this.state.consecutiveLowFps >= 3) {
      this.state.phase = 'ramp_down';
    } else if (this.state.consecutiveHighFps >= 5) {
      this.state.phase = 'ramp_up';
    } else {
      this.state.phase = 'stable';
    }

    this.state.lastAdjustment = now;
  }

  private calculateNewConfig(stats: StatsData): ConfigData {
    const now = Date.now();
    if (now - this.state.lastAdjustment < this.adjustmentCooldown && this.state.phase !== 'emergency') {
      return this.config;
    }

    let newFps = this.config.targetFps;
    let newCompression = this.config.compressionLevel;
    let newMaxPoints = this.config.maxPointsPerFrame;

    const avgFps = this.getAverageStats('renderFps', 10);
    const avgLatency = this.getAverageStats('networkLatency', 10);

    switch (this.state.phase) {
      case 'emergency':
        newFps = Math.max(this.minFps, this.config.targetFps * 0.5);
        newCompression = Math.min(this.maxCompression, this.config.compressionLevel + 3);
        newMaxPoints = Math.max(20000, Math.floor(this.config.maxPointsPerFrame * 0.5));
        break;
      case 'ramp_down':
        if (avgFps < this.config.targetFps * 0.7) {
          newFps = Math.max(this.minFps, Math.floor(this.config.targetFps * 0.8));
          newCompression = Math.min(this.maxCompression, this.config.compressionLevel + 1);
        }
        if (avgLatency > this.targetLatency * 1.5) {
          newMaxPoints = Math.max(20000, Math.floor(this.config.maxPointsPerFrame * 0.8));
        }
        break;
      case 'ramp_up':
        if (avgFps > this.config.targetFps * 1.1 && avgLatency < this.targetLatency) {
          newFps = Math.min(this.maxFps, Math.floor(this.config.targetFps * 1.1));
          newCompression = Math.max(this.minCompression, this.config.compressionLevel - 1);
          newMaxPoints = Math.min(100000, Math.floor(this.config.maxPointsPerFrame * 1.1));
        }
        break;
      case 'stable':
        if (stats.bufferLevel < 3) {
          newFps = Math.max(this.minFps, Math.floor(this.config.targetFps * 0.9));
        } else if (stats.bufferLevel > 10) {
          newFps = Math.min(this.maxFps, Math.floor(this.config.targetFps * 1.05));
        }
        break;
    }

    return {
      ...this.config,
      targetFps: newFps,
      compressionLevel: newCompression,
      maxPointsPerFrame: newMaxPoints,
    };
  }

  private applyConfig(newConfig: ConfigData): void {
    this.config = newConfig;
    
    if (this.scheduler) {
      this.scheduler.setConfig({
        targetFps: newConfig.targetFps,
        compressionLevel: newConfig.compressionLevel,
        maxPointsPerFrame: newConfig.maxPointsPerFrame,
        enableFrameSkip: true,
      });
    }

    console.log(`[${this.clientId}] Config updated:`, {
      fps: newConfig.targetFps,
      compression: newConfig.compressionLevel,
      maxPoints: newConfig.maxPointsPerFrame,
      phase: this.state.phase,
    });
  }

  private getAverageStats(key: keyof StatsData, window: number): number {
    const recent = this.statsHistory.slice(-window);
    if (recent.length === 0) return 0;
    return recent.reduce((sum, s) => sum + (s[key] as number), 0) / recent.length;
  }

  getConfig(): ConfigData {
    return { ...this.config };
  }

  getState() {
    return {
      ...this.state,
      avgFps: this.getAverageStats('renderFps', 10),
      avgLatency: this.getAverageStats('networkLatency', 10),
      avgBuffer: this.getAverageStats('bufferLevel', 10),
    };
  }

  setTargetFps(fps: number): void {
    this.config.targetFps = Math.max(this.minFps, Math.min(this.maxFps, fps));
    this.applyConfig(this.config);
  }

  setMaxPointsPerFrame(count: number): void {
    this.config.maxPointsPerFrame = Math.max(10000, Math.min(200000, count));
    this.applyConfig(this.config);
  }

  reset(): void {
    this.state = {
      phase: 'stable',
      consecutiveLowFps: 0,
      consecutiveHighFps: 0,
      lastAdjustment: 0,
    };
    this.statsHistory = [];
  }

  static convertToMetrics(stats: StatsData, config: ConfigData): PerformanceMetrics {
    return {
      timestamp: Date.now(),
      renderFps: stats.renderFps,
      networkFps: config.targetFps,
      decodeTime: stats.decodeTime,
      renderTime: 0,
      latency: stats.networkLatency,
      bitrate: 0,
      bufferLevel: stats.bufferLevel,
      receivedPoints: stats.receivedPoints,
      renderedPoints: stats.renderedPoints,
      compressionRatio: 0,
    };
  }
}
