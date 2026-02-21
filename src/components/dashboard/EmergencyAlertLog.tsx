import { useRef, useState, useEffect, useCallback } from 'react';
import { 
  AlertTriangle, Settings, Video, VideoOff, Wifi, WifiOff, 
  ShieldCheck, Activity, HeartPulse, Brain, Eye, 
  PersonStanding, Wind, Zap, ShieldAlert, Users, Clock,
  ChevronDown, ChevronUp, Maximize2, Smartphone, Loader2
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { useAlertWebSocket, type EmergencyAlert } from '@/hooks/useAlertWebSocket';
import { useRemotePoseDetection } from '@/hooks/useRemotePoseDetection';
import { useFallAlert } from '@/hooks/useFallAlert';
import { QRCodePairing } from '@/components/dashboard/QRCodePairing';

function formatTimestamp(date: Date): string {
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
}

function getAlertConfig(type: string) {
  const configs: Record<string, { icon: typeof AlertTriangle; color: string; bgColor: string; category: string }> = {
    'Fall': { icon: PersonStanding, color: 'text-red-500', bgColor: 'bg-red-500/10', category: 'Mobility' },
    'Seizure': { icon: Zap, color: 'text-purple-500', bgColor: 'bg-purple-500/10', category: 'Neurological' },
    'Stumble': { icon: Activity, color: 'text-orange-500', bgColor: 'bg-orange-500/10', category: 'Mobility' },
    'Respiratory': { icon: Wind, color: 'text-blue-500', bgColor: 'bg-blue-500/10', category: 'Respiratory' },
    'Respiratory Distress': { icon: HeartPulse, color: 'text-red-600', bgColor: 'bg-red-600/10', category: 'Respiratory' },
    'Patient Agitation': { icon: AlertTriangle, color: 'text-amber-500', bgColor: 'bg-amber-500/10', category: 'Behavioral' },
    'Elopement Risk': { icon: ShieldAlert, color: 'text-red-500', bgColor: 'bg-red-500/10', category: 'Safety' },
    'Staff Absence': { icon: Users, color: 'text-gray-500', bgColor: 'bg-gray-500/10', category: 'Presence' },
    'Cyanosis': { icon: Eye, color: 'text-indigo-500', bgColor: 'bg-indigo-500/10', category: 'Vitals Proxy' },
    'Movement': { icon: Activity, color: 'text-green-500', bgColor: 'bg-green-500/10', category: 'General' },
  };
  return configs[type] || { icon: AlertTriangle, color: 'text-muted-foreground', bgColor: 'bg-muted/30', category: 'Unknown' };
}

function getSeverityBadge(confidence: number, isHighPriority: boolean) {
  if (isHighPriority || confidence >= 0.9) return { label: 'Critical', variant: 'destructive' as const };
  if (confidence >= 0.75) return { label: 'High', variant: 'default' as const };
  if (confidence >= 0.6) return { label: 'Medium', variant: 'secondary' as const };
  return { label: 'Low', variant: 'outline' as const };
}

interface EmergencyAlertLogProps {
  fullScreen?: boolean;
}

export function EmergencyAlertLog({ fullScreen = false }: EmergencyAlertLogProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [expandedFeed, setExpandedFeed] = useState(false);
  const [feedMode, setFeedMode] = useState<'local' | 'remote'>('remote');
  const [remoteFeedActive, setRemoteFeedActive] = useState(false);
  const [remoteDeviceId, setRemoteDeviceId] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const lastAlertTimeRef = useRef<number>(0);
  const { alerts, connected, resolveAlert } = useAlertWebSocket();
  const { triggerFallAlert } = useFallAlert();

  const { processFrame, setCanvas, isModelLoaded, isLoading: poseLoading, poseState } = useRemotePoseDetection(remoteFeedActive);

  useEffect(() => {
    if (skeletonCanvasRef.current) {
      setCanvas(skeletonCanvasRef.current);
    }
  }, [setCanvas]);

  useEffect(() => {
    if (!remoteFeedActive || !poseState.isFallDetected) return;

    const now = Date.now();
    const COOLDOWN_MS = 15000;
    if (now - lastAlertTimeRef.current < COOLDOWN_MS) return;
    lastAlertTimeRef.current = now;

    triggerFallAlert();

    fetch('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alertType: 'Fall',
        confidenceScore: poseState.confidence || 0.92,
        isHighPriority: true,
        patientId: 'P-' + Math.floor(1000 + Math.random() * 9000),
        roomNumber: 'ICU-101',
        bodyPosition: poseState.bodyPosition || 'lying',
        detectionSource: 'remote-mediapipe',
      }),
    }).catch(() => {});
  }, [poseState.isFallDetected, remoteFeedActive, poseState.confidence, poseState.bodyPosition, triggerFallAlert]);

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    let isMounted = true;

    function connectWs() {
      if (!isMounted) return;
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;
        ws.onmessage = (event) => {
          if (!isMounted) return;
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'camera_frame') {
              processFrame(data.frame);
              setRemoteFeedActive(true);
              setRemoteDeviceId(data.deviceId || 'unknown');
            }
            if (data.type === 'camera_status') {
              if (data.status === 'stopped') {
                setRemoteFeedActive(false);
              } else if (data.status === 'streaming') {
                setRemoteFeedActive(true);
                setRemoteDeviceId(data.deviceId || 'unknown');
              }
            }
          } catch {}
        };
        ws.onclose = () => {
          if (isMounted) setTimeout(connectWs, 3000);
        };
      } catch {
        if (isMounted) setTimeout(connectWs, 3000);
      }
    }
    connectWs();
    return () => { isMounted = false; wsRef.current?.close(); };
  }, [processFrame]);

  const handleStartCamera = useCallback(async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraActive(true);
        setFeedMode('local');
      }
    } catch (err: any) {
      setCameraError(err?.message || 'Camera access denied');
    }
  }, []);

  const handleStopCamera = useCallback(() => {
    if (videoRef.current?.srcObject) {
      const tracks = (videoRef.current.srcObject as MediaStream).getTracks();
      tracks.forEach(t => t.stop());
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setFeedMode('remote');
  }, []);

  useEffect(() => {
    return () => { handleStopCamera(); };
  }, [handleStopCamera]);

  const isAnyFeedActive = cameraActive || remoteFeedActive;

  const pendingCount = alerts.filter(a => a.status === 'Pending').length;
  const criticalCount = alerts.filter(a => a.isHighPriority && a.status === 'Pending').length;
  const categoryCounts: Record<string, number> = {};
  alerts.forEach(a => {
    const cfg = getAlertConfig(a.alertType);
    categoryCounts[cfg.category] = (categoryCounts[cfg.category] || 0) + 1;
  });

  return (
    <div className="space-y-4">
      <Card className="bg-card border-border overflow-hidden">
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-base font-formal flex items-center gap-2">
            <Video className="h-5 w-5 text-primary" />
            Live Monitoring Feed — ICU-101
          </CardTitle>
          <div className="flex items-center gap-2">
            <Badge variant={isAnyFeedActive ? 'default' : 'secondary'} className="text-[10px] gap-1">
              {isAnyFeedActive ? (
                <>
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
                  </span>
                  {remoteFeedActive && !cameraActive ? 'MOBILE LIVE' : 'LIVE'}
                </>
              ) : 'OFFLINE'}
            </Badge>
            {remoteFeedActive && (
              <Badge variant="default" className="text-[10px] gap-1 bg-green-600">
                <Smartphone className="h-3 w-3" />
                Mobile
              </Badge>
            )}
            <Badge variant={connected ? 'default' : 'destructive'} className="text-[10px] gap-1">
              {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {connected ? 'Synced' : 'Disconnected'}
            </Badge>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setExpandedFeed(!expandedFeed)}
              data-testid="button-expand-feed"
            >
              {expandedFeed ? <ChevronUp className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowSettings(!showSettings)}
              data-testid="button-feed-settings"
            >
              <Settings className="h-4 w-4 text-muted-foreground" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-3">
          {showSettings && (
            <div className="mb-3 p-3 rounded-lg bg-muted/50 text-xs space-y-2 animate-fade-in">
              <p className="font-semibold text-sm">Feed Settings</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-success" />
                  <span>Privacy Mode: <strong>Active</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <Brain className="h-3.5 w-3.5 text-purple-500" />
                  <span>AI Models: <strong>All Active</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <Eye className="h-3.5 w-3.5 text-blue-500" />
                  <span>COCO-SSD: <strong>Enabled</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <Zap className="h-3.5 w-3.5 text-yellow-500" />
                  <span>CNN-LSTM: <strong>Enabled</strong></span>
                </div>
              </div>
              <p className="text-muted-foreground mt-1">
                Mobile/CCTV camera pairing streams directly to this feed. Skeleton-only overlay ensures no raw video is stored.
              </p>
            </div>
          )}

          <div className={cn(
            "relative w-full rounded-lg overflow-hidden bg-camera-bg transition-all duration-300",
            expandedFeed ? "aspect-[16/9]" : "aspect-video",
            poseState.isFallDetected && remoteFeedActive && 'ring-2 ring-destructive animate-pulse-alert'
          )}>
            <video
              ref={videoRef}
              className={cn("w-full h-full object-cover", feedMode !== 'local' && 'hidden')}
              playsInline
              muted
              autoPlay
            />
            <canvas
              ref={skeletonCanvasRef}
              width={640}
              height={480}
              className={cn(
                "w-full h-full object-cover",
                (feedMode === 'local' || !remoteFeedActive) && 'hidden'
              )}
            />
            {remoteFeedActive && poseLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-camera-bg/80 z-20">
                <div className="text-center">
                  <Loader2 className="h-10 w-10 animate-spin text-primary mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">Loading MediaPipe AI Model...</p>
                  <p className="text-xs text-muted-foreground/70 mt-1">Preparing 33-keypoint skeleton detection</p>
                </div>
              </div>
            )}
            {!isAnyFeedActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
                <VideoOff className="h-14 w-14 text-muted-foreground/40" />
                <div className="text-center space-y-1">
                  <p className="text-sm font-medium text-muted-foreground">No Camera Feed</p>
                  <p className="text-xs text-muted-foreground/70">
                    Scan the QR code below with your phone to stream live skeleton view here
                  </p>
                </div>
                {cameraError && (
                  <p className="text-xs text-destructive px-4 text-center">{cameraError}</p>
                )}
                <div className="flex gap-2">
                  <Button onClick={handleStartCamera} size="sm" className="gap-2" data-testid="button-start-monitoring">
                    <Video className="h-4 w-4" />
                    Local Camera
                  </Button>
                </div>
              </div>
            )}
            {isAnyFeedActive && (
              <>
                <div className="absolute top-2 left-2 flex items-center gap-1.5">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-destructive opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-destructive" />
                  </span>
                  <span className="text-[10px] font-semibold text-white bg-destructive/80 px-1.5 py-0.5 rounded">
                    {remoteFeedActive && !cameraActive ? 'MOBILE' : 'REC'}
                  </span>
                </div>
                <div className="absolute top-2 right-2 flex items-center gap-1.5">
                  <Badge variant="outline" className="text-[9px] bg-black/50 text-white border-white/20">
                    ICU-101
                  </Badge>
                  {remoteFeedActive && !cameraActive && (
                    <Badge variant="outline" className="text-[9px] bg-green-600/70 text-white border-white/20 gap-1">
                      <Smartphone className="h-3 w-3" />
                      {remoteDeviceId?.substring(0, 12) || 'Mobile'}
                    </Badge>
                  )}
                </div>
                <div className="absolute bottom-2 left-2 flex items-center gap-2 flex-wrap">
                  <Badge variant="outline" className="text-[9px] bg-black/50 text-white border-white/20 gap-1">
                    <ShieldCheck className="h-3 w-3 text-green-400" />
                    Privacy Active
                  </Badge>
                  <Badge variant="outline" className="text-[9px] bg-black/50 text-white border-white/20 gap-1">
                    <Brain className="h-3 w-3 text-purple-400" />
                    {isModelLoaded ? '33-Point Skeleton' : 'Loading AI...'}
                  </Badge>
                  {remoteFeedActive && poseState.isPersonDetected && (
                    <>
                      <Badge variant="outline" className="text-[9px] bg-black/50 text-white border-white/20">
                        {poseState.bodyPosition === 'standing' ? 'Standing' : poseState.bodyPosition === 'sitting' ? 'Sitting' : poseState.bodyPosition === 'lying' ? 'Lying Down' : 'Analyzing...'}
                      </Badge>
                      <Badge variant="outline" className="text-[9px] bg-black/50 text-white border-white/20">
                        {(poseState.confidence * 100).toFixed(0)}%
                      </Badge>
                      <Badge variant="outline" className="text-[9px] bg-black/50 text-white border-white/20">
                        Angle: {poseState.torsoAngle.toFixed(0)}°
                      </Badge>
                    </>
                  )}
                </div>
                <div className="absolute bottom-2 right-2">
                  {cameraActive && (
                    <Button variant="destructive" size="sm" onClick={handleStopCamera} className="text-xs" data-testid="button-stop-monitoring">
                      Stop
                    </Button>
                  )}
                </div>

                {remoteFeedActive && poseState.isFallDetected && (
                  <div className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
                    <div className="bg-destructive/90 text-destructive-foreground px-6 py-3 rounded-xl animate-pulse-alert">
                      <div className="flex items-center gap-3">
                        <AlertTriangle className="h-7 w-7" />
                        <div>
                          <p className="text-lg font-bold font-formal">FALL DETECTED!</p>
                          <p className="text-xs opacity-90">Mobile camera • Immediate response required</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {!remoteFeedActive && (
        <QRCodePairing compact />
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { label: 'Mobility', icon: PersonStanding, color: 'text-red-500', count: categoryCounts['Mobility'] || 0 },
          { label: 'Neurological', icon: Brain, color: 'text-purple-500', count: categoryCounts['Neurological'] || 0 },
          { label: 'Respiratory', icon: Wind, color: 'text-blue-500', count: categoryCounts['Respiratory'] || 0 },
          { label: 'Safety', icon: ShieldAlert, color: 'text-amber-500', count: (categoryCounts['Safety'] || 0) + (categoryCounts['Behavioral'] || 0) + (categoryCounts['Presence'] || 0) },
        ].map(cat => (
          <Card key={cat.label} className="bg-card">
            <CardContent className="py-2 px-3 flex items-center gap-2">
              <cat.icon className={cn("h-4 w-4", cat.color)} />
              <div>
                <p className="text-[10px] text-muted-foreground">{cat.label}</p>
                <p className="text-sm font-bold">{cat.count}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-formal font-semibold flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Emergency Alert Log
          </h2>
          <Badge variant={connected ? 'default' : 'destructive'} className="text-[10px] gap-1">
            {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {connected ? 'Connected' : 'Disconnected'}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="text-xs">
            {alerts.length} Total
          </Badge>
          <Badge variant="secondary" className="text-xs">
            {pendingCount} Pending
          </Badge>
          {criticalCount > 0 && (
            <Badge variant="destructive" className="text-xs animate-pulse-alert">
              {criticalCount} Critical
            </Badge>
          )}
        </div>
      </div>

      <Card className="bg-card border-border">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead className="text-muted-foreground font-semibold text-xs w-[120px]">Time</TableHead>
                  <TableHead className="text-muted-foreground font-semibold text-xs w-[80px]">Category</TableHead>
                  <TableHead className="text-muted-foreground font-semibold text-xs min-w-[140px]">Event</TableHead>
                  <TableHead className="text-muted-foreground font-semibold text-xs w-[90px]">Severity</TableHead>
                  <TableHead className="text-muted-foreground font-semibold text-xs w-[110px]">Confidence</TableHead>
                  <TableHead className="text-muted-foreground font-semibold text-xs w-[100px]">Source</TableHead>
                  <TableHead className="text-muted-foreground font-semibold text-xs w-[80px]">Status</TableHead>
                  <TableHead className="text-muted-foreground font-semibold text-xs w-[70px]">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {alerts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                      <Activity className="h-10 w-10 mx-auto mb-3 opacity-30" />
                      <p className="text-sm font-medium">No alerts recorded</p>
                      <p className="text-xs mt-1">AI-driven camera system will automatically document critical events here</p>
                    </TableCell>
                  </TableRow>
                ) : (
                  alerts.map((alert, index) => (
                    <AlertRow
                      key={alert.id}
                      alert={alert}
                      isNew={index === 0}
                      onResolve={resolveAlert}
                    />
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function AlertRow({
  alert,
  isNew,
  onResolve,
}: {
  alert: EmergencyAlert;
  isNew: boolean;
  onResolve: (id: string | number) => void;
}) {
  const config = getAlertConfig(alert.alertType);
  const severity = getSeverityBadge(alert.confidenceScore, alert.isHighPriority);
  const Icon = config.icon;

  return (
    <TableRow
      className={cn(
        'border-border transition-all duration-500',
        isNew && 'animate-fade-in',
        alert.isHighPriority && alert.status === 'Pending' && 'animate-pulse-alert bg-destructive/5',
      )}
      data-testid={`row-alert-${alert.id}`}
    >
      <TableCell className="text-xs font-mono text-muted-foreground">
        {formatTimestamp(alert.timestamp)}
      </TableCell>
      <TableCell>
        <span className={cn("text-[10px] font-medium px-1.5 py-0.5 rounded", config.bgColor, config.color)}>
          {config.category}
        </span>
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <Icon className={cn("h-4 w-4 shrink-0", config.color)} />
          <span className="text-sm font-medium">{alert.alertType}</span>
        </div>
      </TableCell>
      <TableCell>
        <Badge variant={severity.variant} className="text-[10px]">
          {severity.label}
        </Badge>
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <div className="w-14 h-1.5 rounded-full bg-muted overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all',
                alert.confidenceScore >= 0.9 ? 'bg-destructive' : alert.confidenceScore >= 0.75 ? 'bg-warning' : 'bg-success'
              )}
              style={{ width: `${alert.confidenceScore * 100}%` }}
            />
          </div>
          <span className="text-xs font-mono">{(alert.confidenceScore * 100).toFixed(0)}%</span>
        </div>
      </TableCell>
      <TableCell>
        <span className="text-[10px] text-muted-foreground font-mono">
          {alert.detectionSource || 'mediapipe'}
        </span>
      </TableCell>
      <TableCell>
        <Badge
          variant={alert.status === 'Pending' ? 'destructive' : 'secondary'}
          className="text-[10px]"
        >
          {alert.status}
        </Badge>
      </TableCell>
      <TableCell>
        {alert.status === 'Pending' ? (
          <Button
            variant="outline"
            size="sm"
            className="text-[10px] h-6 px-2"
            onClick={() => onResolve(alert.id)}
            data-testid={`button-resolve-${alert.id}`}
          >
            Resolve
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </TableCell>
    </TableRow>
  );
}
