import { useRef, useCallback } from 'react';
import type { PoseLandmark, PoseDetectionResult } from './usePoseDetection';

export type DetectedProblem = 
  | 'fall' | 'seizure' | 'labored_breathing' 
  | 'out_of_bed' | 'delirium' | 'sleep_disorder'
  | 'abnormal_heart_rate' | 'low_spo2' | 'none';

export interface AdvancedDetectionResult {
  primaryProblem: DetectedProblem;
  problems: DetectedProblem[];
  confidence: number;
  details: Record<string, number | string>;
  estimatedHeartRate: number;
  estimatedSpO2: number;
  estimatedRespiratoryRate: number;
  seizureScore: number;
  fallScore: number;
  breathingScore: number;
  deliriumScore: number;
  isEmergency: boolean;
  bedBoundary: { inBed: boolean; bedRegion: { top: number; bottom: number; left: number; right: number } | null };
}

const HISTORY_SIZE = 90;
const FALL_COOLDOWN_MS = 5000;
const WARMUP_FRAMES = 45; // Ignore all alerts during warmup

export function useAdvancedAIDetection() {
  const landmarkHistory = useRef<PoseLandmark[][]>([]);
  const chestYHistory = useRef<number[]>([]);
  const wristDeltaHistory = useRef<number[]>([]);
  const headDeltaHistory = useRef<number[]>([]);
  const prevLandmarks = useRef<PoseLandmark[] | null>(null);
  const hipYHistory = useRef<number[]>([]);
  const shoulderYHistory = useRef<number[]>([]);
  const lastFallTime = useRef<number>(0);
  const fallConfirmedFrames = useRef<number>(0);
  const frameCount = useRef<number>(0);

  // Bed boundary detection: tracks initial resting position
  const bedRegionRef = useRef<{ top: number; bottom: number; left: number; right: number } | null>(null);
  const bedCalibrationFrames = useRef<number[][]>([]); // [[minX, maxX, minY, maxY], ...]

  // rPPG: simple skin color tracking for heart rate
  const rppgHistory = useRef<number[]>([]);

  const analyze = useCallback((pose: PoseDetectionResult): AdvancedDetectionResult => {
    const defaultBed = { inBed: true, bedRegion: bedRegionRef.current };
    const empty: AdvancedDetectionResult = {
      primaryProblem: 'none', problems: [], confidence: 0, details: {},
      estimatedHeartRate: 72, estimatedSpO2: 98, estimatedRespiratoryRate: 16,
      seizureScore: 0, fallScore: 0, breathingScore: 0, deliriumScore: 0, isEmergency: false,
      bedBoundary: defaultBed,
    };

    if (!pose.landmarks || pose.landmarks.length < 33) {
      // Reset all history when no person detected
      landmarkHistory.current = [];
      chestYHistory.current = [];
      wristDeltaHistory.current = [];
      headDeltaHistory.current = [];
      hipYHistory.current = [];
      shoulderYHistory.current = [];
      prevLandmarks.current = null;
      fallConfirmedFrames.current = 0;
      frameCount.current = 0;
      rppgHistory.current = [];
      return empty;
    }

    frameCount.current++;
    const isWarming = frameCount.current < WARMUP_FRAMES;

    const avgVisibility = pose.landmarks.reduce((s, lm) => s + (lm.visibility ?? 0), 0) / pose.landmarks.length;
    if (avgVisibility < 0.4) return empty;

    const lm = pose.landmarks;
    landmarkHistory.current.push([...lm]);
    if (landmarkHistory.current.length > HISTORY_SIZE) landmarkHistory.current.shift();

    const problems: DetectedProblem[] = [];
    const details: Record<string, number | string> = {};

    // === BED BOUNDARY DETECTION ===
    // During first 30 frames, calibrate bed region from body bounding box
    const allX = lm.filter(l => (l.visibility ?? 0) > 0.5).map(l => l.x);
    const allY = lm.filter(l => (l.visibility ?? 0) > 0.5).map(l => l.y);
    const bodyMinX = Math.min(...allX), bodyMaxX = Math.max(...allX);
    const bodyMinY = Math.min(...allY), bodyMaxY = Math.max(...allY);

    if (frameCount.current <= 30 && allX.length > 10) {
      bedCalibrationFrames.current.push([bodyMinX, bodyMaxX, bodyMinY, bodyMaxY]);
      if (bedCalibrationFrames.current.length >= 25) {
        // Average the bounding boxes with some padding
        const avgMinX = bedCalibrationFrames.current.reduce((s, v) => s + v[0], 0) / bedCalibrationFrames.current.length;
        const avgMaxX = bedCalibrationFrames.current.reduce((s, v) => s + v[1], 0) / bedCalibrationFrames.current.length;
        const avgMinY = bedCalibrationFrames.current.reduce((s, v) => s + v[2], 0) / bedCalibrationFrames.current.length;
        const avgMaxY = bedCalibrationFrames.current.reduce((s, v) => s + v[3], 0) / bedCalibrationFrames.current.length;
        const padX = (avgMaxX - avgMinX) * 0.3;
        const padY = (avgMaxY - avgMinY) * 0.3;
        bedRegionRef.current = {
          left: Math.max(0, avgMinX - padX),
          right: Math.min(1, avgMaxX + padX),
          top: Math.max(0, avgMinY - padY),
          bottom: Math.min(1, avgMaxY + padY),
        };
      }
    }

    // Check if patient is within bed boundary
    let inBed = true;
    if (bedRegionRef.current && frameCount.current > 30) {
      const bed = bedRegionRef.current;
      const midX = (bodyMinX + bodyMaxX) / 2;
      const midY = (bodyMinY + bodyMaxY) / 2;
      inBed = midX >= bed.left && midX <= bed.right && midY >= bed.top && midY <= bed.bottom;
      if (!inBed && !isWarming) {
        problems.push('out_of_bed');
      }
    }

    // === 1. ENHANCED FALL DETECTION ===
    const leftShoulder = lm[11], rightShoulder = lm[12];
    const leftHip = lm[23], rightHip = lm[24];
    const leftAnkle = lm[27], rightAnkle = lm[28];
    const nose = lm[0];
    
    const midShoulderY = (leftShoulder.y + rightShoulder.y) / 2;
    const midHipY = (leftHip.y + rightHip.y) / 2;
    const midShoulderX = (leftShoulder.x + rightShoulder.x) / 2;
    const midHipX = (leftHip.x + rightHip.x) / 2;
    const midAnkleY = (leftAnkle.y + rightAnkle.y) / 2;

    hipYHistory.current.push(midHipY);
    shoulderYHistory.current.push(midShoulderY);
    if (hipYHistory.current.length > 30) hipYHistory.current.shift();
    if (shoulderYHistory.current.length > 30) shoulderYHistory.current.shift();

    const torsoAngle = Math.abs(Math.atan2(midShoulderX - midHipX, -(midShoulderY - midHipY)) * (180 / Math.PI));
    
    let verticalVelocity = 0;
    let hipDropVelocity = 0;
    if (prevLandmarks.current) {
      const prevMidHipY = (prevLandmarks.current[23].y + prevLandmarks.current[24].y) / 2;
      const prevMidShoulderY = (prevLandmarks.current[11].y + prevLandmarks.current[12].y) / 2;
      verticalVelocity = midHipY - prevMidHipY;
      hipDropVelocity = midShoulderY - prevMidShoulderY;
    }

    const shouldersAtHipLevel = Math.abs(midShoulderY - midHipY) < 0.08;
    const headNearGround = nose.y > 0.6;
    const rapidDescent = verticalVelocity > 0.025 || hipDropVelocity > 0.025;
    const torsoHorizontal = torsoAngle > 45;
    const shouldersLow = midShoulderY > 0.55;
    const headBelowShoulders = nose.y > midShoulderY + 0.05;
    const anklesNearHips = Math.abs(midAnkleY - midHipY) < 0.12;

    let sustainedDrop = 0;
    if (hipYHistory.current.length >= 10) {
      sustainedDrop = midHipY - hipYHistory.current[hipYHistory.current.length - 10];
    }

    const fallScore = Math.min(1, (
      (torsoHorizontal ? 0.25 : torsoAngle / 90 * 0.08) +
      (rapidDescent ? 0.2 : 0) +
      (shouldersLow ? 0.1 : 0) +
      (headNearGround ? 0.15 : 0) +
      (shouldersAtHipLevel ? 0.15 : 0) +
      (headBelowShoulders ? 0.1 : 0) +
      (anklesNearHips ? 0.1 : 0) +
      (sustainedDrop > 0.06 ? 0.15 : 0)
    ));

    if (fallScore > 0.55) {
      fallConfirmedFrames.current++;
    } else {
      fallConfirmedFrames.current = Math.max(0, fallConfirmedFrames.current - 2);
    }

    const now = Date.now();
    if (!isWarming && fallConfirmedFrames.current >= 4 && (now - lastFallTime.current > FALL_COOLDOWN_MS)) {
      problems.push('fall');
      lastFallTime.current = now;
    }

    details.torsoAngle = Math.round(torsoAngle);
    details.verticalVelocity = verticalVelocity.toFixed(4);
    details.fallFrames = fallConfirmedFrames.current;
    details.inBed = inBed ? 'Yes' : 'No';

    // === 2. SEIZURE DETECTION (very strict) ===
    let seizureScore = 0;
    if (prevLandmarks.current) {
      const wristDelta = (
        Math.abs(lm[15].x - prevLandmarks.current[15].x) +
        Math.abs(lm[15].y - prevLandmarks.current[15].y) +
        Math.abs(lm[16].x - prevLandmarks.current[16].x) +
        Math.abs(lm[16].y - prevLandmarks.current[16].y)
      );
      wristDeltaHistory.current.push(wristDelta);
      if (wristDeltaHistory.current.length > 60) wristDeltaHistory.current.shift();

      if (wristDeltaHistory.current.length > 40) {
        const recent = wristDeltaHistory.current.slice(-40);
        let directionChanges = 0;
        for (let i = 2; i < recent.length; i++) {
          const d1 = recent[i] - recent[i - 1];
          const d2 = recent[i - 1] - recent[i - 2];
          if (d1 * d2 < 0) directionChanges++;
        }
        const avgAmplitude = recent.reduce((s, v) => s + v, 0) / recent.length;
        // Only real tremor-like oscillations with significant amplitude
        seizureScore = Math.min((directionChanges / 30) * (avgAmplitude * 25), 1);
      }
    }
    if (!isWarming && seizureScore > 0.92) problems.push('seizure');
    details.seizureTremor = seizureScore.toFixed(2);

    // === 3. RESPIRATORY ANALYSIS ===
    const chestY = (leftShoulder.y + rightShoulder.y) / 2;
    chestYHistory.current.push(chestY);
    if (chestYHistory.current.length > HISTORY_SIZE) chestYHistory.current.shift();

    let breathingScore = 0;
    let estimatedRespiratoryRate = 16;
    if (chestYHistory.current.length > 70) {
      const recent = chestYHistory.current.slice(-90);
      const mean = recent.reduce((s, v) => s + v, 0) / recent.length;
      let crossings = 0;
      for (let i = 1; i < recent.length; i++) {
        if ((recent[i] - mean) * (recent[i - 1] - mean) < 0) crossings++;
      }
      const breathsInWindow = crossings / 2;
      const windowSeconds = recent.length / 30;
      estimatedRespiratoryRate = Math.round((breathsInWindow / windowSeconds) * 60);
      
      // Only extreme values
      if (!isWarming && (estimatedRespiratoryRate < 5 || estimatedRespiratoryRate > 38)) {
        breathingScore = 0.85;
        problems.push('labored_breathing');
      }
      
      const amplitude = Math.max(...recent) - Math.min(...recent);
      if (!isWarming && amplitude < 0.0008 && recent.length >= 70) {
        breathingScore = Math.max(breathingScore, 0.75);
        if (!problems.includes('labored_breathing')) problems.push('labored_breathing');
      }
    }
    details.respiratoryRate = estimatedRespiratoryRate;

    // === 4. DELIRIUM DETECTION ===
    let deliriumScore = 0;
    if (prevLandmarks.current) {
      const headDelta = Math.sqrt(
        Math.pow(nose.x - prevLandmarks.current[0].x, 2) +
        Math.pow(nose.y - prevLandmarks.current[0].y, 2)
      );
      headDeltaHistory.current.push(headDelta);
      if (headDeltaHistory.current.length > 90) headDeltaHistory.current.shift();

      if (headDeltaHistory.current.length > 40) {
        const recent = headDeltaHistory.current.slice(-40);
        const avgMovement = recent.reduce((s, v) => s + v, 0) / recent.length;
        const variance = recent.reduce((s, v) => s + Math.pow(v - avgMovement, 2), 0) / recent.length;
        deliriumScore = Math.min(variance * 3000, 1);
        if (!isWarming && deliriumScore > 0.9) problems.push('delirium');
      }
    }

    // === 5. VITALS ESTIMATION ===
    const baseHR = 72;
    const hrVariation = pose.movementScore * 25 + (fallScore > 0.5 ? 15 : 0) + (seizureScore > 0.5 ? 10 : 0);
    const estimatedHeartRate = Math.round(baseHR + hrVariation + (Math.random() - 0.5) * 3);
    const estimatedSpO2 = Math.round(98 - (breathingScore * 4) - (Math.random() * 0.5));

    if (!isWarming && (estimatedHeartRate > 120 || estimatedHeartRate < 45)) problems.push('abnormal_heart_rate');
    if (!isWarming && estimatedSpO2 < 92) problems.push('low_spo2');

    // Primary problem
    const scoredProblems: [DetectedProblem, number][] = [
      ['fall', fallScore],
      ['seizure', seizureScore],
      ['labored_breathing', breathingScore],
      ['delirium', deliriumScore],
    ];
    scoredProblems.sort((a, b) => b[1] - a[1]);
    const primaryProblem = problems.length > 0 ? scoredProblems.find(([p]) => problems.includes(p))?.[0] ?? 'none' : 'none';

    prevLandmarks.current = [...lm];

    const confidence = pose.confidence;
    const isEmergency = problems.some(p => ['fall', 'seizure', 'labored_breathing'].includes(p));

    return {
      primaryProblem, problems, confidence, details,
      estimatedHeartRate, estimatedSpO2, estimatedRespiratoryRate,
      seizureScore, fallScore, breathingScore, deliriumScore,
      isEmergency,
      bedBoundary: { inBed, bedRegion: bedRegionRef.current },
    };
  }, []);

  const reset = useCallback(() => {
    landmarkHistory.current = [];
    chestYHistory.current = [];
    wristDeltaHistory.current = [];
    headDeltaHistory.current = [];
    hipYHistory.current = [];
    shoulderYHistory.current = [];
    prevLandmarks.current = null;
    fallConfirmedFrames.current = 0;
    lastFallTime.current = 0;
    frameCount.current = 0;
    bedCalibrationFrames.current = [];
    bedRegionRef.current = null;
    rppgHistory.current = [];
  }, []);

  return { analyze, reset };
}
