import type { QuoteTierPolicy } from './tierGates';
import { esc } from '../engine/format';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import {
  FilamentSpool,
  PrinterProfile,
  PrintQuoteInput,
} from '../engine/pricingEngine';
import { priceItem, auctionFloorFor } from '../engine/itemGuard';
import { sheetRows } from '../engine/sheetRows';

export interface PdfOptions {
  /** Pro and Studio and an unlocked free job show the auction floor and wholesale math. Free sheets show cost and retail only. */
  paid: boolean;
  shopName: string;
  footer: string;
}

export async function exportSingleQuotePdf(
  raw: PrintQuoteInput,
  printer: PrinterProfile,
  spools: FilamentSpool[],
  opts: PdfOptions,
  policy?: QuoteTierPolicy
): Promise<void> {
  const priced = priceItem(raw, [printer], spools, policy);
  if (!priced.analysis || !priced.pricing) throw new Error(`Not priced yet. ${priced.reasons.join('. ')}.`);
  const quote = priced.quote;
  const analysis = priced.analysis;
  const pricing = priced.pricing;
  const u = analysis.activeUnit;
  const floorRoom = auctionFloorFor(u, quote, 'whatnot');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Quote: ${esc(quote.productName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0F172A; padding: 32px; max-width: 800px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #10B981; padding-bottom: 16px; margin-bottom: 24px; }
    .brand { font-size: 24px; font-weight: 800; color: #047857; letter-spacing: -0.5px; }
    .sub { font-size: 13px; color: #64748B; margin-top: 4px; }
    .cards { display: flex; gap: 14px; margin-bottom: 24px; }
    .card { flex: 1; border: 1px solid #E2E8F0; border-radius: 12px; padding: 16px; background: #F8FAFC; }
    .card.highlight { border: 2px solid #10B981; background: #ECFDF5; }
    .card-label { font-size: 11px; text-transform: uppercase; font-weight: 700; color: #475569; letter-spacing: 0.6px; }
    .card-price { font-size: 28px; font-weight: 800; color: #0F172A; margin: 6px 0; }
    .card-note { font-size: 12px; color: #475569; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #E2E8F0; font-size: 14px; }
    th { background: #F1F5F9; font-weight: 700; color: #334155; }
    .right { text-align: right; }
    .total-row td { font-weight: 800; background: #F8FAFC; border-top: 2px solid #0F172A; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${esc(opts.shopName)} Production and Pricing Sheet</div>
      <div class="sub">Product: <strong>${esc(quote.productName)}</strong> (${esc(quote.sku) || 'No SKU'}) • Printer: ${esc(printer.name)}</div>
    </div>
    <div style="text-align: right; font-size: 12px; color: #64748B;">
      Date: ${new Date().toLocaleDateString()}<br/>
      Batch Plate Size: <strong>${u.batchSize} unit(s)</strong>
    </div>
  </div>

  <div class="cards">
    ${opts.paid ? `    <div class="card">
      <div class="card-label">Live Auction Floor (${esc(floorRoom.roomName)} fees)</div>
      <div class="card-price">$${floorRoom.floor}.00</div>
      <div class="card-note">Break even on ${esc(floorRoom.roomName)}: $${floorRoom.breakEven.toFixed(2)}. Starting fee rates, check your own account.</div>
    </div>
    <div class="card">
      <div class="card-label">Wholesale B2B (${quote.wholesaleMultiplier}x)</div>
      <div class="card-price">$${pricing.wholesalePrice.toFixed(2)}</div>
      <div class="card-note">Net Profit: $${pricing.wholesaleNetProfit.toFixed(2)} (${pricing.wholesaleMarginPercent.toFixed(0)}% margin)</div>
    </div>
` : ''}
    <div class="card highlight">
      <div class="card-label">Retail Price (${pricing.marketplace.shortName})</div>
      <div class="card-price">$${pricing.retailEvaluation.listingPrice.toFixed(2)}</div>
      <div class="card-note">Net Profit: <strong>$${pricing.retailEvaluation.netProfit.toFixed(2)}</strong> (${pricing.retailEvaluation.netMarginPercent.toFixed(0)}% margin)</div>
    </div>
  </div>

  ${pricing.priceNotes.length ? `<ul style="font-size:12px;color:#475569;">${pricing.priceNotes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
  <h3>Unit Cost Breakdown (Plate of ${u.batchSize})</h3>
  <table>
    <thead>
      <tr>
        <th>Cost Component</th>
        <th>Details</th>
        <th class="right">Cost / Unit</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Model & Support Filament</td>
        <td>${(u.modelGramsPerUnit + u.supportGramsPerUnit).toFixed(1)}g per unit</td>
        <td class="right">$${(u.modelFilamentCost + u.supportFilamentCost).toFixed(2)}</td>
      </tr>
      <tr>
        <td>AMS Purge / Flush & Tower Waste</td>
        <td>${u.purgeGramsPerUnit.toFixed(1)}g per unit (amortized across ${u.batchSize} on plate)</td>
        <td class="right">$${u.purgeFilamentCost.toFixed(2)}</td>
      </tr>
      <tr>
        <td>Machine Power, Depreciation & Wear</td>
        <td>${u.printHoursPerUnitEffective.toFixed(2)} hrs/unit @ ${printer.powerWatts}W</td>
        <td class="right">$${u.totalMachineCost.toFixed(2)}</td>
      </tr>
      <tr>
        <td>Hardware / BOM & Packaging</td>
        <td>${quote.bomItems.length} hardware item(s) + packaging</td>
        <td class="right">$${(u.hardwareBomCost + u.packagingCost).toFixed(2)}</td>
      </tr>
      <tr>
        <td>Hands-On Prep & Post-Processing Labor</td>
        <td>$${quote.laborRatePerHour.toFixed(2)}/hr labor rate</td>
        <td class="right">$${u.totalLaborCost.toFixed(2)}</td>
      </tr>
      <tr>
        <td>Failure / Scrap Buffer (${quote.scrapRatePercent}%)</td>
        <td>Print failure risk reserve</td>
        <td class="right">$${u.scrapBufferCost.toFixed(2)}</td>
      </tr>
      <tr class="total-row">
        <td>Production cost</td>
        <td>Total Grams: ${u.totalGramsPerUnit.toFixed(1)}g/unit (${u.totalGramsForPlate.toFixed(0)}g full plate)</td>
        <td class="right">$${u.trueUnitCost.toFixed(2)}</td>
      </tr>
    </tbody>
  </table>
  ${opts.footer ? `<p style="margin-top:20px;font-size:12px;color:#475569;">${esc(opts.footer)}</p>` : ''}
</body>
</html>`;

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const win = window.open('', '_blank');
    if (win) {
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 250);
      return;
    }
  }

  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'Share quote PDF',
    });
  }
}

export async function exportCatalogCheatSheetPdf(
  catalog: PrintQuoteInput[],
  printers: PrinterProfile[],
  spools: FilamentSpool[],
  opts: PdfOptions,
  policyFor?: (quote: PrintQuoteInput) => QuoteTierPolicy
): Promise<void> {
  const { rows, skipped } = sheetRows(catalog, printers, spools, policyFor);
  if (rows.length === 0) throw new Error(`Nothing to put on the sheet. ${skipped.map((k) => `${k.name}: ${k.reasons.join(', ')}`).join('. ')}`);
  const rowsHtml = rows
    .map((r) => `<tr>
        <td><strong>${esc(r.name)}</strong><br/><span style="color:#64748B;font-size:11px;">${esc(r.sku)} • Plate of ${r.batchSize} (${r.gramsPerUnit.toFixed(0)}g/ea)</span></td>
        <td class="right">$${r.trueCost.toFixed(2)}</td>
        ${opts.paid ? `<td class="right" style="color:#B45309;font-weight:700;">$${r.floor}.00</td><td class="right">$${r.wholesale.toFixed(2)}</td>` : ''}
        <td class="right" style="color:#047857;font-weight:800;">$${r.retail.toFixed(2)}<br/><span style="font-size:10px;color:#64748B;">${esc(r.retailChannel)} fees</span></td>
        <td class="right">$${r.net.toFixed(2)} (${r.margin.toFixed(0)}%)</td>
      </tr>`)
    .join('');
  const noteLines = Array.from(new Set(rows.flatMap((r) => r.notes.filter((n) => !n.startsWith('Wholesale is your cost')).map((n) => `${r.name}: ${n}`))));
  const skipHtml = skipped.length
    ? `<p style="margin-top:16px;font-size:12px;color:#92400E;"><strong>Left off this sheet, not priced yet:</strong> ${skipped.map((k) => `${esc(k.name)} (${esc(k.reasons.join(', '))})`).join('; ')}</p>` : '';
  const noteHtml = noteLines.length ? `<ul style="font-size:11px;color:#475569;">${noteLines.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(opts.shopName)} Price Sheet</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0F172A; padding: 28px; }
    h1 { color: #047857; margin-bottom: 4px; font-size: 22px; }
    .sub { color: #64748B; font-size: 13px; margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #CBD5E1; font-size: 13px; text-align: left; }
    th { background: #0F172A; color: #F8FAFC; font-weight: 700; }
    .right { text-align: right; }
  </style>
</head>
<body>
  <h1>${esc(opts.shopName)} Price Sheet</h1>
  <div class="sub">Generated ${new Date().toLocaleDateString()} • Prices are estimates from your own numbers</div>
  <table>
    <thead>
      <tr>
        <th>Product / SKU</th>
        <th class="right">True Cost</th>
        ${opts.paid ? '<th class="right">Auction Floor (Whatnot fees)</th><th class="right">Wholesale</th>' : ''}
        <th class="right">Retail Price</th>
        <th class="right">Net Profit</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  ${skipHtml}${noteHtml}
  ${opts.footer ? `<p style="margin-top:20px;font-size:12px;color:#475569;">${esc(opts.footer)}</p>` : ''}
</body>
</html>`;

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const win = window.open('', '_blank');
    if (win) {
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 250);
      return;
    }
  }

  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'Share Master Price Sheet PDF',
    });
  }
}

