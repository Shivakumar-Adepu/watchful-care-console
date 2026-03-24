import { useEffect, useRef, useState, useCallback } from 'react';
import { Pose, POSE_CONNECTIONS as MP_POSE_CONNECTIONS } from '@mediapipe/pose';
import type { Results } from '@mediapipe/pose';

const POSE_CONNECTIONS = MP_POSE_CONNECTIONS as Array<[number, number]>;

type PoseInstance = {
  setOptions: (options: Record<string, unknown>) => void;
  onResults: (callback: (results: Results) => void) => void;
  initialize: () => Promise<void>;
  send: (input: { image: HTMLVideoElement }) => Promise<void>;
  close: () => void;
};

export interface PoseLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface PoseDetectionResult {
  landmarks: PoseLandmark[] | null;
  isFallDetected: boolean;
  isPersonDetected: boolean;
  confidence: number;
  movementScore: number;
  torsoAngle: number;
}

interface UsePoseDetectionOptions {
  onFallDetected?: () => void;
  onPoseUpdate?: (result: PoseDetectionResult) => void;
  fallThreshold?: number;
}

function createPoseInstance(): Promise<PoseInstance> {
  return new Promise(async (resolve, reject) => {
    try {
      const pose = new Pose({
        locateFile: (file: string) => `/mediapipe/pose/${file}`,
      }) as unknown as PoseInstance;

      pose.setOptions({
        modelComplexity: 0,
        smoothLandmarks: true,
        enableSegmentation: false,
        smoothSegmentation: false,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });

      await pose.initialize();
      resolve(pose);
    } catch (err) {
      reject(err);
    }
  });
}

export { POSE_CONNECTIONS };

/* v2 - stable hook order */
export function usePoseDetection(options: UsePoseDetectionOptions = {}) {
  const { onFallDetected, onPoseUpdate, fallThreshold = 45 } = options;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const poseRef = useRef<PoseInstance | null>(null);
  const rafRef = useRef<number | null>(null);
  const previousLandmarksRef = useRef<PoseLandmark[] | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentPose, setCurrentPose] = useState<PoseDetectionResult>({
    landmarks: null, isFallDetected: false, isPersonDetected: false,
    confidence: 0, movementScore: 0, torsoAngle: 0,
  });

  const fallDetectedRef = useRef(false);
  const lastFallTimeRef = useRef(0);
  const fpsRef = useRef({ frames: 0, lastTime: performance.now(), value: 0 });
  
  const onFallDetectedRef = useRef(onFallDetected);
  const onPoseUpdateRef = useRef(onPoseUpdate);
  useEffect(() => { onFallDetectedRef.current = onFallDetected; }, [onFallDetected]);
  useEffect(() => { onPoseUpdateRef.current = onPoseUpdate; }, [onPoseUpdate]);

  const calculateTorsoAngle = useCallback((landmarks: PoseLandmark[]): number => {
    if (!landmarks || landmarks.length < 33) return 0;
    const lS = landmarks[11], rS = landmarks[12], lH = landmarks[23], rH = landmarks[24];
    if ((lS.visibility || 0) < 0.5 || (rS.visibility || 0) < 0.5 || (lH.visibility || 0) < 0.5 || (rH.visibility || 0) < 0.5) return 0;
    const mS = { x: (lS.x + rS.x) / 2, y: (lS.y + rS.y) / 2 };
    const mH = { x: (lH.x + rH.x) / 2, y: (lH.y + rH.y) / 2 };
    return Math.abs(Math.atan2(mS.x - mH.x, -(mS.y - mH.y)) * (180 / Math.PI));
  }, []);

  const calculateMovementScore = useCallback((landmarks: PoseLandmark[]): number => {
    const previous = previousLandmarksRef.current;
    previousLandmarksRef.current = landmarks;
    if (!previous || previous.length !== landmarks.length) return 0;
    const totalDelta = landmarks.reduce((sum, lm, i) => {
      const dx = lm.x - previous[i].x, dy = lm.y - previous[i].y;
      return sum + Math.sqrt(dx * dx + dy * dy);
    }, 0);
    return Math.min(totalDelta / landmarks.length * 10, 1);
  }, []);

  const detectFall = useCallback((landmarks: PoseLandmark[]): boolean => {
    if (!landmarks || landmarks.length < 33) return false;
    const nose = landmarks[0];
    const torsoAngle = calculateTorsoAngle(landmarks);
    const midShoulderY = (landmarks[11].y + landmarks[12].y) / 2;
    const midHipY = (landmarks[23].y + landmarks[24].y) / 2;
    const ankleY = Math.max(landmarks[27]?.y || 0, landmarks[28]?.y || 0);
    
    const isTorsoHorizontal = torsoAngle > fallThreshold;
    const isShouldersLow = midShoulderY > 0.55;
    const isNoseLow = nose.y > 0.6;
    const isHipNearAnkles = ankleY > 0 && Math.abs(midHipY - ankleY) < 0.15;
    const isHeadBelowShoulders = nose.y > midShoulderY + 0.05;
    
    return isTorsoHorizontal && (isShouldersLow || isNoseLow || (isHipNearAnkles && isHeadBelowShoulders));
  }, [calculateTorsoAngle, fallThreshold]);

  // Emergency override: controlled by AI detection (true = red skeleton, false = green)
  const emergencyOverrideRef = useRef(false);

  const setEmergencyOverride = useCallback((val: boolean) => {
    emergencyOverrideRef.current = val;
  }, []);

  const drawSkeleton = useCallback((ctx: CanvasRenderingContext2D, landmarks: PoseLandmark[], isFall: boolean, bedRegion?: { top: number; bottom: number; left: number; right: number } | null) => {
    const isAlert = isFall || emergencyOverrideRef.current;
    const width = ctx.canvas.width;
    const height = ctx.canvas.height;
    ctx.clearRect(0, 0, width, height);
    
    // Dark background
    ctx.fillStyle = '#0a0f1e';
    ctx.fillRect(0, 0, width, height);
    
    // Grid
    ctx.strokeStyle = 'rgba(59,130,246,0.04)';
    ctx.lineWidth = 0.5;
    for (let x = 0; x < width; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke(); }
    for (let y = 0; y < height; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke(); }

    // Draw bed boundary if calibrated
    if (bedRegion) {
      ctx.strokeStyle = 'rgba(59,130,246,0.2)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      const bx = bedRegion.left * width, by = bedRegion.top * height;
      const bw = (bedRegion.right - bedRegion.left) * width, bh = (bedRegion.bottom - bedRegion.top) * height;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.setLineDash([]);
      // Label
      ctx.fillStyle = 'rgba(59,130,246,0.3)';
      ctx.font = '9px Orbitron, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('BED ZONE', bx + 4, by + 12);
    }

    const pixelLandmarks = landmarks.map(lm => ({ x: lm.x * width, y: lm.y * height, z: lm.z, visibility: lm.visibility }));
    const color = isAlert ? [239, 68, 68] : [34, 197, 94];
    const glowStr = isAlert ? 'rgba(239,68,68,' : 'rgba(34,197,94,';

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Connections with glow
    POSE_CONNECTIONS.forEach(([s, e]) => {
      const start = pixelLandmarks[s], end = pixelLandmarks[e];
      if ((start.visibility || 0) < 0.4 || (end.visibility || 0) < 0.4) return;
      ctx.strokeStyle = `${glowStr}0.12)`;
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y); ctx.stroke();
      ctx.strokeStyle = `${glowStr}0.9)`;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y); ctx.stroke();
    });

    // Landmarks
    pixelLandmarks.forEach((point, idx) => {
      if ((point.visibility || 0) < 0.4) return;
      const isMajor = [0, 11, 12, 23, 24, 13, 14, 25, 26].includes(idx);
      const r = isMajor ? 6 : 3.5;
      ctx.beginPath();
      ctx.arc(point.x, point.y, r + 4, 0, 2 * Math.PI);
      ctx.fillStyle = `${glowStr}0.12)`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(point.x, point.y, r, 0, 2 * Math.PI);
      ctx.fillStyle = `rgb(${color.join(',')})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    // FPS counter
    const fps = fpsRef.current;
    fps.frames++;
    const now = performance.now();
    if (now - fps.lastTime >= 1000) {
      fps.value = fps.frames;
      fps.frames = 0;
      fps.lastTime = now;
    }

    // HUD
    ctx.fillStyle = 'rgba(148,163,184,0.5)';
    ctx.font = '10px Orbitron, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`LANDMARKS: ${landmarks.length}`, 10, 18);
    ctx.fillText(isAlert ? '● ALERT' : '● NORMAL', 10, 30);
    ctx.fillText(`FPS: ${fps.value}`, 10, 42);
    
    if (isAlert) {
      ctx.fillStyle = 'rgba(239,68,68,0.95)';
      ctx.font = 'bold 14px Orbitron, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ ALERT DETECTED', width / 2, 30);
    }
  }, []);

  const onResults = useCallback((results: Results) => {
    if (!canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const isPersonDetected = !!results.poseLandmarks?.length;
    let isFallDetected = false, confidence = 0, movementScore = 0, torsoAngle = 0;

    if (isPersonDetected && results.poseLandmarks) {
      const landmarks = results.poseLandmarks as PoseLandmark[];
      confidence = landmarks.reduce((s, lm) => s + (lm.visibility || 0), 0) / landmarks.length;
      movementScore = calculateMovementScore(landmarks);
      torsoAngle = calculateTorsoAngle(landmarks);
      isFallDetected = detectFall(landmarks);
      drawSkeleton(ctx, landmarks, isFallDetected);
      
      const now = Date.now();
      if (isFallDetected && !fallDetectedRef.current && now - lastFallTimeRef.current > 5000) {
        fallDetectedRef.current = true;
        lastFallTimeRef.current = now;
        onFallDetectedRef.current?.();
        setTimeout(() => { fallDetectedRef.current = false; }, 3000);
      } else if (!isFallDetected) {
        fallDetectedRef.current = false;
      }
      const result: PoseDetectionResult = { landmarks, isFallDetected, isPersonDetected: true, confidence, movementScore, torsoAngle };
      setCurrentPose(result);
      onPoseUpdateRef.current?.(result);
    } else {
      previousLandmarksRef.current = null;
      setCurrentPose(prev => {
        if (!prev.isPersonDetected) return prev;
        return { landmarks: null, isFallDetected: false, isPersonDetected: false, confidence: 0, movementScore: 0, torsoAngle: 0 };
      });
      const w = ctx.canvas.width, h = ctx.canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0a0f1e';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(59,130,246,0.04)';
      ctx.lineWidth = 0.5;
      for (let x = 0; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 0; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      ctx.fillStyle = 'rgba(148,163,184,0.5)';
      ctx.font = '13px Orbitron, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Scanning for person...', w / 2, h / 2);
    }
  }, [calculateMovementScore, calculateTorsoAngle, detectFall, drawSkeleton]);

  const startCamera = useCallback(async (videoElement: HTMLVideoElement, canvasElement: HTMLCanvasElement) => {
    videoRef.current = videoElement;
    canvasRef.current = canvasElement;
    setIsLoading(true);
    setError(null);
    // Reset emergency override on new session
    emergencyOverrideRef.current = false;

    try {
      const [pose, stream] = await Promise.all([
        createPoseInstance(),
        videoElement.srcObject
          ? Promise.resolve(videoElement.srcObject as MediaStream)
          : navigator.mediaDevices.getUserMedia({
              video: { facingMode: 'environment', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 15 } },
              audio: false,
            }),
      ]);

      poseRef.current = pose;
      pose.onResults(onResults);

      if (!videoElement.srcObject) {
        videoElement.srcObject = stream;
        videoElement.muted = true;
        videoElement.playsInline = true;
      }

      await videoElement.play().catch(e => console.warn('Video play failed:', e));
      if (videoElement.readyState < 2) {
        await new Promise<void>((resolve) => { videoElement.onloadeddata = () => resolve(); });
      }

      let processing = false;
      let lastFrameTime = 0;
      const FRAME_INTERVAL = 66; // ~15fps – fast enough for detection, much lighter on CPU
      const processFrame = async (timestamp: number) => {
        if (timestamp - lastFrameTime >= FRAME_INTERVAL && poseRef.current && videoElement.readyState >= 2 && !processing) {
          lastFrameTime = timestamp;
          processing = true;
          try { await poseRef.current.send({ image: videoElement }); } catch (e) { console.warn('Frame error:', e); }
          processing = false;
        }
        rafRef.current = requestAnimationFrame(processFrame);
      };

      setIsRunning(true);
      setIsLoading(false);
      rafRef.current = requestAnimationFrame(processFrame);
    } catch (err) {
      console.error('Failed to start camera:', err);
      setError(err instanceof Error ? err.message : 'Failed to start camera');
      setIsLoading(false);
    }
  }, [onResults]);

  const startWithVideoSource = useCallback(async (videoElement: HTMLVideoElement, canvasElement: HTMLCanvasElement) => {
    videoRef.current = videoElement;
    canvasRef.current = canvasElement;
    setIsLoading(true);
    emergencyOverrideRef.current = false;
    try {
      const pose = await createPoseInstance();
      poseRef.current = pose;
      pose.onResults(onResults);

      let processing = false;
      let lastFrameTime = 0;
      const FRAME_INTERVAL = 66;
      const processFrame = async (timestamp: number) => {
        if (timestamp - lastFrameTime >= FRAME_INTERVAL && poseRef.current && videoElement.readyState >= 2 && !processing) {
          lastFrameTime = timestamp;
          processing = true;
          try { await poseRef.current.send({ image: videoElement }); } catch (e) { console.warn('Frame error:', e); }
          processing = false;
        }
        rafRef.current = requestAnimationFrame(processFrame);
      };

      setIsRunning(true);
      setIsLoading(false);
      rafRef.current = requestAnimationFrame(processFrame);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to init pose');
      setIsLoading(false);
    }
  }, [onResults]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    if (poseRef.current) {
      try { poseRef.current.close(); } catch {}
      poseRef.current = null;
    }
    previousLandmarksRef.current = null;
    emergencyOverrideRef.current = false;
    setIsRunning(false);
  }, []);

  useEffect(() => {
    return () => { stopCamera(); };
  }, [stopCamera]);

  return { isLoading, isRunning, error, currentPose, startCamera, startWithVideoSource, stopCamera, setEmergencyOverride };
}
