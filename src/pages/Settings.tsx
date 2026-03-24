import { useState, useEffect } from 'react';
import { Header } from '@/components/dashboard/Header';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { NotificationContacts } from '@/components/dashboard/NotificationContacts';
import { Bell, BellOff, Mail, Smartphone, AlertTriangle, Brain, Wind, Save, Settings as SettingsIcon } from 'lucide-react';
import { PageTransition, staggerItem } from '@/components/PageTransition';
import { motion } from 'framer-motion';

export default function Settings() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [muted, setMuted] = useState(false);
  const [fallThreshold, setFallThreshold] = useState(0.80);
  const [seizureThreshold, setSeizureThreshold] = useState(0.80);
  const [respiratoryThreshold, setRespiratoryThreshold] = useState(0.80);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [pushAlerts, setPushAlerts] = useState(true);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('notification_settings')
      .select('*')
      .eq('user_id', user.id)
      .single()
      .then(({ data }) => {
        if (data) {
          setMuted(data.muted);
          setFallThreshold(Number(data.fall_threshold));
          setSeizureThreshold(Number(data.seizure_threshold));
          setRespiratoryThreshold(Number(data.respiratory_threshold));
          setEmailAlerts(data.email_alerts);
          setPushAlerts(data.push_alerts);
        }
        setLoading(false);
      });
  }, [user]);

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    const { error } = await supabase
      .from('notification_settings')
      .update({ muted, fall_threshold: fallThreshold, seizure_threshold: seizureThreshold, respiratory_threshold: respiratoryThreshold, email_alerts: emailAlerts, push_alerts: pushAlerts })
      .eq('user_id', user.id);

    if (error) {
      toast({ title: 'Error saving', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Settings saved', description: 'Preferences updated successfully.' });
    }
    setSaving(false);
  };

  useEffect(() => {
    if (pushAlerts && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, [pushAlerts]);

  return (
    <div className="min-h-screen" style={{ background: 'var(--gradient-surface)' }}>
      <Header />
      <PageTransition>
        <main className="container mx-auto px-4 py-6 max-w-3xl">
          <motion.div variants={staggerItem} className="mb-6 flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20">
              <SettingsIcon className="h-5 w-5 text-primary" />
            </div>
            <h2 className="text-xl font-bold font-formal gradient-text">Settings</h2>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Left column: Alert settings */}
            <div className="space-y-4">
              <Card className="border border-border shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="font-formal text-sm flex items-center gap-2">
                    {muted ? <BellOff className="h-4 w-4 text-destructive" /> : <Bell className="h-4 w-4 text-primary" />}
                    Master Control
                  </CardTitle>
                  <CardDescription className="text-xs">Mute all system alerts</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="mute-all" className="text-sm">Mute All</Label>
                    <Switch id="mute-all" checked={muted} onCheckedChange={setMuted} />
                  </div>
                </CardContent>
              </Card>

              <Card className="border border-border shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="font-formal text-sm">Confidence Thresholds</CardTitle>
                  <CardDescription className="text-xs">Minimum confidence to trigger alerts</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  {[
                    { label: 'Fall Detection', icon: AlertTriangle, color: 'text-destructive', value: fallThreshold, set: setFallThreshold },
                    { label: 'Seizure Detection', icon: Brain, color: 'text-warning', value: seizureThreshold, set: setSeizureThreshold },
                    { label: 'Respiratory Distress', icon: Wind, color: 'text-primary', value: respiratoryThreshold, set: setRespiratoryThreshold },
                  ].map(item => (
                    <div key={item.label} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="flex items-center gap-2 text-xs">
                          <item.icon className={`h-3.5 w-3.5 ${item.color}`} /> {item.label}
                        </Label>
                        <span className="text-xs font-mono text-primary">{Math.round(item.value * 100)}%</span>
                      </div>
                      <Slider value={[item.value * 100]} onValueChange={([v]) => item.set(v / 100)} min={50} max={99} step={1} />
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card className="border border-border shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="font-formal text-sm">Delivery Methods</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="email-alerts" className="flex items-center gap-2 text-sm">
                      <Mail className="h-3.5 w-3.5 text-primary" /> Email Notifications
                    </Label>
                    <Switch id="email-alerts" checked={emailAlerts} onCheckedChange={setEmailAlerts} />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="push-alerts" className="flex items-center gap-2 text-sm">
                      <Smartphone className="h-3.5 w-3.5 text-primary" /> Browser Push
                    </Label>
                    <Switch id="push-alerts" checked={pushAlerts} onCheckedChange={setPushAlerts} />
                  </div>
                </CardContent>
              </Card>

              <Button onClick={handleSave} disabled={saving || loading} className="w-full gap-2">
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Settings'}
              </Button>
            </div>

            {/* Right column: Notification Contacts */}
            <div>
              <NotificationContacts />
            </div>
          </div>
        </main>
      </PageTransition>
    </div>
  );
}
