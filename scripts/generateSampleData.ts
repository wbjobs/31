import * as fs from 'fs';
import * as path from 'path';

const POINTS_PER_FRAME = 100000;
const FRAMES_PER_DATASET = 60;
const DATASETS = [
  { id: 'rotating-cube', name: '旋转立方体', frames: FRAMES_PER_DATASET },
  { id: 'wave-surface', name: '波浪曲面', frames: FRAMES_PER_DATASET },
  { id: 'particle-explosion', name: '粒子爆炸', frames: FRAMES_PER_DATASET },
];

const DATA_DIR = path.join(process.cwd(), 'data');

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function generateCubeFrame(frameIndex: number, totalFrames: number): Buffer {
  const angle = (frameIndex / totalFrames) * Math.PI * 2;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  
  const pointCount = POINTS_PER_FRAME;
  const buffer = Buffer.alloc(4 + pointCount * 24);
  
  buffer.writeUInt32LE(pointCount, 0);
  
  for (let i = 0; i < pointCount; i++) {
    const x = (Math.random() - 0.5) * 4;
    const y = (Math.random() - 0.5) * 4;
    const z = (Math.random() - 0.5) * 4;
    
    const rx = x * cosA - z * sinA;
    const rz = x * sinA + z * cosA;
    
    const offset = 4 + i * 24;
    buffer.writeFloatLE(rx, offset);
    buffer.writeFloatLE(y, offset + 4);
    buffer.writeFloatLE(rz, offset + 8);
    
    const r = (rx + 2) / 4;
    const g = (y + 2) / 4;
    const b = (rz + 2) / 4;
    buffer.writeFloatLE(r, offset + 12);
    buffer.writeFloatLE(g, offset + 16);
    buffer.writeFloatLE(b, offset + 20);
  }
  
  return buffer;
}

function generateWaveFrame(frameIndex: number, totalFrames: number): Buffer {
  const time = (frameIndex / totalFrames) * Math.PI * 4;
  const pointCount = POINTS_PER_FRAME;
  const buffer = Buffer.alloc(4 + pointCount * 24);
  
  buffer.writeUInt32LE(pointCount, 0);
  
  const gridSize = Math.ceil(Math.sqrt(pointCount));
  
  for (let i = 0; i < pointCount; i++) {
    const u = (i % gridSize) / gridSize - 0.5;
    const v = Math.floor(i / gridSize) / gridSize - 0.5;
    
    const x = u * 8;
    const z = v * 8;
    const y = Math.sin(u * 4 + time) * Math.cos(v * 4 + time * 0.7) * 1.5;
    
    const offset = 4 + i * 24;
    buffer.writeFloatLE(x, offset);
    buffer.writeFloatLE(y, offset + 4);
    buffer.writeFloatLE(z, offset + 8);
    
    const r = Math.sin(u * 4 + time) * 0.5 + 0.5;
    const g = Math.cos(v * 4 + time * 0.7) * 0.5 + 0.5;
    const b = Math.sin(time) * 0.5 + 0.5;
    buffer.writeFloatLE(r, offset + 12);
    buffer.writeFloatLE(g, offset + 16);
    buffer.writeFloatLE(b, offset + 20);
  }
  
  return buffer;
}

function generateExplosionFrame(frameIndex: number, totalFrames: number): Buffer {
  const progress = frameIndex / totalFrames;
  const pointCount = POINTS_PER_FRAME;
  const buffer = Buffer.alloc(4 + pointCount * 24);
  
  buffer.writeUInt32LE(pointCount, 0);
  
  const particles: { x: number; y: number; z: number; vx: number; vy: number; vz: number; seed: number }[] = [];
  
  for (let i = 0; i < pointCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const speed = 2 + Math.random() * 4;
    const seed = Math.random();
    
    particles.push({
      x: 0,
      y: 0,
      z: 0,
      vx: Math.sin(phi) * Math.cos(theta) * speed,
      vy: Math.sin(phi) * Math.sin(theta) * speed,
      vz: Math.cos(phi) * speed,
      seed,
    });
  }
  
  for (let i = 0; i < pointCount; i++) {
    const p = particles[i];
    const t = progress * 2;
    const x = p.vx * t + (Math.sin(p.seed * 10 + t * 3) * 0.3);
    const y = p.vy * t - 0.5 * 9.8 * t * t + (Math.cos(p.seed * 10 + t * 2) * 0.3);
    const z = p.vz * t + (Math.sin(p.seed * 15 + t * 4) * 0.3);
    
    const offset = 4 + i * 24;
    buffer.writeFloatLE(x, offset);
    buffer.writeFloatLE(y, offset + 4);
    buffer.writeFloatLE(z, offset + 8);
    
    const heat = 1 - progress;
    const r = Math.min(1, heat * 1.5);
    const g = Math.min(1, heat * 0.8 + p.seed * 0.2);
    const b = progress * 0.5 + p.seed * 0.3;
    buffer.writeFloatLE(r, offset + 12);
    buffer.writeFloatLE(g, offset + 16);
    buffer.writeFloatLE(b, offset + 20);
  }
  
  return buffer;
}

const GENERATORS: Record<string, (f: number, t: number) => Buffer> = {
  'rotating-cube': generateCubeFrame,
  'wave-surface': generateWaveFrame,
  'particle-explosion': generateExplosionFrame,
};

async function generateDataset(dataset: typeof DATASETS[0]): Promise<void> {
  const datasetDir = path.join(DATA_DIR, dataset.id);
  ensureDir(datasetDir);
  
  console.log(`\n生成数据集: ${dataset.name} (${dataset.id})`);
  console.log(`  帧数: ${dataset.frames}`);
  console.log(`  每帧点数: ${POINTS_PER_FRAME}`);
  console.log(`  每帧大小: ~${((4 + POINTS_PER_FRAME * 24) / 1024 / 1024).toFixed(2)} MB`);
  
  const generator = GENERATORS[dataset.id];
  
  for (let i = 0; i < dataset.frames; i++) {
    const buffer = generator(i, dataset.frames);
    const fileName = `frame_${String(i).padStart(4, '0')}.bin`;
    const filePath = path.join(datasetDir, fileName);
    
    fs.writeFileSync(filePath, buffer);
    
    if ((i + 1) % 10 === 0 || i === dataset.frames - 1) {
      console.log(`  进度: ${i + 1}/${dataset.frames} (${((i + 1) / dataset.frames * 100).toFixed(0)}%)`);
    }
  }
  
  const totalSize = dataset.frames * (4 + POINTS_PER_FRAME * 24);
  console.log(`  完成! 总大小: ~${(totalSize / 1024 / 1024).toFixed(2)} MB`);
}

async function main(): Promise<void> {
  console.log('='.repeat(60));
  console.log('点云示例数据生成工具');
  console.log('='.repeat(60));
  
  ensureDir(DATA_DIR);
  
  const gitkeepPath = path.join(DATA_DIR, '.gitkeep');
  if (!fs.existsSync(gitkeepPath)) {
    fs.writeFileSync(gitkeepPath, '');
  }
  
  for (const dataset of DATASETS) {
    await generateDataset(dataset);
  }
  
  console.log('\n' + '='.repeat(60));
  console.log('所有数据集生成完成!');
  console.log(`数据目录: ${DATA_DIR}`);
  console.log('='.repeat(60));
}

main().catch(console.error);
