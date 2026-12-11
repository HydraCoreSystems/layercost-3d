import { hm } from '../../src/engine/format';
import React, { useState } from 'react';
import { ToolScreen, Card, H, P, Field, Btn, num } from '../../src/ui/toolsUi';
import { gramsFromMm, readHistory, typedHttps, type ActualJob } from '../../src/connectors/moonraker';
import { useLayerCost } from '../../src/store/useLayerCostStore';
import { useEntitlement } from '../../src/services/EntitlementProvider';

const STATUS: Record<string, string> = { completed: 'Finished', cancelled: 'Cancelled', error: 'Stopped with an error', in_progress: 'In progress', interrupted: 'Interrupted' };

export default function PrinterHistoryScreen() {
  const { requireFeature } = useEntitlement();
  const [host, setHost] = useState('');
  const [key, setKey] = useState('');
  const [density, setDensity] = useState('1.24');
  const [diameter, setDiameter] = useState('1.75');
  const { currentQuote } = useLayerCost();
  const quoteGrams = currentQuote.filamentSlots.reduce((t, sl) => t + (sl.modelGramsPerUnit + sl.supportGramsPerUnit) * Math.max(1, currentQuote.plateQuantity) + sl.purgeGramsPerPlate, 0);
  const [jobs, setJobs] = useState<ActualJob[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const read = async () => {
    if (!requireFeature('printerConnectors')) return;
    const d = num(density), dia = num(diameter);
    if (!(d !== null && d > 0) || !(dia !== null && dia > 0)) { setErr('Density and filament diameter must be numbers above zero.'); return; }
    setBusy(true); setErr(null);
    const r = await readHistory(host, (u, i) => fetch(u, i as RequestInit) as any, key.trim() || undefined);
    setBusy(false);
    if (r.ok) setJobs(r.jobs); else { setJobs(null); setErr(r.reason); }
  };
  const hhmm = (s: number | null) => (s === null ? 'unknown' : hm(s));

  return (
    <ToolScreen title="Printer history">
      <Card>
        <P>Reads the job history from a printer running Moonraker on your own network. It only reads. It cannot start, pause or cancel anything.</P>
        <Field label="Printer address" value={host} onChange={setHost} placeholder="192.168.1.20 or printer.local" />
        {typedHttps(host) ? <P>You typed https, but LayerCost connects over plain HTTP, which is not encrypted. Anyone on this network could read the traffic, including an API key.</P> : null}
        <Field label="API key (only if the printer asks. Held in memory while this screen is open, never saved, and sent to the printer over plain HTTP)" value={key} onChange={setKey} secure />
        <Field label="Filament density in g per cm3 (PLA about 1.24)" value={density} onChange={setDensity} numeric />
        <Field label="Filament diameter in mm (1.75 is the common size, 2.85 is also sold)" value={diameter} onChange={setDiameter} numeric />
        <Btn label={busy ? 'Reading' : 'Read job history'} onPress={read} />
      </Card>
      {err && <Card tone="warn"><P>{err}</P></Card>}
      {jobs && jobs.length === 0 && <Card><P>The printer has no jobs on record.</P></Card>}
      {jobs?.map((j, i) => {
        const g = gramsFromMm(j.filamentMm, num(diameter), num(density));
        return (
          <Card key={i}>
            <H>{j.filename ?? 'Unnamed job'}</H>
            <P>{j.status ? STATUS[j.status] ?? j.status : 'Status unknown'}. Print time {hhmm(j.printSeconds)}.</P>
            <P>Filament: {g === null ? 'not reported' : `about ${Math.round(g)} g, worked out from ${Math.round((j.filamentMm ?? 0) / 10) / 100} m of ${diameter} mm filament and the density you typed`}</P>
            {g !== null && j.status === 'completed' ? <P dim>Your open quote counts {Math.round(quoteGrams)} g. The printer reports about {Math.round(g)} g, {Math.round(g - quoteGrams) >= 0 ? 'so' : 'so'} the difference is {Math.round(g - quoteGrams)} g. Re-slice or edit the quote if you want them to match.</P> : null}
            <P dim>Read from the printer. These numbers do not change any quote.</P>
          </Card>
        );
      })}
    </ToolScreen>
  );
}
