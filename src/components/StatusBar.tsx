import { useMemo } from 'react';
import { Wifi, WifiOff, Activity, Clock, Database, Monitor } from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { cn } from '../lib/utils.js';

function StatusIndicator() {
  const { connection, isStreaming } = useAppStore();
  
  const statusConfig = useMemo(() => {
    switch (connection.state) {
      case 'connected':
        return {
          icon: Wifi,
          color: 'text-green-400',
          bgColor: 'bg-green-400/20',
          borderColor: 'border-green-400/50',
          label: isStreaming ? '已连接 · 播放中' : '已连接',
          pulse: true,
        };
      case 'connecting':
        return {
          icon: Wifi,
          color: 'text-yellow-400',
          bgColor: 'bg-yellow-400/20',
          borderColor: 'border-yellow-400/50',
          label: '连接中...',
          pulse: true,
        };
      case 'reconnecting':
        return {
          icon: Wifi,
          color: 'text-orange-400',
          bgColor: 'bg-orange-400/20',
          borderColor: 'border-orange-400/50',
          label: '重连中...',
          pulse: true,
        };
      case 'error':
        return {
          icon: WifiOff,
          color: 'text-red-400',
          bgColor: 'bg-red-400/20',
          borderColor: 'border-red-400/50',
          label: connection.error || '连接错误',
          pulse: false,
        };
      case 'disconnected':
      default:
        return {
          icon: WifiOff,
          color: 'text-gray-400',
          bgColor: 'bg-gray-400/20',
          borderColor: 'border-gray-400/50',
          label: '未连接',
          pulse: false,
        };
    }
  }, [connection, isStreaming]);

  const Icon = statusConfig.icon;

  return (
    <div className={cn(
      'flex items-center gap-2 px-3 py-1.5 rounded-lg border backdrop-blur-sm',
      statusConfig.bgColor,
      statusConfig.borderColor
    )}>
      <Icon className={cn('w-4 h-4', statusConfig.color, statusConfig.pulse && 'animate-pulse')} />
      <span className={cn('text-xs font-medium', statusConfig.color)}>
        {statusConfig.label}
      </span>
    </div>
  );
}

function StatItem({ icon: Icon, label, value, color = 'text-cyan-400' }: {
  icon: any;
  label: string;
  value: string | number;
  color?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <Icon className={cn('w-4 h-4', color)} />
      <div className="flex flex-col">
        <span className="text-[10px] text-gray-500 uppercase tracking-wider">{label}</span>
        <span className={cn('text-sm font-mono font-semibold', color)}>{value}</span>
      </div>
    </div>
  );
}

export default function StatusBar() {
  const { latestMetrics, totalFramesReceived, totalPointsReceived, currentFrame } = useAppStore();

  const formatNumber = (num: number): string => {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  };

  return (
    <div className="absolute top-0 left-0 right-0 z-20 h-14 px-4 py-2 bg-black/60 backdrop-blur-md border-b border-cyan-500/20">
      <div className="h-full flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-purple-500 flex items-center justify-center">
              <Monitor className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white tracking-tight">点云流可视化系统</h1>
              <p className="text-[10px] text-gray-400">Point Cloud Streaming v1.0</p>
            </div>
          </div>
          
          <div className="h-8 w-px bg-gray-700" />
          
          <StatusIndicator />
        </div>

        <div className="flex items-center gap-6">
          <StatItem
            icon={Activity}
            label="FPS"
            value={latestMetrics?.renderFps.toFixed(1) || '0'}
            color={latestMetrics && latestMetrics.renderFps >= 25 ? 'text-green-400' : latestMetrics && latestMetrics.renderFps >= 15 ? 'text-yellow-400' : 'text-red-400'}
          />
          
          <StatItem
            icon={Clock}
            label="延迟"
            value={`${latestMetrics?.latency || 0}ms`}
            color={latestMetrics && latestMetrics.latency < 100 ? 'text-green-400' : latestMetrics && latestMetrics.latency < 200 ? 'text-yellow-400' : 'text-red-400'}
          />
          
          <StatItem
            icon={Database}
            label="点数量"
            value={formatNumber(currentFrame?.pointCount || 0)}
            color="text-cyan-400"
          />
          
          <StatItem
            icon={Activity}
            label="总帧数"
            value={formatNumber(totalFramesReceived)}
            color="text-purple-400"
          />
        </div>
      </div>
    </div>
  );
}
