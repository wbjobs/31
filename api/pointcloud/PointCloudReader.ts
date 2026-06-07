import * as fs from 'fs';
import * as path from 'path';
import type { DatasetInfo } from '../../shared/types.js';
import type { FrameData, DatasetFile, Dataset } from '../types.js';

export class PointCloudReader {
  private dataDir: string;
  private datasets: Map<string, Dataset> = new Map();
  private frameCache: Map<string, Map<number, FrameData>> = new Map();
  private maxCacheSize: number = 100;

  constructor(dataDir: string) {
    this.dataDir = path.resolve(dataDir);
    this.initializeDatasets();
  }

  private initializeDatasets(): void {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
      console.log(`Created data directory: ${this.dataDir}`);
      return;
    }

    const entries = fs.readdirSync(this.dataDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        this.loadDataset(entry.name);
      }
    }

    console.log(`Loaded ${this.datasets.size} datasets`);
  }

  private loadDataset(datasetName: string): void {
    const datasetPath = path.join(this.dataDir, datasetName);
    const files = fs.readdirSync(datasetPath)
      .filter(f => f.endsWith('.bin'))
      .sort((a, b) => {
        const numA = parseInt(a.match(/\d+/)?.[0] || '0');
        const numB = parseInt(b.match(/\d+/)?.[0] || '0');
        return numA - numB;
      });

    if (files.length === 0) return;

    const datasetFiles: DatasetFile[] = files.map((file, index) => ({
      path: path.join(datasetPath, file),
      name: file,
      size: fs.statSync(path.join(datasetPath, file)).size,
      index,
    }));

    const firstFrame = this.readFrameFile(datasetFiles[0].path);
    const totalPoints = firstFrame ? firstFrame.pointCount * datasetFiles.length : 0;

    const info: DatasetInfo = {
      id: datasetName,
      name: datasetName,
      frameCount: datasetFiles.length,
      totalPoints,
      frameRate: 30,
    };

    const dataset: Dataset = {
      id: datasetName,
      name: datasetName,
      info,
      files: datasetFiles,
      preloadedFrames: new Map(),
    };

    this.datasets.set(datasetName, dataset);
    this.frameCache.set(datasetName, new Map());
  }

  private readFrameFile(filePath: string): FrameData | null {
    try {
      const buffer = fs.readFileSync(filePath);
      
      if (buffer.length < 4) {
        console.warn(`Invalid frame file: ${filePath} (too small)`);
        return null;
      }

      const pointCount = buffer.readUInt32LE(0);
      const expectedSize = 4 + pointCount * 24;
      
      if (buffer.length < expectedSize) {
        console.warn(`Corrupted frame file: ${filePath} (expected ${expectedSize} bytes, got ${buffer.length})`);
        return null;
      }

      return {
        frameId: 0,
        pointCount,
        points: buffer.slice(4, expectedSize),
        timestamp: 0,
        isKeyFrame: false,
        fileIndex: 0,
      };
    } catch (error) {
      console.error(`Error reading frame file ${filePath}:`, error);
      return null;
    }
  }

  getDatasets(): DatasetInfo[] {
    return Array.from(this.datasets.values()).map(d => d.info);
  }

  getDataset(datasetId: string): Dataset | undefined {
    return this.datasets.get(datasetId);
  }

  getFrame(datasetId: string, frameIndex: number): FrameData | null {
    const dataset = this.datasets.get(datasetId);
    if (!dataset) return null;

    if (frameIndex < 0 || frameIndex >= dataset.files.length) {
      frameIndex = frameIndex % dataset.files.length;
      if (frameIndex < 0) frameIndex += dataset.files.length;
    }

    const cache = this.frameCache.get(datasetId);
    if (cache?.has(frameIndex)) {
      const cached = cache.get(frameIndex)!;
      return { ...cached, timestamp: Date.now() };
    }

    const file = dataset.files[frameIndex];
    const frameData = this.readFrameFile(file.path);
    
    if (frameData) {
      frameData.frameId = frameIndex;
      frameData.fileIndex = frameIndex;
      frameData.isKeyFrame = frameIndex % 30 === 0;
      frameData.timestamp = Date.now();

      if (cache) {
        if (cache.size >= this.maxCacheSize) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey !== undefined) {
            cache.delete(oldestKey);
          }
        }
        cache.set(frameIndex, frameData);
      }
    }

    return frameData;
  }

  getFrameCount(datasetId: string): number {
    return this.datasets.get(datasetId)?.files.length || 0;
  }

  preloadDataset(datasetId: string, startFrame: number = 0, count: number = 30): Promise<void> {
    return new Promise((resolve) => {
      const dataset = this.datasets.get(datasetId);
      if (!dataset) {
        resolve();
        return;
      }

      const endFrame = Math.min(startFrame + count, dataset.files.length);
      for (let i = startFrame; i < endFrame; i++) {
        this.getFrame(datasetId, i);
      }
      
      resolve();
    });
  }

  clearCache(datasetId?: string): void {
    if (datasetId) {
      this.frameCache.get(datasetId)?.clear();
    } else {
      this.frameCache.forEach(cache => cache.clear());
    }
  }

  refreshDatasets(): void {
    this.datasets.clear();
    this.frameCache.clear();
    this.initializeDatasets();
  }
}
