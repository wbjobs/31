import type { DownsampleMode } from '@shared/types.js';

interface VoxelKey {
  x: number;
  y: number;
  z: number;
}

interface VoxelAccumulator {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  count: number;
}

function voxelKeyToNumber(key: VoxelKey): number {
  const shift = 1024;
  return (key.x + shift) * (shift * 2) * (shift * 2) + 
         (key.y + shift) * (shift * 2) + 
         (key.z + shift);
}

export function downsampleVoxel(
  points: Float32Array,
  pointCount: number,
  voxelSize: number
): Float32Array {
  if (voxelSize <= 0 || pointCount <= 0) {
    return points.slice(0, pointCount * 6);
  }

  const voxelMap = new Map<number, VoxelAccumulator>();
  const invVoxelSize = 1 / voxelSize;

  for (let i = 0; i < pointCount; i++) {
    const x = points[i * 6];
    const y = points[i * 6 + 1];
    const z = points[i * 6 + 2];
    const r = points[i * 6 + 3];
    const g = points[i * 6 + 4];
    const b = points[i * 6 + 5];

    const voxelX = Math.floor(x * invVoxelSize);
    const voxelY = Math.floor(y * invVoxelSize);
    const voxelZ = Math.floor(z * invVoxelSize);

    const key = voxelKeyToNumber({ x: voxelX, y: voxelY, z: voxelZ });
    const existing = voxelMap.get(key);

    if (existing) {
      existing.x += x;
      existing.y += y;
      existing.z += z;
      existing.r += r;
      existing.g += g;
      existing.b += b;
      existing.count++;
    } else {
      voxelMap.set(key, { x, y, z, r, g, b, count: 1 });
    }
  }

  const resultCount = voxelMap.size;
  const result = new Float32Array(resultCount * 6);
  let index = 0;

  for (const accumulator of voxelMap.values()) {
    const invCount = 1 / accumulator.count;
    result[index] = accumulator.x * invCount;
    result[index + 1] = accumulator.y * invCount;
    result[index + 2] = accumulator.z * invCount;
    result[index + 3] = accumulator.r * invCount;
    result[index + 4] = accumulator.g * invCount;
    result[index + 5] = accumulator.b * invCount;
    index += 6;
  }

  return result;
}

export function downsampleRandom(
  points: Float32Array,
  pointCount: number,
  targetCount: number
): Float32Array {
  if (targetCount >= pointCount || targetCount <= 0) {
    return points.slice(0, pointCount * 6);
  }

  const result = new Float32Array(targetCount * 6);
  const step = pointCount / targetCount;

  for (let i = 0; i < targetCount; i++) {
    const sourceIndex = Math.floor(i * step);
    const sourceStart = sourceIndex * 6;
    const targetStart = i * 6;
    
    result[targetStart] = points[sourceStart];
    result[targetStart + 1] = points[sourceStart + 1];
    result[targetStart + 2] = points[sourceStart + 2];
    result[targetStart + 3] = points[sourceStart + 3];
    result[targetStart + 4] = points[sourceStart + 4];
    result[targetStart + 5] = points[sourceStart + 5];
  }

  return result;
}

export function downsampleUniform(
  points: Float32Array,
  pointCount: number,
  targetCount: number
): Float32Array {
  if (targetCount >= pointCount || targetCount <= 0) {
    return points.slice(0, pointCount * 6);
  }

  const result = new Float32Array(targetCount * 6);
  const indices = new Set<number>();
  
  while (indices.size < targetCount) {
    indices.add(Math.floor(Math.random() * pointCount));
  }

  let targetIdx = 0;
  for (const sourceIdx of indices) {
    const sourceStart = sourceIdx * 6;
    const targetStart = targetIdx * 6;
    
    result[targetStart] = points[sourceStart];
    result[targetStart + 1] = points[sourceStart + 1];
    result[targetStart + 2] = points[sourceStart + 2];
    result[targetStart + 3] = points[sourceStart + 3];
    result[targetStart + 4] = points[sourceStart + 4];
    result[targetStart + 5] = points[sourceStart + 5];
    targetIdx++;
  }

  return result;
}

export class PointCloudDownsampler {
  protected voxelSize: number = 0.01;
  private mode: DownsampleMode = 'voxel';
  private targetPointCount: number = 50000;

  constructor(options?: {
    voxelSize?: number;
    mode?: DownsampleMode;
    targetPointCount?: number;
  }) {
    if (options?.voxelSize !== undefined) this.voxelSize = options.voxelSize;
    if (options?.mode) this.mode = options.mode;
    if (options?.targetPointCount) this.targetPointCount = options.targetPointCount;
  }

  setVoxelSize(size: number): void {
    this.voxelSize = Math.max(0.001, size);
  }

  setMode(mode: DownsampleMode): void {
    this.mode = mode;
  }

  setTargetPointCount(count: number): void {
    this.targetPointCount = Math.max(1000, count);
  }

  process(
    points: Float32Array,
    pointCount: number
  ): { points: Float32Array; count: number } {
    let resultPoints: Float32Array;
    let resultCount: number;

    switch (this.mode) {
      case 'voxel':
        resultPoints = downsampleVoxel(points, pointCount, this.voxelSize);
        resultCount = resultPoints.length / 6;
        break;
      case 'random':
        resultPoints = downsampleRandom(points, pointCount, this.targetPointCount);
        resultCount = this.targetPointCount;
        break;
      case 'none':
      default:
        resultPoints = points.slice(0, pointCount * 6);
        resultCount = pointCount;
        break;
    }

    return { points: resultPoints, count: resultCount };
  }
}

export class AdaptiveDownsampler extends PointCloudDownsampler {
  private currentFps: number = 30;
  private targetFps: number = 30;
  private minVoxelSize: number = 0.005;
  private maxVoxelSize: number = 0.1;

  updateFps(currentFps: number, targetFps: number): void {
    this.currentFps = currentFps;
    this.targetFps = targetFps;
  }

  adaptiveProcess(
    points: Float32Array,
    pointCount: number
  ): { points: Float32Array; count: number; adjusted: boolean } {
    if (this.currentFps >= this.targetFps * 0.9) {
      if (this.voxelSize > this.minVoxelSize) {
        this.voxelSize = Math.max(this.minVoxelSize, this.voxelSize * 0.95);
      }
      return { ...this.process(points, pointCount), adjusted: true };
    }
    
    if (this.currentFps < this.targetFps * 0.7) {
      if (this.voxelSize < this.maxVoxelSize) {
        this.voxelSize = Math.min(this.maxVoxelSize, this.voxelSize * 1.1);
      }
      return { ...this.process(points, pointCount), adjusted: true };
    }

    return { ...this.process(points, pointCount), adjusted: false };
  }
}
