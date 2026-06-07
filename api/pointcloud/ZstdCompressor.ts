import * as zstd from '@mongodb-js/zstd';
import type { CompressionStats } from '../types.js';

export class ZstdCompressor {
  private compressionLevel: number;
  private stats: CompressionStats[] = [];
  private maxStatsHistory: number = 100;

  constructor(compressionLevel: number = 3) {
    this.compressionLevel = Math.max(1, Math.min(22, compressionLevel));
  }

  setCompressionLevel(level: number): void {
    this.compressionLevel = Math.max(1, Math.min(22, level));
  }

  getCompressionLevel(): number {
    return this.compressionLevel;
  }

  async trainDictionary(_samples: Buffer[], _maxDictSize: number = 100000): Promise<void> {
    console.warn('Dictionary training not supported in current zstd version');
  }

  async compress(data: Buffer): Promise<{ data: Buffer; stats: CompressionStats }> {
    const startTime = Date.now();
    const originalSize = data.length;

    let compressed: Buffer;
    try {
      compressed = await zstd.compress(data, this.compressionLevel);
    } catch (error) {
      console.error('Compression failed:', error);
      compressed = data;
    }

    const compressionTime = Date.now() - startTime;
    const stats: CompressionStats = {
      originalSize,
      compressedSize: compressed.length,
      compressionTime,
      ratio: originalSize > 0 ? compressed.length / originalSize : 1,
    };

    this.addStats(stats);
    return { data: compressed, stats };
  }

  async decompress(data: Buffer): Promise<Buffer> {
    try {
      return await zstd.decompress(data);
    } catch (error) {
      console.error('Decompression failed:', error);
      return data;
    }
  }

  private addStats(stats: CompressionStats): void {
    this.stats.push(stats);
    if (this.stats.length > this.maxStatsHistory) {
      this.stats.shift();
    }
  }

  getAverageStats(): CompressionStats {
    if (this.stats.length === 0) {
      return {
        originalSize: 0,
        compressedSize: 0,
        compressionTime: 0,
        ratio: 1,
      };
    }

    const sum = this.stats.reduce((acc, s) => ({
      originalSize: acc.originalSize + s.originalSize,
      compressedSize: acc.compressedSize + s.compressedSize,
      compressionTime: acc.compressionTime + s.compressionTime,
      ratio: acc.ratio + s.ratio,
    }), { originalSize: 0, compressedSize: 0, compressionTime: 0, ratio: 0 });

    return {
      originalSize: sum.originalSize / this.stats.length,
      compressedSize: sum.compressedSize / this.stats.length,
      compressionTime: sum.compressionTime / this.stats.length,
      ratio: sum.ratio / this.stats.length,
    };
  }

  getRecentStats(count: number = 10): CompressionStats[] {
    return this.stats.slice(-count);
  }

  resetStats(): void {
    this.stats = [];
  }
}
