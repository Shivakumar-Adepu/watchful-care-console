import { useMemo, useState, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import { Activity, HeartPulse } from 'lucide-react';
import { Header } from '@/components/dashboard/Header';
import { StatusCards } from '@/components/dashboard/StatusCards';
import { LiveCameraFeed } from '@/components/dashboard/LiveCameraFeed';
import { AlertLog } from '@/components/dashboard/AlertLog';
import { VitalsChart } from '@/components/dashboard/VitalsChart';
import { QRScanner } from '@/components/dashboard/QRScanner';
import { EmergencyAlertLog } from '@/components/dashboard/EmergencyAlertLog';
import { PatientTimeline } from '@/components/dashboard/PatientTimeline';
import { useMockAI } from '@/hooks/useMockAI';
import { useSkeletonHost } from '@/hooks/useRealtimeSkeletonStream';
import { useRealtimeAlerts } from '@/hooks/useRealtimeAlerts';
import { Badge } from '@/components/ui/badge';
import { PageTransition, staggerItem } from '@/components/PageTransition';
import type { AdvancedDetectionResult } from '@/hooks/useAdvancedAIDetection';

const Index = () => {
  const {
    alerts, vitals, patientsMonitored, activeAlerts,
    systemHealth, currentStatus, addAlert,
  } = useMockAI();

  const { createAlert } = useRealtimeAlerts();

  const [mobileSessionId] = useState(() => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase();
    }
    return Math.random().toString(36).slice(2, 12).toUpperCase();
  });

  const mobileUrl = useMemo(() => {
    if (typeof window === 'undefined') return `/mobile-camera?session=${mobileSessionId}`;
    return `${window.location.origin}/mobile-camera?session=${mobileSessionId}`;
  }, [mobileSessionId]);

  const { remotePose, isMobileConnected, lastSeenAt } = useSkeletonHost(mobileSessionId);

  const lastAlertTimeRef = useRef<number>(0);

  const handleAIResult = useCallback((result: AdvancedDetectionResult) => {
    if (result.isEmergency && result.problems.length > 0 && result.confidence > 0.7) {
      const now = Date.now();
      // Throttle: only create alerts every 30 seconds
      if (now - lastAlertTimeRef.current < 30000) return;
      lastAlertTimeRef.current = now;
      
      const alertType = result.problems.includes('fall') ? 'Fall' as const :
                        result.problems.includes('seizure') ? 'Seizure' as const : 'Respiratory' as const;
      createAlert(alertType, result.confidence, 'ICU-101');
    }
  }, [createAlert]);

  return (
    <div className="min-h-screen" style={{ background: 'var(--gradient-surface)' }}>
      <Header />
      <PageTransition>
        <main className="container mx-auto px-4 py-6">
          {/* Page Header */}
          <motion.div variants={staggerItem} className="mb-6 flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20">
              <Activity className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="text-xl font-bold font-formal gradient-text">Command Center</h2>
              <p className="text-[10px] text-muted-foreground">Real-time AI patient monitoring</p>
            </div>
            <div className="h-px flex-1 bg-gradient-to-r from-border to-transparent" />
            <Badge variant="outline" className="text-[10px] border-success/30 text-success gap-1">
              <div className="w-1.5 h-1.5 rounded-full bg-success animate-status-pulse" />
              Live
            </Badge>
          </motion.div>

          {/* Status Cards */}
          <motion.section variants={staggerItem} className="mb-6">
            <StatusCards
              patientsMonitored={patientsMonitored}
              activeAlerts={activeAlerts}
              systemHealth={systemHealth}
            />
          </motion.section>

          {/* Main Content Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Left: Camera + QR + Vitals */}
            <motion.div variants={staggerItem} className="lg:col-span-2 space-y-5">
              <LiveCameraFeed
                currentStatus={currentStatus}
                onFallDetected={() => addAlert('fall')}
                onAIResult={handleAIResult}
                remotePose={remotePose ?? undefined}
                mobileConnected={isMobileConnected}
              />
              <QRScanner
                sessionId={mobileSessionId}
                mobileUrl={mobileUrl}
                isMobileConnected={isMobileConnected}
                lastSeenAt={lastSeenAt}
              />
              <VitalsChart vitals={vitals} currentStatus={currentStatus} />
            </motion.div>

            {/* Right: Alerts + Timeline */}
            <motion.div variants={staggerItem} className="space-y-4">
              <AlertLog alerts={alerts} />
              <PatientTimeline sessionId={mobileSessionId} roomNumber="ICU-101" compact />
            </motion.div>
          </div>

          {/* Emergency Alert Log */}
          <motion.section variants={staggerItem} className="mt-6">
            <EmergencyAlertLog />
          </motion.section>
        </main>
      </PageTransition>
    </div>
  );
};

export default Index;
