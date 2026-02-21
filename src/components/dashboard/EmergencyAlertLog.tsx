import { useRef, useState, useEffect, useCallback } from 'react';
import { AlertTriangle, Settings, Video, VideoOff, Wifi, WifiOff, ShieldCheck, Activity } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { useAlertWebSocket, type EmergencyAlert } from '@/hooks/useAlertWebSocket';

function formatTimestamp(date: Date): string {
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
}

function getAlertTypeIcon(type: string) {
  switch (type) {
    case 'Fall': return <AlertTriangle className="h-4 w-4 text-destructive" />;
    case 'Seizure': return <Activity className="h-4 w-4 text-warning" />;
    case 'Respiratory': return <ShieldCheck className="h-4 w-4 text-primary" />;
    default: return <AlertTriangle className="h-4 w-4" />;
  }
}

export function EmergencyAlertLog() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const { alerts, connected, resolveAlert } = useAlertWebSocket(`${wsProtocol}//${window.location.host}/ws/alerts`);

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
  }, []);

  useEffect(() => {
    return () => { handleStopCamera(); };
  }, [handleStopCamera]);

  const pendingCount = alerts.filter(a => a.status === 'Pending').length;
  const highPriorityCount = alerts.filter(a => a.isHighPriority && a.status === 'Pending').length;

  return (
    <div className="space-y-4">
      {/* Camera Feed Card */}
      <Card className="bg-card border-border overflow-hidden">
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-base font-formal flex items-center gap-2">
            <Video className="h-5 w-5 text-primary" />
            Live Monitoring Feed
          </CardTitle>
          <div className="flex items-center gap-2">
            <Badge variant={cameraActive ? 'default' : 'secondary'} className="text-[10px]">
              {cameraActive ? 'LIVE' : 'OFFLINE'}
            </Badge>
            <Settings className="h-4 w-4 text-muted-foreground cursor-pointer hover:text-foreground transition-colors" />
          </div>
        </CardHeader>
        <CardContent className="p-3">
          <div className="relative w-full aspect-video rounded-lg overflow-hidden bg-camera-bg">
            <video
              ref={videoRef}
              className="w-full h-full object-cover"
              playsInline
              muted
              autoPlay
            />
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                <VideoOff className="h-12 w-12 text-muted-foreground/50" />
                {cameraError && (
                  <p className="text-xs text-destructive px-4 text-center">{cameraError}</p>
                )}
                <Button onClick={handleStartCamera} size="sm" className="gap-2">
                  <Video className="h-4 w-4" />
                  Start Monitoring
                </Button>
              </div>
            )}
            {cameraActive && (
              <div className="absolute top-2 left-2 flex items-center gap-1.5">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-destructive opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-destructive" />
                </span>
                <span className="text-[10px] font-semibold text-destructive-foreground bg-destructive/80 px-1.5 py-0.5 rounded">
                  REC
                </span>
              </div>
            )}
            {cameraActive && (
              <div className="absolute bottom-2 right-2">
                <Button variant="destructive" size="sm" onClick={handleStopCamera} className="text-xs h-7">
                  Stop
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Alert Summary Bar */}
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
            {pendingCount} Pending
          </Badge>
          {highPriorityCount > 0 && (
            <Badge variant="destructive" className="text-xs animate-pulse-alert">
              {highPriorityCount} Critical
            </Badge>
          )}
        </div>
      </div>

      {/* Alert Table */}
      <Card className="bg-card border-border">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead className="text-muted-foreground font-semibold text-xs w-[140px]">Timestamp</TableHead>
                  <TableHead className="text-muted-foreground font-semibold text-xs sticky left-0 bg-card z-10 min-w-[130px]">Alert Type</TableHead>
                  <TableHead className="text-muted-foreground font-semibold text-xs w-[130px]">Confidence</TableHead>
                  <TableHead className="text-muted-foreground font-semibold text-xs w-[120px]">Status</TableHead>
                  <TableHead className="text-muted-foreground font-semibold text-xs w-[100px]">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {alerts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-10 text-muted-foreground">
                      <Activity className="h-8 w-8 mx-auto mb-2 opacity-40" />
                      <p className="text-sm">No alerts yet. Waiting for incoming data…</p>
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
  onResolve: (id: string) => void;
}) {
  return (
    <TableRow
      className={cn(
        'border-border transition-all duration-500',
        isNew && 'animate-fade-in',
        alert.isHighPriority && alert.status === 'Pending' && 'animate-pulse-alert bg-destructive/5',
      )}
    >
      <TableCell className="text-xs font-mono text-muted-foreground">
        {formatTimestamp(alert.timestamp)}
      </TableCell>
      <TableCell className="sticky left-0 bg-card z-10">
        <div className="flex items-center gap-2">
          {getAlertTypeIcon(alert.alertType)}
          <span className="text-sm font-medium">{alert.alertType}</span>
        </div>
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <div className="w-16 h-1.5 rounded-full bg-muted overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all',
                alert.confidenceScore >= 0.9 ? 'bg-destructive' : alert.confidenceScore >= 0.8 ? 'bg-warning' : 'bg-success'
              )}
              style={{ width: `${alert.confidenceScore * 100}%` }}
            />
          </div>
          <span className="text-xs font-mono">{(alert.confidenceScore * 100).toFixed(0)}%</span>
        </div>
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
