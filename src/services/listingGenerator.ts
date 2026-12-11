import { forStore } from './iapService';
import { FilamentSpool, PrintQuoteInput } from '../engine/pricingEngine';

/** Prices the show note may print. Each is named for the room or channel it was priced on. */
export interface ShowNotePrices { floor: number; floorRoom: string; retail: number; retailChannel: string }

export interface GeneratedListingCopy {
  etsyTitle: string;
  whatnotShowNote: string;
  descriptionBody: string;
  seoTags: string[];
}

export function generateMarketplaceListingCopy(
  quote: PrintQuoteInput,
  spools: FilamentSpool[],
  prices: ShowNotePrices
): GeneratedListingCopy {
  const usedSpools = quote.filamentSlots
    .map((slot) => spools.find((s) => s.id === slot.spoolId))
    .filter(Boolean) as FilamentSpool[];

  // Nothing is invented. With no spool chosen, the material and color words are left out.
  const materialsRaw = Array.from(new Set(usedSpools.map((s) => s.material))).join(' & ');
  const colorsRaw = Array.from(new Set(usedSpools.map((s) => s.colorName))).join(' + ');
  const materials = materialsRaw;
  const colors = colorsRaw;
  const withSpec = colors && materials ? ` | ${colors} (${materials})` : '';
  const madeIn = materials ? ` in ${materials}${colors ? ` (${colors})` : ''}` : '';
  const isMulticolor = quote.filamentSlots.length > 1;

  const etsyTitle = `${quote.productName} | ${isMulticolor ? 'Multi-Color ' : ''}3D Printed ${quote.category}${withSpec ? ` | Custom ${colors} (${materials})` : ''}`.slice(
    0,
    140
  );

  const whatnotShowNote = `🔥 ${quote.productName} (${quote.sku}) | Start Floor: $${prices.floor} (${prices.floorRoom} fees) | Target Retail: $${prices.retail.toFixed(2)} (${prices.retailChannel} fees)${withSpec}`;

  const bomText =
    quote.bomItems.length > 0
      ? `\n• Hardware Included: ${quote.bomItems.map((b) => `${b.quantityPerUnit}x ${b.name}`).join(', ')}`
      : '';

  const descriptionBody = `✨ ${quote.productName}
3D printed in my shop${madeIn}.${isMulticolor ? ' Printed in more than one color, so the color is in the plastic and not painted on.' : ''}

📐 Highlights & Details:
• Category: ${quote.category}
${materials ? `• Material: ${materials}\n` : ''}${colors ? `• Colorway: ${colors}\n` : ''}${bomText.replace(/^\n/, '')}
${quote.notes ? `• Maker Notes: ${quote.notes}\n` : ''}
Ships ready to use.`;

  const seoTags = [
    quote.productName.toLowerCase().slice(0, 20),
    '3d printed',
    quote.category.toLowerCase().slice(0, 20),
    materials ? `${materials.toLowerCase()} print` : '3d print',
    isMulticolor ? 'multicolor 3d print' : 'custom 3d print',
    'maker gift',
    'desk decor',
    'handcrafted 3d',
  ];

  return {
    etsyTitle,
    whatnotShowNote,
    descriptionBody,
    seoTags,
  };
}

