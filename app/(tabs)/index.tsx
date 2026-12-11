import React, { useMemo, useRef, useState } from 'react';
import { sizeRefusal, nextFrame, PICK_LIMIT_COPY } from '../../src/engine/fileGuard';
import { hm } from '../../src/engine/format';
import { FEE_PRESET_NOTE } from '../../src/engine/marketplaceFees';
import { productionEntry } from '../../src/records/ledger';
import { resolveSize } from '../../src/services/pickedSize';
import { spoolPerKg } from '../../src/engine/format';
import { pastedMaterial } from '../../src/engine/slicerParser';
import { quantityLocked, buildImportedQuote } from '../../src/engine/importSeam';
import { useRouter } from 'expo-router';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { forStore } from '../../src/services/iapService';
import {
  BomLineItem,
  FilamentSlotUsage,
  PricingMode,
} from '../../src/engine/pricingEngine';
import {
  getMarketplacePreset,
  MARKETPLACE_PRESETS,
} from '../../src/engine/marketplaceFees';
import { parseSlicerPreviewText, type ParsedSlicerResult } from '../../src/engine/slicerParser';
import {
  REFUSAL_TEXT,
  profitPerPrinterHour,
  quoteNumbersFromReceipt,
  receiptFromFile,
} from '../../src/engine/sliceReceipt';
import type { SliceReceipt } from '../../src/records/types';
import { useLayerCost } from '../../src/store/useLayerCostStore';
import { priceItem } from '../../src/engine/itemGuard';
import { exportSingleQuotePdf } from '../../src/services/pdfExport';
import { useEntitlement } from '../../src/services/EntitlementProvider';
import {
  canUse,
  canUseMarketplacePreset,
  canEditQuoteFees,
  tierForQuote,
} from '../../src/services/tierGates';
import {
  OUTCOME_LABEL,
  canCompareFree,
  compareReceipts,
  freeJobAvailable,
  freePlanSlotLimit,
  isFreeJob,
  jobsToNextSlot,
  memoryFor,
  newOutcome,
  type OutcomeResult,
} from '../../src/perks/perks';

/** +$1.23 or -$1.23. A loss never shows a plus sign. */
function signed(n: number): string {
  return `${n < 0 ? '-' : '+'}$${Math.abs(n).toFixed(2)}`;
}

function NumField({
  label,
  value,
  onChange,
  suffix,
  prefix,
  step = 1,
  min = 0,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  suffix?: string;
  prefix?: string;
  step?: number;
  min?: number;
}) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const displayed = focused ? text : String(Number(value.toFixed(2)));

  const handleText = (raw: string) => {
    setText(raw);
    const parsed = parseFloat(raw.replace(',', '.'));
    if (Number.isFinite(parsed)) {
      if (parsed < min) setNotice(`The lowest this field takes is ${min}, so ${min} is used.`);
      else setNotice(null);
      onChange(Math.max(min, parsed));
    } else if (raw === '') {
      setNotice(`Empty, so ${min} is used.`);
      onChange(min);
    }
  };

  const bump = (delta: number) => {
    const next = Math.max(min, Number((value + delta).toFixed(2)));
    setText(String(next));
    onChange(next);
  };

  return (
    <View style={styles.numFieldWrap}>
      <Text style={styles.numFieldLabel}>{label}</Text>
      <View style={styles.numFieldBox}>
        <Pressable onPress={() => bump(-step)} style={styles.stepBtn}>
          <Text style={styles.stepBtnText}>−</Text>
        </Pressable>
        <View style={styles.numInputRow}>
          {prefix ? <Text style={styles.affixText}>{prefix}</Text> : null}
          <TextInput
            value={displayed}
            onFocus={() => {
              setText(String(Number(value.toFixed(2))));
              setFocused(true);
            }}
            onBlur={() => setFocused(false)}
            onChangeText={handleText}
            keyboardType="decimal-pad"
            style={styles.numInput}
            selectTextOnFocus
          />
          {suffix ? <Text style={styles.affixText}>{suffix}</Text> : null}
        </View>
        <Pressable onPress={() => bump(step)} style={styles.stepBtn}>
          <Text style={styles.stepBtnText}>+</Text>
        </Pressable>
      </View>
      {notice ? <Text style={{ color: '#FBBF24', fontSize: 11, marginTop: 2 }}>{notice}</Text> : null}
    </View>
  );
}

export default function CalculatorScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 960;

  const {
    membershipTier,
    effectiveTier,
    perks,
    outcomes,
    claimFreeJobFor,
    markFreeCompareUsed,
    addOutcome,
    sliceReceipts,
    setCurrentQuoteFull,
    settings,
    printers,
    spools,
    hardware,
    currentQuote,
    catalog,
    updateCurrentQuote,
    saveCurrentToCatalog,
    loadCatalogItemIntoCalculator,
    logCompletedBatch,
    addSliceReceipt,
  } = useLayerCost();
  const { openPaywall, requireFeature } = useEntitlement();

  const freeJobActive = isFreeJob(perks, currentQuote.sliceReceiptId);
  const quoteTier = tierForQuote(effectiveTier, freeJobActive);
  const slotLimit = freePlanSlotLimit(outcomes);
  const pricingPolicy = useMemo(() => ({ tier: quoteTier, slotLimit }), [quoteTier, slotLimit]);
  const hasBatchOptimizer = canUse(quoteTier, 'amsBatchOptimizer');
  const hasThreeTier = canUse(quoteTier, 'threeTierPricing');
  const hasLowFilamentWarnings = canUse(effectiveTier, 'lowFilamentWarnings');

  const [scanModalVisible, setScanModalVisible] = useState(false);
  const [scanText, setScanText] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);

  // Shop Memory and the second job compare read the Slice Receipt this quote came from.
  const quoteReceiptIndex = sliceReceipts.findIndex((r) => r.id === currentQuote.sliceReceiptId);
  const quoteReceipt = quoteReceiptIndex >= 0 ? sliceReceipts[quoteReceiptIndex] : null;
  const previousReceipt = quoteReceiptIndex >= 0 ? sliceReceipts[quoteReceiptIndex + 1] ?? null : null;
  const thisJobOutcome = quoteReceipt ? outcomes.find((o) => o.receiptId === quoteReceipt.id) ?? null : null;
  const memoryMaterial = quoteReceipt?.slots.find((sl) => sl.material.value)?.material.value ?? null;
  const pastOutcomes = quoteReceipt
    ? memoryFor(outcomes.filter((o) => o.receiptId !== quoteReceipt.id), memoryMaterial, quoteReceipt.printer.value)
    : [];
  const comparison = compareOpen && quoteReceipt && previousReceipt ? compareReceipts(previousReceipt, quoteReceipt) : null;

  const handleCompare = () => {
    if (!quoteReceipt || !previousReceipt) return;
    if (canUse(effectiveTier, 'variantCompare')) {
      setCompareOpen(true);
      return;
    }
    if (canCompareFree(perks)) {
      markFreeCompareUsed();
      setCompareOpen(true);
      return;
    }
    requireFeature('variantCompare');
  };

  const handleOutcome = (result: OutcomeResult) => {
    if (!quoteReceipt) return;
    const entry = newOutcome(quoteReceipt, result, null, new Date(), currentQuote.id);
    const before = freePlanSlotLimit(outcomes);
    addOutcome(entry);
    const after = freePlanSlotLimit([entry, ...outcomes.filter((o) => o.id !== entry.id)]);
    showToast(
      after > before ? `Saved to Shop Memory. You earned filament slot ${after} of 5.` : 'Saved to Shop Memory.'
    );
  };

  const [importing, setImporting] = useState(false);
  const { quote, check, analysis, pricing, reasons } = useMemo(
    () => priceItem(currentQuote, printers, spools, pricingPolicy),
    [currentQuote, printers, spools, pricingPolicy]
  );
  const selectedPrinter = check.printer;
  const pending = check.pending;
  const feeEditingEnabled = canEditQuoteFees(quoteTier, currentQuote);
  const feePreset = getMarketplacePreset(quote.marketplaceId);

  // Retail tier profit for the whole plate over the plate's real minutes. Null when time is unknown.
  const plateMinutes =
    Math.max(1, quote.plateQuantity) *
      (Math.max(0, quote.printHoursPerUnit || 0) * 60 + Math.max(0, quote.printMinutesPerUnit || 0)) +
    Math.max(0, quote.plateWarmupMinutes || 0) +
    Math.max(0, quote.plateColorSwapMinutes || 0);
  const profitPerHour = pricing ? profitPerPrinterHour(pricing.plateTotalNetProfit, plateMinutes > 0 ? plateMinutes * 60 : null) : null;

  const showToast = (msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => {
      setStatusBanner((prev) => (prev === msg ? null : prev));
    }, msg.length > 140 ? 12000 : 4500);
  };

  const handleImportSlicerFile = async () => {
    // The first imported job is free on any plan. After that, import needs Pro.
    if (!canUse(effectiveTier, 'slicerImport') && !freeJobAvailable(perks) && !requireFeature('slicerImport')) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) return;

      const asset = res.assets[0];
      const fileName = asset.name || 'print.3mf';
      const tooBig = sizeRefusal(fileName, resolveSize(asset as any), 'slice');
      if (tooBig) { Alert.alert('Slicer Import Notice', tooBig); return; }
      setImporting(true);
      await nextFrame();

      let bytes: Uint8Array | null = null;
      if (Platform.OS === 'web' && (asset as any).file) {
        const buf = await (asset as any).file.arrayBuffer();
        bytes = new Uint8Array(buf);
      } else if (asset.uri) {
        const response = await fetch(asset.uri);
        const buf = await response.arrayBuffer();
        bytes = new Uint8Array(buf);
      }

      if (!bytes) return;

      const result = receiptFromFile(bytes, fileName);
      if (!result.ok) {
        Alert.alert('Slicer Import Notice', REFUSAL_TEXT[result.reason]);
        return;
      }
      applySliceReceipt(result.receipt);
    } catch (err: any) {
      Alert.alert(
        'Slicer Import Notice',
        'LayerCost could not read that file. Try a sliced .3mf or a .gcode file.'
      );
    } finally {
      setImporting(false);
    }
  };

  /**
   * Puts a Slice Receipt into the quote. Only numbers the file carried go in. Slicer numbers are
   * for the whole plate, so the quote becomes one plate unit, and each slot's spool is matched
   * by material only when exactly one spool fits. Anything else stays for the person to confirm.
   */
  const applySliceReceipt = (receipt: SliceReceipt) => {
    const q = quoteNumbersFromReceipt(receipt);
    if (q.modelGrams === null && q.printSeconds === null) {
      Alert.alert('Slicer Import Notice', REFUSAL_TEXT.no_usable_numbers);
      return;
    }
    const { quote: imported, notes } = buildImportedQuote(receipt, {
      printers, spools, prior: currentQuote, newId: `import-${Date.now()}`,
    });
    setCurrentQuoteFull(imported);
    addSliceReceipt(receipt);
    const gotFreeJob = claimFreeJobFor(receipt.id) && effectiveTier === 'free';
    const where = receipt.slicer.name.value ? ` from ${receipt.slicer.name.value}` : '';
    const mins = q.printSeconds === null ? null : Math.round(q.printSeconds / 60);
    showToast(
      `${gotFreeJob ? 'This is your free first job. ' : ''}Read${where}: ${q.modelGrams === null ? 'no weight' : `${(receipt.totalGrams.value ?? q.modelGrams).toFixed(1)} g`}${mins === null ? '' : `, ${Math.floor(mins / 60)} h ${mins % 60} min`} for the whole plate. ${notes.join(' ')} Check the box at the top before this counts as a cost.`
    );
  };

  const handleRunTextScan = () => {
    const parsed = parseSlicerPreviewText(scanText);
    if (!(parsed.totalModelGrams > 0)) {
      Alert.alert('Slicer Import Notice', 'No labeled weight was found. Put a label before each number, for example "Model: 64.5 g", "Flush: 28 g", "Time: 2h 45m". Unlabeled numbers are never guessed.');
      return;
    }
    const secs = (parsed.printHours * 60 + parsed.printMinutes) * 60;
    const { quote: imported } = buildImportedQuote(
      {
        fileName: 'Pasted slicer text', printerName: null, printSeconds: secs > 0 ? secs : null,
        slots: [{ material: pastedMaterial(scanText), grams: parsed.totalModelGrams }],
        separatePurgeGrams: parsed.totalPurgeGrams || null, separateSupportGrams: parsed.totalSupportGrams || null, includedTowerGrams: null,
      },
      { printers, spools, prior: currentQuote, newId: `import-${Date.now()}` }
    );
    setCurrentQuoteFull(imported);
    setScanModalVisible(false);
    showToast(`Read from pasted text. ${parsed.summaryNote} Check the box at the top before this counts as a cost. A pasted plate is one plate, not one unit.`);
  };

  const updateSlot = (index: number, patch: Partial<FilamentSlotUsage>) => {
    const next = currentQuote.filamentSlots.map((slot, i) =>
      i === index ? { ...slot, ...patch } : slot
    );
    updateCurrentQuote({ filamentSlots: next });
  };

  const addFilamentSlot = () => {
    // Free plans earn slots from real jobs, up to the ceiling. Paid plans and the free job have no limit.
    const room = hasBatchOptimizer || currentQuote.filamentSlots.length < slotLimit;
    if (!room && !requireFeature('amsBatchOptimizer')) return;
    const nextIdx = currentQuote.filamentSlots.length + 1;
    updateCurrentQuote({
      filamentSlots: [
        ...currentQuote.filamentSlots,
        {
          slotIndex: nextIdx,
          // Blank on purpose. Nothing is invented for a new slot.
          spoolId: '',
          modelGramsPerUnit: 0,
          supportGramsPerUnit: 0,
          purgeGramsPerPlate: 0,
        },
      ],
    });
  };

  const removeFilamentSlot = (index: number) => {
    if (currentQuote.filamentSlots.length <= 1) return;
    updateCurrentQuote({
      filamentSlots: currentQuote.filamentSlots
        .filter((_, i) => i !== index)
        .map((s, idx) => ({ ...s, slotIndex: idx + 1 })),
    });
  };

  const toggleHardwareInBom = (hwId: string) => {
    const hw = hardware.find((h) => h.id === hwId);
    if (!hw) return;
    const unitCost = Number((hw.packPrice / Math.max(1, hw.packQuantity)).toFixed(3));
    const existing = currentQuote.bomItems.find((b) => b.hardwareId === hwId);
    if (existing) {
      updateCurrentQuote({
        bomItems: currentQuote.bomItems.filter((b) => b.hardwareId !== hwId),
      });
    } else {
      const newItem: BomLineItem = {
        id: `bom-${Date.now()}-${hwId}`,
        hardwareId: hw.id,
        name: hw.name,
        unitCost,
        quantityPerUnit: 2,
      };
      updateCurrentQuote({
        bomItems: [...currentQuote.bomItems, newItem],
      });
    }
  };

  const updateBomQty = (id: string, qty: number) => {
    if (qty <= 0) {
      updateCurrentQuote({
        bomItems: currentQuote.bomItems.filter((b) => b.id !== id),
      });
      return;
    }
    updateCurrentQuote({
      bomItems: currentQuote.bomItems.map((b) =>
        b.id === id ? { ...b, quantityPerUnit: qty } : b
      ),
    });
  };

  const finishLock = useRef(false);
  const handleLogCompletedBatch = () => {
    if (!requireFeature('spoolDepletion')) return;
    if (!pricing) {
      Alert.alert('Not ready', 'Finish the items in the box at the top first, so the filament taken off your spools is right.');
      return;
    }
    if (finishLock.current) return;
    const batchQty = Math.max(1, quote.plateQuantity);
    const deductions = currentQuote.filamentSlots.map((slot) => ({
      spoolId: slot.spoolId,
      grams: (slot.modelGramsPerUnit + slot.supportGramsPerUnit) * batchQty + slot.purgeGramsPerPlate,
    }));
    const entry = productionEntry({
      productName: currentQuote.productName, sku: currentQuote.sku, marketplaceName: pricing.marketplace.shortName,
      units: batchQty, deductions, plateCost: pricing.plateTotalCost,
    });
    Alert.alert(
      'Finish this plate?',
      `This takes ${entry.totalGramsDeducted} g off your spools. It records the plate as made. It does not record a sale. You can delete it from Studio to put the filament back.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Finish plate',
          onPress: () => {
            if (finishLock.current) return;
            finishLock.current = true;
            setTimeout(() => { finishLock.current = false; }, 4000);
            logCompletedBatch(entry, deductions);
            showToast(`Plate finished: ${entry.totalGramsDeducted} g taken off your spools. No sale recorded.`);
          },
        },
      ]
    );
  };

  const u = analysis?.activeUnit;
  const rev = pricing?.retailEvaluation;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scrollContent}>
      <Pressable onPress={() => router.push('/tools' as never)} accessibilityRole="button" style={{ backgroundColor: '#111827', borderWidth: 1, borderColor: '#1E293B', borderRadius: 12, padding: 12, marginBottom: 12 }}>
        <Text style={{ color: '#F8FAFC', fontWeight: '800' }}>Tools</Text>
        <Text style={{ color: '#94A3B8', fontSize: 12 }}>Decision Receipt, printer library, geometry check, Plan Board, Rescue Path</Text>
      </Pressable>
      {/* Top Preset Bar & Slicer Import */}
      <View style={styles.topActionsBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.presetScroll}
        >
          {catalog.map((item) => {
            const active = item.id === currentQuote.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => item.id && loadCatalogItemIntoCalculator(item.id)}
                style={[styles.presetChip, active && styles.presetChipActive]}
              >
                <Text
                  style={[
                    styles.presetChipText,
                    active && styles.presetChipTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {item.productName}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            onPress={() =>
              updateCurrentQuote({
                id: `quote-${Date.now()}`,
                productName: 'New Custom 3D Print',
                sku: `3D-${Math.floor(100 + Math.random() * 900)}`,
              })
            }
            style={styles.newQuoteChip}
          >
            <Text style={styles.newQuoteChipText}>+ New Print</Text>
          </Pressable>
        </ScrollView>

        <View style={styles.importBtnsRow}>
          <Text style={{ color: '#94A3B8', fontSize: 11, marginBottom: 6 }}>{PICK_LIMIT_COPY}</Text>
          <Pressable onPress={handleImportSlicerFile} style={styles.importBtn}>
            <Text style={styles.importBtnText}>{importing ? 'Reading file...' : 'Import a sliced file'}</Text>
          </Pressable>
          <Pressable
            onPress={() => setScanModalVisible(true)}
            style={[styles.importBtn, styles.importBtnAlt]}
          >
            <Text style={styles.importBtnText}>📋 Paste Slicer Text</Text>
          </Pressable>
        </View>
      </View>

      {statusBanner ? (
        <View style={styles.toastBanner}>
          <Text style={styles.toastText}>{statusBanner}</Text>
        </View>
      ) : null}

      {hasLowFilamentWarnings && analysis && analysis.spoolWarnings.length > 0 ? (
        <View style={styles.warningBanner}>
          <Text style={styles.warningTitle}>
            ⚠️ Low Filament Alert for Plate of {quote.plateQuantity}:
          </Text>
          {analysis.spoolWarnings.map((w) => (
            <Text key={w.spoolId} style={styles.warningItem}>
              • {w.spoolName} needs {w.requiredPlateGrams.toFixed(0)}g, but only{' '}
              {w.remainingGrams}g remains on spool ({w.shortfallGrams.toFixed(0)}g short).
            </Text>
          ))}
        </View>
      ) : null}

      <Text style={{ color: '#94A3B8', fontSize: 12, marginBottom: 8 }}>
        Reads sliced .3mf from Bambu Studio and OrcaSlicer, and .gcode from OrcaSlicer, PrusaSlicer and Cura. Other slicers are not supported.
      </Text>
      {quoteReceipt ? (
        <View style={[styles.card, { marginBottom: 12 }]}>
          <Text style={styles.cardTitle}>Slice receipt</Text>
          <Text style={styles.cardHint}>{quoteReceipt.file.name}{quoteReceipt.slicer.name.value ? ` from ${quoteReceipt.slicer.name.value}` : ''}</Text>
          {([
            ['Printer', quoteReceipt.printer.value, quoteReceipt.printer.provenance],
            ['Print time', quoteReceipt.printSeconds.value === null ? null : hm(quoteReceipt.printSeconds.value), quoteReceipt.printSeconds.provenance],
            ['Total filament', quoteReceipt.totalGrams.value === null ? null : `${quoteReceipt.totalGrams.value} g`, quoteReceipt.totalGrams.provenance],
            ['Wipe tower or purge', quoteReceipt.purgeGrams.value === null ? null : `${quoteReceipt.purgeGrams.value} g, already inside the total`, quoteReceipt.purgeGrams.provenance],
            ['Layer height', quoteReceipt.settings.layerHeightMm.value === null ? null : `${quoteReceipt.settings.layerHeightMm.value} mm`, quoteReceipt.settings.layerHeightMm.provenance],
            ['Nozzle', quoteReceipt.settings.nozzleDiameterMm.value === null ? null : `${quoteReceipt.settings.nozzleDiameterMm.value} mm`, quoteReceipt.settings.nozzleDiameterMm.provenance],
          ] as Array<[string, string | null, string]>).map(([label, val, prov]) => (
            <Text key={label} style={{ color: val === null ? '#FBBF24' : '#E2E8F0', fontSize: 13 }}>
              {label}: {val === null ? 'not in the file' : val}{val === null ? '' : ` (${prov})`}
            </Text>
          ))}
          {quoteReceipt.slots.map((sl) => (
            <Text key={sl.slot} style={{ color: '#E2E8F0', fontSize: 13 }}>
              Slot {sl.slot}: {sl.material.value ?? 'material not in the file'}, {sl.grams.value ?? '?'} g
            </Text>
          ))}
          {quoteReceipt.notes.map((n) => (<Text key={n} style={{ color: '#94A3B8', fontSize: 12 }}>{n}</Text>))}
        </View>
      ) : null}

      {!u || !pricing || !rev ? (
        <View style={[styles.heroPanel, { padding: 16, gap: 8 }]}>
          <Text style={styles.heroProductName}>Not priced yet</Text>
          <Text style={{ color: '#CBD5E1', fontSize: 14 }}>Finish these before this counts as a cost:</Text>
          {reasons.map((reason) => (<Text key={reason} style={{ color: '#FBBF24', fontSize: 14 }}>{reason}</Text>))}
          {pending.includes('printer') && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {printers.map((p) => (
                <Pressable key={p.id} onPress={() => updateCurrentQuote({ printerId: p.id })} style={styles.batchChip}>
                  <Text style={styles.batchChipText}>{p.name}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {currentQuote.assumptionsPending && (
            <>
              {(currentQuote.importAssumptions ?? []).map((t) => (<Text key={t} style={{ color: '#94A3B8', fontSize: 13 }}>{t}</Text>))}
              <Pressable onPress={() => updateCurrentQuote({ assumptionsPending: false })} style={[styles.heroActionBtn, styles.heroActionBtnPrimary]}>
                <Text style={styles.heroActionBtnPrimaryText}>These assumptions are right</Text>
              </Pressable>
            </>
          )}
          <Text style={{ color: '#94A3B8', fontSize: 12 }}>Spools, print time and weight are set in the sections below.</Text>
        </View>
      ) : (
      <View style={styles.heroPanel}>
        <View style={styles.heroHeaderRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroEyebrow}>
              LIVE PRICING • PLATE OF {u.batchSize} UNIT{u.batchSize > 1 ? 'S' : ''} •{' '}
              {pricing.marketplace.name.toUpperCase()}
            </Text>
            <Text style={styles.heroProductName}>{currentQuote.productName}</Text>
          </View>
          <View style={styles.trueCostBadge}>
            <Text style={styles.trueCostLabel}>COST PER UNIT</Text>
            <Text style={styles.trueCostValue}>${u.trueUnitCost.toFixed(2)}/ea</Text>
            <Text style={styles.trueCostSub}>
              Hard cash cost: ${u.hardOutOfPocketCost.toFixed(2)}
            </Text>
            {profitPerHour !== null ? (
              <Text style={styles.trueCostSub}>Profit per printer hour: ${profitPerHour.toFixed(2)}</Text>
            ) : null}
          </View>
        </View>


        {freeJobActive && effectiveTier === 'free' ? (
          <View style={styles.perkCard}>
            <Text style={styles.perkTitle}>Your free first job</Text>
            <Text style={styles.perkBody}>
              Full cost, marketplace price and profit per printer hour for this file, at no charge. The next file you import needs LayerCost Pro, or start the Studio trial from the plans screen.
            </Text>
            <Pressable onPress={openPaywall}>
              <Text style={styles.perkLink}>See plans and the trial</Text>
            </Pressable>
          </View>
        ) : null}

        {quoteReceipt ? (
          <View style={styles.perkCard}>
            <Text style={styles.perkTitle}>How did it go?</Text>
            {thisJobOutcome ? (
              <Text style={styles.perkBody}>Saved as: {OUTCOME_LABEL[thisJobOutcome.result]}. Tap another to change it.</Text>
            ) : (
              <Text style={styles.perkBody}>
                One tap after printing keeps it in your Shop Memory.
                {jobsToNextSlot(outcomes) !== null && !hasBatchOptimizer
                  ? ' Each real job you record earns a filament slot, up to 5.'
                  : ''}
              </Text>
            )}
            <View style={styles.perkChips}>
              {(Object.keys(OUTCOME_LABEL) as OutcomeResult[]).map((k) => (
                <Pressable
                  key={k}
                  onPress={() => handleOutcome(k)}
                  style={[styles.perkChip, thisJobOutcome?.result === k && styles.perkChipOn]}
                >
                  <Text style={[styles.perkChipText, thisJobOutcome?.result === k && styles.perkChipTextOn]}>{OUTCOME_LABEL[k]}</Text>
                </Pressable>
              ))}
            </View>
            {pastOutcomes.length > 0 ? (
              <Text style={styles.perkBody}>
                Before, with this {memoryMaterial ?? 'printer'}: {pastOutcomes.map((o) => OUTCOME_LABEL[o.result]).join(', ')}.
              </Text>
            ) : null}
            {previousReceipt ? (
              <Pressable onPress={handleCompare}>
                <Text style={styles.perkLink}>Compare with the job before ({previousReceipt.file.name})</Text>
              </Pressable>
            ) : null}
            {comparison ? (
              <View style={{ gap: 4, marginTop: 6 }}>
                {comparison.rows.map((row) => (
                  <Text key={row.label} style={styles.perkBody}>
                    {row.label}: {row.a} then {row.b}{row.delta ? ` (${row.delta})` : ''}
                  </Text>
                ))}
                <Text style={styles.perkBody}>{comparison.note}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {pricing.priceNotes.map((n) => (<Text key={n} style={{ color: '#94A3B8', fontSize: 12, marginBottom: 6 }}>{n}</Text>))}
        <View style={[styles.tiersRow, isWide && styles.tiersRowWide]}>
          {hasThreeTier ? (
            <>
          {/* Tier 1: Live Auction Floor */}
          <View style={styles.tierBox}>
            <Text style={styles.tierBoxTag}>TIER 1 • AUCTION FLOOR</Text>
            <Text style={styles.tierBoxPrice}>
              ${pricing.auctionFloorWholeDollar}.00
            </Text>
            <Text style={styles.tierBoxSub}>
              Break even on {pricing.marketplace.shortName} fees: ${pricing.breakEvenPrice.toFixed(2)}
            </Text>
            <Text style={styles.tierBoxNote}>
              This floor uses the {pricing.marketplace.shortName} fee preset chosen for this job. A room with other fees needs its own preset.
            </Text>
          </View>

          {/* Tier 2: Wholesale B2B */}
          <View style={styles.tierBox}>
            <Text style={styles.tierBoxTag}>
              TIER 2 • WHOLESALE ({currentQuote.wholesaleMultiplier}x)
            </Text>
            <Text style={styles.tierBoxPrice}>
              ${pricing.wholesalePrice.toFixed(2)}
            </Text>
            <Text style={styles.tierBoxSub}>
              Over your cost: ${pricing.wholesaleNetProfit.toFixed(2)}/ea (
              {pricing.wholesaleMarginPercent.toFixed(0)}%), before fees and shipping
            </Text>
            <Text style={styles.tierBoxNote}>
              Direct B2B price for plant shops & retail boutiques
            </Text>
          </View>

            </>
          ) : (
            <Pressable onPress={openPaywall} style={styles.tierBox}>
              <Text style={styles.tierBoxTag}>TIER 1 + 2 • AUCTION FLOOR & WHOLESALE</Text>
              <Text style={styles.tierBoxNote}>
                Three tier price output is part of LayerCost Pro. Tap to see plans.
              </Text>
            </Pressable>
          )}

          {/* Tier 3: Recommended Retail */}
          <View style={[styles.tierBox, styles.tierBoxHighlight]}>
            <View style={styles.tierHighlightTop}>
              <Text style={styles.tierBoxTagHighlight}>
                TIER 3 • {pricing.marketplace.shortName.toUpperCase()} RETAIL
              </Text>
              <Text style={styles.psychTag}>
                Try ${pricing.suggestedRoundedRetailPrice.toFixed(2)}
              </Text>
            </View>
            <Text style={styles.tierBoxPriceHighlight}>
              ${rev.listingPrice.toFixed(2)}
            </Text>
            <Text style={styles.tierBoxSubHighlight}>
              Net Profit in Pocket: {signed(rev.netProfit)}/ea (
              {rev.netMarginPercent.toFixed(0)}% margin)
            </Text>
            <Text style={styles.tierBoxNoteHighlight}>
              Full Plate ({u.batchSize} units): {signed(pricing.plateTotalNetProfit)} net
              profit • ${rev.effectiveHourlyProfitPerPrintHour.toFixed(2)}/print hr
            </Text>
          </View>
        </View>

        {/* Hero Action Buttons */}
        <View style={styles.heroActionsRow}>
          <Pressable
            onPress={() => {
              if (!pricing) {
                Alert.alert('Not ready', 'Finish the items in the box at the top before saving this to the catalog.');
                return;
              }
              const existed = catalog.some((c) => c.id === currentQuote.id);
              saveCurrentToCatalog();
              showToast(existed ? `Updated "${currentQuote.productName}" in the catalog` : `Saved "${currentQuote.productName}" to the catalog`);
            }}
            style={styles.heroActionBtn}
          >
            <Text style={styles.heroActionBtnText}>💾 Save to Catalog</Text>
          </Pressable>

          <Pressable
            onPress={async () => {
              if (!selectedPrinter) return;
              try {
                await exportSingleQuotePdf(currentQuote, selectedPrinter, spools, { paid: hasThreeTier, shopName: settings.shopName || 'LayerCost 3D', footer: settings.quoteFooterNote }, pricingPolicy);
              } catch {
                Alert.alert('Export', 'The PDF could not be made on this device.');
              }
            }}
            style={styles.heroActionBtn}
          >
            <Text style={styles.heroActionBtnText}>📄 Export Quote PDF</Text>
          </Pressable>

          <Pressable
            onPress={handleLogCompletedBatch}
            style={[styles.heroActionBtn, styles.heroActionBtnPrimary]}
          >
            <Text style={styles.heroActionBtnPrimaryText}>
              Finish plate ({u.batchSize}x) and deduct spools
            </Text>
          </Pressable>
        </View>
      </View>
      )}

      {/* Main Responsive Two-Column Grid */}
      <View style={[styles.columnsContainer, isWide && styles.columnsContainerWide]}>
        {/* LEFT COLUMN */}
        <View style={[styles.col, isWide && styles.colLeft]}>
          {/* 1. SINGLE VS FULL PLATE BATCH OPTIMIZER */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>
                ⚡ Single Print vs. Full Plate Batch Optimizer
              </Text>
              <Text style={styles.cardBadge}>Batch estimate</Text>
            </View>
            <Text style={styles.cardHint}>
              Estimate for printing more than one copy on a plate. Purge and bed prep are shared across the copies by a simple model, not by a slice:
            </Text>

            <Text style={styles.cardHint}>Current plate quantity: {quote.plateQuantity}</Text>
            <View style={styles.batchChipsRow}>
              {[1, 2, 4, 6, 8, 10, 12, 16].map((qty) => {
                const active = quote.plateQuantity === qty;
                return (
                  <Pressable
                    key={qty}
                    onPress={() => {
                      if (qty > 1 && quantityLocked(currentQuote)) {
                        Alert.alert('Sliced plate', 'This job came from a sliced plate, so it is one plate, not one unit. To compare a different plate size, slice that plate and import it.');
                        return;
                      }
                      if (qty > 1 && !hasBatchOptimizer && !requireFeature('amsBatchOptimizer')) return;
                      updateCurrentQuote({ plateQuantity: qty });
                    }}
                    style={[styles.batchChip, active && styles.batchChipActive]}
                  >
                    <Text
                      style={[
                        styles.batchChipText,
                        active && styles.batchChipTextActive,
                      ]}
                    >
                      {qty === 1 ? '1 (Solo)' : `${qty} / plate`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {!analysis ? (
              <Text style={{ color: '#FBBF24', fontSize: 13 }}>No cost is shown until the items in the box at the top are done.</Text>
            ) : (
            <View style={styles.batchCompareRow}>
              <View style={styles.batchCompareBox}>
                <Text style={styles.batchCompareLabel}>SOLO PRINT (1 UNIT)</Text>
                <Text style={styles.batchCompareCost}>
                  ${analysis.singleUnit.trueUnitCost.toFixed(2)} / unit
                </Text>
                <Text style={styles.batchCompareDetail}>
                  Purge waste: {analysis.singleUnit.purgeGramsPerUnit.toFixed(1)}g/ea (
                  {analysis.purgeWastePercentSingle.toFixed(0)}% of filament)
                </Text>
              </View>

              <View style={[styles.batchCompareBox, styles.batchCompareBoxActive]}>
                <Text style={styles.batchCompareLabelActive}>
                  BATCH PLATE ({quote.plateQuantity} UNITS)
                </Text>
                <Text style={styles.batchCompareCostActive}>
                  ${analysis.batchUnit.trueUnitCost.toFixed(2)} / unit
                </Text>
                <Text style={styles.batchCompareDetailActive}>
                  {quote.plateQuantity > 1
                    ? `Saves $${analysis.savingsPerUnitInBatch.toFixed(
                        2
                      )}/unit (${analysis.savingsPercentInBatch.toFixed(
                        0
                      )}% cheaper!) • Purge: ${analysis.batchUnit.purgeGramsPerUnit.toFixed(
                        1
                      )}g/ea`
                    : 'Increase plate quantity above to see batch savings'}
                </Text>
                {quote.plateQuantity > 1 ? (
                  <Text style={styles.batchCompareDetailActive}>
                    Print time per copy is assumed the same as one copy, with no shared plate time. A slice of the real plate is more accurate.
                  </Text>
                ) : null}
              </View>
            </View>
            )}
          </View>

          {/* 2. FILAMENT SLOTS */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>
                Filament spools and purge
              </Text>
              <Pressable onPress={addFilamentSlot} style={styles.smallAddBtn}>
                <Text style={styles.smallAddBtnText}>+ Add filament slot</Text>
              </Pressable>
            </View>

            {quote.filamentSlots.map((slot, index) => {
              const currentSpool = spools.find((s) => s.id === slot.spoolId);
              return (
                <View key={index} style={styles.slotBox}>
                  <View style={styles.slotHeaderRow}>
                    <View style={styles.slotTitleRow}>
                      <View
                        style={[
                          styles.colorDot,
                          { backgroundColor: currentSpool?.colorHex || '#10B981' },
                        ]}
                      />
                      <Text style={styles.slotTitle}>
                        {currentSpool
                          ? `Filament slot ${index + 1}: ${currentSpool.brand} ${currentSpool.colorName} (${currentSpool.material})`
                          : `Filament slot ${index + 1}: choose a spool`}
                      </Text>
                    </View>
                    {quote.filamentSlots.length > 1 ? (
                      <Pressable
                        onPress={() => removeFilamentSlot(index)}
                        style={styles.removeSlotBtn}
                      >
                        <Text style={styles.removeSlotBtnText}>Remove</Text>
                      </Pressable>
                    ) : null}
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.spoolPickerRow}
                  >
                    {spools.map((sp) => {
                      const selected = sp.id === slot.spoolId;
                      return (
                        <Pressable
                          key={sp.id}
                          onPress={() => updateSlot(index, { spoolId: sp.id })}
                          style={[
                            styles.spoolChip,
                            selected && styles.spoolChipSelected,
                          ]}
                        >
                          <View
                            style={[
                              styles.spoolChipDot,
                              { backgroundColor: sp.colorHex },
                            ]}
                          />
                          <Text
                            style={[
                              styles.spoolChipText,
                              selected && styles.spoolChipTextSelected,
                            ]}
                          >
                            {sp.colorName} (${spoolPerKg(sp.spoolPrice, sp.spoolWeightGrams)?.toFixed(2) ?? '?'}/kg, {sp.remainingGrams} g left)
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  <View style={styles.slotInputsGrid}>
                    <NumField
                      label="Model (g / 1 unit)"
                      value={slot.modelGramsPerUnit}
                      onChange={(n) => updateSlot(index, { modelGramsPerUnit: n })}
                      suffix="g"
                      step={5}
                    />
                    <NumField
                      label="Supports (g / unit)"
                      value={slot.supportGramsPerUnit}
                      onChange={(n) =>
                        updateSlot(index, { supportGramsPerUnit: n })
                      }
                      suffix="g"
                      step={2}
                    />
                    {hasBatchOptimizer ? (
                    <NumField
                      label="Purge or wipe tower (g / plate)"
                      value={slot.purgeGramsPerPlate}
                      onChange={(n) =>
                        updateSlot(index, { purgeGramsPerPlate: n })
                      }
                      suffix="g"
                      step={5}
                    />
                    ) : slot.purgeGramsPerPlate > 0 ? (
                      <Text style={styles.cardHint}>Purge or wipe tower: {slot.purgeGramsPerPlate} g / plate</Text>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>

          {/* 3. PRODUCT IDENTITY & PRINTER / TIME */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>🖨️ Product, Printer & Print Time</Text>

            <View style={styles.textInputsRow}>
              <View style={{ flex: 2 }}>
                <Text style={styles.inputLabel}>Product Name</Text>
                <TextInput
                  value={currentQuote.productName}
                  onChangeText={(t) => updateCurrentQuote({ productName: t })}
                  style={styles.textInput}
                  placeholder="Product Name"
                  placeholderTextColor="#64748B"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>SKU</Text>
                <TextInput
                  value={currentQuote.sku}
                  onChangeText={(t) => updateCurrentQuote({ sku: t })}
                  style={styles.textInput}
                  placeholder="SKU"
                  placeholderTextColor="#64748B"
                />
              </View>
            </View>

            <Text style={[styles.inputLabel, { marginTop: 10 }]}>
              Select 3D Printer Profile
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: 12 }}
            >
              {printers.map((p) => {
                const selected = p.id === currentQuote.printerId;
                const depPerHr =
                  p.lifespanHours > 0 ? p.purchasePrice / p.lifespanHours : 0;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => updateCurrentQuote({ printerId: p.id })}
                    style={[
                      styles.printerChip,
                      selected && styles.printerChipSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.printerChipName,
                        selected && { color: '#10B981' },
                      ]}
                    >
                      {p.name}
                    </Text>
                    <Text style={styles.printerChipSub}>
                      {p.unset?.length ? 'numbers not entered, see Garage' : `${p.powerWatts}W • $${(depPerHr + p.maintenancePerHour).toFixed(2)}/hr wear`}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.slotInputsGrid}>
              <NumField
                label="Print Hours (1 unit)"
                value={currentQuote.printHoursPerUnit}
                onChange={(n) => updateCurrentQuote({ printHoursPerUnit: n })}
                suffix="h"
                step={1}
              />
              <NumField
                label="Print Mins (1 unit)"
                value={currentQuote.printMinutesPerUnit}
                onChange={(n) => updateCurrentQuote({ printMinutesPerUnit: n })}
                suffix="m"
                step={5}
              />
              <NumField
                label="Color change time / plate"
                value={currentQuote.plateColorSwapMinutes}
                onChange={(n) =>
                  updateCurrentQuote({ plateColorSwapMinutes: n })
                }
                suffix="m"
                step={5}
              />
              <NumField
                label="Power Rate ($/kWh)"
                value={currentQuote.electricityRatePerKwh}
                onChange={(n) =>
                  updateCurrentQuote({ electricityRatePerKwh: n })
                }
                prefix="$"
                step={0.02}
              />
              <NumField
                label="Scrap / Fail Buffer"
                value={currentQuote.scrapRatePercent}
                onChange={(n) => updateCurrentQuote({ scrapRatePercent: n })}
                suffix="%"
                step={1}
              />
            </View>
          </View>
        </View>

        {/* RIGHT COLUMN */}
        <View style={[styles.col, isWide && styles.colRight]}>
          {/* 4. MARKETPLACE FEE REVERSE-CALCULATOR */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>
                🏪 Marketplace Fee Reverse-Calculator
              </Text>
              <Text style={styles.cardBadge}>Net Profit Solver</Text>
            </View>

            <Text style={styles.inputLabel}>Sales Channel / Platform</Text>
            <View style={styles.marketplaceGrid}>
              {MARKETPLACE_PRESETS.map((mp) => {
                const active = mp.id === quote.marketplaceId;
                return (
                  <Pressable
                    key={mp.id}
                    onPress={() => {
                      if (!canUseMarketplacePreset(quoteTier, mp.id) && !requireFeature('allMarketplacePresets')) return;
                      updateCurrentQuote({ marketplaceId: mp.id, feeOverride: null });
                    }}
                    style={[styles.mpChip, active && styles.mpChipActive]}
                  >
                    <Text
                      style={[
                        styles.mpChipTitle,
                        active && styles.mpChipTitleActive,
                      ]}
                    >
                      {mp.shortName}
                    </Text>
                    <Text style={styles.mpChipSub} numberOfLines={1}>
                      {((mp.commissionRate + mp.processingRate) * 100).toFixed(1)}%
                      {mp.fixedFee > 0 ? ` + $${mp.fixedFee.toFixed(2)}` : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={{ color: '#94A3B8', fontSize: 12, marginTop: 6 }}>{FEE_PRESET_NOTE}</Text>
            {feeEditingEnabled ? (
              <>
                <Pressable
                  onPress={() => updateCurrentQuote({ feeOverride: currentQuote.feeOverride ? null : { commissionRate: feePreset.commissionRate, processingRate: feePreset.processingRate, fixedFee: feePreset.fixedFee, listingFee: feePreset.listingFee } })}
                  style={[styles.offsiteToggle, currentQuote.feeOverride && styles.offsiteToggleOn]}
                >
                  <Text style={styles.offsiteToggleText}>{currentQuote.feeOverride ? 'Using my own fee rates for this job (tap to go back to the preset)' : 'Edit the fee rates for this job'}</Text>
                </Pressable>
                {currentQuote.feeOverride ? (
                  <View>
                    <NumField label="Commission (%)" value={Math.round(currentQuote.feeOverride.commissionRate * 10000) / 100} onChange={(n) => updateCurrentQuote({ feeOverride: { ...currentQuote.feeOverride!, commissionRate: Math.max(0, n) / 100 } })} suffix="%" step={0.5} />
                    <NumField label="Payment processing (%)" value={Math.round(currentQuote.feeOverride.processingRate * 10000) / 100} onChange={(n) => updateCurrentQuote({ feeOverride: { ...currentQuote.feeOverride!, processingRate: Math.max(0, n) / 100 } })} suffix="%" step={0.1} />
                    <NumField label="Fixed fee per order ($)" value={currentQuote.feeOverride.fixedFee} onChange={(n) => updateCurrentQuote({ feeOverride: { ...currentQuote.feeOverride!, fixedFee: Math.max(0, n) } })} suffix="$" step={0.05} />
                    <NumField label="Listing fee ($)" value={currentQuote.feeOverride.listingFee} onChange={(n) => updateCurrentQuote({ feeOverride: { ...currentQuote.feeOverride!, listingFee: Math.max(0, n) } })} suffix="$" step={0.05} />
                  </View>
                ) : null}
              </>
            ) : (
              <Text style={styles.cardHint}>This plan uses Cash for this job. Select Cash or upgrade to edit fee rates.</Text>
            )}

            {quote.marketplaceId === 'etsy' ? (
              <Pressable
                onPress={() =>
                  updateCurrentQuote({
                    etsyOffsiteAdsEnabled: !currentQuote.etsyOffsiteAdsEnabled,
                  })
                }
                style={[
                  styles.offsiteToggle,
                  currentQuote.etsyOffsiteAdsEnabled && styles.offsiteToggleOn,
                ]}
              >
                <Text style={styles.offsiteToggleText}>
                  {currentQuote.etsyOffsiteAdsEnabled ? '☑' : '☐'} Include Etsy
                  Offsite Ads Fee (+15% attribution buffer)
                </Text>
              </Pressable>
            ) : null}

            <Text style={[styles.inputLabel, { marginTop: 12 }]}>
              How Do You Want to Set Your Retail Price?
            </Text>
            <View style={styles.modeTabsRow}>
              {(
                [
                  { id: 'multiplier', label: 'Markup (x)' },
                  { id: 'targetProfit', label: 'Target Net $' },
                  { id: 'targetMargin', label: 'Target Margin %' },
                  { id: 'customPrice', label: 'Test Price $' },
                ] as Array<{ id: PricingMode; label: string }>
              ).map((m) => {
                const active = currentQuote.pricingMode === m.id;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => updateCurrentQuote({ pricingMode: m.id })}
                    style={[styles.modeTab, active && styles.modeTabActive]}
                  >
                    <Text
                      style={[
                        styles.modeTabText,
                        active && styles.modeTabTextActive,
                      ]}
                    >
                      {m.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.slotInputsGrid}>
              {currentQuote.pricingMode === 'multiplier' ? (
                <NumField
                  label="Retail Multiplier (x)"
                  value={currentQuote.retailMultiplier}
                  onChange={(n) => updateCurrentQuote({ retailMultiplier: n })}
                  suffix="x"
                  step={0.25}
                  min={0.1}
                />
              ) : null}
              {currentQuote.pricingMode === 'targetProfit' ? (
                <NumField
                  label="Target Net Profit / Unit"
                  value={currentQuote.targetNetProfitPerUnit}
                  onChange={(n) =>
                    updateCurrentQuote({ targetNetProfitPerUnit: n })
                  }
                  prefix="$"
                  step={1}
                />
              ) : null}
              {currentQuote.pricingMode === 'targetMargin' ? (
                <NumField
                  label="Target Net Margin (%)"
                  value={currentQuote.targetMarginPercent}
                  onChange={(n) =>
                    updateCurrentQuote({ targetMarginPercent: n })
                  }
                  suffix="%"
                  step={5}
                  min={0}
                />
              ) : null}
              {currentQuote.pricingMode === 'customPrice' ? (
                <NumField
                  label="Test Listing Price ($)"
                  value={currentQuote.customRetailPrice}
                  onChange={(n) => updateCurrentQuote({ customRetailPrice: n })}
                  prefix="$"
                  step={1}
                />
              ) : null}

              <NumField
                label="Wholesale Multiplier"
                value={currentQuote.wholesaleMultiplier}
                onChange={(n) => updateCurrentQuote({ wholesaleMultiplier: n })}
                suffix="x"
                step={0.25}
                min={0.1}
              />
              <NumField
                label="Shipping Charged ($)"
                value={currentQuote.shippingChargedToBuyer}
                onChange={(n) =>
                  updateCurrentQuote({ shippingChargedToBuyer: n })
                }
                prefix="$"
                step={0.5}
              />
              <NumField
                label="Actual Label Cost ($)"
                value={currentQuote.shippingActualCost}
                onChange={(n) => updateCurrentQuote({ shippingActualCost: n })}
                prefix="$"
                step={0.5}
              />
            </View>

            {/* Fee Breakdown Receipt */}
            {!u || !pricing || !rev ? (
              <Text style={{ color: '#FBBF24', fontSize: 13 }}>Prices are not shown until the items in the box at the top are done.</Text>
            ) : (
            <View style={styles.receiptBox}>
              <Text style={styles.receiptTitle}>
                {pricing.marketplace.name}{forStore(' —', ':')} Per-Order Ledger Breakdown
              </Text>
              <View style={styles.receiptRow}>
                <Text style={styles.receiptLabel}>Customer Pays (Item + Shipping)</Text>
                <Text style={styles.receiptVal}>
                  ${(rev.listingPrice + rev.shippingCharged).toFixed(2)}
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={styles.receiptLabel}>
                  Platform Commission & Processing Fees
                </Text>
                <Text style={[styles.receiptVal, { color: '#F87171' }]}>
                  −${rev.totalPlatformFees.toFixed(2)}
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={styles.receiptLabel}>Shipping Label Cost</Text>
                <Text style={styles.receiptVal}>
                  −${rev.shippingActualCost.toFixed(2)}
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={styles.receiptLabel}>
                  Production cost (plate of {u.batchSize})
                </Text>
                <Text style={styles.receiptVal}>
                  −${u.trueUnitCost.toFixed(2)}
                </Text>
              </View>
              <View style={[styles.receiptRow, styles.receiptTotalRow]}>
                <Text style={styles.receiptTotalLabel}>
                  Net Profit in Your Pocket (After All Costs & Fees)
                </Text>
                <Text style={styles.receiptTotalVal}>
                  {signed(rev.netProfit)} ({rev.netMarginPercent.toFixed(1)}%)
                </Text>
              </View>
            </View>
            )}
          </View>

          {/* 5. HARDWARE BOM, PACKAGING & HANDS-ON LABOR */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              🔩 Hardware (BOM), Packaging & Hands-On Labor
            </Text>
            <Text style={styles.cardHint}>
              Tap hardware items below to include magnets, heat-set inserts, keyrings, or LEDs in unit cost:
            </Text>

            <View style={styles.hwChipsWrap}>
              {hardware.map((hw) => {
                const inBom = currentQuote.bomItems.find(
                  (b) => b.hardwareId === hw.id
                );
                const unitCost = hw.packPrice / Math.max(1, hw.packQuantity);
                return (
                  <Pressable
                    key={hw.id}
                    onPress={() => toggleHardwareInBom(hw.id)}
                    style={[styles.hwChip, inBom && styles.hwChipActive]}
                  >
                    <Text
                      style={[
                        styles.hwChipText,
                        inBom && styles.hwChipTextActive,
                      ]}
                    >
                      {inBom ? `✓ ${inBom.quantityPerUnit}x ` : '+ '}
                      {hw.name} (${unitCost.toFixed(2)}/ea)
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {currentQuote.bomItems.length > 0 ? (
              <View style={styles.bomListBox}>
                {currentQuote.bomItems.map((item) => (
                  <View key={item.id} style={styles.bomItemRow}>
                    <Text style={styles.bomItemName}>
                      {item.name} (${item.unitCost.toFixed(2)}/ea)
                    </Text>
                    <View style={styles.bomStepperRow}>
                      <Pressable
                        onPress={() =>
                          updateBomQty(item.id, item.quantityPerUnit - 1)
                        }
                        style={styles.miniStepBtn}
                      >
                        <Text style={styles.miniStepText}>−</Text>
                      </Pressable>
                      <Text style={styles.bomQtyText}>
                        {item.quantityPerUnit}x ($
                        {(item.unitCost * item.quantityPerUnit).toFixed(2)})
                      </Text>
                      <Pressable
                        onPress={() =>
                          updateBomQty(item.id, item.quantityPerUnit + 1)
                        }
                        style={styles.miniStepBtn}
                      >
                        <Text style={styles.miniStepText}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={[styles.slotInputsGrid, { marginTop: 10 }]}>
              <NumField
                label="Box & Packing ($/unit)"
                value={currentQuote.packagingCostPerUnit}
                onChange={(n) =>
                  updateCurrentQuote({ packagingCostPerUnit: n })
                }
                prefix="$"
                step={0.15}
              />
              <NumField
                label="Bed Prep (mins / plate)"
                value={currentQuote.prepMinutesPerPlate}
                onChange={(n) => updateCurrentQuote({ prepMinutesPerPlate: n })}
                suffix="m"
                step={1}
              />
              <NumField
                label="Post-Process (mins / unit)"
                value={currentQuote.postProcessMinutesPerUnit}
                onChange={(n) =>
                  updateCurrentQuote({ postProcessMinutesPerUnit: n })
                }
                suffix="m"
                step={1}
              />
              <NumField
                label="Your Labor Rate ($/hr)"
                value={currentQuote.laborRatePerHour}
                onChange={(n) => updateCurrentQuote({ laborRatePerHour: n })}
                prefix="$"
                step={2}
              />
            </View>
          </View>

          {/* 6. ANATOMY OF UNIT COST */}
          {!u ? null : (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              🔬 Anatomy of 1 Unit (Plate of {u.batchSize})
            </Text>
            {[
              {
                label: `Model & Support Filament (${(
                  u.modelGramsPerUnit + u.supportGramsPerUnit
                ).toFixed(1)}g)`,
                val: u.modelFilamentCost + u.supportFilamentCost,
                color: '#10B981',
              },
              {
                label: `Purge and flush waste (${u.purgeGramsPerUnit.toFixed(
                  1
                )}g amortized)`,
                val: u.purgeFilamentCost,
                color: '#F59E0B',
              },
              {
                label: `Machine Power, Depreciation & Wear (${u.printHoursPerUnitEffective.toFixed(
                  2
                )}h)`,
                val: u.totalMachineCost,
                color: '#38BDF8',
              },
              {
                label: 'Hardware BOM & Packaging Supplies',
                val: u.hardwareBomCost + u.packagingCost,
                color: '#A78BFA',
              },
              {
                label: 'Hands-On Prep & Post-Processing Labor',
                val: u.totalLaborCost,
                color: '#F472B6',
              },
              {
                label: `Failure / Scrap Buffer (${currentQuote.scrapRatePercent}%)`,
                val: u.scrapBufferCost,
                color: '#FB7185',
              },
            ].map((row) => {
              const pct =
                u.trueUnitCost > 0
                  ? Math.min(100, (row.val / u.trueUnitCost) * 100)
                  : 0;
              return (
                <View key={row.label} style={styles.anatomyItem}>
                  <View style={styles.anatomyTop}>
                    <Text style={styles.anatomyLabel}>{row.label}</Text>
                    <Text style={styles.anatomyVal}>
                      ${row.val.toFixed(2)} ({pct.toFixed(0)}%)
                    </Text>
                  </View>
                  <View style={styles.anatomyTrack}>
                    <View
                      style={[
                        styles.anatomyFill,
                        { width: `${pct}%`, backgroundColor: row.color },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
          )}
        </View>
      </View>

      {/* SLICER SCREEN SCANNER MODAL */}
      <Modal
        visible={scanModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setScanModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              📋 Paste Slicer Text (Bambu Studio, OrcaSlicer, PrusaSlicer)
            </Text>
            <Text style={styles.modalSub}>
              Paste the text from your slicer preview window to auto-extract Model grams, flush or purge grams, and Print Time:
            </Text>
            <TextInput
              value={scanText}
              onChangeText={setScanText}
              multiline
              style={styles.scanTextArea}
            />
            <View style={styles.modalBtnsRow}>
              <Pressable
                onPress={() => setScanModalVisible(false)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={handleRunTextScan} style={styles.modalApplyBtn}>
                <Text style={styles.modalApplyText}>
                  ⚡ Extract & Populate Calculator
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 48,
    maxWidth: 1380,
    width: '100%',
    alignSelf: 'center',
  },
  topActionsBar: {
    marginBottom: 14,
    gap: 10,
  },
  presetScroll: {
    flexGrow: 0,
  },
  presetChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#1E293B',
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  presetChipActive: {
    backgroundColor: '#064E3B',
    borderColor: '#10B981',
  },
  presetChipText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
  },
  presetChipTextActive: {
    color: '#F8FAFC',
  },
  newQuoteChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#38BDF8',
    borderStyle: 'dashed',
  },
  newQuoteChipText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '800',
  },
  importBtnsRow: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  importBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  importBtnAlt: {
    borderColor: '#6366F1',
    backgroundColor: '#1E1B4B',
  },
  importBtnText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  toastBanner: {
    backgroundColor: '#064E3B',
    borderColor: '#10B981',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  toastText: {
    color: '#ECFDF5',
    fontSize: 13,
    fontWeight: '700',
  },
  warningBanner: {
    backgroundColor: '#451A03',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  warningTitle: {
    color: '#FDE68A',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 4,
  },
  warningItem: {
    color: '#FEF3C7',
    fontSize: 12,
    lineHeight: 18,
  },
  heroPanel: {
    backgroundColor: '#0F172A',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 18,
    marginBottom: 18,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  heroEyebrow: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 4,
  },
  heroProductName: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  trueCostBadge: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'flex-end',
  },
  trueCostLabel: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  trueCostValue: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '800',
  },
  perkCard: { backgroundColor: '#0F172A', borderRadius: 12, padding: 12, gap: 6, borderWidth: 1, borderColor: '#1E293B', marginBottom: 12 },
  perkTitle: { color: '#E2E8F0', fontSize: 13, fontWeight: '700' },
  perkBody: { color: '#94A3B8', fontSize: 12, lineHeight: 17 },
  perkLink: { color: '#38BDF8', fontSize: 12, fontWeight: '600', marginTop: 2 },
  perkChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  perkChip: { borderWidth: 1, borderColor: '#334155', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  perkChipOn: { backgroundColor: '#0EA5E9', borderColor: '#0EA5E9' },
  perkChipText: { color: '#CBD5E1', fontSize: 12 },
  perkChipTextOn: { color: '#0B1220', fontWeight: '700' },
  trueCostSub: {
    color: '#64748B',
    fontSize: 11,
  },
  tiersRow: {
    flexDirection: 'column',
    gap: 12,
  },
  tiersRowWide: {
    flexDirection: 'row',
  },
  tierBox: {
    flex: 1,
    backgroundColor: '#161F33',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#26334D',
  },
  tierBoxHighlight: {
    backgroundColor: '#062C22',
    borderColor: '#10B981',
    borderWidth: 1.5,
  },
  tierHighlightTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tierBoxTag: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  tierBoxTagHighlight: {
    color: '#34D399',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  psychTag: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: '#064E3B',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  tierBoxPrice: {
    color: '#F8FAFC',
    fontSize: 28,
    fontWeight: '800',
    marginVertical: 4,
  },
  tierBoxPriceHighlight: {
    color: '#ECFDF5',
    fontSize: 30,
    fontWeight: '900',
    marginVertical: 4,
  },
  tierBoxSub: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  tierBoxSubHighlight: {
    color: '#6EE7B7',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 4,
  },
  tierBoxNote: {
    color: '#64748B',
    fontSize: 11,
  },
  tierBoxNoteHighlight: {
    color: '#A7F3D0',
    fontSize: 11,
  },
  heroActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 16,
  },
  heroActionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  heroActionBtnPrimary: {
    backgroundColor: '#10B981',
    borderColor: '#059669',
    flexGrow: 1,
    alignItems: 'center',
  },
  heroActionBtnText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
  heroActionBtnPrimaryText: {
    color: '#052E16',
    fontSize: 13,
    fontWeight: '900',
  },
  columnsContainer: {
    flexDirection: 'column',
    gap: 16,
  },
  columnsContainerWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  col: {
    width: '100%',
    gap: 16,
  },
  colLeft: {
    flex: 1.08,
  },
  colRight: {
    flex: 1,
  },
  card: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 6,
  },
  cardBadge: {
    backgroundColor: '#1E293B',
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  cardHint: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  batchChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  batchChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  batchChipActive: {
    backgroundColor: '#10B981',
    borderColor: '#10B981',
  },
  batchChipText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
  },
  batchChipTextActive: {
    color: '#052E16',
    fontWeight: '900',
  },
  batchCompareRow: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  batchCompareBox: {
    flex: 1,
    minWidth: 180,
    backgroundColor: '#161F33',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#26334D',
  },
  batchCompareBoxActive: {
    backgroundColor: '#062C22',
    borderColor: '#10B981',
  },
  batchCompareLabel: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '800',
  },
  batchCompareLabelActive: {
    color: '#34D399',
    fontSize: 10,
    fontWeight: '800',
  },
  batchCompareCost: {
    color: '#F8FAFC',
    fontSize: 19,
    fontWeight: '800',
    marginVertical: 4,
  },
  batchCompareCostActive: {
    color: '#ECFDF5',
    fontSize: 19,
    fontWeight: '900',
    marginVertical: 4,
  },
  batchCompareDetail: {
    color: '#94A3B8',
    fontSize: 11,
  },
  batchCompareDetailActive: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '600',
  },
  smallAddBtn: {
    backgroundColor: '#064E3B',
    borderColor: '#10B981',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  smallAddBtnText: {
    color: '#ECFDF5',
    fontSize: 12,
    fontWeight: '700',
  },
  slotBox: {
    backgroundColor: '#161F33',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#26334D',
  },
  slotHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  slotTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  colorDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#F8FAFC',
  },
  slotTitle: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
  removeSlotBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#3F1D28',
  },
  removeSlotBtnText: {
    color: '#FDA4AF',
    fontSize: 11,
    fontWeight: '700',
  },
  spoolPickerRow: {
    marginBottom: 10,
  },
  spoolChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#0F172A',
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  spoolChipSelected: {
    borderColor: '#10B981',
    backgroundColor: '#062C22',
  },
  spoolChipDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  spoolChipText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  spoolChipTextSelected: {
    color: '#ECFDF5',
    fontWeight: '700',
  },
  slotInputsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  numFieldWrap: {
    flex: 1,
    minWidth: 130,
  },
  numFieldLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  numFieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#090D16',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    overflow: 'hidden',
  },
  stepBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#1E293B',
  },
  stepBtnText: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '800',
  },
  numInputRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  numInput: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
    minWidth: 42,
    paddingVertical: 6,
  },
  affixText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '700',
  },
  textInputsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  inputLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#090D16',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '600',
  },
  printerChip: {
    backgroundColor: '#161F33',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#26334D',
  },
  printerChipSelected: {
    borderColor: '#10B981',
    backgroundColor: '#062C22',
  },
  printerChipName: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '800',
  },
  printerChipSub: {
    color: '#94A3B8',
    fontSize: 11,
  },
  marketplaceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  mpChip: {
    minWidth: 108,
    flex: 1,
    backgroundColor: '#161F33',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#26334D',
  },
  mpChipActive: {
    backgroundColor: '#062C22',
    borderColor: '#10B981',
  },
  mpChipTitle: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '800',
  },
  mpChipTitleActive: {
    color: '#34D399',
  },
  mpChipSub: {
    color: '#94A3B8',
    fontSize: 10,
    marginTop: 2,
  },
  offsiteToggle: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#161F33',
    borderWidth: 1,
    borderColor: '#334155',
  },
  offsiteToggleOn: {
    backgroundColor: '#451A03',
    borderColor: '#F59E0B',
  },
  offsiteToggleText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  modeTabsRow: {
    flexDirection: 'row',
    backgroundColor: '#090D16',
    borderRadius: 10,
    padding: 4,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  modeTab: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    borderRadius: 7,
  },
  modeTabActive: {
    backgroundColor: '#10B981',
  },
  modeTabText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  modeTabTextActive: {
    color: '#052E16',
    fontWeight: '900',
  },
  receiptBox: {
    marginTop: 14,
    backgroundColor: '#090D16',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  receiptTitle: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  receiptLabel: {
    color: '#CBD5E1',
    fontSize: 12,
  },
  receiptVal: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  receiptTotalRow: {
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    marginTop: 6,
    paddingTop: 8,
  },
  receiptTotalLabel: {
    color: '#ECFDF5',
    fontSize: 13,
    fontWeight: '800',
  },
  receiptTotalVal: {
    color: '#10B981',
    fontSize: 14,
    fontWeight: '900',
  },
  hwChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  hwChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#161F33',
    borderWidth: 1,
    borderColor: '#26334D',
  },
  hwChipActive: {
    backgroundColor: '#062C22',
    borderColor: '#10B981',
  },
  hwChipText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '600',
  },
  hwChipTextActive: {
    color: '#ECFDF5',
    fontWeight: '800',
  },
  bomListBox: {
    marginTop: 10,
    backgroundColor: '#161F33',
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  bomItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bomItemName: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  bomStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniStepBtn: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  miniStepText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '800',
  },
  bomQtyText: {
    color: '#34D399',
    fontSize: 12,
    fontWeight: '700',
  },
  anatomyItem: {
    marginBottom: 10,
  },
  anatomyTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  anatomyLabel: {
    color: '#CBD5E1',
    fontSize: 12,
  },
  anatomyVal: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  anatomyTrack: {
    height: 7,
    backgroundColor: '#1E293B',
    borderRadius: 4,
    overflow: 'hidden',
  },
  anatomyFill: {
    height: '100%',
    borderRadius: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  modalCard: {
    width: '100%',
    maxWidth: 500,
    backgroundColor: '#0F172A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 20,
  },
  modalTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 6,
  },
  modalSub: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  scanTextArea: {
    backgroundColor: '#090D16',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 10,
    color: '#F8FAFC',
    padding: 12,
    minHeight: 110,
    fontSize: 13,
    textAlignVertical: 'top',
    marginBottom: 14,
  },
  modalBtnsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#1E293B',
  },
  modalCancelText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
  },
  modalApplyBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#10B981',
  },
  modalApplyText: {
    color: '#052E16',
    fontSize: 13,
    fontWeight: '900',
  },
});

