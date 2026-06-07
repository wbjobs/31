import { useEffect, useCallback } from 'react';
import { Settings } from 'lucide-react';
import PointCloudViewer from './components/PointCloudViewer.js';
import StatusBar from './components/StatusBar.js';
import ControlPanel from './components/ControlPanel.js';
import StatsChart from './components/StatsChart.js';
import { useAppStore } from './store/useAppStore.js';
import { usePointCloudStream } from './hooks/usePointCloudStream.js';
import { cn } from './lib/utils.js';

export default function App() {
  const { showControlPanel, setShowControlPanel, showStatsPanel, isStreaming, connection } = useAppStore();
  
  const { connect, disconnect } = usePointCloudStream();

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  const handleTogglePanel = useCallback(() => {
    setShowControlPanel(!showControlPanel);
  }, [showControlPanel, setShowControlPanel]);

  return (
    <div className="w-screen h-screen overflow-hidden bg-[#050505] text-white font-sans">
      <div className="relative w-full h-full">
        <StatusBar />

        <div className="absolute inset-0 pt-14 pb-0">
          <PointCloudViewer />
        </div>

        {!showControlPanel && (
          <button
            onClick={handleTogglePanel}
            className={cn(
              'absolute top-20 right-4 z-30 p-3 rounded-xl backdrop-blur-md border transition-all',
              isStreaming
                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400 hover:bg-cyan-500/30'
                : 'bg-gray-800/60 border-gray-700/50 text-gray-400 hover:bg-gray-800/80'
            )}
          >
            <Settings className="w-5 h-5" />
          </button>
        )}

        <ControlPanel />
        <StatsChart />

        {connection.state === 'disconnected' && !isStreaming && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/40 backdrop-blur-sm">
            <div className="text-center p-8 rounded-2xl bg-gray-900/80 border border-gray-700/50 backdrop-blur-xl max-w-md">
              <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-gradient-to-br from-cyan-500 to-purple-500 flex items-center justify-center">
                <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                  <div className="w-5 h-5 rounded-full bg-white animate-pulse" />
                </div>
              </div>
              
              <h2 className="text-2xl font-bold text-white mb-2">点云流可视化系统</h2>
              <p className="text-gray-400 mb-6">
                实时点云流式压缩与重建系统<br />
                支持 WebRTC / WebSocket 低延迟传输
              </p>

              <div className="space-y-3 text-left mb-6">
                <div className="flex items-center gap-3 text-sm text-gray-300">
                  <div className="w-2 h-2 rounded-full bg-cyan-400" />
                  <span>Zstandard 实时压缩</span>
                </div>
                <div className="flex items-center gap-3 text-sm text-gray-300">
                  <div className="w-2 h-2 rounded-full bg-purple-400" />
                  <span>WebAssembly 加速解码</span>
                </div>
                <div className="flex items-center gap-3 text-sm text-gray-300">
                  <div className="w-2 h-2 rounded-full bg-green-400" />
                  <span>智能降采样算法</span>
                </div>
                <div className="flex items-center gap-3 text-sm text-gray-300">
                  <div className="w-2 h-2 rounded-full bg-yellow-400" />
                  <span>带宽自适应控制</span>
                </div>
              </div>

              <p className="text-xs text-gray-500">
                请在右侧控制面板中选择数据集并点击「开始播放」
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
