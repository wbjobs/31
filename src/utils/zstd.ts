import { ZstdCodec } from 'zstd-codec';

let codecInstance: any = null;
let initPromise: Promise<void> | null = null;

async function ensureInitialized(): Promise<void> {
  if (codecInstance) return;
  
  if (!initPromise) {
    initPromise = new Promise((resolve, reject) => {
      try {
        ZstdCodec.run((zstd: any) => {
          codecInstance = new zstd.Simple();
          resolve();
        });
      } catch (error) {
        reject(error);
      }
    });
  }
  
  await initPromise;
}

export async function decompress(data: Uint8Array): Promise<Uint8Array> {
  await ensureInitialized();
  
  try {
    const result = codecInstance.decompress(data);
    if (!result) {
      throw new Error('Decompression failed: returned null');
    }
    return result;
  } catch (error) {
    console.warn('ZSTD decompression failed, returning raw data:', error);
    return data;
  }
}

export async function compress(data: Uint8Array, level: number = 3): Promise<Uint8Array> {
  await ensureInitialized();
  
  try {
    const result = codecInstance.compress(data, level);
    if (!result) {
      throw new Error('Compression failed: returned null');
    }
    return result;
  } catch (error) {
    console.warn('ZSTD compression failed, returning raw data:', error);
    return data;
  }
}

export const ZstdFrontend = {
  decompress,
  compress,
  ensureInitialized,
};

export default ZstdFrontend;
