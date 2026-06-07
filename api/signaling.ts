import { WebSocketServer, WebSocket } from 'ws';
import type { Server as HttpServer } from 'http';
import type { ClientSession, ServerConfig } from './types.js';
import { DEFAULT_CLIENT_CONFIG } from './types.js';
import { PointCloudReader } from './pointcloud/PointCloudReader.js';
import { ZstdCompressor } from './pointcloud/ZstdCompressor.js';
import { FrameScheduler } from './pointcloud/FrameScheduler.js';
import { ServerBitrateController } from './adaptive/BitrateController.js';

interface SignalingMessage {
  type: string;
  data: any;
  clientId?: string;
}

export class SignalingServer {
  private wss: WebSocketServer;
  private sessions: Map<string, ClientSession> = new Map();
  private schedulers: Map<string, FrameScheduler> = new Map();
  private controllers: Map<string, ServerBitrateController> = new Map();
  private reader: PointCloudReader;
  private compressor: ZstdCompressor;
  private config: ServerConfig;
  private sessionIdCounter: number = 0;

  constructor(
    server: HttpServer,
    reader: PointCloudReader,
    compressor: ZstdCompressor,
    config: ServerConfig
  ) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.reader = reader;
    this.compressor = compressor;
    this.config = config;
    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    this.wss.on('connection', (ws: WebSocket) => {
      const sessionId = this.generateSessionId();
      console.log(`New client connected: ${sessionId}`);

      const session: ClientSession = {
        id: sessionId,
        socket: ws,
        dataChannel: null,
        datasetId: '',
        config: { ...DEFAULT_CLIENT_CONFIG },
        connectedAt: Date.now(),
        lastStats: null,
        bytesSent: 0,
        framesSent: 0,
        state: 'idle',
      };

      this.sessions.set(sessionId, session);

      ws.on('message', (data: Buffer) => {
        this.handleMessage(sessionId, data);
      });

      ws.on('close', () => {
        this.handleDisconnect(sessionId);
      });

      ws.on('error', (error) => {
        console.error(`WebSocket error for ${sessionId}:`, error);
        this.handleDisconnect(sessionId);
      });

      this.sendMessage(sessionId, {
        type: 'welcome',
        data: {
          clientId: sessionId,
          datasets: this.reader.getDatasets(),
          serverConfig: {
            defaultFps: this.config.defaultTargetFps,
            maxClients: this.config.maxClients,
          },
        },
      });
    });

    console.log('Signaling server started on /ws');
  }

  private generateSessionId(): string {
    return `client_${++this.sessionIdCounter}_${Date.now().toString(36)}`;
  }

  private handleMessage(sessionId: string, data: Buffer): void {
    try {
      const message: SignalingMessage = JSON.parse(data.toString());
      const session = this.sessions.get(sessionId);
      
      if (!session) {
        console.warn(`Received message from unknown session: ${sessionId}`);
        return;
      }

      switch (message.type) {
        case 'join':
          this.handleJoin(sessionId, message.data);
          break;
        case 'leave':
          this.handleLeave(sessionId);
          break;
        case 'stats':
          this.handleStats(sessionId, message.data);
          break;
        case 'config':
          this.handleConfig(sessionId, message.data);
          break;
        case 'request':
          this.handleRequest(sessionId, message.data);
          break;
        default:
          console.warn(`Unknown message type: ${message.type}`);
      }
    } catch (error) {
      console.error('Error parsing message:', error);
    }
  }

  private handleJoin(sessionId: string, data: any): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    const { datasetId, config } = data;
    const dataset = this.reader.getDataset(datasetId);

    if (!dataset) {
      this.sendMessage(sessionId, {
        type: 'error',
        data: { message: `Dataset ${datasetId} not found` },
      });
      return;
    }

    if (this.sessions.size > this.config.maxClients) {
      this.sendMessage(sessionId, {
        type: 'error',
        data: { message: 'Server is full' },
      });
      return;
    }

    session.datasetId = datasetId;
    session.config = { ...DEFAULT_CLIENT_CONFIG, ...config };
    session.state = 'streaming';

    const compressor = new ZstdCompressor(session.config.compressionLevel);
    const scheduler = new FrameScheduler(this.reader, compressor, datasetId, {
      targetFps: session.config.targetFps,
      compressionLevel: session.config.compressionLevel,
      maxPointsPerFrame: session.config.maxPointsPerFrame,
      enableFrameSkip: true,
    });

    const controller = new ServerBitrateController(sessionId, session.config);
    controller.setScheduler(scheduler);

    const frameCallback = (frameData: Uint8Array, frameId: number) => {
      this.sendFrame(sessionId, frameData, frameId);
    };

    scheduler.addCallback(frameCallback);
    scheduler.start();

    this.schedulers.set(sessionId, scheduler);
    this.controllers.set(sessionId, controller);

    this.reader.preloadDataset(datasetId, 0, 30);

    console.log(`Client ${sessionId} joined dataset ${datasetId}`);
    
    this.sendMessage(sessionId, {
      type: 'joined',
      data: {
        dataset: dataset.info,
        config: session.config,
      },
    });
  }

  private handleLeave(sessionId: string): void {
    this.cleanupSession(sessionId);
    console.log(`Client ${sessionId} left`);
  }

  private handleStats(sessionId: string, stats: any): void {
    const session = this.sessions.get(sessionId);
    const controller = this.controllers.get(sessionId);
    
    if (session && controller) {
      session.lastStats = stats;
      
      if (this.config.enableAdaptiveControl) {
        const newConfig = controller.updateClientStats(stats);
        session.config = newConfig;
        
        this.sendMessage(sessionId, {
          type: 'config',
          data: newConfig,
        });
      }
    }
  }

  private handleConfig(sessionId: string, config: any): void {
    const session = this.sessions.get(sessionId);
    const scheduler = this.schedulers.get(sessionId);
    
    if (session && scheduler) {
      session.config = { ...session.config, ...config };
      scheduler.setConfig({
        targetFps: session.config.targetFps,
        compressionLevel: session.config.compressionLevel,
        maxPointsPerFrame: session.config.maxPointsPerFrame,
        enableFrameSkip: true,
      });

      console.log(`Client ${sessionId} config updated:`, session.config);
    }
  }

  private handleRequest(sessionId: string, request: any): void {
    const scheduler = this.schedulers.get(sessionId);
    if (!scheduler) return;

    switch (request.action) {
      case 'keyframe':
        scheduler.sendKeyFrame();
        break;
      case 'pause':
        scheduler.stop();
        break;
      case 'resume':
        scheduler.start();
        break;
      case 'seek':
        if (request.frameIndex !== undefined) {
          scheduler.stop();
          scheduler['frameIndex'] = request.frameIndex;
          scheduler.start();
        }
        break;
    }
  }

  private sendFrame(sessionId: string, frameData: Uint8Array, frameId: number): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.socket.readyState !== WebSocket.OPEN) return;

    try {
      session.socket.send(Buffer.from(frameData));
      session.bytesSent += frameData.length;
      session.framesSent++;
    } catch (error) {
      console.error(`Error sending frame to ${sessionId}:`, error);
    }
  }

  private sendMessage(sessionId: string, message: SignalingMessage): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.socket.readyState !== WebSocket.OPEN) return;

    try {
      session.socket.send(JSON.stringify(message));
    } catch (error) {
      console.error(`Error sending message to ${sessionId}:`, error);
    }
  }

  private handleDisconnect(sessionId: string): void {
    this.cleanupSession(sessionId);
    console.log(`Client disconnected: ${sessionId}`);
  }

  private cleanupSession(sessionId: string): void {
    const scheduler = this.schedulers.get(sessionId);
    if (scheduler) {
      scheduler.destroy();
      this.schedulers.delete(sessionId);
    }

    this.controllers.delete(sessionId);
    this.sessions.delete(sessionId);
  }

  getSession(sessionId: string): ClientSession | undefined {
    return this.sessions.get(sessionId);
  }

  getSessions(): ClientSession[] {
    return Array.from(this.sessions.values());
  }

  getStats() {
    const sessions = this.getSessions();
    return {
      totalClients: sessions.length,
      activeStreams: sessions.filter(s => s.state === 'streaming').length,
      totalBytesSent: sessions.reduce((sum, s) => sum + s.bytesSent, 0),
      totalFramesSent: sessions.reduce((sum, s) => sum + s.framesSent, 0),
      schedulers: Array.from(this.schedulers.entries()).map(([id, scheduler]) => ({
        clientId: id,
        ...scheduler.getStats(),
        frameIndex: scheduler.getFrameIndex(),
        config: scheduler.getConfig(),
      })),
    };
  }

  broadcast(message: SignalingMessage): void {
    const data = JSON.stringify(message);
    for (const session of this.sessions.values()) {
      if (session.socket.readyState === WebSocket.OPEN) {
        session.socket.send(data);
      }
    }
  }

  stop(): void {
    for (const scheduler of this.schedulers.values()) {
      scheduler.destroy();
    }
    this.schedulers.clear();
    this.controllers.clear();
    this.wss.close();
  }
}
