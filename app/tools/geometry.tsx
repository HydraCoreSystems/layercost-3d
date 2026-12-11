import { sizeRefusal, nextFrame, PICK_LIMIT_COPY } from '../../src/engine/fileGuard';
import { resolveSize } from '../../src/services/pickedSize';
import React, { useState } from 'react';
import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { ToolScreen, Card, H, P, Btn } from '../../src/ui/toolsUi';
import { useLayerCost } from '../../src/store/useLayerCostStore';
import { analyze, parseStl, checkFit, type GeometryFacts } from '../../src/geometry/stl';

export default function GeometryScreen() {
  const { machines } = useLayerCost();
  const [facts, setFacts] = useState<GeometryFacts | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = async () => {
    setErr(null);
    const res = await DocumentPicker.getDocumentAsync({ type: ['*/*'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.length) return;
    const a = res.assets[0];
    const tooBig = sizeRefusal(a.name, resolveSize(a as any), 'stl');
    if (tooBig) { setErr(tooBig); setFacts(null); return; }
    try {
      setBusy(true);
      await nextFrame();
      let buf: ArrayBuffer;
      if (Platform.OS === 'web' && (a as any).file) buf = await (a as any).file.arrayBuffer();
      else buf = await (await fetch(a.uri)).arrayBuffer();
      const mesh = parseStl(new Uint8Array(buf));
      if (!mesh) { setErr('That file did not read as an STL. 3MF and OBJ files are not read yet.'); setFacts(null); return; }
      setName(a.name);
      setFacts(analyze(mesh));
    } catch {
      setErr('The file could not be opened.');
      setFacts(null);
    } finally {
      setBusy(false);
    }
  };
  const f = (n: number) => (Math.round(n * 10) / 10).toString();

  return (
    <ToolScreen title="Geometry check">
      <Card>
        <P>Pick an STL file. Everything stays on this phone. {PICK_LIMIT_COPY}</P>
        <Btn label={busy ? 'Reading file...' : 'Choose an STL file'} onPress={pick} />
      </Card>
      {err && <Card tone="warn"><P>{err}</P></Card>}
      {facts && (
        <Card>
          <H>{name}</H>
          <P>Size: {f(facts.boundsMm.x)} x {f(facts.boundsMm.y)} x {f(facts.boundsMm.z)} mm</P>
          <P>Footprint on the bed: {f(facts.footprintMm[0])} x {f(facts.footprintMm[1])} mm</P>
          <P>Volume: {facts.volumeMm3 === null ? 'not available, the mesh has open edges' : `${f(facts.volumeMm3 / 1000)} cm3`}</P>
          <P>Overhang: about {Math.round(facts.overhangShare * 100)} percent of the surface faces down steeper than {facts.overhangAngleDeg} degrees. Faces lying flat on the bed are not counted.</P>
          {facts.meshWarning ? <P>{facts.meshWarning}</P> : null}
          {machines.length === 0 ? <P dim>Add a printer with a build volume in Printers to check fit.</P> : machines.map((m) => {
            const r = checkFit(facts.boundsMm, m.buildVolumeMm);
            return <P key={m.id}>{m.name}: {r === 'fits' ? 'fits as shown' : r === 'too_big' ? 'too big as shown, turn or scale it' : 'build volume not known'}</P>;
          })}
          <P>Triangles: {facts.triangleCount}</P>
          <P dim>{facts.unitsNote}</P>
          <P dim>These are measurements of the shape. They say nothing about strength, and they do not change any quote.</P>
        </Card>
      )}
    </ToolScreen>
  );
}
