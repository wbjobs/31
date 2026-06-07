import { useRef, useMemo, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid, Stars } from '@react-three/drei';
import * as THREE from 'three';
import { useAppStore } from '../store/useAppStore.js';
import type { RenderSettings } from '@shared/types.js';

interface PointCloudProps {
  positions: Float32Array;
  colors: Float32Array;
  pointCount: number;
  settings: RenderSettings;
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

function SceneContent() {
  const { currentFrame, renderSettings } = useAppStore();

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

  return (
    <>
      {backgroundStyle}
      <ambientLight intensity={0.4} />
      <directionalLight position={[10, 10, 5]} intensity={0.6} />
      
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.05}
        minDistance={0.1}
        maxDistance={1000}
      />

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

      {currentFrame ? (
        <PointCloud
          key={currentFrame.frameId}
          positions={currentFrame.positions}
          colors={currentFrame.colors}
          pointCount={currentFrame.pointCount}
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
        <SceneContent />
      </Canvas>
      
      <div className="absolute bottom-4 left-4 text-xs text-gray-500 font-mono bg-black/50 px-2 py-1 rounded">
        <span className="text-cyan-400">鼠标左键</span> 旋转 | 
        <span className="text-cyan-400"> 滚轮</span> 缩放 | 
        <span className="text-cyan-400"> 右键</span> 平移
      </div>
    </div>
  );
}
