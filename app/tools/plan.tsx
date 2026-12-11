import { hm } from '../../src/engine/format';
import React, { useState } from 'react';
import { Text } from 'react-native';
import { ToolScreen, Card, H, P, Field, Btn, Chips, num } from '../../src/ui/toolsUi';
import { planBoard, type PlanJob, type PlanResult } from '../../src/plan/board';
import { getKvStorage } from '../../src/store/kvStorage';
import { useLayerCost } from '../../src/store/useLayerCostStore';
import { useEntitlement } from '../../src/services/EntitlementProvider';
import type { MachineRecord } from '../../src/records/types';

interface Row { id: string; name: string; hours: string; material: string; dueHours: string; priority: string; swap: string; fw: string; fd: string }
const blank = (n: number): Row => ({ id: `j${n}`, name: '', hours: '', material: 'PLA', dueHours: '', priority: '1', swap: '', fw: '', fd: '' });
const KEY = 'layercost_plan_v1';
const tokens = (m: string) => m.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
function loadRows(): Row[] {
  try { const raw = getKvStorage()?.getItem(KEY); if (raw) { const p = JSON.parse(raw); if (Array.isArray(p) && p.length) return p.map((r: any, i: number) => ({ ...blank(i + 1), ...r })); } } catch {}
  return [blank(1)];
}
const fmt = (min: number) => hm(min * 60);

export default function PlanScreen() {
  const { machines, printers } = useLayerCost() as unknown as { machines: MachineRecord[]; printers: Array<{ id: string; name: string }> };
  const { requireFeature } = useEntitlement();
  const [rows, setRows] = useState<Row[]>(loadRows);
  const [out, setOut] = useState<PlanResult | null>(null);
  const save = (next: Row[]) => { try { getKvStorage()?.setItem(KEY, JSON.stringify(next)); } catch {} return next; };
  const set = (i: number, patch: Partial<Row>) => setRows((r) => save(r.map((x, k) => (k === i ? { ...x, ...patch } : x))));

  const run = () => {
    if (!requireFeature('planBoard')) return;
    // Garage printers with no machine record still go on the board, with what is not known left unknown.
    const linked = new Set(machines.map((m) => m.printerProfileId).filter(Boolean));
    const bare = printers.filter((p) => !linked.has(p.id)).map((p) => ({ id: p.id, name: p.name, enclosed: null as boolean | null, nozzleHardened: null as boolean | null, bedMm: null as [number, number] | null, availableFromMin: 0 }));
    const board = [...machines.map((m) => ({
      id: m.id, name: m.name,
      enclosed: m.enclosure === 'unknown' ? null : m.enclosure !== 'open',
      nozzleHardened: m.nozzleMaterial ? /hardened|steel|ruby|tungsten/i.test(m.nozzleMaterial) : null,
      bedMm: m.buildVolumeMm ? ([m.buildVolumeMm.x, m.buildVolumeMm.y] as [number, number]) : null,
      availableFromMin: 0,
    })), ...bare];
    const jobs: PlanJob[] = rows.filter((r) => r.name.trim()).map((r) => {
      const tk = tokens(r.material);
      const h = num(r.hours), d = num(r.dueHours);
      return {
        id: r.id, name: r.name.trim(), printMinutes: h === null ? null : h * 60, material: r.material || null,
        needsEnclosure: tk.some((t) => ['ABS', 'ASA', 'PC', 'PEEK', 'PEI'].includes(t) || /^PA\d*$/.test(t)), needsHardened: tk.some((t) => ['CF', 'GF', 'CARBON', 'GLASS'].includes(t)),
        changeoverMin: num(r.swap) ?? 0,
        footprintMm: num(r.fw) !== null && num(r.fd) !== null ? ([num(r.fw), num(r.fd)] as [number, number]) : null, dueMin: d === null ? null : d * 60, priority: num(r.priority) ?? 1,
      };
    });
    setOut(planBoard(board, jobs));
  };
  const nameOf = (id: string) => rows.find((r) => r.id === id)?.name || id;
  const printerName = (id: string) => machines.find((m) => m.id === id)?.name ?? printers.find((p) => p.id === id)?.name ?? id;

  return (
    <ToolScreen title="Plan Board">
      {machines.length === 0 && printers.length === 0 && <Card tone="warn"><P>No printers saved yet. Add one in the Garage or the Printer library, then come back.</P></Card>}
      {rows.map((r, i) => (
        <Card key={r.id}>
          <H>Job {i + 1}</H>
          <Field label="Name" value={r.name} onChange={(v) => set(i, { name: v })} />
          <Field label="Print time in hours (from your sliced file)" value={r.hours} onChange={(v) => set(i, { hours: v })} numeric />
          <Field label="Material" value={r.material} onChange={(v) => set(i, { material: v })} />
          <Field label="Due in hours from now (optional)" value={r.dueHours} onChange={(v) => set(i, { dueHours: v })} numeric />
          <Field label="Material swap time in minutes (0 if none)" value={r.swap} onChange={(v) => set(i, { swap: v })} numeric />
          <Field label="Footprint width in mm (optional)" value={r.fw} onChange={(v) => set(i, { fw: v })} numeric />
          <Field label="Footprint depth in mm (optional)" value={r.fd} onChange={(v) => set(i, { fd: v })} numeric />
          <Chips options={[{ id: '1', label: 'First' }, { id: '2', label: 'Normal' }, { id: '3', label: 'Later' }]} value={r.priority} onPick={(v) => set(i, { priority: v })} />
        </Card>
      ))}
      <Btn label="Add a job" quiet onPress={() => setRows((r) => save([...r, blank(r.length + 1)]))} />
      <Btn label="Place the jobs" onPress={run} />
      {out && (
        <Card>
          <H>Plan found</H>
          {out.placements.map((p) => (
            <P key={p.jobId}>{nameOf(p.jobId)} on {printerName(p.printerId)}: {fmt(p.startMin)} to {fmt(p.endMin)}{p.swapMin ? `, includes ${p.swapMin} min material swap you entered` : ''}{p.late ? '. LATE for its due time.' : ''}</P>
          ))}
          {out.unplaced.map((u) => (<Text key={u.jobId} style={{ color: '#FBBF24', fontSize: 14 }}>{nameOf(u.jobId)} not placed: {u.reason}</Text>))}
          <P dim>This is a plan found from the times you typed. Jobs run earliest finish first, in priority then due order. It does not predict failures.</P>
        </Card>
      )}
    </ToolScreen>
  );
}
