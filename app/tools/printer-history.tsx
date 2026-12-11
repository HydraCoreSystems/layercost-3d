import React, { useState } from 'react';
import { ToolScreen, Card, H, P, Field, Btn, num } from '../../src/ui/toolsUi';
import { gramsFromMm, readHistory, type ActualJob } from '../../src/connectors/moonraker';
import { useEntitlement } from '../../src/services/EntitlementProvider';

const STATUS: Record<string, string> = { completed: 'Finished', cancelled: 'Cancelled', error: 'Stopped with an error', in_progress: 'In progress', interrupted: 'Interrupted' };

export default function PrinterHistoryScreen() {
  const { requireFeature } = useEntitlement();
  const [host, setHost] = useState('');
  const [key, setKey] = useState('');
  const [density, setDensity] = useState('1.24');
  const [jobs, setJobs] = useState<ActualJob[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const read = async () => {
    if (!requireFeature('printerConnectors')) return;
    setBusy(true); setErr(null);
    const r = await readHistory(host, (u, i) => fetch(u, i as RequestInit) as any, key.trim() || undefined);
    setBusy(false);
    if (r.ok) setJobs(r.jobs); else { setJobs(null); setErr(r.reason); }
  };
  const hhmm = (s: number | null) => (s === null ? 'unknown' : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);

  return (
    <ToolScreen title="Printer history">
      <Card>
        <P>Reads the finished jobs from a printer running Moonraker on your own network. It only reads. It cannot start, pause or cancel anything.</P>
        <Field label="Printer address" value={host} onChange={setHost} placeholder="192.168.1.20 or printer.local" />
        <Field label="API key (only if the printer asks, kept in memory, never saved)" value={key} onChange={setKey} />
        <Field label="Filament density in g per cm3 (PLA about 1.24)" value={density} onChange={setDensity} numeric />
        <Btn label={busy ? 'Reading' : 'Read job history'} onPress={read} />
      </Card>
      {err && <Card tone="warn"><P>{err}</P></Card>}
      {jobs && jobs.length === 0 && <Card><P>The printer has no jobs on record.</P></Card>}
      {jobs?.map((j, i) => {
        const g = gramsFromMm(j.filamentMm, 1.75, num(density));
        return (
          <Card key={i}>
            <H>{j.filename ?? 'Unnamed job'}</H>
            <P>{j.status ? STATUS[j.status] ?? j.status : 'Status unknown'}. Print time {hhmm(j.printSeconds)}.</P>
            <P>Filament: {g === null ? 'not reported' : `about ${Math.round(g)} g, worked out from ${Math.round((j.filamentMm ?? 0) / 10) / 100} m of 1.75 mm filament and the density you typed`}</P>
            <P dim>Read from the printer. These numbers do not change any quote.</P>
          </Card>
        );
      })}
    </ToolScreen>
  );
}
