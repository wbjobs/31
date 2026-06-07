## 1. 架构设计

系统采用客户端-服务器架构，通过WebRTC实现点对点低延迟数据传输。服务端负责点云数据读取、压缩和推流，前端负责数据接收、解码、降采样和实时渲染。

```mermaid
graph TD
    subgraph "服务端 (Node.js)"
        A["点云文件读取器"] --> B["帧管理器"]
        B --> C["Zstandard压缩器"]
        C --> D["WebRTC DataChannel"]
        E["连接管理器"] --> D
        F["自适应控制器"] --> B
        F --> C
        G["信令服务 (WebSocket)"] <--> E
    end
    
    subgraph "前端 (React + WebAssembly)"
        H["信令客户端"] <--> G
        I["WebRTC连接"] <--> D
        I --> J["数据缓冲区"]
        J --> K["WASM Zstandard解压"]
        K --> L["WASM点云降采样"]
        L --> M["Three.js渲染器"]
        N["性能统计器"] --> M
        N --> O["反馈控制器"]
        O --> I
    end
    
    subgraph "数据格式"
        P[".bin点云文件"]
        Q["帧头 + 压缩数据"]
        R["Float32Array点云数据"]
    end
    
    A --> P
    C --> Q
    L --> R
    M --> R
```

## 2. 技术描述

### 2.1 前端技术栈
- **框架**: React 18 + TypeScript
- **构建工具**: Vite 5
- **3D渲染**: Three.js @0.160 + @react-three/fiber @8 + @react-three/drei @9
- **样式**: TailwindCSS 3
- **图表**: recharts @2
- **WebAssembly**: Rust + wasm-bindgen + wasm-pack
- **WebRTC**: wrtc (服务端) + 原生RTCPeerConnection (前端)

### 2.2 服务端技术栈
- **运行时**: Node.js 20+
- **Web框架**: Express 4
- **WebSocket**: ws @8
- **WebRTC**: wrtc @0.4
- **Zstandard**: @mongodb-js/zstd @1
- **二进制处理**: 原生Buffer API

### 2.3 WebAssembly模块
- **语言**: Rust
- **压缩算法**: Zstandard (zstd crate)
- **降采样算法**: 体素栅格法 + 随机采样
- **内存管理**: wasm-bindgen + SharedArrayBuffer (可选)

## 3. 目录结构

```
project-root/
├── client/                          # 前端代码
│   ├── src/
│   │   ├── components/
│   │   │   ├── PointCloudViewer.tsx    # 点云渲染组件
│   │   │   ├── ControlPanel.tsx        # 控制面板
│   │   │   ├── StatusBar.tsx           # 状态栏
│   │   │   └── StatsChart.tsx          # 统计图表
│   │   ├── hooks/
│   │   │   ├── useWebRTC.ts            # WebRTC连接Hook
│   │   │   ├── usePerformance.ts       # 性能统计Hook
│   │   │   └── usePointCloudBuffer.ts  # 点云缓冲Hook
│   │   ├── wasm/
│   │   │   ├── pkg/                    # WASM编译输出
│   │   │   └── src/
│   │   │       └── lib.rs              # Rust WASM源码
│   │   ├── utils/
│   │   │   ├── pointCloudParser.ts     # 点云解析
│   │   │   └── adaptiveControl.ts      # 自适应控制逻辑
│   │   ├── types/
│   │   │   └── index.ts                # 类型定义
│   │   ├── App.tsx
│   │   └── main.tsx
│   └── package.json
├── server/                          # 服务端代码
│   ├── src/
│   │   ├── index.ts                   # 入口文件
│   │   ├── server.ts                  # Express服务器
│   │   ├── signaling.ts               # WebSocket信令
│   │   ├── webrtc/
│   │   │   ├── ConnectionManager.ts   # 连接管理
│   │   │   └── DataChannelHandler.ts  # DataChannel处理
│   │   ├── pointcloud/
│   │   │   ├── PointCloudReader.ts    # .bin文件读取
│   │   │   ├── FrameScheduler.ts      # 帧调度器
│   │   │   └── ZstdCompressor.ts      # Zstd压缩
│   │   ├── adaptive/
│   │   │   └── BitrateController.ts   # 码率控制
│   │   └── types.ts
│   └── package.json
├── data/                            # 点云数据目录
│   └── sample/                         # 示例点云序列
└── README.md
```

## 4. 数据格式定义

### 4.1 点云帧格式 (.bin)

| 字段 | 类型 | 字节数 | 描述 |
|------|------|--------|------|
| pointCount | uint32 | 4 | 点数量 |
| points | float32[pointCount * 6] | pointCount * 24 | xyzrgb数据，每个点6个float |

### 4.2 传输帧格式

| 字段 | 类型 | 字节数 | 描述 |
|------|------|--------|------|
| magic | uint16 | 2 | 魔术字 0xPC |
| version | uint8 | 1 | 版本号 |
| frameId | uint32 | 4 | 帧序号 |
| timestamp | uint64 | 8 | 时间戳 (微秒) |
| originalSize | uint32 | 4 | 原始数据大小 |
| compressedSize | uint32 | 4 | 压缩后大小 |
| pointCount | uint32 | 4 | 点数量 |
| flags | uint8 | 1 | 标志位 (0x01=关键帧) |
| reserved | uint8[3] | 3 | 保留 |
| compressedData | uint8[] | compressedSize | Zstd压缩的点云数据 |

**帧头总大小**: 27字节

### 4.3 控制消息格式 (JSON)

```typescript
interface ControlMessage {
  type: 'stats' | 'request' | 'config';
  timestamp: number;
  data: StatsData | RequestData | ConfigData;
}

interface StatsData {
  renderFps: number;
  decodeTime: number;
  networkLatency: number;
  bufferLevel: number;
  droppedFrames: number;
}

interface ConfigData {
  targetFps: number;
  compressionLevel: number;
  maxPointsPerFrame: number;
}
```

## 5. API定义

### 5.1 HTTP接口

| 方法 | 路径 | 描述 |
|------|------|------|
| GET | /api/info | 获取服务端信息 |
| GET | /api/datasets | 获取可用点云数据集列表 |
| POST | /api/config | 更新服务端配置 |

### 5.2 WebSocket信令消息

| 消息类型 | 方向 | 描述 |
|----------|------|------|
| offer | 客户端→服务端 | WebRTC SDP Offer |
| answer | 服务端→客户端 | WebRTC SDP Answer |
| ice-candidate | 双向 | ICE候选交换 |
| join | 客户端→服务端 | 加入请求，携带数据集ID |
| welcome | 服务端→客户端 | 连接确认，携带会话配置 |
| config | 双向 | 配置更新 |

## 6. 服务端架构

```mermaid
flowchart TD
    subgraph "入口层"
        A["Express HTTP Server"]
        B["WebSocket Signaling"]
    end
    
    subgraph "连接层"
        C["ConnectionManager"]
        D["PeerConnection Pool"]
        E["DataChannel Pool"]
    end
    
    subgraph "业务层"
        F["FrameScheduler"]
        G["PointCloudReader"]
        H["ZstdCompressor"]
        I["BitrateController"]
    end
    
    subgraph "数据层"
        J[".bin 点云文件"]
        K["配置文件 (JSON)"]
    end
    
    A --> C
    B --> C
    C --> D
    D --> E
    E --> F
    F --> G
    F --> H
    I --> F
    I --> H
    G --> J
    C --> K
```

### 6.1 核心模块说明

1. **ConnectionManager**
   - 管理所有WebRTC连接
   - 处理信令交换
   - 连接状态监控与自动清理
   - 支持多客户端并发

2. **FrameScheduler**
   - 按目标帧率调度帧发送
   - 帧优先级管理（关键帧优先）
   - 基于客户端反馈调整发送速率
   - 跳帧策略避免拥塞

3. **ZstdCompressor**
   - 支持动态压缩级别 (1-22)
   - 字典训练优化小文件压缩率
   - 多线程压缩（Node.js worker_threads）
   - 压缩性能统计

4. **BitrateController**
   - PID控制器实现带宽估计
   - 基于延迟梯度的拥塞检测
   - 渲染帧率反馈驱动调整
   - 平滑过渡避免参数抖动

## 7. 前端架构

```mermaid
flowchart TD
    subgraph "UI层"
        A["App.tsx"]
        B["PointCloudViewer (Three.js)"]
        C["ControlPanel"]
        D["StatusBar"]
        E["StatsChart"]
    end
    
    subgraph "业务逻辑层"
        F["useWebRTC Hook"]
        G["usePerformance Hook"]
        H["usePointCloudBuffer Hook"]
    end
    
    subgraph "WebAssembly层"
        I["ZstdDecoder (WASM)"]
        J["PointCloudDownsampler (WASM)"]
    end
    
    subgraph "数据层"
        K["DataChannel Buffer"]
        L["Frame Cache"]
    end
    
    A --> B
    A --> C
    A --> D
    A --> E
    B --> H
    C --> F
    F --> I
    I --> J
    J --> H
    F --> K
    H --> L
    G --> E
```

### 7.1 WebAssembly模块设计

```rust
// lib.rs Rust WASM接口
#[wasm_bindgen]
pub struct PointCloudProcessor {
    decompressor: ZstdDecompressor,
    voxel_size: f32,
}

#[wasm_bindgen]
impl PointCloudProcessor {
    #[wasm_bindgen(constructor)]
    pub fn new(voxel_size: f32) -> Result<PointCloudProcessor, JsValue>;
    
    pub fn decompress(&mut self, compressed: &[u8]) -> Result<Vec<u8>, JsValue>;
    
    pub fn downsample_voxel(
        &self, 
        points: &[f32], 
        point_count: u32
    ) -> Result<Vec<f32>, JsValue>;
    
    pub fn downsample_random(
        &self, 
        points: &[f32], 
        target_count: u32
    ) -> Result<Vec<f32>, JsValue>;
}
```

## 8. 性能优化策略

### 8.1 传输优化
- WebRTC DataChannel ordered=false, maxRetransmits=0
- 帧分片传输 (最大16KB per message)
- 选择性重传关键帧
- 前向纠错 (FEC) 可选

### 8.2 渲染优化
- Three.js BufferGeometry动态更新
- 点大小自适应距离
- 视锥体剔除
- 层级细节 (LOD)

### 8.3 内存优化
- WASM内存与JS内存共享
- 对象池复用TypedArray
- 帧缓存LRU淘汰策略

## 9. 带宽自适应算法

### 9.1 状态机

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> BUFFERING: 连接建立
    BUFFERING --> STEADY: 缓冲充足
    STEADY --> INCREASING: 帧率持续达标
    INCREASING --> STEADY: 达到目标
    STEADY --> DECREASING: 性能下降
    DECREASING --> STEADY: 恢复正常
    STEADY --> STALLING: 严重卡顿
    STALLING --> DECREASING: 逐步恢复
```

### 9.2 调整规则

| 条件 | 动作 |
|------|------|
| 渲染FPS > 目标FPS × 1.1 持续5秒 | 提升发送FPS 10% |
| 渲染FPS < 目标FPS × 0.8 持续3秒 | 降低发送FPS 20% |
| 网络延迟 > 200ms | 提高压缩级别，降低分辨率 |
| 缓冲区 < 3帧 | 紧急降低帧率，跳帧 |
| 缓冲区 > 10帧 | 提高帧率 |
