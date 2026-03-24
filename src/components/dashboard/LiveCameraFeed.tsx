import { useState, useRef, useEffect, useCallback } from 'react';
import { Camera, Shield, Wifi, Video, VideoOff, RotateCcw, AlertTriangle } from 'lucide-react';
import * as mpPose from '@mediapipe/pose';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { usePoseDetection, type PoseDetectionResult, type PoseLandmark, POSE_CONNECTIONS } from '@/hooks/usePoseDetection';
import { useAdvancedAIDetection, type AdvancedDetectionResult } from '@/hooks/useAdvancedAIDetection';
import { AIStatusPanel } from '@/components/dashboard/AIStatusPanel';
import type { AlertType } from '@/hooks/useMockAI';

interface LiveCameraFeedProps {
  currentStatus: AlertType;
  roomNumber?: string;
  onFallDetected?: () => void;
  onStatusChange?: (status: AlertType) => void;
  onAIResult?: (result: AdvancedDetectionResult) => void;
  remotePose?: PoseDetectionResult;
  mobileConnected?: boolean;
}

type CameraMode = 'off' | 'local' | 'mobile';

function drawRemotePose(
  ctx: CanvasRenderingContext2D,
  landmarks: PoseLandmark[] | null,
  isFallDetected: boolean,
  aiResult?: AdvancedDetectionResult | null
) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0a0f1e';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(59,130,246,0.04)';
  ctx.lineWidth = 0.5;
  for (let x = 0; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

  // Draw bed boundary if available
  if (aiResult?.bedBoundary?.bedRegion) {
    const bed = aiResult.bedBoundary.bedRegion;
    ctx.strokeStyle = 'rgba(59,130,246,0.2)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(bed.left * w, bed.top * h, (bed.right - bed.left) * w, (bed.bottom - bed.top) * h);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(59,130,246,0.3)';
    ctx.font = '9px Orbitron, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('BED ZONE', bed.left * w + 4, bed.top * h + 12);
  }

  if (!landmarks?.length) {
    ctx.fillStyle = 'rgba(148,163,184,0.5)';
    ctx.font = '13px Orbitron, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Awaiting mobile skeleton...', w / 2, h / 2);
    return;
  }

  const px = landmarks.map(lm => ({ x: lm.x * w, y: lm.y * h, visibility: lm.visibility ?? 0 }));
  const isEmergency = aiResult?.isEmergency || isFallDetected;
  const color = isEmergency ? [239, 68, 68] : [34, 197, 94];
  const glowStr = isEmergency ? 'rgba(239,68,68,' : 'rgba(34,197,94,';

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const CONNS = (mpPose as any).POSE_CONNECTIONS as Array<[number, number]>;
  CONNS.forEach(([s, e]) => {
    const start = px[s], end = px[e];
    if (start.visibility < 0.4 || end.visibility < 0.4) return;
    ctx.strokeStyle = `${glowStr}0.12)`;
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y); ctx.stroke();
    ctx.strokeStyle = `${glowStr}0.9)`;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y); ctx.stroke();
  });

  px.forEach((pt, idx) => {
    if (pt.visibility < 0.4) return;
    const isMajor = [0, 11, 12, 23, 24, 13, 14, 25, 26].includes(idx);
    const r = isMajor ? 6 : 3.5;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r + 4, 0, 2 * Math.PI);
    ctx.fillStyle = `${glowStr}0.12)`; ctx.fill();
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, 2 * Math.PI);
    ctx.fillStyle = `rgb(${color.join(',')})`; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1; ctx.stroke();
  });

  // HUD
  ctx.fillStyle = 'rgba(148,163,184,0.5)';
  ctx.font = '10px Orbitron, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`LANDMARKS: ${landmarks.length}`, 10, 18);
  ctx.fillText(isEmergency ? '● ALERT' : '● NORMAL', 10, 30);

  if (aiResult) {
    ctx.fillText(`HR: ${aiResult.estimatedHeartRate}bpm  SpO2: ${aiResult.estimatedSpO2}%`, 10, 44);
    ctx.fillText(`RESP: ${aiResult.estimatedRespiratoryRate}/min`, 10, 56);
    if (!aiResult.bedBoundary.inBed) {
      ctx.fillStyle = 'rgba(251,191,36,0.9)';
      ctx.font = 'bold 11px Orbitron, monospace';
      ctx.fillText('⚠ OUT OF BED', 10, 70);
    }
    if (aiResult.problems.length > 0) {
      ctx.fillStyle = 'rgba(239,68,68,0.95)';
      ctx.font = 'bold 12px Orbitron, monospace';
      ctx.fillText(`⚠ ${aiResult.problems.map(p => p.toUpperCase().replace('_', ' ')).join(' • ')}`, 10, aiResult.bedBoundary.inBed ? 70 : 84);
    }
  }

  if (isFallDetected) {
    ctx.fillStyle = 'rgba(239,68,68,0.95)';
    ctx.font = 'bold 16px Orbitron, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ FALL DETECTED', w / 2, 30);
  }
}

export function LiveCameraFeed({
  currentStatus,
  roomNumber = 'ICU-101',
  onFallDetected,
  onStatusChange,
  onAIResult,
  remotePose,
  mobileConnected = false,
}: LiveCameraFeedProps) {
  const [cameraMode, setCameraMode] = useState<CameraMode>('off');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [aiResult, setAiResult] = useState<AdvancedDetectionResult | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const emergencyOverrideRef = useRef<((val: boolean) => void) | null>(null);

  const { analyze, reset: resetAI } = useAdvancedAIDetection();

  const handlePoseUpdate = useCallback((pose: PoseDetectionResult) => {
    const result = analyze(pose);
    setAiResult(result);
    onAIResult?.(result);
    // Only set emergency override when there are ACTUAL problems detected
    emergencyOverrideRef.current?.(result.isEmergency && result.problems.length > 0);
    if (result.isEmergency && result.problems.includes('fall')) {
      onFallDetected?.();
      onStatusChange?.('fall');
    }
  }, [analyze, onFallDetected, onStatusChange, onAIResult]);

  const {
    isLoading, isRunning, error, currentPose, startCamera, stopCamera, setEmergencyOverride,
  } = usePoseDetection({
    onFallDetected: () => {},
    onPoseUpdate: handlePoseUpdate,
    fallThreshold: 50,
  });

  useEffect(() => {
    emergencyOverrideRef.current = setEmergencyOverride;
  }, [setEmergencyOverride]);

  const activePose = mobileConnected ? (remotePose ?? {
    landmarks: null, isFallDetected: false, isPersonDetected: false,
    confidence: 0, movementScore: 0, torsoAngle: 0,
  }) : currentPose;

  useEffect(() => {
    if (mobileConnected && remotePose) {
      const result = analyze(remotePose);
      setAiResult(result);
      onAIResult?.(result);
    }
  }, [mobileConnected, remotePose, analyze, onAIResult]);

  const isLive = mobileConnected || isRunning;
  const isEmergency = aiResult?.isEmergency && aiResult.problems.length > 0 && (aiResult.confidence ?? 0) > 0.5;

  const handleStartCamera = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;
    resetAI(); // Clear stale data on new session
    try {
      await startCamera(videoRef.current, canvasRef.current);
      if (videoRef.current.srcObject) streamRef.current = videoRef.current.srcObject as MediaStream;
      setCameraMode('local');
    } catch (err) { console.error('Failed to start camera:', err); }
  }, [startCamera, resetAI]);

  const handleStopCamera = useCallback(() => {
    stopCamera();
    resetAI();
    setAiResult(null);
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraMode('off');
  }, [stopCamera, resetAI]);

  const handleSwitchCamera = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;
    handleStopCamera();
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    setTimeout(async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        if (videoRef.current && canvasRef.current) {
          videoRef.current.srcObject = stream; streamRef.current = stream;
          await startCamera(videoRef.current, canvasRef.current); setCameraMode('local');
        }
      } catch (err) { console.error('Failed to switch camera:', err); }
    }, 120);
  }, [facingMode, handleStopCamera, startCamera]);

  useEffect(() => {
    if (!mobileConnected || !canvasRef.current) return;
    if (isRunning) handleStopCamera();
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    drawRemotePose(ctx, activePose.landmarks, activePose.isFallDetected, aiResult);
    setCameraMode('mobile');
  }, [mobileConnected, activePose, isRunning, handleStopCamera, aiResult]);

  useEffect(() => {
    if (!mobileConnected && cameraMode === 'mobile') setCameraMode(isRunning ? 'local' : 'off');
  }, [mobileConnected, cameraMode, isRunning]);

  useEffect(() => { return () => { handleStopCamera(); }; }, [handleStopCamera]);

  return (
    <div className="space-y-3">
      <Card className={cn(
        'overflow-hidden border shadow-sm transition-all duration-300',
        isEmergency ? 'border-destructive/40 shadow-destructive/10 animate-pulse-alert' : 'border-border'
      )}>
        <CardHeader className="pb-2 px-4 pt-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="flex items-center gap-2 text-sm font-formal">
              <Camera className="h-4 w-4 text-primary" />
              <span className="gradient-text">Skeleton Monitor</span>
              <span className="text-muted-foreground text-[10px] font-mono">— {roomNumber}</span>
            </CardTitle>
            <div className="flex items-center gap-1.5 flex-wrap">
              <Badge variant="outline" className="flex items-center gap-1 text-[9px]">
                <Shield className="h-2.5 w-2.5" /> Privacy
              </Badge>
              <Badge variant={isLive ? 'default' : 'secondary'} className={cn('flex items-center gap-1 text-[9px]', isLive && 'bg-success text-success-foreground')}>
                <Wifi className="h-2.5 w-2.5" />
                {isLive ? 'Live' : 'Off'}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className={cn('relative aspect-video flex items-center justify-center overflow-hidden rounded-b-xl bg-[#0a0f1e]', isEmergency && 'ring-2 ring-destructive/50')}>
            <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover opacity-0 pointer-events-none" autoPlay={false} playsInline muted />
            <canvas ref={canvasRef} width={640} height={480} className={cn('absolute inset-0 w-full h-full object-cover', !isLive && 'hidden')} />

            {cameraMode === 'off' && !mobileConnected && (
              <div className="relative z-10 flex flex-col items-center gap-4 p-8 text-center">
                <div className="p-4 rounded-2xl bg-primary/10 border border-primary/20 animate-float">
                  <Camera className="h-10 w-10 text-primary" />
                </div>
                <h3 className="text-sm font-formal font-semibold text-white/80">Start AI Monitoring</h3>
                <p className="text-[10px] text-white/40 max-w-xs">
                  Fall • Seizure • Respiratory • Bed Boundary • Vitals
                </p>
                <Button onClick={handleStartCamera} className="gap-2 bg-primary hover:bg-primary/90" size="sm" disabled={isLoading}>
                  <Video className="h-4 w-4" />
                  {isLoading ? 'Loading Model...' : 'Start Camera'}
                </Button>
                {error && <p className="text-xs text-destructive">{error}</p>}
              </div>
            )}

            {mobileConnected && !activePose.isPersonDetected && (
              <div className="absolute top-2 left-2 z-20 rounded-lg bg-black/60 backdrop-blur px-2.5 py-1 text-[10px] text-white/70 border border-white/10">
                📡 Mobile linked — scanning for person
              </div>
            )}

            {isLive && (
              <>
                <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 z-10 flex-wrap">
                  <AIStatusPanel result={aiResult} compact />
                  {!mobileConnected && (
                    <div className="flex items-center gap-1.5">
                      <Button variant="secondary" size="sm" onClick={handleSwitchCamera} className="gap-1 text-[10px] h-6 px-2 bg-white/10 hover:bg-white/20 text-white border-0">
                        <RotateCcw className="h-3 w-3" /> Flip
                      </Button>
                      <Button variant="destructive" size="sm" onClick={handleStopCamera} className="gap-1 text-[10px] h-6 px-2">
                        <VideoOff className="h-3 w-3" /> Stop
                      </Button>
                    </div>
                  )}
                </div>

                {isEmergency && (
                  <div className="absolute top-2 left-2 z-20">
                    <div className="bg-destructive/90 text-white px-3 py-1.5 rounded-lg shadow-lg animate-pulse-alert backdrop-blur text-xs">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4" />
                        <span className="font-bold font-formal">
                          {aiResult?.primaryProblem === 'fall' ? 'FALL DETECTED' :
                           aiResult?.primaryProblem === 'seizure' ? 'SEIZURE' :
                           aiResult?.primaryProblem === 'out_of_bed' ? 'OUT OF BED' :
                           aiResult?.primaryProblem === 'labored_breathing' ? 'RESPIRATORY' :
                           'ALERT'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {isLive && aiResult && (
        <AIStatusPanel result={aiResult} />
      )}
    </div>
  );
}
