/// <reference lib="webworker" />

import { createOctree, computeLOD } from '../utils/octree.js';
import type { 
  OctreeData, 
  CameraInfo, 
  LODConfig, 
  LODResult,
  WorkerMessage,
  BuildOctreeRequest,
  ComputeLODRequest
} from '@shared/types.js';

const ctx: Worker = self as any;

let currentOctree: OctreeData | null = null;
let currentPositions: Float32Array | null = null;
let currentColors: Float32Array | null = null;
let currentCamera: CameraInfo | null = null;
let requestIdCounter = 0;

interface PendingRequest {
  id: number;
  type: string;
  resolve: (result: any) => void;
  reject: (error: Error) => void;
}

const pendingRequests = new Map<number, PendingRequest>();

function sendResponse(id: number, result: any, success: boolean = true): void {
  const message: WorkerMessage = {
    type: success ? 'result' : 'error',
    id,
    data: success ? result : { error: result instanceof Error ? result.message : String(result) },
  };
  ctx.postMessage(message);
}

function clearCurrentData(): void {
  if (currentOctree) {
    function disposeOctreeNode(node: any): void {
      if (node.pointIndices) {
        node.pointIndices = null;
      }
      if (node.children) {
        node.children.forEach(disposeOctreeNode);
        node.children = null;
      }
    }
    disposeOctreeNode(currentOctree.root);
    (currentOctree as any) = null;
  }
  if (currentPositions) {
    (currentPositions as any) = null;
  }
  if (currentColors) {
    (currentColors as any) = null;
  }
  currentOctree = null;
  currentPositions = null;
  currentColors = null;
}

function handleBuildOctree(request: BuildOctreeRequest, id: number): void {
  try {
    clearCurrentData();
    
    const buildStart = performance.now();
    const octree = createOctree(
      request.positions,
      request.pointCount,
      request.maxDepth,
      request.minPointsPerNode
    );
    
    currentOctree = octree;
    currentPositions = request.positions;
    currentColors = request.colors;
    
    const buildTime = performance.now() - buildStart;
    
    sendResponse(id, {
      octree,
      buildTime,
      pointCount: request.pointCount,
    });
  } catch (error) {
    console.error('Worker: Error building octree:', error);
    sendResponse(id, error, false);
  }
}

function handleComputeLOD(request: ComputeLODRequest, id: number): void {
  try {
    if (!currentOctree || !currentPositions || !currentColors) {
      throw new Error('Octree not built yet');
    }

    currentCamera = request.camera;

    const lodStart = performance.now();
    const result = computeLOD(
      currentOctree,
      currentPositions,
      currentColors,
      request.camera,
      request.lodConfig
    );
    
    result.lodTime = performance.now() - lodStart;

    sendResponse(id, result);
  } catch (error) {
    console.error('Worker: Error computing LOD:', error);
    sendResponse(id, error, false);
  }
}

ctx.onmessage = (event: MessageEvent) => {
  const message = event.data as WorkerMessage;
  
  switch (message.type) {
    case 'build_octree':
      handleBuildOctree(message.data as BuildOctreeRequest, message.id);
      break;
      
    case 'compute_lod':
      handleComputeLOD(message.data as ComputeLODRequest, message.id);
      break;
      
    case 'update_camera':
      currentCamera = (message.data as { camera: CameraInfo }).camera;
      break;
      
    case 'clear':
      clearCurrentData();
      currentCamera = null;
      break;
      
    default:
      console.warn('Worker: Unknown message type:', message.type);
  }
};

ctx.onerror = (error) => {
  console.error('Worker error:', error);
};
