import { useState, useEffect, useCallback } from 'react';

export type AlertType = 'normal' | 'movement' | 'fall';

export interface Alert {
  id: string;
  type: AlertType;
  message: string;
  timestamp: Date;
  patientId: string;
  roomNumber: string;
}

export interface VitalData {
  timestamp: Date;
  respiratoryRate: number;
}

export interface MockAIState {
  alerts: Alert[];
  vitals: VitalData[];
  patientsMonitored: number;
  activeAlerts: number;
  systemHealth: number;
  currentStatus: AlertType;
  lastFallDetected: Date | null;
}

const ROOMS = ['ICU-101', 'ICU-102', 'Ward-A3', 'Ward-B7', 'ER-05'];
const PATIENT_IDS = ['P-2341', 'P-1872', 'P-3921', 'P-4102', 'P-0892'];

const generateAlertMessage = (type: AlertType, room: string): string => {
  switch (type) {
    case 'normal':
      return `Normal monitoring in ${room}`;
    case 'movement':
      return `Movement detected in ${room}`;
    case 'fall':
      return `⚠️ FALL DETECTED in ${room}! Immediate response required.`;
    default:
      return `Status update from ${room}`;
  }
};

export function useMockAI() {
  const [state, setState] = useState<MockAIState>({
    alerts: [],
    vitals: [],
    patientsMonitored: 12,
    activeAlerts: 0,
    systemHealth: 98,
    currentStatus: 'normal',
    lastFallDetected: null,
  });

  // Generate initial vitals data
  useEffect(() => {
    const initialVitals: VitalData[] = [];
    const now = new Date();
    for (let i = 29; i >= 0; i--) {
      initialVitals.push({
        timestamp: new Date(now.getTime() - i * 2000),
        respiratoryRate: 14 + Math.random() * 4, // Normal range: 12-20 breaths/min
      });
    }
    setState(prev => ({ ...prev, vitals: initialVitals }));
  }, []);

  // Add a new alert
  const addAlert = useCallback((type: AlertType) => {
    const room = ROOMS[Math.floor(Math.random() * ROOMS.length)];
    const patientId = PATIENT_IDS[Math.floor(Math.random() * PATIENT_IDS.length)];
    
    const newAlert: Alert = {
      id: `alert-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type,
      message: generateAlertMessage(type, room),
      timestamp: new Date(),
      patientId,
      roomNumber: room,
    };

    setState(prev => ({
      ...prev,
      alerts: [newAlert, ...prev.alerts].slice(0, 50), // Keep last 50 alerts
      activeAlerts: type === 'fall' ? prev.activeAlerts + 1 : prev.activeAlerts,
      currentStatus: type,
      lastFallDetected: type === 'fall' ? new Date() : prev.lastFallDetected,
    }));

    return newAlert;
  }, []);

  // Acknowledge an alert
  const acknowledgeAlert = useCallback((alertId: string) => {
    setState(prev => ({
      ...prev,
      alerts: prev.alerts.map(alert =>
        alert.id === alertId ? { ...alert, acknowledged: true } : alert
      ),
      activeAlerts: Math.max(0, prev.activeAlerts - 1),
    }));
  }, []);

  // Simulate real-time vitals updates
  useEffect(() => {
    const vitalsInterval = setInterval(() => {
      setState(prev => {
        const newVital: VitalData = {
          timestamp: new Date(),
          respiratoryRate: 14 + Math.random() * 4 + (prev.currentStatus === 'fall' ? 6 : 0),
        };
        return {
          ...prev,
          vitals: [...prev.vitals.slice(-29), newVital],
        };
      });
    }, 2000);

    return () => clearInterval(vitalsInterval);
  }, []);

  // No simulated alerts — real-time detection only from camera AI

  // System health fluctuation
  useEffect(() => {
    const healthInterval = setInterval(() => {
      setState(prev => ({
        ...prev,
        systemHealth: Math.min(100, Math.max(90, prev.systemHealth + (Math.random() - 0.5) * 2)),
      }));
    }, 5000);

    return () => clearInterval(healthInterval);
  }, []);

  return {
    ...state,
    addAlert,
    acknowledgeAlert,
  };
}
