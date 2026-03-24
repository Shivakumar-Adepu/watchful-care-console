import { useMemo, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Camera, Users, Plus, X, Wifi, Monitor, AlertTriangle } from 'lucide-react';
import { Header } from '@/components/dashboard/Header';
import { EmergencyAlertLog } from '@/components/dashboard/EmergencyAlertLog';
import { NotificationContacts } from '@/components/dashboard/NotificationContacts';
import { LiveCameraFeed } from '@/components/dashboard/LiveCameraFeed';
import { QRScanner } from '@/components/dashboard/QRScanner';
import { PatientTimeline } from '@/components/dashboard/PatientTimeline';
import { CCTVConnector } from '@/components/dashboard/CCTVConnector';
import { useSkeletonHost } from '@/hooks/useRealtimeSkeletonStream';
import { useRealtimeAlerts } from '@/hooks/useRealtimeAlerts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PageTransition, staggerItem } from '@/components/PageTransition';
import type { AdvancedDetectionResult } from '@/hooks/useAdvancedAIDetection';

interface PatientFeed {
  id: string;
  sessionId: string;
  roomNumber: string;
}

function generateSessionId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase();
  }
  return Math.random().toString(36).slice(2, 12).toUpperCase();
}

function PatientMonitorCard({ feed, onRemove, onAIResult }: { feed: PatientFeed; onRemove: (id: string) => void; onAIResult?: (result: AdvancedDetectionResult) => void }) {
  const mobileUrl = useMemo(() => {
    if (typeof window === 'undefined') return `/mobile-camera?session=${feed.sessionId}`;
    return `${window.location.origin}/mobile-camera?session=${feed.sessionId}`;
  }, [feed.sessionId]);

  const { remotePose, isMobileConnected, lastSeenAt } = useSkeletonHost(feed.sessionId);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, y: -10 }}
      transition={{ duration: 0.3 }}
      className="space-y-3"
    >
      <Card className="border border-border shadow-sm overflow-hidden">
        <CardHeader className="pb-2 px-4 pt-3 bg-muted/30">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-primary animate-status-pulse" />
              <Badge variant="outline" className="text-[10px] font-mono">
                {feed.roomNumber}
              </Badge>
              <Badge variant={isMobileConnected ? 'default' : 'secondary'} className="text-[10px] gap-1">
                <Wifi className="h-3 w-3" />
                {isMobileConnected ? 'Live' : 'Waiting'}
              </Badge>
            </div>
            <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-destructive hover:bg-destructive/10" onClick={() => onRemove(feed.id)}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="px-4 pb-4 space-y-3">
          <LiveCameraFeed
            currentStatus="normal"
            roomNumber={feed.roomNumber}
            onAIResult={onAIResult}
            remotePose={remotePose ?? undefined}
            mobileConnected={isMobileConnected}
          />
          <QRScanner
            sessionId={feed.sessionId}
            mobileUrl={mobileUrl}
            isMobileConnected={isMobileConnected}
            lastSeenAt={lastSeenAt}
          />
        </CardContent>
      </Card>
    </motion.div>
  );
}

const AlertLogPage = () => {
  const [feeds, setFeeds] = useState<PatientFeed[]>([
    { id: '1', sessionId: generateSessionId(), roomNumber: 'ICU-101' },
  ]);

  const { createAlert } = useRealtimeAlerts();

  const handleAIResult = useCallback((result: AdvancedDetectionResult) => {
    if (result.isEmergency && result.problems.length > 0) {
      const alertType = result.problems.includes('fall') ? 'Fall' as const :
                        result.problems.includes('seizure') ? 'Seizure' as const : 'Respiratory' as const;
      createAlert(alertType, result.confidence);
    }
  }, [createAlert]);

  const addFeed = useCallback(() => {
    const rooms = ['ICU-102', 'ICU-103', 'Ward-A3', 'Ward-B7', 'ER-05', 'ICU-201'];
    const roomNum = feeds.length;
    setFeeds(prev => [
      ...prev,
      {
        id: crypto.randomUUID?.() || String(Date.now()),
        sessionId: generateSessionId(),
        roomNumber: rooms[roomNum % rooms.length],
      },
    ]);
  }, [feeds.length]);

  const removeFeed = useCallback((id: string) => {
    setFeeds(prev => prev.filter(f => f.id !== id));
  }, []);

  return (
    <div className="min-h-screen" style={{ background: 'var(--gradient-surface)' }}>
      <Header />
      <PageTransition>
        <main className="container mx-auto px-4 py-6 space-y-6">
          {/* Multi-Patient Monitoring Section */}
          <motion.section variants={staggerItem}>
            <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20">
                  <Camera className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <h2 className="text-lg font-formal font-bold gradient-text">Multi-Patient Monitoring</h2>
                  <p className="text-[10px] text-muted-foreground">
                    Each feed has its own AI engine & QR mobile connector
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-[10px] font-mono gap-1">
                  <Users className="h-3 w-3" />
                  {feeds.length} Patient{feeds.length > 1 ? 's' : ''}
                </Badge>
                <Button
                  variant="default"
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={addFeed}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Patient
                </Button>
              </div>
            </div>

            <div className={`grid gap-5 ${
              feeds.length === 1 ? 'grid-cols-1 max-w-3xl' :
              feeds.length === 2 ? 'grid-cols-1 lg:grid-cols-2' :
              'grid-cols-1 lg:grid-cols-2 xl:grid-cols-3'
            }`}>
              <AnimatePresence mode="popLayout">
                {feeds.map(feed => (
                  <PatientMonitorCard key={feed.id} feed={feed} onRemove={removeFeed} onAIResult={handleAIResult} />
                ))}
              </AnimatePresence>
            </div>
          </motion.section>

          {/* CCTV Integration */}
          <motion.section variants={staggerItem}>
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-accent/10 border border-accent/20">
                <Monitor className="h-5 w-5 text-accent" />
              </div>
              <div>
                <h2 className="text-lg font-formal font-bold gradient-text">CCTV Integration</h2>
                <p className="text-[10px] text-muted-foreground">Connect hospital IP cameras</p>
              </div>
            </div>
            <div className="max-w-2xl">
              <CCTVConnector
                onFallDetected={() => createAlert('Fall', 0.92, 'CCTV-01')}
                roomNumber="CCTV-01"
              />
            </div>
          </motion.section>

          {/* Emergency Alerts + Contacts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <motion.div variants={staggerItem} className="lg:col-span-2">
              <EmergencyAlertLog />
            </motion.div>
            <motion.div variants={staggerItem}>
              <NotificationContacts />
            </motion.div>
          </div>
        </main>
      </PageTransition>
    </div>
  );
};

export default AlertLogPage;
