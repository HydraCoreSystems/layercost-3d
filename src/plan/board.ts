// Plan Board: deterministic scheduler. No model output, no randomness.
// Jobs are placed on printers in priority order, then due date, then input order.
// Unknown print time (null) is never guessed: the job is listed as unscheduled with a reason.

export interface PlanPrinter {
  id: string;
  name: string;
  enclosed: boolean | null;
  nozzleHardened: boolean | null;
  bedMm: [number, number] | null;
  availableFromMin: number; // minutes from plan start when the printer is free
}
export interface PlanJob {
  id: string;
  name: string;
  printMinutes: number | null;
  material: string | null;
  needsEnclosure: boolean;
  needsHardened: boolean;
  footprintMm: [number, number] | null;
  dueMin: number | null; // minutes from plan start
  priority: number; // lower runs first
  changeoverMin?: number; // material swap time in minutes. Zero when the person did not enter one.
}
export interface Placement { jobId: string; printerId: string; startMin: number; endMin: number; late: boolean; swapMin: number }
export interface Unplaced { jobId: string; reason: string }
export interface PlanResult { placements: Placement[]; unplaced: Unplaced[]; printerEndMin: Record<string, number> }

export function planBoard(printers: PlanPrinter[], jobs: PlanJob[]): PlanResult {
  const free: Record<string, number> = {};
  const lastMat: Record<string, string | null> = {};
  for (const p of printers) { free[p.id] = p.availableFromMin; lastMat[p.id] = null; }
  const order = jobs.map((j, i) => ({ j, i })).sort((a, b) =>
    a.j.priority - b.j.priority ||
    (a.j.dueMin ?? Infinity) - (b.j.dueMin ?? Infinity) || a.i - b.i).map((x) => x.j);

  const placements: Placement[] = [];
  const unplaced: Unplaced[] = [];
  for (const job of order) {
    if (job.printMinutes === null || !(job.printMinutes > 0)) { unplaced.push({ jobId: job.id, reason: 'Print time is unknown. Import the sliced file first.' }); continue; }
    const fits = printers.filter((p) => {
      if (job.needsEnclosure && p.enclosed !== true) return false;
      if (job.needsHardened && p.nozzleHardened !== true) return false;
      if (job.footprintMm && p.bedMm) {
        const [fw, fd] = job.footprintMm; const [bw, bd] = p.bedMm;
        if (!((fw <= bw && fd <= bd) || (fd <= bw && fw <= bd))) return false;
      }
      if (job.footprintMm && !p.bedMm) return false;
      return true;
    });
    if (fits.length === 0) {
      const unknown: string[] = [];
      if (job.needsEnclosure && printers.some((p) => p.enclosed === null)) unknown.push('whether a printer is enclosed');
      if (job.needsHardened && printers.some((p) => p.nozzleHardened === null)) unknown.push('the nozzle material');
      if (job.footprintMm && printers.some((p) => !p.bedMm)) unknown.push('the build plate size');
      const why = unknown.length
        ? `LayerCost does not know ${unknown.join(' and ')} for some printers, so it will not guess. Add it in the printer record.`
        : 'No printer on the board meets this job needs.';
      unplaced.push({ jobId: job.id, reason: why });
      continue;
    }
    let best: { p: PlanPrinter; start: number; swap: number; end: number } | null = null;
    for (const p of fits) {
      const swap = lastMat[p.id] && job.material && lastMat[p.id] !== job.material ? (job.changeoverMin ?? 0) : 0;
      const start = free[p.id] + swap;
      const end = start + job.printMinutes;
      if (!best || end < best.end) best = { p, start, swap, end };
    }
    const b = best!;
    free[b.p.id] = b.end; lastMat[b.p.id] = job.material ?? lastMat[b.p.id];
    placements.push({ jobId: job.id, printerId: b.p.id, startMin: b.start, endMin: b.end, late: job.dueMin !== null && b.end > job.dueMin, swapMin: b.swap });
  }
  return { placements, unplaced, printerEndMin: free };
}
