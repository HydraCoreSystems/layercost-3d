import React, { useMemo, useState } from 'react';
import { Linking, Pressable, Text } from 'react-native';
import { ToolScreen, Card, H, P, Field, s } from '../../src/ui/toolsUi';
import { DROP_REASON_TEXT, FILAMENT_PACK, searchFilaments } from '../../src/library/filaments';
import { OFD_LICENSE_TEXT } from '../../src/library/ofdLicense';

export default function FilamentsScreen() {
  const [q, setQ] = useState('');
  const [about, setAbout] = useState(false);
  const all = useMemo(() => searchFilaments(q), [q]);
  const list = all.slice(0, 50);
  const c = FILAMENT_PACK.counts;
  return (
    <ToolScreen title="Filament library">
      <Field label={`Search ${c.kept} filaments`} value={q} onChange={setQ} placeholder="brand, material or name" />
      <Pressable onPress={() => setAbout(!about)} accessibilityRole="button"><Text style={s.link}>{about ? 'Hide' : 'Show'} where this data comes from</Text></Pressable>
      {about && (
        <Card>
          <H>Data source and license</H>
          <P>{FILAMENT_PACK.source}, MIT license, snapshot of commit {FILAMENT_PACK.commit.slice(0, 10)} dated {FILAMENT_PACK.commitDate.slice(0, 10)}.</P>
          <P>Of {c.rawFilaments} filaments in the source, {c.kept} from {FILAMENT_PACK.brands} brands were kept. Left out: {Object.entries(c.dropped).filter(([, n]) => n > 0).map(([k, n]) => `${n} with ${DROP_REASON_TEXT[k]}`).join('; ')}.</P>
          <Pressable onPress={() => Linking.openURL('https://openfilamentdatabase.org')}><Text style={s.link}>Filament data from Open Filament Database</Text></Pressable>
          <P dim>Missing or wrong filament? Add it to the Open Filament Database so everyone gets the fix.</P>
          <P dim>{OFD_LICENSE_TEXT}</P>
          <P dim>Brand names are plain text so you can find your spool. LayerCost is not affiliated with any filament maker. Values are as published by contributors and the spool label always wins.</P>
        </Card>
      )}
      <P dim>{all.length === 0 ? 'No filament matches that search. Try a brand or a material.' : `Showing ${list.length} of ${all.length}. Type more to narrow the list.`}</P>
      <Card tone="warn"><P>Spool label temperatures win over any value on this page. Contributor values can be wrong.</P></Card>
      {list.map((r, i) => (
        <Card key={i}>
          <H>{r.brand} {r.name}</H>
          <P>{r.material}. Print {r.printC[0]} to {r.printC[1]} C{r.bedC ? `, bed ${r.bedC[0]} to ${r.bedC[1]} C` : ''}. Check the spool label.</P>
          {(r.printC[0] < 150 || r.printC[1] > 450 || r.printC[0] > r.printC[1]) ? <P>This temperature range looks wrong. Do not use it.</P> : null}
          <P>Density {r.densityGcm3} g per cm3. Diameter {r.diametersMm.length ? r.diametersMm.join(' or ') + ' mm' : 'not listed'}. Spool sizes {r.weightsG.join(', ')} g. {r.colors} colors listed.</P>
        </Card>
      ))}
    </ToolScreen>
  );
}
