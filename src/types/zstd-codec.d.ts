declare module 'zstd-codec' {
  export interface ZstdCodecModule {
    Simple: new () => {
      compress(content_bytes: Uint8Array, compression_level?: number): Uint8Array | null;
      decompress(compressed_bytes: Uint8Array): Uint8Array | null;
    };
  }

  export const ZstdCodec: {
    run(callback: (zstd: ZstdCodecModule) => void): void;
  };
}
