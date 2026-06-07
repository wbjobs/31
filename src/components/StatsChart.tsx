import { useState, useMemo } from 'react';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area, Legend
} from 'recharts';
import { ChevronDown, ChevronRight, TrendingUp, HardDrive, Zap, Activity } from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { cn } from '../lib/utils.js';

function formatTime(ms: number): string {
  const date = new Date(ms);
  return date.toLocaleTimeString('zh-CN', { hour12: false });
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  if (bytes >= 1024) return (bytes / 1024).toFixed(2) + ' KB';
  return bytes + ' B';
}

interface ChartCardProps {
  title: string;
  icon: any;
  color: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}

function ChartCard({ title, icon: Icon, color, children, defaultOpen = true }: ChartCardProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="bg-gray-900/70 border border-gray-700/50 rounded-lg overflow-hidden">
      <button
        onClick={() => setIsOpen(prev => !prev)}
        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-800/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Icon className={cn('w-4 h-4', color)} />
          <span className="text-sm font-medium text-gray-200">{title}</span>
        </div>
        {isOpen ? (
          <ChevronDown className="w-4 h-4 text-gray-400" />
        ) : (
          <ChevronRight className="w-4 h-4 text-gray-400" />
        )}
      </button>
      {isOpen && (
        <div className="px-4 pb-4 h-40">
          {children}
        </div>
      )}
    </div>
  );
}

function StatBadge({ label, value, color = 'text-cyan-400', suffix = '' }: {
  label: string;
  value: string | number;
  color?: string;
  suffix?: string;
}) {
  return (
    <div className="flex flex-col">
      <span className="text-[10px] text-gray-500 uppercase tracking-wider">{label}</span>
      <span className={cn('text-lg font-mono font-bold', color)}>
        {value}{suffix}
      </span>
    </div>
  );
}

export default function StatsChart() {
  const { metrics, latestMetrics, totalFramesReceived, totalFramesDropped, totalPointsReceived, showStatsPanel, setShowStatsPanel } = useAppStore();

  const chartData = useMemo(() => {
    return metrics.slice(-50).map((m) => ({
      ...m,
      time: formatTime(m.timestamp),
      dropped: totalFramesDropped,
    }));
  }, [metrics, totalFramesDropped]);

  const avgStats = useMemo(() => {
    if (metrics.length === 0) return null;
    const recent = metrics.slice(-30);
    return {
      avgFps: recent.reduce((sum, m) => sum + m.renderFps, 0) / recent.length,
      avgLatency: recent.reduce((sum, m) => sum + m.latency, 0) / recent.length,
      avgDecode: recent.reduce((sum, m) => sum + m.decodeTime, 0) / recent.length,
      avgRatio: recent.reduce((sum, m) => sum + m.compressionRatio, 0) / recent.length,
    };
  }, [metrics]);

  const dropRate = totalFramesReceived > 0 ? (totalFramesDropped / totalFramesReceived * 100).toFixed(1) : '0';

  if (!showStatsPanel) {
    return (
      <button
        onClick={() => setShowStatsPanel(true)}
        className="absolute bottom-4 right-4 z-20 p-2 bg-black/60 backdrop-blur-md border border-cyan-500/30 rounded-lg text-cyan-400 hover:bg-black/80 transition-all"
      >
        <Activity className="w-5 h-5" />
      </button>
    );
  }

  return (
    <div className="absolute bottom-0 left-0 right-80 z-20 h-72 bg-gray-950/90 backdrop-blur-xl border-t border-cyan-500/20">
      <div className="h-full flex flex-col">
        <div className="flex items-center justify-between px-4 py-2 border-b border-gray-800">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">性能统计</h3>
          </div>
          <div className="flex items-center gap-6">
            <StatBadge label="平均FPS" value={avgStats?.avgFps.toFixed(1) || '0'} color={Number(avgStats?.avgFps) >= 25 ? 'text-green-400' : Number(avgStats?.avgFps) >= 15 ? 'text-yellow-400' : 'text-red-400'} />
            <StatBadge label="平均延迟" value={avgStats?.avgLatency.toFixed(0) || '0'} suffix="ms" color={Number(avgStats?.avgLatency) < 100 ? 'text-green-400' : Number(avgStats?.avgLatency) < 200 ? 'text-yellow-400' : 'text-red-400'} />
            <StatBadge label="压缩率" value={avgStats ? (1 / avgStats.avgRatio * 100).toFixed(0) : '0'} suffix="%" color="text-purple-400" />
            <StatBadge label="丢帧率" value={dropRate} suffix="%" color={Number(dropRate) < 1 ? 'text-green-400' : Number(dropRate) < 5 ? 'text-yellow-400' : 'text-red-400'} />
            <StatBadge label="总点数" value={totalPointsReceived >= 1000000 ? (totalPointsReceived / 1000000).toFixed(1) + 'M' : totalPointsReceived >= 1000 ? (totalPointsReceived / 1000).toFixed(0) + 'K' : totalPointsReceived} color="text-cyan-400" />
          </div>
          <button
            onClick={() => setShowStatsPanel(false)}
            className="p-1 hover:bg-gray-800 rounded transition-colors"
          >
            <ChevronDown className="w-5 h-5 text-gray-400" />
          </button>
        </div>

        <div className="flex-1 grid grid-cols-3 gap-4 p-4">
          <ChartCard title="帧率趋势" icon={Zap} color="text-cyan-400">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="fpsGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00e5ff" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#00e5ff" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                <XAxis dataKey="time" stroke="#666" fontSize={10} />
                <YAxis stroke="#666" fontSize={10} domain={[0, 60]} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', borderRadius: '8px', fontSize: '12px' }}
                  labelStyle={{ color: '#ccc' }}
                />
                <Area type="monotone" dataKey="renderFps" stroke="#00e5ff" fill="url(#fpsGradient)" name="渲染FPS" strokeWidth={2} />
                <Area type="monotone" dataKey="networkFps" stroke="#b388ff" fill="transparent" name="目标FPS" strokeWidth={1} strokeDasharray="5 5" />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="延迟与解码时间" icon={TrendingUp} color="text-yellow-400">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                <XAxis dataKey="time" stroke="#666" fontSize={10} />
                <YAxis stroke="#666" fontSize={10} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', borderRadius: '8px', fontSize: '12px' }}
                  labelStyle={{ color: '#ccc' }}
                />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <Line type="monotone" dataKey="latency" stroke="#ffd54f" name="延迟(ms)" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="decodeTime" stroke="#4fc3f7" name="解码时间(ms)" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="renderTime" stroke="#81c784" name="渲染时间(ms)" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="缓冲区与数据量" icon={HardDrive} color="text-green-400">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="bufferGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#81c784" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#81c784" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="pointsGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f48fb1" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#f48fb1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                <XAxis dataKey="time" stroke="#666" fontSize={10} />
                <YAxis stroke="#666" fontSize={10} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', borderRadius: '8px', fontSize: '12px' }}
                  labelStyle={{ color: '#ccc' }}
                />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <Area type="monotone" dataKey="bufferLevel" stroke="#81c784" fill="url(#bufferGradient)" name="缓冲区(帧)" strokeWidth={2} />
                <Area type="monotone" dataKey="renderedPoints" stroke="#f48fb1" fill="url(#pointsGradient)" name="渲染点数" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      </div>
    </div>
  );
}
