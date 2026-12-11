import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  TextInput,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useLayerCost, type CompletedPrintJob } from '../../src/store/useLayerCostStore';
import { confirmReset } from '../../src/services/confirmReset';
import { getMarketplacePreset } from '../../src/engine/marketplaceFees';
import { generateMarketplaceListingCopy } from '../../src/services/listingGenerator';
import { useEntitlement } from '../../src/services/EntitlementProvider';
import { priceItem, auctionFloorFor } from '../../src/engine/itemGuard';
import { ledgerTotals as computeTotals, productionEntry, saleEntry, editSale, groupDeductions, reviewProductionEdit } from '../../src/records/ledger';
import { canUse, tierForQuote } from '../../src/services/tierGates';

import { freePlanSlotLimit, isFreeJob } from '../../src/perks/perks';

export default function StudioScreen() {
  const {
    membershipTier,
    effectiveTier,
    perks,
    outcomes,
    currentQuote,
    printers,
    spools,
    completedJobs,
    logCompletedBatch,
    removeCompletedJob,
    replaceCompletedJob,
    editProductionJob,
    resetDemoData,
  } = useLayerCost();

  const { openPaywall, requireFeature } = useEntitlement();
  const hasLedger = canUse(effectiveTier, 'taxProfitLedger');
  const hasCopywriter = canUse(effectiveTier, 'aiListingCopywriter');

  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [batchLoggedBanner, setBatchLoggedBanner] = useState<string | null>(null);

  // One door to computed money. A pending job has no analysis and no pricing, only reasons.
  const quoteTier = tierForQuote(effectiveTier, isFreeJob(perks, currentQuote.sliceReceiptId));
  const slotLimit = freePlanSlotLimit(outcomes);
  const priced = useMemo(
    () => priceItem(currentQuote, printers, spools, { tier: quoteTier, slotLimit }),
    [currentQuote, printers, spools, quoteTier, slotLimit]
  );
  const guard = priced.check;
  const threeTier = priced.pricing;
  const analysis = priced.analysis;

  const listingCopy = useMemo(() => {
    if (!priced.pricing || !priced.analysis) return null;
    const room = auctionFloorFor(priced.analysis.activeUnit, priced.quote, 'whatnot');
    return generateMarketplaceListingCopy(priced.quote, spools, {
      floor: room.floor, floorRoom: room.roomName,
      retail: priced.pricing.suggestedRoundedRetailPrice, retailChannel: priced.pricing.marketplace.shortName,
    });
  }, [priced, spools]);

  const ledgerTotals = useMemo(() => computeTotals(completedJobs), [completedJobs]);

  const handleCopy = async (label: string, text: string) => {
    try {
      await Clipboard.setStringAsync(text);
    } catch {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      }
    }
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 2200);
  };

  const finishLock = useRef(false);
  const [saleUnits, setSaleUnits] = useState('1');
  const [saleGross, setSaleGross] = useState('');
  const [saleFees, setSaleFees] = useState('');

  const handleCompleteCurrentBatch = () => {
    if (!requireFeature('spoolDepletion')) return;
    if (!guard.ready) {
      Alert.alert('Not ready', `${priced.reasons.join('. ')}. Finish these in the calculator first, so the filament taken off your spools is right.`);
      return;
    }
    if (finishLock.current) return;
    const qty = Math.max(1, currentQuote.plateQuantity);
    const preset = getMarketplacePreset(currentQuote.marketplaceId);
    const deductions = currentQuote.filamentSlots.map((slot) => ({
      spoolId: slot.spoolId,
      grams: (slot.modelGramsPerUnit + slot.supportGramsPerUnit) * qty + slot.purgeGramsPerPlate,
    }));
    const entry = productionEntry({
      productName: currentQuote.productName, sku: currentQuote.sku, marketplaceName: preset.shortName,
      units: qty, deductions, plateCost: threeTier ? threeTier.plateTotalCost : 0,
    });
    Alert.alert(
      'Finish this plate?',
      `This takes ${entry.totalGramsDeducted} g off your spools and records the plate as made. It does not record a sale.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Finish plate',
          onPress: () => {
            if (finishLock.current) return;
            finishLock.current = true;
            setTimeout(() => { finishLock.current = false; }, 4000);
            logCompletedBatch(entry, deductions);
            setBatchLoggedBanner(`Plate finished: ${entry.totalGramsDeducted} g taken off your spools. No sale recorded.`);
            setTimeout(() => setBatchLoggedBanner(null), 4000);
          },
        },
      ]
    );
  };

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDeds, setEditDeds] = useState<Record<string, string>>({});
  const editingJob = completedJobs.find((j) => j.id === editingId);
  const editingProduction = !!editingJob && editingJob.kind === 'production';
  const startEditProduction = (job: CompletedPrintJob) => {
    setEditingId(job.id);
    setEditDeds(Object.fromEntries(groupDeductions(job.deductions).map((d) => [d.spoolId, String(d.grams)])));
  };
  const handleSaveProductionEdit = () => {
    const deds = Object.entries(editDeds).map(([spoolId, g]) => ({ spoolId, grams: Number(String(g).replace(',', '.')) }));
    if (!editingJob) return;
    const review = reviewProductionEdit(spools, editingJob, deds);
    if ('error' in review) { Alert.alert('Cannot save changes', review.error); return; }
    Alert.alert('Save these changes?', review.message, [
      { text: 'Cancel', style: 'cancel', onPress: cancelEdit },
      { text: 'Save changes', onPress: () => {
        if (finishLock.current) return;
        finishLock.current = true;
        setTimeout(() => { finishLock.current = false; }, 2500);
        const err = editProductionJob(editingJob.id, deds, review.job.deductions);
        if (err) Alert.alert('Not saved', err);
        else cancelEdit();
      } },
    ]);
  };
  const startEdit = (job: { id: string; unitsSold: number; grossRevenue: number; platformFees: number }) => {
    setEditingId(job.id); setSaleUnits(String(job.unitsSold)); setSaleGross(String(job.grossRevenue)); setSaleFees(String(job.platformFees));
  };
  const cancelEdit = () => { setEditingId(null); setEditDeds({}); setSaleGross(''); setSaleFees(''); setSaleUnits('1'); };
  const handleSaveEdit = () => {
    const job = completedJobs.find((j) => j.id === editingId);
    if (!job) { cancelEdit(); return; }
    const e = editSale(job as any, { units: Number(saleUnits), gross: Number(saleGross.replace(',', '.')), fees: Number((saleFees || '0').replace(',', '.')) });
    if ('error' in e) { Alert.alert('Check the sale', e.error); return; }
    Alert.alert('Save these changes?', `${e.unitsSold} x ${e.productName}. Received $${e.grossRevenue.toFixed(2)}, fees $${e.platformFees.toFixed(2)}, cost $${e.productionCost.toFixed(2)}.`, [
      { text: 'Cancel', style: 'cancel', onPress: cancelEdit },
      { text: 'Save changes', onPress: () => {
        if (finishLock.current) return;
        finishLock.current = true;
        setTimeout(() => { finishLock.current = false; }, 2500);
        replaceCompletedJob(e as any);
        cancelEdit();
      } },
    ]);
  };

  const handleRecordSale = () => {
    if (editingId && !editingProduction) { handleSaveEdit(); return; }
    if (editingProduction) { Alert.alert('Editing a plate', 'Finish or cancel the plate edit first.'); return; }
    if (!guard.ready) {
      Alert.alert('Not ready', `${priced.reasons.join('. ')}. A sale needs a real cost, so finish these in the calculator first.`);
      return;
    }
    if (!threeTier) return;
    const unitCost = threeTier.retailEvaluation.trueUnitCost;
    const e = saleEntry({
      productName: currentQuote.productName, sku: currentQuote.sku,
      marketplaceName: getMarketplacePreset(currentQuote.marketplaceId).shortName,
      units: Number(saleUnits), gross: Number(saleGross.replace(',', '.')), fees: Number((saleFees || '0').replace(',', '.')), unitCost,
    });
    if ('error' in e) { Alert.alert('Check the sale', e.error); return; }
    Alert.alert(
      'Record this sale?',
      `${e.unitsSold} x ${e.productName}. You received $${e.grossRevenue.toFixed(2)}, fees $${e.platformFees.toFixed(2)}, estimated cost $${e.productionCost.toFixed(2)}. You can delete it later.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Record sale',
          onPress: () => {
            if (finishLock.current) return;
            finishLock.current = true;
            setTimeout(() => { finishLock.current = false; }, 2500);
            logCompletedBatch(e, []);
            setSaleGross(''); setSaleFees(''); setSaleUnits('1');
          },
        },
      ]
    );
  };

  const confirmDelete = (id: string, isProduction: boolean) => {
    Alert.alert(
      'Delete this entry?',
      isProduction ? 'The filament it took off your spools goes back on them.' : 'This removes the sale from your totals.',
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => removeCompletedJob(id) }]
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Studio Pass Status Hero */}
      <View style={styles.heroCard}>
        <View style={styles.heroHeader}>
          <View style={styles.heroBadge}>
            <Text style={styles.heroBadgeText}>✨ LAYERCOST STUDIO PASS</Text>
          </View>
          <Text style={styles.heroPriceTag}>
            {effectiveTier === 'studio'
              ? 'Studio Pass active'
              : 'Not active: Studio Pass unlocks this screen'}
          </Text>
        </View>
        <Text style={styles.heroTitle}>
          Automated Spool Depletion, Profit Log & Listing Copy Templates
        </Text>
        <Text style={styles.heroDesc}>
          Designed for active Etsy, Whatnot & Craft Show 3D print shops that want 1-tap inventory deduction and instant SEO listing copy.
        </Text>
        {effectiveTier !== 'studio' && (
          <TouchableOpacity
            style={styles.unlockBtn}
            onPress={openPaywall}
          >
            <Text style={styles.unlockBtnText}>
              ⚡ See Studio Pass plans
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 1-Tap Log Completed Print Batch & Deduct Spools */}
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.sectionTitle}>Finish a Plate</Text>
            <Text style={styles.sectionSub}>
              Takes this plate's filament off your spools and records the plate as made. A sale is recorded separately, with the amount you actually received.
            </Text>
          </View>
        </View>

        <View style={[styles.activeBatchBox, { flexDirection: 'column', alignItems: 'stretch', gap: 10 }]}>
          <View style={{ alignSelf: 'stretch' }}>
            <Text style={styles.batchProductTitle}>
              {currentQuote.plateQuantity}x {currentQuote.productName}
            </Text>
            <Text style={styles.batchMeta}>
              {analysis && threeTier
                ? `Total Plate Filament: ${Math.round(analysis.batchUnit.totalGramsForPlate)}g across ${currentQuote.filamentSlots.length} slot(s) • Est. Net Profit: $${threeTier.plateTotalNetProfit.toFixed(2)}`
                : `Not priced yet. ${priced.reasons.join('. ')}. Finish these in the calculator.`}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.logBatchBtn}
            onPress={handleCompleteCurrentBatch}
          >
            <Text style={styles.logBatchBtnText}>Finish plate and deduct spools</Text>
          </TouchableOpacity>
        </View>

        {batchLoggedBanner && (
          <View style={styles.successBanner}>
            <Text style={styles.successBannerText}>✓ {batchLoggedBanner}</Text>
          </View>
        )}
      </View>

      {/* Print Job & Tax Profit Ledger */}
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.sectionTitle}>Plates and Sales</Text>
            <Text style={styles.sectionSub}>
              Plates you finished and sales you confirmed. Nothing here is a sample.
            </Text>
          </View>
          <TouchableOpacity style={styles.resetBtn} onPress={() => confirmReset(resetDemoData)}>
            <Text style={styles.resetBtnText}>Reset all data</Text>
          </TouchableOpacity>
        </View>

        {hasLedger ? (
          <>
        <View style={styles.kpiGrid}>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>Gross Revenue</Text>
            <Text style={styles.kpiValue}>${ledgerTotals.grossRevenue.toFixed(2)}</Text>
            <Text style={styles.kpiSub}>{ledgerTotals.unitsSold} units sold</Text>
          </View>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>Marketplace Fees</Text>
            <Text style={[styles.kpiValue, { color: '#F59E0B' }]}>
              -${ledgerTotals.platformFees.toFixed(2)}
            </Text>
            <Text style={styles.kpiSub}>Entered by you</Text>
          </View>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>Plates finished</Text>
            <Text style={[styles.kpiValue, { color: '#38BDF8' }]}>
              -${ledgerTotals.productionCost.toFixed(2)}
            </Text>
            <Text style={styles.kpiSub}>
              {ledgerTotals.platesFinished} plates, {(ledgerTotals.gramsUsed / 1000).toFixed(2)} kg
            </Text>
          </View>
          <View style={[styles.kpiBox, styles.kpiBoxHighlight]}>
            <Text style={styles.kpiLabel}>Net on sold units</Text>
            <Text style={[styles.kpiValue, { color: '#10B981' }]}>
              {ledgerTotals.netOnSales < 0 ? '-' : ''}${Math.abs(ledgerTotals.netOnSales).toFixed(2)}
            </Text>
            <Text style={styles.kpiSub}>Estimate, not tax advice</Text>
          </View>
        </View>

        <View style={{ marginTop: 12, gap: 8 }}>
          <Text style={styles.sectionTitle}>Record a sale</Text>
          <Text style={styles.sectionSub}>For {currentQuote.productName}. Enter what you really received.</Text>
          <TextInput value={saleUnits} onChangeText={setSaleUnits} keyboardType="number-pad" placeholder="Units sold" placeholderTextColor="#64748B" style={styles.saleInput} />
          <TextInput value={saleGross} onChangeText={setSaleGross} keyboardType="decimal-pad" placeholder="Amount received, $" placeholderTextColor="#64748B" style={styles.saleInput} />
          <TextInput value={saleFees} onChangeText={setSaleFees} keyboardType="decimal-pad" placeholder="Fees paid, $ (optional)" placeholderTextColor="#64748B" style={styles.saleInput} />
          {editingId ? (
            <View style={{ backgroundColor: '#78350F', borderRadius: 8, padding: 10, marginBottom: 8 }}>
              <Text style={{ color: '#FDE68A', fontWeight: '800' }}>
                {editingProduction ? `Editing a finished plate: ${editingJob?.productName}` : 'Editing a recorded sale. Nothing new is being recorded.'}
              </Text>
              {editingProduction ? groupDeductions(editingJob?.deductions).map((d) => (
                <View key={d.spoolId} style={{ marginTop: 6 }}>
                  <Text style={{ color: '#FDE68A', fontSize: 12 }}>Grams taken from {spools.find((sp) => sp.id === d.spoolId)?.colorName ?? 'a deleted spool'}</Text>
                  <TextInput value={editDeds[d.spoolId] ?? ''} onChangeText={(t) => setEditDeds((p) => ({ ...p, [d.spoolId]: t }))} keyboardType="decimal-pad" style={styles.saleInput} />
                </View>
              )) : null}
              {editingProduction ? (
                <TouchableOpacity style={[styles.logBatchBtn, { marginTop: 8 }]} onPress={handleSaveProductionEdit}>
                  <Text style={styles.logBatchBtnText}>Review and save plate changes</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity onPress={cancelEdit} style={{ marginTop: 8 }}>
                <Text style={{ color: '#FDE68A', fontWeight: '800', textDecorationLine: 'underline' }}>Cancel editing</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          <TouchableOpacity style={styles.logBatchBtn} onPress={handleRecordSale}>
            <Text style={styles.logBatchBtnText}>{editingId && !editingProduction ? 'Review and save sale changes' : 'Review and record sale'}</Text>
          </TouchableOpacity>
        </View>

        {completedJobs.length === 0 ? (
          <Text style={[styles.sectionSub, { marginTop: 12 }]}>Nothing recorded yet.</Text>
        ) : null}
        {completedJobs.map((job) => (
          <View key={job.id} style={styles.jobRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.jobTitle}>
                {job.kind === 'production' ? 'Plate finished: ' : `Sale: ${job.unitsSold} x `}{job.productName}
              </Text>
              <Text style={styles.jobSub}>
                {new Date(job.dateIso).toLocaleDateString()} | {job.marketplaceName}
                {job.kind === 'production' ? ` | ${job.totalGramsDeducted} g deducted` : ` | Received $${job.grossRevenue.toFixed(2)}`}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              {job.kind === 'production' ? (
                <Text style={styles.jobFeeSub}>Cost ${job.productionCost.toFixed(2)}</Text>
              ) : (
                <>
                  <Text style={styles.jobProfit}>{job.netProfit < 0 ? '-' : ''}${Math.abs(job.netProfit).toFixed(2)} net</Text>
                  <Text style={styles.jobFeeSub}>Fees ${job.platformFees.toFixed(2)} | Cost ${job.productionCost.toFixed(2)}</Text>
                </>
              )}
              {job.kind === 'production' ? (
                <TouchableOpacity onPress={() => startEditProduction(job)}>
                  <Text style={{ color: '#93C5FD', fontSize: 12, marginTop: 4 }}>Edit</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={() => startEdit(job)}>
                  <Text style={{ color: '#93C5FD', fontSize: 12, marginTop: 4 }}>Edit</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => confirmDelete(job.id, job.kind === 'production')}>
                <Text style={{ color: '#F87171', fontSize: 12, marginTop: 4 }}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
          </>
        ) : (
          <Text style={styles.sectionSub}>
            Plates and Sales are part of Studio Pass. Your logged jobs stay saved on this device and show again when Studio Pass is active.
          </Text>
        )}
      </View>

      {/* AI Marketplace Listing & Show Note Copywriter */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Marketplace Listing & Live Show Copy Templates
        </Text>
        <Text style={styles.sectionSub}>
          Filled in from your active quote ({currentQuote.productName}), materials, and 3-tier pricing.
        </Text>

        {hasCopywriter && !listingCopy ? (
          <Text style={styles.sectionSub}>Not priced yet. {priced.reasons.join('. ')}. The listing and show note need a real cost, so finish these in the calculator first.</Text>
        ) : hasCopywriter && listingCopy ? (
          <>
        {/* Etsy SEO Title */}
        <View style={styles.copyBlock}>
          <View style={styles.copyHeader}>
            <Text style={styles.copyLabel}>Etsy / Shopify 140-Char SEO Title</Text>
            <TouchableOpacity
              style={styles.copyBtn}
              onPress={() => handleCopy('etsyTitle', listingCopy.etsyTitle)}
            >
              <Text style={styles.copyBtnText}>
                {copiedField === 'etsyTitle' ? '✓ Copied!' : '📋 Copy Title'}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.copyContent}>{listingCopy.etsyTitle}</Text>
        </View>

        {/* Whatnot / PalmStreet Live Show Note */}
        <View style={styles.copyBlock}>
          <View style={styles.copyHeader}>
            <Text style={styles.copyLabel}>Live Show Note (floor priced on Whatnot fees)</Text>
            <TouchableOpacity
              style={styles.copyBtn}
              onPress={() => handleCopy('whatnotNote', listingCopy.whatnotShowNote)}
            >
              <Text style={styles.copyBtnText}>
                {copiedField === 'whatnotNote' ? '✓ Copied!' : '📋 Copy Show Note'}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.copyContent}>{listingCopy.whatnotShowNote}</Text>
        </View>

        {/* Full Product Description */}
        <View style={styles.copyBlock}>
          <View style={styles.copyHeader}>
            <Text style={styles.copyLabel}>Ready-to-Paste Product Description</Text>
            <TouchableOpacity
              style={styles.copyBtn}
              onPress={() => handleCopy('desc', listingCopy.descriptionBody)}
            >
              <Text style={styles.copyBtnText}>
                {copiedField === 'desc' ? '✓ Copied!' : '📋 Copy Description'}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.copyContent}>{listingCopy.descriptionBody}</Text>
        </View>

        {/* SEO Tags */}
        <View style={styles.copyBlock}>
          <View style={styles.copyHeader}>
            <Text style={styles.copyLabel}>1-Tap Marketplace Tags</Text>
            <TouchableOpacity
              style={styles.copyBtn}
              onPress={() => handleCopy('tags', listingCopy.seoTags.join(', '))}
            >
              <Text style={styles.copyBtnText}>
                {copiedField === 'tags' ? '✓ Copied!' : '📋 Copy Comma Tags'}
              </Text>
            </TouchableOpacity>
          </View>
          <View style={styles.tagWrap}>
            {listingCopy.seoTags.map((t) => (
              <View key={t} style={styles.tagPill}>
                <Text style={styles.tagPillText}>#{t}</Text>
              </View>
            ))}
          </View>
        </View>
          </>
        ) : (
          <Text style={styles.sectionSub}>
            The listing copy templates are part of Studio Pass.
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  saleInput: { backgroundColor: '#0F172A', borderColor: '#334155', borderWidth: 1, borderRadius: 8, color: '#F8FAFC', padding: 10 },
  container: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  content: {
    padding: 16,
    paddingBottom: 44,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  heroCard: {
    backgroundColor: '#131C31',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  heroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    flexWrap: 'wrap',
    gap: 8,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroBadgeText: {
    color: '#090D16',
    fontSize: 11,
    fontWeight: '900',
  },
  heroPriceTag: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  heroTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 4,
  },
  heroDesc: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 18,
  },
  unlockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#10B981',
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 12,
  },
  unlockBtnText: {
    color: '#090D16',
    fontSize: 13,
    fontWeight: '800',
  },
  card: {
    backgroundColor: '#111827',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  sectionTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 4,
  },
  sectionSub: {
    color: '#94A3B8',
    fontSize: 12,
    marginBottom: 14,
    lineHeight: 18,
  },
  activeBatchBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  batchProductTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '800',
  },
  batchMeta: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 3,
  },
  logBatchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#10B981',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    justifyContent: "center",
  },
  logBatchBtnText: {
    color: '#090D16',
    fontSize: 12,
    fontWeight: '800',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: '#10B981',
  },
  successBannerText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#1E293B',
  },
  resetBtnText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  kpiBox: {
    flex: 1,
    minWidth: 140,
    backgroundColor: '#0F172A',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  kpiBoxHighlight: {
    borderColor: '#10B981',
  },
  kpiLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  kpiValue: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '900',
    marginVertical: 4,
  },
  kpiSub: {
    color: '#64748B',
    fontSize: 11,
  },
  jobRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    padding: 12,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  jobTitle: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
  jobSub: {
    color: '#94A3B8',
    fontSize: 11,
    marginTop: 2,
  },
  jobProfit: {
    color: '#10B981',
    fontSize: 14,
    fontWeight: '800',
  },
  jobFeeSub: {
    color: '#64748B',
    fontSize: 10,
    marginTop: 2,
  },
  copyBlock: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  copyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  copyLabel: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '800',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  copyBtnText: {
    color: '#090D16',
    fontSize: 11,
    fontWeight: '800',
  },
  copyContent: {
    color: '#E2E8F0',
    fontSize: 12,
    lineHeight: 18,
  },
  tagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tagPill: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  tagPillText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '600',
  },
});
