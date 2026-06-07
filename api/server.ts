import express from 'express';
import { createServer } from 'http';
import cors from 'cors';
import { SignalingServer } from './signaling.js';
import { PointCloudReader } from './pointcloud/PointCloudReader.js';
import { ZstdCompressor } from './pointcloud/ZstdCompressor.js';
import { DEFAULT_SERVER_CONFIG } from './types.js';
import type { ServerConfig } from './types.js';

export function createPointCloudServer(customConfig?: Partial<ServerConfig>) {
  const config = { ...DEFAULT_SERVER_CONFIG, ...customConfig };
  
  const app = express();
  const server = createServer(app);

  app.use(cors());
  app.use(express.json());

  const reader = new PointCloudReader(config.dataDir);
  const compressor = new ZstdCompressor(config.defaultCompressionLevel);
  const signaling = new SignalingServer(server, reader, compressor, config);

  const startTime = Date.now();

  app.get('/api/info', (req, res) => {
    res.json({
      version: '1.0.0',
      uptime: Date.now() - startTime,
      ...signaling.getStats(),
    });
  });

  app.get('/api/datasets', (req, res) => {
    res.json(reader.getDatasets());
  });

  app.get('/api/datasets/:id', (req, res) => {
    const dataset = reader.getDataset(req.params.id);
    if (dataset) {
      res.json({
        ...dataset.info,
        frameCount: dataset.files.length,
      });
    } else {
      res.status(404).json({ error: 'Dataset not found' });
    }
  });

  app.post('/api/config', (req, res) => {
    const updates = req.body;
    if (updates.defaultTargetFps !== undefined) {
      config.defaultTargetFps = updates.defaultTargetFps;
    }
    if (updates.defaultCompressionLevel !== undefined) {
      config.defaultCompressionLevel = updates.defaultCompressionLevel;
    }
    res.json(config);
  });

  app.get('/api/stats', (req, res) => {
    res.json(signaling.getStats());
  });

  app.post('/api/datasets/refresh', (req, res) => {
    reader.refreshDatasets();
    res.json({ success: true, datasets: reader.getDatasets() });
  });

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', uptime: Date.now() - startTime });
  });

  function start(port?: number) {
    const listenPort = port || config.port;
    server.listen(listenPort, () => {
      console.log(`
╔══════════════════════════════════════════════════════════════╗
║     Point Cloud Streaming Server v1.0.0                     ║
╠══════════════════════════════════════════════════════════════╣
║  HTTP Server:     http://localhost:${listenPort}              ║
║  WebSocket:       ws://localhost:${listenPort}/ws             ║
║  Data Directory:  ${config.dataDir.padEnd(42)}║
║  Datasets:        ${String(reader.getDatasets().length).padEnd(42)}║
║  Max Clients:     ${String(config.maxClients).padEnd(42)}║
║  Default FPS:     ${String(config.defaultTargetFps).padEnd(42)}║
╚══════════════════════════════════════════════════════════════╝
      `);
    });
  }

  function stop() {
    signaling.stop();
    server.close();
    console.log('Server stopped');
  }

  return {
    app,
    server,
    signaling,
    reader,
    compressor,
    start,
    stop,
    config,
  };
}
