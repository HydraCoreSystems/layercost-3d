import React, { useState } from 'react';
import { Linking, Pressable, Text } from 'react-native';
import { ToolScreen, Card, H, P, Field, Btn, Chips, num, todayIso, s } from '../../src/ui/toolsUi';
import { rescue, type RescuePlan } from '../../src/rescue/rescue';
import { OUTCOME_LABEL, type OutcomeResult } from '../../src/perks/perks';
import { useEntitlement } from '../../src/services/EntitlementProvider';

type Tri = 'yes' | 'no' | 'unknown';
const TRI = [{ id: 'yes' as Tri, label: 'Yes' }, { id: 'no' as Tri, label: 'No' }, { id: 'unknown' as Tri, label: 'Not sure' }];
const toBool = (t: Tri) => (t === 'yes' ? true : t === 'no' ? false : null);
const RESULTS = (Object.keys(OUTCOME_LABEL) as OutcomeResult[]).filter((k) => k !== 'worked').map((k) => ({ id: k, label: OUTCOME_LABEL[k] }));

export default function RescueScreen() {
  const { requireFeature } = useEntitlement();
  const [result, setResult] = useState<OutcomeResult | null>(null);
  const [material, setMaterial] = useState('PLA');
  const [layer, setLayer] = useState('');
  const [nozzle, setNozzle] = useState('0.4');
  const [use, setUse] = useState('');
  const [encl, setEncl] = useState<Tri>('unknown');
  const [hard, setHard] = useState<Tri>('unknown');
  const [plan, setPlan] = useState<RescuePlan | null>(null);

  const go = () => {
    if (!result || !requireFeature('rescuePath')) return;
    setPlan(rescue({ result, material: material.trim() || null, layerHeightMm: num(layer), nozzleMm: num(nozzle), enclosed: toBool(encl), nozzleHardened: toBool(hard), useText: use, today: todayIso() }));
  };

  return (
    <ToolScreen title="Rescue Path">
      <Card>
        <H>What went wrong?</H>
        <Chips options={RESULTS} value={result} onPick={setResult} />
        <Field label="Material" value={material} onChange={setMaterial} />
        <Field label="Layer height in mm" value={layer} onChange={setLayer} numeric />
        <Field label="Nozzle size in mm" value={nozzle} onChange={setNozzle} numeric />
        <Field label="What was the part for?" value={use} onChange={setUse} />
        <P dim>Enclosed printer?</P>
        <Chips options={TRI} value={encl} onPick={setEncl} />
        <P dim>Hardened steel nozzle?</P>
        <Chips options={TRI} value={hard} onPick={setHard} />
        <Btn label="Find one change to try" onPress={go} />
      </Card>
      {plan && (
        <Card tone={plan.change ? 'ok' : undefined}>
          {plan.change ? (
            <>
              <H>Try this one change</H>
              <Text style={{ color: '#F8FAFC', fontWeight: '800', fontSize: 15 }}>{plan.change.setting}: {plan.change.from ?? 'unknown'} to {plan.change.to}</Text>
              <P>{plan.change.why}</P>
              {plan.rules.map((r) => (
                <Pressable key={r.id} onPress={() => r.url && Linking.openURL(r.url)}>
                  <Text style={s.link}>{r.publisher}, read {r.accessed}</Text>
                </Pressable>
              ))}
            </>
          ) : (<><H>No sourced change found</H><P>{plan.noChangeText}</P></>)}
          <P dim>{plan.retest}</P>
        </Card>
      )}
    </ToolScreen>
  );
}
