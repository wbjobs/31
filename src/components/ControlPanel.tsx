import { useState, useCallback } from 'react';
import { 
  Settings, Play, Pause, Square, ChevronRight, ChevronDown,
  Sliders, Eye, Gauge, Wifi, RefreshCw, Layers
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { usePointCloudStream } from '../hooks/usePointCloudStream.js';
import { cn } from '../lib/utils.js';
import type { DownsampleMode } from '@shared/types.js';

interface SectionProps {
  title: string;
  icon: any;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

function Section({ title, icon: Icon, defaultOpen = true, children }: SectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="border border-gray-700/50 rounded-lg overflow-hidden bg-gray-900/50">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-800/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-cyan-400" />
          <span className="text-sm font-medium text-gray-200">{title}</span>
        </div>
        {isOpen ? (
          <ChevronDown className="w-4 h-4 text-gray-400" />
        ) : (
          <ChevronRight className="w-4 h-4 text-gray-400" />
        )}
      </button>
      {isOpen && (
        <div className="px-4 pb-4 space-y-4 border-t border-gray-700/50 pt-4">
          {children}
        </div>
      )}
    </div>
  );
}

function SliderControl({ label, value, onChange, min, max, step, unit = '' }: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  unit?: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex justify-between items-center">
        <label className="text-xs text-gray-400">{label}</label>
        <span className="text-xs font-mono text-cyan-400">
          {value}{unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-cyan-500"
      />
    </div>
  );
}

function ToggleButton({ label, value, onChange, icon: Icon }: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  icon?: any;
}) {
  return (
    <button
      onClick={() => onChange(!value)}
      className={cn(
        'w-full px-3 py-2 rounded-lg flex items-center justify-between transition-all',
        value 
          ? 'bg-cyan-500/20 border border-cyan-500/50 text-cyan-400' 
          : 'bg-gray-800/50 border border-gray-700/50 text-gray-400'
      )}
    >
      <div className="flex items-center gap-2">
        {Icon && <Icon className="w-4 h-4" />}
        <span className="text-sm">{label}</span>
      </div>
      <div className={cn(
        'w-10 h-5 rounded-full relative transition-colors',
        value ? 'bg-cyan-500' : 'bg-gray-600'
      )}>
        <div className={cn(
          'absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform',
          value ? 'translate-x-5' : 'translate-x-0.5'
        )} />
      </div>
    </button>
  );
}

export default function ControlPanel() {
  const {
    datasets,
    selectedDataset,
    setSelectedDataset,
    streamConfig,
    setStreamConfig,
    renderSettings,
    setRenderSettings,
    isStreaming,
    isPaused,
    setPaused,
    autoReconnect,
    setAutoReconnect,
    serverUrl,
    setServerUrl,
    showControlPanel,
    setShowControlPanel,
    resetStats,
    lodConfig,
    setLODConfig,
    lodEnabled,
    setLODEnabled,
  } = useAppStore();

  const { startStreaming, stopStreaming, sendRequest, updateDownsampleConfig } = usePointCloudStream();

  const handleStart = useCallback(() => {
    if (!selectedDataset) return;
    resetStats();
    startStreaming(selectedDataset, streamConfig);
  }, [selectedDataset, streamConfig, startStreaming, resetStats]);

  const handleStop = useCallback(() => {
    stopStreaming();
  }, [stopStreaming]);

  const handlePause = useCallback(() => {
    if (isPaused) {
      sendRequest('resume');
    } else {
      sendRequest('pause');
    }
    setPaused(!isPaused);
  }, [isPaused, sendRequest, setPaused]);

  const handleDownsampleModeChange = useCallback((mode: DownsampleMode) => {
    setStreamConfig({ downsampleMode: mode });
    updateDownsampleConfig({ mode });
  }, [setStreamConfig, updateDownsampleConfig]);

  const handleVoxelSizeChange = useCallback((size: number) => {
    setStreamConfig({ voxelSize: size });
    updateDownsampleConfig({ voxelSize: size });
  }, [setStreamConfig, updateDownsampleConfig]);

  const handleTargetPointCountChange = useCallback((count: number) => {
    setStreamConfig({ targetPointCount: count });
    updateDownsampleConfig({ targetPointCount: count });
  }, [setStreamConfig, updateDownsampleConfig]);

  return (
    <div className={cn(
      'absolute top-14 right-0 z-20 w-80 h-[calc(100vh-3.5rem)] transition-transform duration-300',
      showControlPanel ? 'translate-x-0' : 'translate-x-full'
    )}>
      <div className="h-full bg-gray-950/90 backdrop-blur-xl border-l border-cyan-500/20 flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">控制面板</h2>
          </div>
          <button
            onClick={() => setShowControlPanel(false)}
            className="p-1 hover:bg-gray-800 rounded transition-colors"
          >
            <ChevronRight className="w-5 h-5 text-gray-400" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <Section title="连接设置" icon={Wifi} defaultOpen={true}>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-gray-400 mb-1 block">服务器地址</label>
                <input
                  type="text"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-800/50 border border-gray-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-cyan-500/50"
                  placeholder="ws://localhost:3001/ws"
                  disabled={isStreaming}
                />
              </div>
              
              <div>
                <label className="text-xs text-gray-400 mb-1 block">选择数据集</label>
                <select
                  value={selectedDataset || ''}
                  onChange={(e) => setSelectedDataset(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-800/50 border border-gray-700 rounded-lg text-sm text-white focus:outline-none focus:border-cyan-500/50"
                  disabled={isStreaming}
                >
                  <option value="">-- 请选择 --</option>
                  {datasets.map((ds) => (
                    <option key={ds.id} value={ds.id}>
                      {ds.name} ({ds.frameCount}帧, {(ds.totalPoints / 1000000).toFixed(1)}M点)
                    </option>
                  ))}
                </select>
              </div>

              <ToggleButton
                label="自动重连"
                value={autoReconnect}
                onChange={setAutoReconnect}
                icon={RefreshCw}
              />

              <div className="flex gap-2 pt-2">
                {!isStreaming ? (
                  <button
                    onClick={handleStart}
                    disabled={!selectedDataset}
                    className={cn(
                      'flex-1 py-2 px-4 rounded-lg flex items-center justify-center gap-2 font-medium transition-all',
                      selectedDataset
                        ? 'bg-gradient-to-r from-cyan-500 to-purple-500 text-white hover:opacity-90'
                        : 'bg-gray-700 text-gray-500 cursor-not-allowed'
                    )}
                  >
                    <Play className="w-4 h-4" />
                    开始播放
                  </button>
                ) : (
                  <>
                    <button
                      onClick={handlePause}
                      className="flex-1 py-2 px-4 rounded-lg flex items-center justify-center gap-2 font-medium bg-yellow-500/20 border border-yellow-500/50 text-yellow-400 hover:bg-yellow-500/30 transition-all"
                    >
                      {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                      {isPaused ? '继续' : '暂停'}
                    </button>
                    <button
                      onClick={handleStop}
                      className="flex-1 py-2 px-4 rounded-lg flex items-center justify-center gap-2 font-medium bg-red-500/20 border border-red-500/50 text-red-400 hover:bg-red-500/30 transition-all"
                    >
                      <Square className="w-4 h-4" />
                      停止
                    </button>
                  </>
                )}
              </div>
            </div>
          </Section>

          <Section title="流控制" icon={Gauge} defaultOpen={true}>
            <div className="space-y-4">
              <SliderControl
                label="目标帧率 (FPS)"
                value={streamConfig.targetFps}
                onChange={(v) => setStreamConfig({ targetFps: Math.round(v) })}
                min={10}
                max={60}
                step={1}
                unit="fps"
              />
              
              <SliderControl
                label="压缩级别"
                value={streamConfig.compressionLevel}
                onChange={(v) => setStreamConfig({ compressionLevel: Math.round(v) })}
                min={1}
                max={12}
                step={1}
              />

              <SliderControl
                label="最大点数/帧"
                value={streamConfig.maxPointsPerFrame}
                onChange={(v) => setStreamConfig({ maxPointsPerFrame: Math.round(v) })}
                min={10000}
                max={200000}
                step={5000}
              />

              <div>
                <label className="text-xs text-gray-400 mb-2 block">降采样模式</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['voxel', 'random', 'none'] as DownsampleMode[]).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => handleDownsampleModeChange(mode)}
                      className={cn(
                        'py-2 px-2 rounded-lg text-xs font-medium transition-all',
                        streamConfig.downsampleMode === mode
                          ? 'bg-cyan-500/30 border border-cyan-500/50 text-cyan-400'
                          : 'bg-gray-800/50 border border-gray-700/50 text-gray-400 hover:bg-gray-800'
                      )}
                    >
                      {mode === 'voxel' ? '体素' : mode === 'random' ? '随机' : '关闭'}
                    </button>
                  ))}
                </div>
              </div>

              {streamConfig.downsampleMode === 'voxel' && (
                <SliderControl
                  label="体素大小"
                  value={streamConfig.voxelSize}
                  onChange={handleVoxelSizeChange}
                  min={0.001}
                  max={0.1}
                  step={0.001}
                />
              )}

              {streamConfig.downsampleMode === 'random' && (
                <SliderControl
                  label="目标点数"
                  value={streamConfig.targetPointCount}
                  onChange={handleTargetPointCountChange}
                  min={10000}
                  max={100000}
                  step={5000}
                />
              )}
            </div>
          </Section>

          <Section title="渲染设置" icon={Eye} defaultOpen={false}>
            <div className="space-y-4">
              <SliderControl
                label="点大小"
                value={renderSettings.pointSize}
                onChange={(v) => setRenderSettings({ pointSize: v })}
                min={0.001}
                max={0.1}
                step={0.001}
              />

              <ToggleButton
                label="顶点颜色"
                value={renderSettings.useVertexColors}
                onChange={(v) => setRenderSettings({ useVertexColors: v })}
              />

              <ToggleButton
                label="自动旋转"
                value={renderSettings.autoRotate}
                onChange={(v) => setRenderSettings({ autoRotate: v })}
              />

              <ToggleButton
                label="显示网格"
                value={renderSettings.showGrid}
                onChange={(v) => setRenderSettings({ showGrid: v })}
              />

              <ToggleButton
                label="显示坐标轴"
                value={renderSettings.showAxes}
                onChange={(v) => setRenderSettings({ showAxes: v })}
              />

              <div>
                <label className="text-xs text-gray-400 mb-2 block">背景样式</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['dark', 'gradient', 'stars'] as const).map((bg) => (
                    <button
                      key={bg}
                      onClick={() => setRenderSettings({ background: bg })}
                      className={cn(
                        'py-2 px-2 rounded-lg text-xs font-medium transition-all',
                        renderSettings.background === bg
                          ? 'bg-cyan-500/30 border border-cyan-500/50 text-cyan-400'
                          : 'bg-gray-800/50 border border-gray-700/50 text-gray-400 hover:bg-gray-800'
                      )}
                    >
                      {bg === 'dark' ? '深色' : bg === 'gradient' ? '渐变' : '星空'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Section>

          <Section title="LOD设置" icon={Layers} defaultOpen={true}>
            <div className="space-y-4">
              <ToggleButton
                label="启用LOD"
                value={lodEnabled}
                onChange={setLODEnabled}
              />

              {lodEnabled && (
                <>
                  <SliderControl
                    label="八叉树最大深度"
                    value={lodConfig.maxDepth}
                    onChange={(v) => setLODConfig({ maxDepth: Math.round(v) })}
                    min={3}
                    max={10}
                    step={1}
                  />

                  <SliderControl
                    label="最小节点点数"
                    value={lodConfig.minPointsPerNode}
                    onChange={(v) => setLODConfig({ minPointsPerNode: Math.round(v) })}
                    min={10}
                    max={200}
                    step={10}
                  />

                  <SliderControl
                    label="目标渲染点数"
                    value={lodConfig.targetPoints}
                    onChange={(v) => setLODConfig({ targetPoints: Math.round(v) })}
                    min={10000}
                    max={100000}
                    step={5000}
                  />

                  <SliderControl
                    label="视野中心偏置"
                    value={lodConfig.centerBias}
                    onChange={(v) => setLODConfig({ centerBias: v })}
                    min={0.5}
                    max={5}
                    step={0.1}
                  />

                  <SliderControl
                    label="距离影响因子"
                    value={lodConfig.distanceFactor}
                    onChange={(v) => setLODConfig({ distanceFactor: v })}
                    min={0.01}
                    max={0.5}
                    step={0.01}
                  />

                  <div className="bg-gray-800/50 rounded-lg p-3 text-xs text-gray-400 space-y-1">
                    <p><span className="text-cyan-400">提示:</span></p>
                    <p>• 增大最大深度可获得更精细的LOD层次</p>
                    <p>• 增大中心偏置使视野中心更清晰</p>
                    <p>• 增近距离因子使远处点更少</p>
                  </div>
                </>
              )}
            </div>
          </Section>

          <Section title="高级设置" icon={Sliders} defaultOpen={false}>
            <div className="space-y-4">
              <ToggleButton
                label="Bloom效果"
                value={renderSettings.bloomEffect}
                onChange={(v) => setRenderSettings({ bloomEffect: v })}
              />
              
              <button
                onClick={() => sendRequest('keyframe')}
                className="w-full py-2 px-4 rounded-lg bg-purple-500/20 border border-purple-500/50 text-purple-400 text-sm font-medium hover:bg-purple-500/30 transition-all"
              >
                请求关键帧
              </button>

              <button
                onClick={resetStats}
                className="w-full py-2 px-4 rounded-lg bg-gray-700/50 border border-gray-600/50 text-gray-300 text-sm font-medium hover:bg-gray-700 transition-all"
              >
                重置统计
              </button>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
