import type { 
  OctreeNode, 
  OctreeData, 
  CameraInfo, 
  LODConfig,
  LODResult 
} from '@shared/types.js';

export function computeBoundingBox(
  positions: Float32Array,
  pointCount: number
): { min: [number, number, number]; max: [number, number, number] } {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < pointCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }

  const padding = 0.1;
  const rangeX = maxX - minX;
  const rangeY = maxY - minY;
  const rangeZ = maxZ - minZ;
  const maxRange = Math.max(rangeX, rangeY, rangeZ) * (1 + padding);
  
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const halfSize = maxRange / 2;

  return {
    min: [centerX - halfSize, centerY - halfSize, centerZ - halfSize],
    max: [centerX + halfSize, centerY + halfSize, centerZ + halfSize],
  };
}

export function createOctree(
  positions: Float32Array,
  pointCount: number,
  maxDepth: number = 6,
  minPointsPerNode: number = 50
): OctreeData {
  const startTime = performance.now();
  
  const bounds = computeBoundingBox(positions, pointCount);
  
  const allIndices = new Int32Array(pointCount);
  for (let i = 0; i < pointCount; i++) {
    allIndices[i] = i;
  }

  const root = buildOctreeNode(
    positions,
    allIndices,
    bounds.min,
    bounds.max,
    0,
    maxDepth,
    minPointsPerNode
  );

  const octreeData: OctreeData = {
    root,
    minBound: bounds.min,
    maxBound: bounds.max,
    totalPoints: pointCount,
    maxDepth,
  };

  return octreeData;
}

function buildOctreeNode(
  positions: Float32Array,
  indices: Int32Array,
  min: [number, number, number],
  max: [number, number, number],
  depth: number,
  maxDepth: number,
  minPointsPerNode: number
): OctreeNode {
  const center: [number, number, number] = [
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  ];

  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const id = `${depth}_${min[0].toFixed(2)}_${min[1].toFixed(2)}_${min[2].toFixed(2)}`;

  if (depth >= maxDepth || indices.length <= minPointsPerNode) {
    return {
      id,
      depth,
      min,
      max,
      center,
      size,
      pointIndices: indices,
      children: null,
      isLeaf: true,
      pointCount: indices.length,
    };
  }

  const childMinMax: Array<{ min: [number, number, number]; max: [number, number, number] }> = [];
  for (let i = 0; i < 8; i++) {
    const childMin: [number, number, number] = [
      (i & 1) ? center[0] : min[0],
      (i & 2) ? center[1] : min[1],
      (i & 4) ? center[2] : min[2],
    ];
    const childMax: [number, number, number] = [
      (i & 1) ? max[0] : center[0],
      (i & 2) ? max[1] : center[1],
      (i & 4) ? max[2] : center[2],
    ];
    childMinMax.push({ min: childMin, max: childMax });
  }

  const childIndices: Int32Array[] = Array.from({ length: 8 }, () => new Int32Array(0));
  const tempIndices: number[][] = Array.from({ length: 8 }, () => []);

  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    const x = positions[idx * 3];
    const y = positions[idx * 3 + 1];
    const z = positions[idx * 3 + 2];

    let childIndex = 0;
    if (x >= center[0]) childIndex |= 1;
    if (y >= center[1]) childIndex |= 2;
    if (z >= center[2]) childIndex |= 4;

    tempIndices[childIndex].push(idx);
  }

  for (let i = 0; i < 8; i++) {
    if (tempIndices[i].length > 0) {
      childIndices[i] = new Int32Array(tempIndices[i]);
    }
  }

  const children: OctreeNode[] = [];
  for (let i = 0; i < 8; i++) {
    if (childIndices[i].length > 0) {
      const child = buildOctreeNode(
        positions,
        childIndices[i],
        childMinMax[i].min,
        childMinMax[i].max,
        depth + 1,
        maxDepth,
        minPointsPerNode
      );
      children.push(child);
    }
  }

  return {
    id,
    depth,
    min,
    max,
    center,
    size,
    pointIndices: indices,
    children: children.length > 0 ? children : null,
    isLeaf: children.length === 0,
    pointCount: indices.length,
  };
}

function distanceToNode(
  cameraPos: [number, number, number],
  node: OctreeNode
): number {
  const dx = cameraPos[0] - node.center[0];
  const dy = cameraPos[1] - node.center[1];
  const dz = cameraPos[2] - node.center[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function angleToViewCenter(
  camera: CameraInfo,
  node: OctreeNode
): number {
  const viewDir: [number, number, number] = [
    camera.target[0] - camera.position[0],
    camera.target[1] - camera.position[1],
    camera.target[2] - camera.position[2],
  ];
  const viewLen = Math.sqrt(viewDir[0] ** 2 + viewDir[1] ** 2 + viewDir[2] ** 2);
  if (viewLen === 0) return 0;

  const nodeDir: [number, number, number] = [
    node.center[0] - camera.position[0],
    node.center[1] - camera.position[1],
    node.center[2] - camera.position[2],
  ];
  const nodeLen = Math.sqrt(nodeDir[0] ** 2 + nodeDir[1] ** 2 + nodeDir[2] ** 2);
  if (nodeLen === 0) return 0;

  const dot = (viewDir[0] * nodeDir[0] + viewDir[1] * nodeDir[1] + viewDir[2] * nodeDir[2]) / (viewLen * nodeLen);
  return Math.acos(Math.max(-1, Math.min(1, dot)));
}

function isInFrustum(
  camera: CameraInfo,
  node: OctreeNode
): boolean {
  const angle = angleToViewCenter(camera, node);
  const fovRad = (camera.fov * Math.PI) / 180;
  const halfFov = fovRad / 2;
  
  const nodeHalfAngle = Math.atan2(node.size / 2, Math.max(0.1, distanceToNode(camera.position, node)));
  
  return angle < halfFov + nodeHalfAngle + 0.3;
}

function computeLODBias(
  camera: CameraInfo,
  node: OctreeNode,
  lodConfig: LODConfig
): number {
  const distance = distanceToNode(camera.position, node);
  const angle = angleToViewCenter(camera, node);
  const fovRad = (camera.fov * Math.PI) / 180;
  const halfFov = fovRad / 2;

  const normalizedDistance = Math.min(1, distance * lodConfig.distanceFactor);
  const distanceBias = 1 - normalizedDistance;

  const normalizedAngle = angle / halfFov;
  const centerBias = Math.max(0, 1 - normalizedAngle * lodConfig.centerBias);

  return Math.max(0.1, Math.min(1, (distanceBias + centerBias) / 2));
}

function selectPointsFromNode(
  indices: Int32Array,
  targetCount: number,
  stride: number = 1
): Int32Array {
  if (targetCount >= indices.length) {
    return indices;
  }

  if (targetCount <= 0) {
    return new Int32Array(0);
  }

  const actualStride = Math.max(1, Math.floor(indices.length / targetCount));
  const result = new Int32Array(Math.ceil(indices.length / actualStride));
  let resultIdx = 0;

  for (let i = 0; i < indices.length && resultIdx < result.length; i += actualStride) {
    result[resultIdx++] = indices[i];
  }

  return result.subarray(0, resultIdx);
}

export function computeLOD(
  octree: OctreeData,
  positions: Float32Array,
  colors: Float32Array,
  camera: CameraInfo,
  lodConfig: LODConfig
): LODResult {
  const startTime = performance.now();
  
  const selectedIndices: number[] = [];
  const selectedPointCounts: number[] = [];
  let nodesVisited = 0;
  let maxDepthReached = 0;

  const targetPoints = lodConfig.targetPoints;
  
  function traverse(node: OctreeNode, depth: number): void {
    nodesVisited++;
    maxDepthReached = Math.max(maxDepthReached, depth);

    if (!isInFrustum(camera, node)) {
      return;
    }

    const bias = computeLODBias(camera, node, lodConfig);
    const depthFactor = 1 - (depth / octree.maxDepth) * 0.5;
    const combinedBias = bias * depthFactor;

    const targetCountForNode = Math.max(
      Math.floor(node.pointCount * combinedBias),
      Math.min(node.pointCount, 10)
    );

    const shouldSplit = node.children !== null && 
      targetCountForNode > node.pointCount * 0.3 &&
      depth < octree.maxDepth;

    if (shouldSplit && node.children) {
      for (const child of node.children) {
        traverse(child, depth + 1);
      }
    } else {
      const selected = selectPointsFromNode(
        node.pointIndices,
        targetCountForNode
      );
      
      if (selected.length > 0) {
        for (let i = 0; i < selected.length; i++) {
          selectedIndices.push(selected[i]);
        }
        selectedPointCounts.push(selected.length);
      }
    }
  }

  traverse(octree.root, 0);

  let finalIndices: Int32Array;
  if (selectedIndices.length > targetPoints) {
    const finalStride = Math.ceil(selectedIndices.length / targetPoints);
    const finalCount = Math.ceil(selectedIndices.length / finalStride);
    finalIndices = new Int32Array(finalCount);
    let idx = 0;
    for (let i = 0; i < selectedIndices.length && idx < finalCount; i += finalStride) {
      finalIndices[idx++] = selectedIndices[i];
    }
  } else {
    finalIndices = new Int32Array(selectedIndices);
  }

  const resultPositions = new Float32Array(finalIndices.length * 3);
  const resultColors = new Float32Array(finalIndices.length * 3);

  for (let i = 0; i < finalIndices.length; i++) {
    const idx = finalIndices[i];
    resultPositions[i * 3] = positions[idx * 3];
    resultPositions[i * 3 + 1] = positions[idx * 3 + 1];
    resultPositions[i * 3 + 2] = positions[idx * 3 + 2];
    resultColors[i * 3] = colors[idx * 3];
    resultColors[i * 3 + 1] = colors[idx * 3 + 1];
    resultColors[i * 3 + 2] = colors[idx * 3 + 2];
  }

  return {
    positions: resultPositions,
    colors: resultColors,
    pointCount: finalIndices.length,
    octreeDepth: maxDepthReached,
    nodesVisited,
    buildTime: 0,
    lodTime: performance.now() - startTime,
    selectedPointCounts,
  };
}
