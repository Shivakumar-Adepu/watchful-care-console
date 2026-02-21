import { Header } from '@/components/dashboard/Header';
import { StatusCards } from '@/components/dashboard/StatusCards';
import { LiveCameraFeed } from '@/components/dashboard/LiveCameraFeed';
import { AlertLog } from '@/components/dashboard/AlertLog';
import { VitalsChart } from '@/components/dashboard/VitalsChart';
import { useMockAI, type AlertType } from '@/hooks/useMockAI';
import type { DetectionEvent } from '@/hooks/useAdvancedDetection';
import { Link } from 'react-router-dom';
import { ExternalLink, AlertTriangle, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useRef } from 'react';

const Index = () => {
  const {
    alerts,
    vitals,
    patientsMonitored,
    activeAlerts,
    systemHealth,
    currentStatus,
    addAlert,
    clearFallStatus,
  } = useMockAI();

  const advancedCooldownRef = useRef<Record<string, number>>({});

  const handleFallDetected = useCallback((confidence: number, bodyPosition: string) => {
    addAlert('fall', { confidence, bodyPosition });
    setTimeout(() => clearFallStatus(), 10000);
  }, [addAlert, clearFallStatus]);

  const handleStatusChange = useCallback((status: AlertType) => {
    if (status === 'fall') {
      addAlert('movement', { bodyPosition: 'lying' });
    }
  }, [addAlert]);

  const handleSeizureDetected = useCallback((confidence: number) => {
    addAlert('seizure', { confidence, detectionSource: 'cnn-lstm' });
    setTimeout(() => clearFallStatus(), 10000);
  }, [addAlert, clearFallStatus]);

  const handleStumbleDetected = useCallback((confidence: number) => {
    addAlert('stumble', { confidence, detectionSource: 'cnn-lstm' });
    setTimeout(() => clearFallStatus(), 8000);
  }, [addAlert, clearFallStatus]);

  const handleAdvancedEvent = useCallback((event: DetectionEvent) => {
    const now = Date.now();
    const cooldown = advancedCooldownRef.current[event.event] || 0;
    if (now < cooldown) return;

    advancedCooldownRef.current[event.event] = now + 15000;

    const alertTypeMap: Record<string, AlertType> = {
      'Respiratory Distress': 'respiratory-distress',
      'Patient Agitation': 'agitation',
      'Elopement Risk': 'elopement',
      'Staff Absence': 'staff-absence',
    };

    const mappedType = alertTypeMap[event.event];
    if (mappedType) {
      addAlert(mappedType, {
        confidence: event.confidence,
        detectionSource: event.detectionSource,
      });
    }
  }, [addAlert]);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      
      <main className="container mx-auto px-4 py-6">
        <section className="mb-6">
          <StatusCards
            patientsMonitored={patientsMonitored}
            activeAlerts={activeAlerts}
            systemHealth={systemHealth}
          />
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <LiveCameraFeed 
              currentStatus={currentStatus} 
              onFallDetected={handleFallDetected}
              onStatusChange={handleStatusChange}
              onSeizureDetected={handleSeizureDetected}
              onStumbleDetected={handleStumbleDetected}
              onAdvancedEvent={handleAdvancedEvent}
            />
            
            <Card className="bg-secondary/30 border-dashed">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-primary" />
                  Connect Mobile Camera
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-start gap-4">
                  <div className="bg-white p-2 rounded-lg shrink-0">
                    <QRCodeSVG
                      value={`${window.location.origin}/camera`}
                      size={120}
                      level="M"
                    />
                  </div>
                  <div className="flex-1">
                    <p className="text-xs text-muted-foreground mb-3">
                      Scan this QR code with your mobile phone to instantly open the camera page for real-time AI fall detection monitoring.
                    </p>
                    <Link to="/camera" target="_blank">
                      <Button variant="outline" size="sm" className="flex items-center gap-2" data-testid="link-camera-page">
                        <ExternalLink className="h-4 w-4" />
                        Open Camera Page
                      </Button>
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-secondary/30 border-dashed">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-destructive" />
                  Real-Time Emergency Alert Log
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground mb-3">
                  Open the dedicated emergency alert monitoring page with live camera feed and real-time table.
                </p>
                <Link to="/alerts">
                  <Button variant="outline" size="sm" className="flex items-center gap-2" data-testid="link-alert-log">
                    <ExternalLink className="h-4 w-4" />
                    Open Alert Log
                  </Button>
                </Link>
              </CardContent>
            </Card>

            <VitalsChart vitals={vitals} currentStatus={currentStatus} />
          </div>

          <div className="lg:col-span-1">
            <AlertLog alerts={alerts} />
          </div>
        </div>

        <footer className="mt-8 text-center">
          <p className="text-xs text-muted-foreground font-formal">
            Vitals-Vision AI — Non-invasive monitoring system for Golden Hour emergency response
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            MediaPipe AI Pose Detection • Real-time Fall Detection • Privacy-preserving skeleton mapping
          </p>
        </footer>
      </main>
    </div>
  );
};

export default Index;
