import React, { useMemo, useState } from 'react';
import { Linking, Pressable, Text } from 'react-native';
import { ToolScreen, Card, H, P, Field, Btn, s } from '../../src/ui/toolsUi';
import { ALL_PRINTERS, NON_AFFILIATION_NOTICE, PRINTER_DATA_DATE, factLines, machineFromLibrary, searchPrinters } from '../../src/library';
import { useLayerCost } from '../../src/store/useLayerCostStore';

export default function PrintersScreen() {
  const { upsertMachine, machines } = useLayerCost() as any;
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const list = useMemo(() => searchPrinters(q).slice(0, 60), [q]);

  return (
    <ToolScreen title="Printer library">
      <Field label={`Search ${ALL_PRINTERS.length} printers`} value={q} onChange={setQ} placeholder="brand or model" />
      <P dim>Data read {PRINTER_DATA_DATE}. {NON_AFFILIATION_NOTICE}</P>
      {list.length === 0 && <Card><P>No match. Printers not in the library can be added by hand in the Garage.</P></Card>}
      {list.map((r) => {
        const isOpen = open === r.id;
        const have = (machines ?? []).some((m: { id: string }) => m.id === `mach-${r.id}`);
        return (
          <Card key={r.id}>
            <Pressable onPress={() => setOpen(isOpen ? null : r.id)} accessibilityRole="button">
              <Text style={{ color: '#F8FAFC', fontWeight: '800', fontSize: 15 }}>{r.brand} {r.model}</Text>
            </Pressable>
            {isOpen && (
              <>
                {factLines(r).map((f) => (
                  <Pressable key={f.label} disabled={!f.sourceUrl} onPress={() => f.sourceUrl && Linking.openURL(f.sourceUrl)}>
                    <P>{f.label}: {f.value ?? 'not confirmed from the maker pages'}</P>
                    {f.sourceUrl ? <Text style={s.link}>Maker page</Text> : null}
                  </Pressable>
                ))}
                {have || added === r.id
                  ? <P dim>Saved to your machines.</P>
                  : <Btn label="Use as my machine" quiet onPress={() => { upsertMachine(machineFromLibrary(r)); setAdded(r.id); }} />}
              </>
            )}
          </Card>
        );
      })}
    </ToolScreen>
  );
}
