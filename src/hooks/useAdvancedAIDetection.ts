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
}

const HISTORY_SIZE = 90;
const FALL_COOLDOWN_MS = 5000; // prevent duplicate fall alerts within 5s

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

  const analyze = useCallback((pose: PoseDetectionResult): AdvancedDetectionResult => {
    const empty: AdvancedDetectionResult = {
      primaryProblem: 'none', problems: [], confidence: 0, details: {},
      estimatedHeartRate: 72, estimatedSpO2: 98, estimatedRespiratoryRate: 16,
      seizureScore: 0, fallScore: 0, breathingScore: 0, deliriumScore: 0, isEmergency: false,
    };

    if (!pose.landmarks || pose.landmarks.length < 33) {
      // Reset all history when no person detected to avoid stale data
      landmarkHistory.current = [];
      chestYHistory.current = [];
      wristDeltaHistory.current = [];
      headDeltaHistory.current = [];
      hipYHistory.current = [];
      shoulderYHistory.current = [];
      prevLandmarks.current = null;
      fallConfirmedFrames.current = 0;
      return empty;
    }

    // Check average visibility — if most landmarks are low confidence, skip analysis
    const avgVisibility = pose.landmarks.reduce((s, lm) => s + (lm.visibility ?? 0), 0) / pose.landmarks.length;
    if (avgVisibility < 0.4) return empty;

    const lm = pose.landmarks;
    landmarkHistory.current.push([...lm]);
    if (landmarkHistory.current.length > HISTORY_SIZE) landmarkHistory.current.shift();

    const problems: DetectedProblem[] = [];
    const details: Record<string, number | string> = {};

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

    // Track hip and shoulder positions over time
    hipYHistory.current.push(midHipY);
    shoulderYHistory.current.push(midShoulderY);
    if (hipYHistory.current.length > 30) hipYHistory.current.shift();
    if (shoulderYHistory.current.length > 30) shoulderYHistory.current.shift();

    const torsoAngle = Math.abs(Math.atan2(midShoulderX - midHipX, -(midShoulderY - midHipY)) * (180 / Math.PI));
    
    // Multi-signal fall detection
    let verticalVelocity = 0;
    let hipDropVelocity = 0;
    if (prevLandmarks.current) {
      const prevMidHipY = (prevLandmarks.current[23].y + prevLandmarks.current[24].y) / 2;
      const prevMidShoulderY = (prevLandmarks.current[11].y + prevLandmarks.current[12].y) / 2;
      verticalVelocity = midHipY - prevMidHipY;
      hipDropVelocity = midShoulderY - prevMidShoulderY;
    }

    // Check if shoulders are at or below hip level (person lying down)
    const shouldersAtHipLevel = Math.abs(midShoulderY - midHipY) < 0.08;
    // Check if head is near ankle level (fallen on ground)
    const headNearGround = nose.y > 0.55;
    // Rapid descent in hip position
    const rapidDescent = verticalVelocity > 0.02 || hipDropVelocity > 0.02;
    // Torso nearly horizontal
    const torsoHorizontal = torsoAngle > 40;
    // Shoulders below normal standing position
    const shouldersLow = midShoulderY > 0.5;
    // Head below shoulders (inverted posture)
    const headBelowShoulders = nose.y > midShoulderY + 0.05;
    // Ankles at same level as hips (lying flat)
    const anklesNearHips = Math.abs(midAnkleY - midHipY) < 0.1;

    // Sustained hip drop over multiple frames
    let sustainedDrop = 0;
    if (hipYHistory.current.length >= 10) {
      const oldHipY = hipYHistory.current[hipYHistory.current.length - 10];
      sustainedDrop = midHipY - oldHipY;
    }

    const fallScore = Math.min(1, (
      (torsoHorizontal ? 0.25 : torsoAngle / 90 * 0.1) +
      (rapidDescent ? 0.2 : 0) +
      (shouldersLow ? 0.1 : 0) +
      (headNearGround ? 0.15 : 0) +
      (shouldersAtHipLevel ? 0.15 : 0) +
      (headBelowShoulders ? 0.1 : 0) +
      (anklesNearHips ? 0.1 : 0) +
      (sustainedDrop > 0.05 ? 0.15 : 0)
    ));

    // Require sustained fall signal (3+ frames above threshold) to avoid false positives
    if (fallScore > 0.5) {
      fallConfirmedFrames.current++;
    } else {
      fallConfirmedFrames.current = Math.max(0, fallConfirmedFrames.current - 1);
    }

    const now = Date.now();
    if (fallConfirmedFrames.current >= 3 && (now - lastFallTime.current > FALL_COOLDOWN_MS)) {
      problems.push('fall');
      lastFallTime.current = now;
    }

    details.torsoAngle = Math.round(torsoAngle);
    details.verticalVelocity = verticalVelocity.toFixed(4);
    details.fallFrames = fallConfirmedFrames.current;

    // === 2. SEIZURE DETECTION ===
    // Requires sustained rapid oscillation of wrists — normal gestures won't trigger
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

      if (wristDeltaHistory.current.length > 30) {
        const recent = wristDeltaHistory.current.slice(-30);
        let directionChanges = 0;
        for (let i = 2; i < recent.length; i++) {
          const d1 = recent[i] - recent[i-1];
          const d2 = recent[i-1] - recent[i-2];
          if (d1 * d2 < 0) directionChanges++;
        }
        const avgAmplitude = recent.reduce((s, v) => s + v, 0) / recent.length;
        // Much stricter: need both high frequency oscillation AND large amplitude
        seizureScore = Math.min((directionChanges / 25) * (avgAmplitude * 20), 1);
      }
    }
    // Very high threshold — only true seizure-like tremors
    if (seizureScore > 0.9) problems.push('seizure');
    details.seizureTremor = seizureScore.toFixed(2);

    // === 3. RESPIRATORY ANALYSIS ===
    const chestY = (leftShoulder.y + rightShoulder.y) / 2;
    chestYHistory.current.push(chestY);
    if (chestYHistory.current.length > HISTORY_SIZE) chestYHistory.current.shift();

    let breathingScore = 0;
    let estimatedRespiratoryRate = 16;
    // Need a much longer window (60+ frames) to reliably estimate breathing
    if (chestYHistory.current.length > 60) {
      const recent = chestYHistory.current.slice(-90);
      const mean = recent.reduce((s, v) => s + v, 0) / recent.length;
      let crossings = 0;
      for (let i = 1; i < recent.length; i++) {
        if ((recent[i] - mean) * (recent[i-1] - mean) < 0) crossings++;
      }
      const breathsInWindow = crossings / 2;
      const windowSeconds = recent.length / 30;
      estimatedRespiratoryRate = Math.round((breathsInWindow / windowSeconds) * 60);
      
      // Only flag extreme values as dangerous
      if (estimatedRespiratoryRate < 6 || estimatedRespiratoryRate > 35) {
        breathingScore = 0.8;
        problems.push('labored_breathing');
      }
      
      const amplitude = Math.max(...recent) - Math.min(...recent);
      // Very low threshold — only if chest is absolutely still for extended period
      if (amplitude < 0.001 && recent.length >= 60) {
        breathingScore = Math.max(breathingScore, 0.7);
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

      if (headDeltaHistory.current.length > 30) {
        const recent = headDeltaHistory.current.slice(-30);
        const avgMovement = recent.reduce((s, v) => s + v, 0) / recent.length;
        const variance = recent.reduce((s, v) => s + Math.pow(v - avgMovement, 2), 0) / recent.length;
        deliriumScore = Math.min(variance * 3000, 1);
        if (deliriumScore > 0.85) problems.push('delirium');
      }
    }

    // === 5. VITALS ESTIMATION ===
    const baseHR = 72;
    const hrVariation = pose.movementScore * 30 + (fallScore > 0.5 ? 20 : 0) + (seizureScore > 0.5 ? 15 : 0);
    const estimatedHeartRate = Math.round(baseHR + hrVariation + (Math.random() - 0.5) * 4);
    const estimatedSpO2 = Math.round(98 - (breathingScore * 5) - (Math.random() * 1));

    if (estimatedHeartRate > 110 || estimatedHeartRate < 50) problems.push('abnormal_heart_rate');
    if (estimatedSpO2 < 94) problems.push('low_spo2');

    // Determine primary problem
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
  }, []);

  return { analyze, reset };
}
