import { 
  MAGIC_NUMBER, 
  PROTOCOL_VERSION, 
  HEADER_SIZE, 
  FrameFlags,
  type CompressedFrame,
  type PointCloudFrame 
} from './types.js';

export function parseFrameHeader(buffer: Uint8Array): Omit<CompressedFrame, 'data'> | null {
  if (buffer.length < HEADER_SIZE) {
    return null;
  }

  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const magic = view.getUint16(0, true);
  
  if (magic !== MAGIC_NUMBER) {
    console.warn(`Invalid magic number: expected ${MAGIC_NUMBER.toString(16)}, got ${magic.toString(16)}`);
    return null;
  }

  const version = view.getUint8(2);
  if (version !== PROTOCOL_VERSION) {
    console.warn(`Unsupported protocol version: ${version}`);
    return null;
  }

  return {
    magic,
    version,
    frameId: view.getUint32(3, true),
    timestamp: Number(view.getBigUint64(7, true)),
    originalSize: view.getUint32(15, true),
    compressedSize: view.getUint32(19, true),
    pointCount: view.getUint32(23, true),
    flags: view.getUint8(26),
  };
}

export function parseCompressedFrame(buffer: Uint8Array): CompressedFrame | null {
  const header = parseFrameHeader(buffer);
  if (!header) return null;

  const totalSize = HEADER_SIZE + header.compressedSize;
  if (buffer.length < totalSize) {
    console.warn(`Incomplete frame: need ${totalSize} bytes, got ${buffer.length}`);
    return null;
  }

  return {
    ...header,
    data: buffer.slice(HEADER_SIZE, HEADER_SIZE + header.compressedSize),
  };
}

export function buildFrameHeader(
  frameId: number,
  timestamp: number,
  originalSize: number,
  compressedSize: number,
  pointCount: number,
  isKeyFrame: boolean = false
): Uint8Array {
  const buffer = new Uint8Array(HEADER_SIZE);
  const view = new DataView(buffer.buffer);

  view.setUint16(0, MAGIC_NUMBER, true);
  view.setUint8(2, PROTOCOL_VERSION);
  view.setUint32(3, frameId, true);
  view.setBigUint64(7, BigInt(timestamp), true);
  view.setUint32(15, originalSize, true);
  view.setUint32(19, compressedSize, true);
  view.setUint32(23, pointCount, true);
  view.setUint8(26, isKeyFrame ? FrameFlags.KEY_FRAME : 0);

  return buffer;
}

export function isKeyFrame(frame: CompressedFrame): boolean {
  return (frame.flags & FrameFlags.KEY_FRAME) !== 0;
}

export function parsePointCloudData(
  buffer: Uint8Array,
  pointCount: number
): PointCloudFrame {
  const expectedSize = pointCount * 6 * 4;
  if (buffer.length < expectedSize) {
    console.warn(`Insufficient data: expected ${expectedSize} bytes, got ${buffer.length}`);
  }

  const actualCount = Math.min(pointCount, Math.floor(buffer.length / 24));
  const floatArray = new Float32Array(
    buffer.buffer,
    buffer.byteOffset,
    actualCount * 6
  );

  return {
    pointCount: actualCount,
    points: floatArray,
    timestamp: Date.now(),
    frameId: 0,
  };
}

export function extractPositions(points: Float32Array): Float32Array {
  const pointCount = points.length / 6;
  const positions = new Float32Array(pointCount * 3);
  
  for (let i = 0; i < pointCount; i++) {
    positions[i * 3] = points[i * 6];
    positions[i * 3 + 1] = points[i * 6 + 1];
    positions[i * 3 + 2] = points[i * 6 + 2];
  }
  
  return positions;
}

export function extractColors(points: Float32Array): Float32Array {
  const pointCount = points.length / 6;
  const colors = new Float32Array(pointCount * 3);
  
  for (let i = 0; i < pointCount; i++) {
    colors[i * 3] = points[i * 6 + 3];
    colors[i * 3 + 1] = points[i * 6 + 4];
    colors[i * 3 + 2] = points[i * 6 + 5];
  }
  
  return colors;
}

export function computeBoundingBox(
  points: Float32Array
): { min: [number, number, number]; max: [number, number, number]; center: [number, number, number] } {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  
  const pointCount = points.length / 6;
  for (let i = 0; i < pointCount; i++) {
    const x = points[i * 6];
    const y = points[i * 6 + 1];
    const z = points[i * 6 + 2];
    
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  
  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
  };
}
