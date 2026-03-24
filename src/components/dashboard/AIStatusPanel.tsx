import { Brain, HeartPulse, Wind, Zap, AlertTriangle, Activity, Eye } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { AdvancedDetectionResult, DetectedProblem } from '@/hooks/useAdvancedAIDetection';

const problemConfig: Record<DetectedProblem, { icon: typeof Brain; label: string; color: string }> = {
  fall: { icon: AlertTriangle, label: 'Fall Detected', color: 'text-destructive' },
  seizure: { icon: Zap, label: 'Seizure Detected', color: 'text-warning' },
  labored_breathing: { icon: Wind, label: 'Labored Breathing', color: 'text-destructive' },
  out_of_bed: { icon: Eye, label: 'Out of Bed', color: 'text-warning' },
  delirium: { icon: Brain, label: 'Behavioral Alert', color: 'text-secondary' },
  sleep_disorder: { icon: Activity, label: 'Sleep Disturbance', color: 'text-primary' },
  abnormal_heart_rate: { icon: HeartPulse, label: 'Abnormal HR', color: 'text-destructive' },
  low_spo2: { icon: Wind, label: 'Low SpO2', color: 'text-destructive' },
  none: { icon: Activity, label: 'Normal', color: 'text-success' },
};

interface AIStatusPanelProps {
  result: AdvancedDetectionResult | null;
  compact?: boolean;
}

export function AIStatusPanel({ result, compact = false }: AIStatusPanelProps) {
  if (!result) return null;

  const vitals = [
    { label: 'Heart Rate', value: `${result.estimatedHeartRate}`, unit: 'bpm', icon: HeartPulse, danger: result.estimatedHeartRate > 110 || result.estimatedHeartRate < 50 },
    { label: 'SpO2', value: `${result.estimatedSpO2}`, unit: '%', icon: Wind, danger: result.estimatedSpO2 < 94 },
    { label: 'Resp Rate', value: `${result.estimatedRespiratoryRate}`, unit: '/min', icon: Activity, danger: result.estimatedRespiratoryRate < 10 || result.estimatedRespiratoryRate > 25 },
  ];

  const aiScores = [
    { label: 'Fall', score: result.fallScore, danger: result.fallScore > 0.5 },
    { label: 'Seizure', score: result.seizureScore, danger: result.seizureScore > 0.5 },
    { label: 'Breathing', score: result.breathingScore, danger: result.breathingScore > 0.5 },
    { label: 'Delirium', score: result.deliriumScore, danger: result.deliriumScore > 0.5 },
  ];

  if (compact) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        {result.problems.length > 0 ? (
          result.problems.map(p => {
            const cfg = problemConfig[p];
            return (
              <Badge key={p} variant="destructive" className="text-[9px] gap-1 animate-pulse-alert">
                <cfg.icon className="h-2.5 w-2.5" />
                {cfg.label}
              </Badge>
            );
          })
        ) : (
          <Badge variant="secondary" className="text-[9px] gap-1 bg-success/10 text-success border-success/20">
            <Activity className="h-2.5 w-2.5" /> Normal
          </Badge>
        )}
        {vitals.map(v => (
          <span key={v.label} className={cn('text-[9px] font-mono', v.danger ? 'text-destructive font-bold' : 'text-muted-foreground')}>
            {v.value}{v.unit}
          </span>
        ))}
      </div>
    );
  }

  return (
    <Card className="border border-border shadow-sm overflow-hidden">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <Brain className="h-3.5 w-3.5 text-primary" />
          <span className="text-[10px] font-formal font-semibold gradient-text">AI Analysis</span>
          {result.isEmergency && (
            <Badge variant="destructive" className="text-[9px] animate-pulse-alert ml-auto">
              🚨 EMERGENCY
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {vitals.map(v => (
            <div key={v.label} className={cn(
              'rounded-lg p-2.5 text-center border',
              v.danger ? 'border-destructive/30 bg-destructive/5' : 'border-border bg-muted/30'
            )}>
              <v.icon className={cn('h-3.5 w-3.5 mx-auto mb-1', v.danger ? 'text-destructive' : 'text-primary')} />
              <p className={cn('text-sm font-bold font-mono', v.danger ? 'text-destructive' : 'text-foreground')}>
                {v.value}<span className="text-[8px] text-muted-foreground ml-0.5">{v.unit}</span>
              </p>
              <p className="text-[8px] text-muted-foreground">{v.label}</p>
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          {aiScores.map(s => (
            <div key={s.label} className="flex items-center gap-2">
              <span className="text-[9px] text-muted-foreground w-14">{s.label}</span>
              <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className={cn('h-full rounded-full transition-all duration-300', s.danger ? 'bg-destructive' : 'bg-primary')}
                  style={{ width: `${Math.min(s.score * 100, 100)}%` }}
                />
              </div>
              <span className={cn('text-[9px] font-mono w-8 text-right', s.danger ? 'text-destructive font-bold' : 'text-muted-foreground')}>
                {(s.score * 100).toFixed(0)}%
              </span>
            </div>
          ))}
        </div>

        {/* Bed boundary status */}
        {result.bedBoundary?.bedRegion && (
          <div className={cn(
            'flex items-center gap-2 text-[9px] px-2 py-1.5 rounded-lg border',
            result.bedBoundary.inBed 
              ? 'border-success/20 bg-success/5 text-success' 
              : 'border-warning/30 bg-warning/5 text-warning'
          )}>
            <Eye className="h-3 w-3" />
            <span className="font-medium">{result.bedBoundary.inBed ? 'Patient in bed zone' : '⚠ Patient outside bed zone'}</span>
          </div>
        )}

        {result.problems.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-border">
            {result.problems.map(p => {
              const cfg = problemConfig[p];
              return (
                <Badge key={p} variant="outline" className={cn('text-[9px] gap-1', cfg.color)}>
                  <cfg.icon className="h-2.5 w-2.5" />
                  {cfg.label}
                </Badge>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
