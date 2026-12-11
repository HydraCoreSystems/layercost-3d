import { hm } from '../../src/engine/format';
import React, { useState } from 'react';
import { Text } from 'react-native';
import { ToolScreen, Card, H, P, Field, Btn, Chips, num } from '../../src/ui/toolsUi';
import { planBoard, type PlanJob, type PlanResult } from '../../src/plan/board';
import { useLayerCost } from '../../src/store/useLayerCostStore';
import { useEntitlement } from '../../src/services/EntitlementProvider';
import type { MachineRecord } from '../../src/records/types';

interface Row { id: string; name: string; hours: string; material: string; dueHours: string; priority: string }
const blank = (n: number): Row => ({ id: `j${n}`, name: '', hours: '', material: 'PLA', dueHours: '', priority: '1' });
const fmt = (min: number) => hm(min * 60);

export default function PlanScreen() {
  const { machines } = useLayerCost() as unknown as { machines: MachineRecord[] };
  const { requireFeature } = useEntitlement();
  const [rows, setRows] = useState<Row[]>([blank(1)]);
  const [out, setOut] = useState<PlanResult | null>(null);
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  const run = () => {
    if (!requireFeature('planBoard')) return;
    const printers = machines.map((m) => ({
      id: m.id, name: m.name,
      enclosed: m.enclosure === 'unknown' ? null : m.enclosure !== 'open',
      nozzleHardened: m.nozzleMaterial ? /hardened|steel|ruby|tungsten/i.test(m.nozzleMaterial) : null,
      bedMm: m.buildVolumeMm ? ([m.buildVolumeMm.x, m.buildVolumeMm.y] as [number, number]) : null,
      availableFromMin: 0,
    }));
    const jobs: PlanJob[] = rows.filter((r) => r.name.trim()).map((r) => {
      const mat = r.material.toUpperCase();
      const h = num(r.hours), d = num(r.dueHours);
      return {
        id: r.id, name: r.name.trim(), printMinutes: h === null ? null : h * 60, material: r.material || null,
        needsEnclosure: /ABS|ASA|PA|PC/.test(mat), needsHardened: /CF|GF/.test(mat),
        footprintMm: null, dueMin: d === null ? null : d * 60, priority: num(r.priority) ?? 1,
      };
    });
    setOut(planBoard(printers, jobs));
  };
  const nameOf = (id: string) => rows.find((r) => r.id === id)?.name || id;
  const printerName = (id: string) => machines.find((m) => m.id === id)?.name ?? id;

  return (
    <ToolScreen title="Plan Board">
      {machines.length === 0 && <Card tone="warn"><P>No machines saved yet. Add one from the Printer library, then come back.</P></Card>}
      {rows.map((r, i) => (
        <Card key={r.id}>
          <H>Job {i + 1}</H>
          <Field label="Name" value={r.name} onChange={(v) => set(i, { name: v })} />
          <Field label="Print time in hours (from your sliced file)" value={r.hours} onChange={(v) => set(i, { hours: v })} numeric />
          <Field label="Material" value={r.material} onChange={(v) => set(i, { material: v })} />
          <Field label="Due in hours from now (optional)" value={r.dueHours} onChange={(v) => set(i, { dueHours: v })} numeric />
          <Chips options={[{ id: '1', label: 'First' }, { id: '2', label: 'Normal' }, { id: '3', label: 'Later' }]} value={r.priority} onPick={(v) => set(i, { priority: v })} />
        </Card>
      ))}
      <Btn label="Add a job" quiet onPress={() => setRows((r) => [...r, blank(r.length + 1)])} />
      <Btn label="Place the jobs" onPress={run} />
      {out && (
        <Card>
          <H>Plan found</H>
          {out.placements.map((p) => (
            <P key={p.jobId}>{nameOf(p.jobId)} on {printerName(p.printerId)}: {fmt(p.startMin)} to {fmt(p.endMin)}{p.swapMin ? `, includes ${p.swapMin} min material swap` : ''}{p.late ? '. LATE for its due time.' : ''}</P>
          ))}
          {out.unplaced.map((u) => (<Text key={u.jobId} style={{ color: '#FBBF24', fontSize: 14 }}>{nameOf(u.jobId)} not placed: {u.reason}</Text>))}
          <P dim>This is a plan found from the times you typed. Jobs run earliest finish first, in priority then due order. It does not predict failures.</P>
        </Card>
      )}
    </ToolScreen>
  );
}
