import React, { useMemo } from 'react';
import { Text } from 'react-native';
import { ToolScreen, Card, H, P } from '../../src/ui/toolsUi';
import { buildRecipes } from '../../src/recipes/recipes';
import { OUTCOME_LABEL } from '../../src/perks/perks';
import { useLayerCost } from '../../src/store/useLayerCostStore';
import { useEntitlement } from '../../src/services/EntitlementProvider';
import { canUse } from '../../src/services/tierGates';

export default function RecipesScreen() {
  const { outcomes, effectiveTier } = useLayerCost() as any;
  const { requireFeature } = useEntitlement();
  const open = canUse(effectiveTier, 'recipeBook');
  const recipes = useMemo(() => buildRecipes(outcomes ?? []), [outcomes]);
  React.useEffect(() => { if (!open) requireFeature('recipeBook'); }, [open]);

  return (
    <ToolScreen title="Recipe Book">
      <P dim>Recipes are built from prints you marked as worked. Mark the result after each imported job and this page fills in.</P>
      {!open && <Card tone="warn"><P>The Recipe Book is part of Pro.</P></Card>}
      {open && recipes.length === 0 && <Card><P>No recipes yet. After a print, use the "How did it go?" card on the calculator.</P></Card>}
      {open && recipes.map((r) => (
        <Card key={r.key}>
          <H>{r.material}{r.printerLabel ? ` on ${r.printerLabel}` : ''}</H>
          <P>Worked {r.worked} of {r.total} recorded prints.</P>
          {r.avgGrams !== null && <P>Typical weight: {r.avgGrams} g</P>}
          {r.avgSeconds !== null && <P>Typical time: {Math.floor(r.avgSeconds / 3600)} h {Math.round((r.avgSeconds % 3600) / 60)} min</P>}
          {r.commonProblem && <Text style={{ color: '#FBBF24', fontSize: 14 }}>Most common problem here: {OUTCOME_LABEL[r.commonProblem]}</Text>}
          {r.tried.length > 0 && <P dim>Changes you tried: {r.tried.join(', ')}</P>}
        </Card>
      ))}
    </ToolScreen>
  );
}
