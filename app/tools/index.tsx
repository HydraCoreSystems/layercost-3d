import React from 'react';
import { Pressable, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { ToolScreen, Card, H, P } from '../../src/ui/toolsUi';
import { useLayerCost } from '../../src/store/useLayerCostStore';
import { canUse, requiredTierFor, type Feature } from '../../src/services/tierGates';

const TOOLS: { href: string; title: string; body: string; feature: Feature }[] = [
  { href: '/tools/receipt', title: 'Settings Decision Receipt', body: 'Tell it the part and the printer. It lists each setting it chose, the source rule behind it, and every setting it left alone.', feature: 'decisionReceipt' },
  { href: '/tools/printers', title: 'Printer library', body: 'Look up a printer. Every fact links to the maker page it came from, and a missing fact stays missing.', feature: 'printerLibrary' },
  { href: '/tools/filaments', title: 'Filament library', body: 'Look up a spool by brand and material. Shows the source, license and what was left out.', feature: 'printerLibrary' },
  { href: '/tools/geometry', title: 'Geometry check', body: 'Open an STL file to read its size, volume and overhang share. Plain measurements only.', feature: 'geometryCheck' },
  { href: '/tools/plan', title: 'Plan Board', body: 'Place a list of jobs on your printers. Late jobs and jobs that do not fit are flagged.', feature: 'planBoard' },
  { href: '/tools/recipes', title: 'Outcome history', body: 'Material and printer pairings that worked for your shop, built from the results you recorded.', feature: 'recipeBook' },
  { href: '/tools/printer-history', title: 'Printer history', body: 'Read the job history of a Moonraker printer on your own network. Read only.', feature: 'printerConnectors' },
  { href: '/tools/rescue', title: 'Rescue Path', body: 'After a print goes wrong, get one sourced change to try, or an honest note that none exists.', feature: 'rescuePath' },
];

export default function ToolsHub() {
  const router = useRouter();
  const { effectiveTier } = useLayerCost();
  return (
    <ToolScreen title="Tools">
      {TOOLS.map((t) => {
        const open = canUse(effectiveTier, t.feature);
        return (
          <Pressable key={t.href} onPress={() => router.push(t.href as never)} accessibilityRole="button">
            <Card>
              <H>{t.title}</H>
              <P>{t.body}</P>
              {!open && <Text style={{ color: '#FBBF24', fontSize: 12, fontWeight: '700' }}>Part of {requiredTierFor(t.feature) === 'studio' ? 'Studio Pass' : 'Pro'}. Tap to see plans.</Text>}
            </Card>
          </Pressable>
        );
      })}
      <P dim>Every number here comes from a rule with a link, a file you imported, or what you typed. Nothing is guessed.</P>
    </ToolScreen>
  );
}
