export {
  parseFrameHeader,
  parseCompressedFrame,
  buildFrameHeader,
  isKeyFrame,
  parsePointCloudData,
  extractPositions,
  extractColors,
  computeBoundingBox,
} from '@shared/protocol.js';

import type { PointCloudFrame } from '@shared/types.js';

export function readPointCloudBinFile(buffer: ArrayBuffer): PointCloudFrame {
  const view = new DataView(buffer);
  const pointCount = view.getUint32(0, true);
  const points = new Float32Array(buffer, 4, pointCount * 6);

  return {
    pointCount,
    points,
    timestamp: performance.now(),
    frameId: 0,
  };
}

export function writePointCloudBinFile(frame: PointCloudFrame): ArrayBuffer {
  const buffer = new ArrayBuffer(4 + frame.points.byteLength);
  const view = new DataView(buffer);
  view.setUint32(0, frame.pointCount, true);
  
  const pointsArray = new Uint8Array(buffer, 4);
  pointsArray.set(new Uint8Array(frame.points.buffer, frame.points.byteOffset, frame.points.byteLength));
  
  return buffer;
}
