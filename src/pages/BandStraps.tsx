import { useState } from 'react';
import { Header } from '@/components/dashboard/Header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Link2, Search, List, Unlink, Loader2, Shield } from 'lucide-react';
import logoImg from '@assets/Gemini_Generated_Image_wnr3tqwnr3tqwnr3-removebg-preview_1771707106938.png';

const API_BASE = '/api/band-straps';

type BandStrap = {
  id: number;
  bandDeviceId: string;
  patientId: string;
  displayName: string | null;
  linkedAt: string;
  lastSeenAt: string | null;
};

type DetectResult = {
  patientId: string;
  displayName: string | null;
  linkedAt: string;
};

const BandStrapsPage = () => {
  const [linkBandDeviceId, setLinkBandDeviceId] = useState('');
  const [linkPatientId, setLinkPatientId] = useState('');
  const [linkDisplayName, setLinkDisplayName] = useState('');
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkSuccess, setLinkSuccess] = useState(false);

  const [detectBandDeviceId, setDetectBandDeviceId] = useState('');
  const [detectResult, setDetectResult] = useState<DetectResult | null>(null);
  const [detectLoading, setDetectLoading] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);

  const [listPatientId, setListPatientId] = useState('');
  const [bandsList, setBandsList] = useState<BandStrap[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError(null);
    setLinkSuccess(false);
    if (!linkBandDeviceId.trim() || !linkPatientId.trim()) {
      setLinkError('Band device ID and Patient ID are required.');
      return;
    }
    setLinkLoading(true);
    try {
      const res = await fetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bandDeviceId: linkBandDeviceId.trim(),
          patientId: linkPatientId.trim(),
          displayName: linkDisplayName.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLinkError(data.error || 'Failed to link band');
        return;
      }
      setLinkSuccess(true);
      setLinkBandDeviceId('');
      setLinkPatientId('');
      setLinkDisplayName('');
      if (listPatientId && data.patientId === listPatientId) {
        setBandsList((prev) => [...prev, data]);
      }
    } finally {
      setLinkLoading(false);
    }
  };

  const handleDetect = async (e: React.FormEvent) => {
    e.preventDefault();
    setDetectError(null);
    setDetectResult(null);
    if (!detectBandDeviceId.trim()) {
      setDetectError('Band device ID is required.');
      return;
    }
    setDetectLoading(true);
    try {
      const res = await fetch(`${API_BASE}/detect/${encodeURIComponent(detectBandDeviceId.trim())}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDetectError(data.error || 'Band not found or not linked');
        return;
      }
      setDetectResult(data);
    } finally {
      setDetectLoading(false);
    }
  };

  const handleListBands = async (e: React.FormEvent) => {
    e.preventDefault();
    setListError(null);
    setBandsList([]);
    if (!listPatientId.trim()) {
      setListError('Patient ID is required.');
      return;
    }
    setListLoading(true);
    try {
      const res = await fetch(`${API_BASE}/patient/${encodeURIComponent(listPatientId.trim())}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setListError(data.error || 'Failed to fetch bands');
        return;
      }
      setBandsList(Array.isArray(data) ? data : []);
    } finally {
      setListLoading(false);
    }
  };

  const handleUnlink = async (bandDeviceId: string) => {
    setUnlinkingId(bandDeviceId);
    try {
      const res = await fetch(`${API_BASE}/${encodeURIComponent(bandDeviceId)}`, { method: 'DELETE' });
      if (res.ok) {
        setBandsList((prev) => prev.filter((b) => b.bandDeviceId !== bandDeviceId));
      }
    } finally {
      setUnlinkingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-6 max-w-4xl">
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-2">
            <h2 className="text-2xl font-bold font-formal">Band Strap</h2>
            <Badge variant="outline" className="text-[10px] gap-1">
              <Shield className="h-3 w-3 text-success" />
              Privacy Active
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground max-w-2xl">
            Link wearable bands to patients so the system can detect which patient is wearing each band.
            Use the detect endpoint when the band sends data to associate vitals or alerts with the correct patient.
          </p>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Link2 className="h-5 w-5" />
                Link band to patient
              </CardTitle>
              <CardDescription>Register a band device and assign it to a patient.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleLink} className="space-y-4">
                <div className="grid gap-2">
                  <Label htmlFor="link-band-id">Band device ID</Label>
                  <Input
                    id="link-band-id"
                    placeholder="e.g. BAND-001"
                    value={linkBandDeviceId}
                    onChange={(e) => setLinkBandDeviceId(e.target.value)}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="link-patient-id">Patient ID</Label>
                  <Input
                    id="link-patient-id"
                    placeholder="e.g. P-12345"
                    value={linkPatientId}
                    onChange={(e) => setLinkPatientId(e.target.value)}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="link-display-name">Display name (optional)</Label>
                  <Input
                    id="link-display-name"
                    placeholder="e.g. John Doe"
                    value={linkDisplayName}
                    onChange={(e) => setLinkDisplayName(e.target.value)}
                  />
                </div>
                {linkError && <p className="text-sm text-destructive">{linkError}</p>}
                {linkSuccess && <p className="text-sm text-green-600 dark:text-green-400">Band linked successfully.</p>}
                <Button type="submit" disabled={linkLoading}>
                  {linkLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Link band'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Search className="h-5 w-5" />
                Detect patient by band
              </CardTitle>
              <CardDescription>Enter a band device ID to see which patient it is linked to.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleDetect} className="flex gap-2 flex-wrap">
                <Input
                  placeholder="Band device ID"
                  value={detectBandDeviceId}
                  onChange={(e) => setDetectBandDeviceId(e.target.value)}
                  className="max-w-xs"
                />
                <Button type="submit" disabled={detectLoading}>
                  {detectLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Detect'}
                </Button>
              </form>
              {detectError && <p className="text-sm text-destructive mt-2">{detectError}</p>}
              {detectResult && (
                <div className="mt-4 p-4 rounded-lg bg-muted/50 border">
                  <p className="text-sm font-medium">Patient: {detectResult.patientId}</p>
                  {detectResult.displayName && (
                    <p className="text-sm text-muted-foreground">Name: {detectResult.displayName}</p>
                  )}
                  <p className="text-xs text-muted-foreground mt-1">
                    Linked at: {new Date(detectResult.linkedAt).toLocaleString()}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <List className="h-5 w-5" />
                Bands by patient
              </CardTitle>
              <CardDescription>List all bands linked to a patient. You can unlink a band from here.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleListBands} className="flex gap-2 flex-wrap mb-4">
                <Input
                  placeholder="Patient ID"
                  value={listPatientId}
                  onChange={(e) => setListPatientId(e.target.value)}
                  className="max-w-xs"
                />
                <Button type="submit" disabled={listLoading}>
                  {listLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'List bands'}
                </Button>
              </form>
              {listError && <p className="text-sm text-destructive mb-2">{listError}</p>}
              {bandsList.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Band device ID</TableHead>
                      <TableHead>Patient ID</TableHead>
                      <TableHead>Display name</TableHead>
                      <TableHead>Linked at</TableHead>
                      <TableHead className="w-[80px]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bandsList.map((band) => (
                      <TableRow key={band.id}>
                        <TableCell className="font-mono text-xs">{band.bandDeviceId}</TableCell>
                        <TableCell>{band.patientId}</TableCell>
                        <TableCell className="text-muted-foreground">{band.displayName || '—'}</TableCell>
                        <TableCell className="text-muted-foreground text-xs">
                          {new Date(band.linkedAt).toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            onClick={() => handleUnlink(band.bandDeviceId)}
                            disabled={unlinkingId === band.bandDeviceId}
                          >
                            {unlinkingId === band.bandDeviceId ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Unlink className="h-4 w-4" />
                            )}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                !listLoading && (
                  <p className="text-sm text-muted-foreground">
                    Enter a patient ID and click &quot;List bands&quot; to see linked bands.
                  </p>
                )
              )}
            </CardContent>
          </Card>
        </div>

        <footer className="mt-8 text-center">
          <div className="flex items-center justify-center gap-2 mb-2">
            <img src={logoImg} alt="Vitals-Vision AI" className="h-24 w-auto object-contain -my-4" />
          </div>
          <p className="text-xs text-muted-foreground font-formal">
            Band strap integration • Detect which patient is wearing each band
          </p>
        </footer>
      </main>
    </div>
  );
};

export default BandStrapsPage;
