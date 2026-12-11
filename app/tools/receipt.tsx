import React, { useMemo, useState } from 'react';
import { Linking, Pressable, Text } from 'react-native';
import { ToolScreen, Card, H, P, Field, Btn, Chips, num, todayIso, s } from '../../src/ui/toolsUi';
import { useLayerCost } from '../../src/store/useLayerCostStore';
import { decide } from '../../src/settings/decide';
import type { DecisionReceipt } from '../../src/settings/types';

type Tri = 'yes' | 'no' | 'unknown';
const TRI = [{ id: 'yes' as Tri, label: 'Yes' }, { id: 'no' as Tri, label: 'No' }, { id: 'unknown' as Tri, label: 'Not sure' }];
const USE_CLASS = [{ id: 'display' as const, label: 'Display or decor' }, { id: 'light' as const, label: 'Light duty' }, { id: 'load' as const, label: 'Carries a load' }, { id: 'safety' as const, label: 'Safety related' }];
const toBool = (t: Tri) => (t === 'yes' ? true : t === 'no' ? false : null);

export default function ReceiptScreen() {
  const { machines } = useLayerCost();
  const [nozzle, setNozzle] = useState('0.4');
  const [layer, setLayer] = useState('');
  const [material, setMaterial] = useState('PLA');
  const [use, setUse] = useState('');
  const [thick, setThick] = useState('');
  const [hotend, setHotend] = useState('');
  const [encl, setEncl] = useState<Tri>('unknown');
  const [hard, setHard] = useState<Tri>('unknown');
  const [spoolMin, setSpoolMin] = useState('');
  const [spoolMax, setSpoolMax] = useState('');
  const [useClass, setUseClass] = useState<'display' | 'light' | 'load' | 'safety'>('display');
  const [out, setOut] = useState<DecisionReceipt | null>(null);

  const fillFrom = (id: string) => {
    const m = machines.find((x) => x.id === id);
    if (!m) return;
    if (m.nozzleDiameterMm) setNozzle(String(m.nozzleDiameterMm));
    setHotend(m.hotendMaxC ? String(m.hotendMaxC) : '');
    setEncl((m.enclosure === 'enclosed' || m.enclosure === 'enclosed_heated') ? 'yes' : m.enclosure === 'open' ? 'no' : 'unknown');
    setHard(m.nozzleMaterial ? (/hardened|ruby|tungsten|carbide/i.test(m.nozzleMaterial) ? 'yes' : /brass|copper|steel/i.test(m.nozzleMaterial) && !/hardened/i.test(m.nozzleMaterial) ? 'no' : 'unknown') : 'unknown');
  };

  const run = () => {
    const lo = num(spoolMin), hi = num(spoolMax);
    setOut(decide({
      nozzleMm: num(nozzle), layerHeightMm: num(layer), material: material.trim() || null, useText: use, useClass,
      thicknessMm: num(thick),
      machine: { enclosed: toBool(encl), hotendMaxC: num(hotend), nozzleHardened: toBool(hard) },
      spoolRangeC: lo !== null && hi !== null ? { min: lo, max: hi } : null,
      today: todayIso(),
    }));
  };
  const used = useMemo(() => out?.rulesUsed ?? [], [out]);

  return (
    <ToolScreen title="Decision Receipt">
      <Card>
        <H>The part and the printer</H>
        <Field label="What is the part for?" value={use} onChange={setUse} placeholder="for example: desk cable clip" />
        {machines.length > 0 ? (<><P dim>Fill from one of your printers (you can still change it)</P><Chips options={machines.map((m) => ({ id: m.id, label: m.name }))} value={''} onPick={fillFrom} /></>) : null}
        <P dim>How will the part be used?</P>
        <Chips options={USE_CLASS} value={useClass} onPick={setUseClass} />
        <Field label="Material" value={material} onChange={setMaterial} placeholder="PLA, PETG, ABS, ASA, PA-CF" />
        <Field label="Nozzle size in mm" value={nozzle} onChange={setNozzle} numeric />
        <Field label="Layer height now, in mm (optional)" value={layer} onChange={setLayer} numeric />
        <Field label="Wanted top and bottom skin thickness in mm (optional)" value={thick} onChange={setThick} numeric />
        <Field label="Hotend maximum in C (optional)" value={hotend} onChange={setHotend} numeric />
        <Field label="Spool label temperature, low in C (optional)" value={spoolMin} onChange={setSpoolMin} numeric />
        <Field label="Spool label temperature, high in C (optional)" value={spoolMax} onChange={setSpoolMax} numeric />
        <P dim>Is the printer enclosed?</P>
        <Chips options={TRI} value={encl} onPick={setEncl} />
        <P dim>Is the nozzle hardened steel?</P>
        <Chips options={TRI} value={hard} onPick={setHard} />
        <Btn label="Make the receipt" onPress={run} />
      </Card>

      {out?.refused && (
        <Card tone="warn"><H>LayerCost will not advise on this</H><P>{out.refused.reason}</P></Card>
      )}

      {out && !out.refused && (
        <>
          <Card tone="ok">
            <H>What it chose</H>
            {out.lines.length === 0 && <P>Nothing could be chosen from the facts given.</P>}
            {out.lines.map((l) => (
              <Card key={l.setting}>
                <Text style={{ color: '#F8FAFC', fontWeight: '800' }}>{l.setting}: {l.value ?? 'not chosen'}</Text>
                <P>{l.why}</P>
                {l.capped && <P dim>Capped by: {l.capped}</P>}
                {l.test && <P dim>Test: {l.test}</P>}
              </Card>
            ))}
          </Card>
          {out.warnings.length > 0 && (
            <Card tone="warn"><H>Watch for</H>{out.warnings.map((w) => <P key={w}>{w}</P>)}</Card>
          )}
          <Card>
            <H>What it left alone</H>
            {out.untouched.map((u) => <P key={u}>{u}</P>)}
            <P dim>Your slicer profile stays in charge of everything on this list. Changing a setting here never changes a quote until you import a real sliced file.</P>
          </Card>
          <Card>
            <H>Rules behind it</H>
            {used.length === 0 && <P dim>No sourced rule applied.</P>}
            {used.map((r) => (
              <Pressable key={r.id} onPress={() => r.url && Linking.openURL(r.url)}>
                <P>{r.scope}: {r.claim}</P>
                {r.url ? <Text style={s.link}>{r.publisher}, read {r.accessed}</Text> : <P dim>LayerCost policy</P>}
              </Pressable>
            ))}
            {out.downgraded.length > 0 && <P dim>Out of date, so not used: {out.downgraded.join(', ')}</P>}
          </Card>
        </>
      )}
    </ToolScreen>
  );
}
