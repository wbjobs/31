import { useRef, useMemo, useEffect, useCallback } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Grid, Stars } from '@react-three/drei';
import * as THREE from 'three';
import { useAppStore } from '../store/useAppStore.js';
import { useOctreeLOD } from '../hooks/useOctreeLOD.js';
import type { RenderSettings, CameraInfo, LODResult } from '@shared/types.js';

interface PointCloudProps {
  positions: Float32Array;
  colors: Float32Array;
  pointCount: number;
  settings: RenderSettings;
}

function CameraTracker({ onCameraChange }: { onCameraChange: (camera: CameraInfo) => void }) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<any>(null);
  const lastUpdateRef = useRef(0);

  useFrame(() => {
    const now = performance.now();
    if (now - lastUpdateRef.current < 50) return;
    lastUpdateRef.current = now;

    const controls = controlsRef.current;
    let target: [number, number, number] = [0, 0, 0];
    
    if (controls && controls.target) {
      target = [controls.target.x, controls.target.y, controls.target.z];
    }

    const cameraInfo: CameraInfo = {
      position: [camera.position.x, camera.position.y, camera.position.z],
      target,
      fov: (camera as THREE.PerspectiveCamera).fov || 60,
      aspect: gl.domElement.clientWidth / gl.domElement.clientHeight,
      near: camera.near,
      far: camera.far,
    };

    onCameraChange(cameraInfo);
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.05}
      minDistance={0.1}
      maxDistance={1000}
    />
  );
}

function PointCloud({ positions, colors, pointCount, settings }: PointCloudProps) {
  const pointsRef = useRef<THREE.Points>(null);
  const geometryRef = useRef<THREE.BufferGeometry>(null);

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }, [positions, colors]);

  useFrame((state) => {
    if (pointsRef.current && settings.autoRotate) {
      pointsRef.current.rotation.y += 0.002;
    }
    if (geometryRef.current) {
      geometryRef.current.attributes.position.needsUpdate = true;
      geometryRef.current.attributes.color.needsUpdate = true;
    }
  });

  return (
    <points ref={pointsRef}>
      <primitive object={geometry} ref={geometryRef} attach="geometry" />
      <pointsMaterial
        size={settings.pointSize}
        vertexColors={settings.useVertexColors}
        sizeAttenuation
        transparent
        opacity={0.9}
        color={settings.useVertexColors ? undefined : '#00e5ff'}
      />
    </points>
  );
}

function EmptyState() {
  return (
    <group>
      <mesh>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#333" wireframe />
      </mesh>
    </group>
  );
}

interface SceneContentProps {
  octreeLOD: ReturnType<typeof useOctreeLOD>;
}

function SceneContent({ octreeLOD }: SceneContentProps) {
  const { 
    currentFrame, 
    renderSettings, 
    lodConfig, 
    lodEnabled,
    setCameraInfo, 
    setLODResult, 
    setIsOctreeBuilt,
    setOctreeBuildTime
  } = useAppStore();
  
  const { buildOctree, computeLOD } = octreeLOD;
  const lodResultRef = useRef<LODResult | null>(null);
  const lastFrameIdRef = useRef<number>(-1);
  const lastCameraRef = useRef<CameraInfo | null>(null);
  const lodPendingRef = useRef(false);

  const cameraPosition = useMemo(() => {
    if (currentFrame) {
      const positions = currentFrame.positions;
      let maxDist = 0;
      for (let i = 0; i < positions.length; i += 3) {
        const dist = Math.sqrt(
          positions[i] ** 2 + positions[i + 1] ** 2 + positions[i + 2] ** 2
        );
        maxDist = Math.max(maxDist, dist);
      }
      const distance = Math.max(5, maxDist * 2);
      return [distance, distance * 0.7, distance] as [number, number, number];
    }
    return [5, 5, 5] as [number, number, number];
  }, [currentFrame]);

  const backgroundStyle = useMemo(() => {
    switch (renderSettings.background) {
      case 'gradient':
        return <color attach="background" args={['#0a1929']} />;
      case 'stars':
        return <Stars radius={100} depth={50} count={5000} factor={4} saturation={0} fade speed={1} />;
      case 'dark':
      default:
        return <color attach="background" args={['#050505']} />;
    }
  }, [renderSettings.background]);

  const handleCameraChange = useCallback(async (camera: CameraInfo) => {
    setCameraInfo(camera);
    lastCameraRef.current = camera;

    if (lodEnabled && lastFrameIdRef.current >= 0 && !lodPendingRef.current) {
      try {
        lodPendingRef.current = true;
        const result = await computeLOD(camera, lodConfig);
        lodResultRef.current = result;
        setLODResult(result);
      } catch (error) {
        console.warn('LOD computation failed:', error);
      } finally {
        lodPendingRef.current = false;
      }
    }
  }, [lodEnabled, lodConfig, computeLOD, setCameraInfo, setLODResult]);

  useEffect(() => {
    if (!currentFrame || !lodEnabled) {
      lodResultRef.current = null;
      setLODResult(null);
      setIsOctreeBuilt(false);
      return;
    }

    if (currentFrame.frameId !== lastFrameIdRef.current) {
      lastFrameIdRef.current = currentFrame.frameId;
      
      (async () => {
        try {
          const result = await buildOctree(
            currentFrame.positions,
            currentFrame.colors,
            currentFrame.pointCount,
            lodConfig.maxDepth,
            lodConfig.minPointsPerNode
          );
          
          setIsOctreeBuilt(true);
          setOctreeBuildTime(result.buildTime);
          
          if (lastCameraRef.current) {
            const lodResult = await computeLOD(lastCameraRef.current, lodConfig);
            lodResultRef.current = lodResult;
            setLODResult(lodResult);
          }
        } catch (error) {
          console.warn('Octree build failed:', error);
          setIsOctreeBuilt(false);
        }
      })();
    }
  }, [currentFrame, lodEnabled, lodConfig, buildOctree, computeLOD, setIsOctreeBuilt, setOctreeBuildTime, setLODResult]);

  const displayPositions = lodEnabled && lodResultRef.current 
    ? lodResultRef.current.positions 
    : currentFrame?.positions;
    
  const displayColors = lodEnabled && lodResultRef.current 
    ? lodResultRef.current.colors 
    : currentFrame?.colors;
    
  const displayPointCount = lodEnabled && lodResultRef.current 
    ? lodResultRef.current.pointCount 
    : currentFrame?.pointCount;

  return (
    <>
      {backgroundStyle}
      <ambientLight intensity={0.4} />
      <directionalLight position={[10, 10, 5]} intensity={0.6} />
      
      <CameraTracker onCameraChange={handleCameraChange} />

      {renderSettings.showGrid && (
        <Grid
          args={[20, 20]}
          cellSize={1}
          cellThickness={0.5}
          cellColor="#444"
          sectionSize={5}
          sectionThickness={1}
          sectionColor="#666"
          fadeDistance={50}
          fadeStrength={1}
          followCamera={false}
        />
      )}

      {renderSettings.showAxes && (
        <primitive object={new THREE.AxesHelper(5)} />
      )}

      {currentFrame && displayPositions && displayColors && displayPointCount ? (
        <PointCloud
          key={`${currentFrame.frameId}-${lodResultRef.current ? 'lod' : 'full'}`}
          positions={displayPositions}
          colors={displayColors}
          pointCount={displayPointCount}
          settings={renderSettings}
        />
      ) : (
        <EmptyState />
      )}
    </>
  );
}

export default function PointCloudViewer() {
  const containerRef = useRef<HTMLDivElement>(null);
  const octreeLOD = useOctreeLOD();
  const { isProcessing } = octreeLOD;
  const { lodEnabled, isOctreeBuilt, lodResult, octreeBuildTime } = useAppStore();

  return (
    <div 
      ref={containerRef}
      className="w-full h-full relative"
      style={{ background: '#050505' }}
    >
      <Canvas
        camera={{ position: [5, 5, 5], fov: 60 }}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        dpr={[1, 2]}
        frameloop="always"
      >
        <SceneContent octreeLOD={octreeLOD} />
      </Canvas>
      
      {lodEnabled && (
        <div className="absolute top-4 right-4 bg-black/60 backdrop-blur-sm border border-gray-700/50 rounded-lg p-3 text-xs font-mono min-w-[180px]">
          <div className="text-cyan-400 font-bold mb-2">LOD 状态</div>
          <div className="space-y-1 text-gray-300">
            <div className="flex justify-between">
              <span>八叉树:</span>
              <span className={isOctreeBuilt ? 'text-green-400' : 'text-yellow-400'}>
                {isOctreeBuilt ? '已构建' : '构建中'}
              </span>
            </div>
            {isOctreeBuilt && (
              <>
                <div className="flex justify-between">
                  <span>构建时间:</span>
                  <span>{octreeBuildTime.toFixed(1)}ms</span>
                </div>
                {lodResult && (
                  <>
                    <div className="flex justify-between">
                      <span>LOD时间:</span>
                      <span>{lodResult.lodTime.toFixed(1)}ms</span>
                    </div>
                    <div className="flex justify-between">
                      <span>渲染点数:</span>
                      <span className="text-purple-400">{lodResult.pointCount.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>树深度:</span>
                      <span>{lodResult.octreeDepth}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>访问节点:</span>
                      <span>{lodResult.nodesVisited}</span>
                    </div>
                  </>
                )}
              </>
            )}
            {isProcessing && (
              <div className="mt-2 text-yellow-400 animate-pulse">
                处理中...
              </div>
            )}
          </div>
        </div>
      )}
      
      <div className="absolute bottom-4 left-4 text-xs text-gray-500 font-mono bg-black/50 px-2 py-1 rounded">
        <span className="text-cyan-400">鼠标左键</span> 旋转 | 
        <span className="text-cyan-400"> 滚轮</span> 缩放 | 
        <span className="text-cyan-400"> 右键</span> 平移
      </div>
    </div>
  );
}
