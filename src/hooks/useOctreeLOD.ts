import { useEffect, useRef, useCallback, useState } from 'react';
import type { 
  CameraInfo, 
  LODConfig, 
  LODResult, 
  WorkerMessage 
} from '@shared/types.js';

type RequestType = 'build_octree' | 'compute_lod' | 'update_camera' | 'clear';

interface PendingRequest {
  resolve: (result: any) => void;
  reject: (error: Error) => void;
}

export function useOctreeLOD() {
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const pendingRequestsRef = useRef<Map<number, PendingRequest>>(new Map());
  const [isWorkerReady, setIsWorkerReady] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastLODResult, setLastLODResult] = useState<LODResult | null>(null);
  const [octreeBuildTime, setOctreeBuildTime] = useState<number>(0);

  const initWorker = useCallback(() => {
    if (workerRef.current) return;

    try {
      workerRef.current = new Worker(
        new URL('../workers/lod.worker.ts', import.meta.url),
        { type: 'module' }
      );
      
      workerRef.current.onmessage = (event: MessageEvent) => {
        const message = event.data as WorkerMessage;
        const pending = pendingRequestsRef.current.get(message.id);
        
        if (pending) {
          if (message.type === 'result') {
            pending.resolve(message.data);
          } else if (message.type === 'error') {
            pending.reject(new Error(message.data?.error || 'Unknown error'));
          }
          pendingRequestsRef.current.delete(message.id);
        }
        
        setIsProcessing(false);
      };

      workerRef.current.onerror = (error) => {
        console.error('LOD Worker error:', error);
        setIsProcessing(false);
        
        pendingRequestsRef.current.forEach((pending) => {
          pending.reject(new Error('Worker error'));
        });
        pendingRequestsRef.current.clear();
      };

      setIsWorkerReady(true);
    } catch (error) {
      console.error('Failed to create LOD Worker:', error);
      setIsWorkerReady(false);
    }
  }, []);

  const terminateWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
      setIsWorkerReady(false);
      setIsProcessing(false);
      pendingRequestsRef.current.clear();
    }
  }, []);

  const sendRequest = useCallback(async <T>(
    type: RequestType,
    data?: any
  ): Promise<T> => {
    if (!workerRef.current) {
      initWorker();
      await new Promise(resolve => setTimeout(resolve, 100));
      if (!workerRef.current) {
        throw new Error('Failed to initialize LOD Worker');
      }
    }

    const requestId = requestIdRef.current++;
    setIsProcessing(true);

    return new Promise<T>((resolve, reject) => {
      pendingRequestsRef.current.set(requestId, { resolve, reject });
      
      workerRef.current!.postMessage({
        type,
        id: requestId,
        data,
      });
    });
  }, [initWorker]);

  const buildOctree = useCallback(async (
    positions: Float32Array,
    colors: Float32Array,
    pointCount: number,
    maxDepth: number = 6,
    minPointsPerNode: number = 50
  ): Promise<{ octree: any; buildTime: number }> => {
    const result = await sendRequest<{ octree: any; buildTime: number }>('build_octree', {
      positions: positions.slice(),
      colors: colors.slice(),
      pointCount,
      maxDepth,
      minPointsPerNode,
    });
    
    setOctreeBuildTime(result.buildTime);
    return result;
  }, [sendRequest]);

  const computeLOD = useCallback(async (
    camera: CameraInfo,
    lodConfig: LODConfig
  ): Promise<LODResult> => {
    const result = await sendRequest<LODResult>('compute_lod', {
      camera,
      lodConfig,
    });
    
    setLastLODResult(result);
    return result;
  }, [sendRequest]);

  const updateCamera = useCallback((camera: CameraInfo): void => {
    if (workerRef.current) {
      workerRef.current.postMessage({
        type: 'update_camera',
        id: requestIdRef.current++,
        data: { camera },
      });
    }
  }, []);

  const clear = useCallback((): void => {
    if (workerRef.current) {
      workerRef.current.postMessage({
        type: 'clear',
        id: requestIdRef.current++,
      });
    }
    setLastLODResult(null);
    setOctreeBuildTime(0);
  }, []);

  useEffect(() => {
    return () => {
      terminateWorker();
    };
  }, [terminateWorker]);

  return {
    isWorkerReady,
    isProcessing,
    lastLODResult,
    octreeBuildTime,
    initWorker,
    terminateWorker,
    buildOctree,
    computeLOD,
    updateCamera,
    clear,
  };
}
