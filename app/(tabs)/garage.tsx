import { PrinterPicker } from '../../src/ui/PrinterPicker';
import { profileFromLibrary, withEnteredNumbers, PRINTER_NUMBER_FIELDS, PRINTER_FIELD_LABEL } from '../../src/library/picker';
import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { DEFAULT_PRINTERS, useLayerCost } from '../../src/store/useLayerCostStore';
import { useEntitlement } from '../../src/services/EntitlementProvider';
import { canAddPrinterProfile, canUse } from '../../src/services/tierGates';
import {
  FilamentSpool,
  HardwareItem,
  MaterialType,
  PrinterProfile,
  getSpoolCostPerGram,
} from '../../src/engine/pricingEngine';

type GarageSubTab = 'spools' | 'printers' | 'hardware';

const MATERIAL_OPTIONS: MaterialType[] = [
  'PLA',
  'Matte PLA',
  'Silk PLA',
  'PLA+',
  'PETG',
  'TPU',
  'ABS',
  'ASA',
  'PA-CF',
];

export default function GarageScreen() {
  const {
    membershipTier,
    effectiveTier,
    spools,
    printers,
    hardware,
    addOrUpdateSpool,
    refillSpool,
    deleteSpool,
    addOrUpdatePrinter,
    deletePrinter,
    addOrUpdateHardware,
    deleteHardware,
  } = useLayerCost();

  const { requireFeature } = useEntitlement();
  const hasLowStockWarnings = canUse(effectiveTier, 'lowFilamentWarnings');

  const [subTab, setSubTab] = useState<GarageSubTab>('spools');

  // New Spool Form state
  const [spoolName, setSpoolName] = useState('');
  const [spoolBrand, setSpoolBrand] = useState('Bambu Lab');
  const [spoolMaterial, setSpoolMaterial] = useState<MaterialType>('PLA');
  const [spoolColorHex, setSpoolColorHex] = useState('#38BDF8');
  const [spoolPrice, setSpoolPrice] = useState('');
  const [spoolWeight, setSpoolWeight] = useState('');

  // New Printer Form state
  const [numEdits, setNumEdits] = useState<Record<string, Partial<Record<'powerWatts' | 'purchasePrice' | 'lifespanHours' | 'maintenancePerHour', string>>>>({});
  const [printerName, setPrinterName] = useState('');
  const [printerBrand, setPrinterBrand] = useState('Bambu Lab');
  const [printerWatts, setPrinterWatts] = useState('');
  const [printerPrice, setPrinterPrice] = useState('');
  const [printerLifespan, setPrinterLifespan] = useState('');
  const [printerMaint, setPrinterMaint] = useState('');

  // New Hardware Form state
  const [hwName, setHwName] = useState('');
  const [hwCategory, setHwCategory] = useState<HardwareItem['category']>('magnet');
  const [hwPackPrice, setHwPackPrice] = useState('');
  const [hwPackQty, setHwPackQty] = useState('');

  const handleAddSpool = () => {
    if (!spoolName.trim()) return;
    const weight = parseFloat(spoolWeight.replace(',', '.'));
    const priceN = parseFloat(spoolPrice.replace(',', '.'));
    if (!(weight > 0) || !(priceN >= 0)) {
      Alert.alert('Spool not saved', 'Enter the spool weight in grams and what you paid. Nothing is filled in for you.');
      return;
    }
    const newSpool: FilamentSpool = {
      id: `spool-${Date.now()}`,
      name: spoolName.trim(),
      brand: spoolBrand.trim() || 'Generic',
      material: spoolMaterial,
      colorName: spoolName.trim(),
      colorHex: spoolColorHex.startsWith('#') ? spoolColorHex : `#${spoolColorHex}`,
      spoolPrice: priceN,
      spoolWeightGrams: weight,
      remainingGrams: weight,
      lowStockThresholdGrams: Math.round(weight * 0.18),
    };
    addOrUpdateSpool(newSpool);
    setSpoolName('');
  };

  const handleAdjustSpoolGrams = (spool: FilamentSpool, delta: number) => {
    const nextRemaining = Math.max(
      0,
      Math.min(spool.spoolWeightGrams, spool.remainingGrams + delta)
    );
    addOrUpdateSpool({
      ...spool,
      remainingGrams: nextRemaining,
    });
  };

  const handleAddPrinter = () => {
    if (!printerName.trim()) return;
    // Free plans keep one printer profile. Existing profiles are never removed.
    if (!canAddPrinterProfile(effectiveTier, printers.filter((p) => !DEFAULT_PRINTERS.some((d) => d.id === p.id)).length) && !requireFeature('amsBatchOptimizer')) return;
    const watts = parseFloat(printerWatts.replace(',', '.'));
    const price = parseFloat(printerPrice.replace(',', '.'));
    const life = parseFloat(printerLifespan.replace(',', '.'));
    const maint = parseFloat(printerMaint.replace(',', '.'));
    const missing: string[] = [];
    if (!(watts > 0)) missing.push('average watts');
    if (!(price >= 0)) missing.push('purchase price (0 is allowed)');
    if (!(life > 0)) missing.push('expected hours of life');
    if (!(maint >= 0)) missing.push('maintenance per hour (0 is allowed)');
    if (missing.length) {
      Alert.alert('Printer not saved', `Enter: ${missing.join(', ')}. Nothing is filled in for you.`);
      return;
    }
    const newPrinter: PrinterProfile = {
      id: `printer-${Date.now()}`,
      name: printerName.trim(),
      brand: printerBrand.trim() || 'Custom',
      powerWatts: watts,
      purchasePrice: price,
      lifespanHours: life,
      maintenancePerHour: maint,
    };
    addOrUpdatePrinter(newPrinter);
    setPrinterName('');
  };

  const handleAddHardware = () => {
    const price = parseFloat(hwPackPrice.replace(',', '.'));
    const qty = parseInt(hwPackQty, 10);
    const missing: string[] = [];
    if (!hwName.trim()) missing.push('a name');
    if (!(price >= 0) || hwPackPrice.trim() === '') missing.push('the pack price');
    if (!(qty >= 1)) missing.push('how many come in the pack');
    if (missing.length) {
      Alert.alert('Hardware not saved', `Enter ${missing.join(', ')}. Nothing is filled in for you.`);
      return;
    }
    const newHw: HardwareItem = {
      id: `hw-${Date.now()}`,
      name: hwName.trim(),
      category: hwCategory,
      packPrice: price,
      packQuantity: qty,
    };
    addOrUpdateHardware(newHw);
    setHwName(''); setHwPackPrice(''); setHwPackQty('');
  };

  const lowStockCount = hasLowStockWarnings
    ? spools.filter((s) => s.remainingGrams <= s.lowStockThresholdGrams).length
    : 0;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Sub-navigation */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, subTab === 'spools' && styles.tabBtnActive]}
          onPress={() => setSubTab('spools')}
        >
          <Text style={[styles.tabBtnText, subTab === 'spools' && styles.tabBtnTextActive]}>
            🧵 Spools ({spools.length})
          </Text>
          {lowStockCount > 0 && (
            <View style={styles.lowBadge}>
              <Text style={styles.lowBadgeText}>{lowStockCount}</Text>
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, subTab === 'printers' && styles.tabBtnActive]}
          onPress={() => setSubTab('printers')}
        >
          <Text style={[styles.tabBtnText, subTab === 'printers' && styles.tabBtnTextActive]}>
            🖨️ Printers ({printers.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, subTab === 'hardware' && styles.tabBtnActive]}
          onPress={() => setSubTab('hardware')}
        >
          <Text style={[styles.tabBtnText, subTab === 'hardware' && styles.tabBtnTextActive]}>
            🔩 BOM ({hardware.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* SPOOLS SUB-TAB */}
      {subTab === 'spools' && (
        <>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Filament Spool Locker & Fuel Gauges</Text>
            <Text style={styles.sectionSub}>
              Track the cost per gram of each spool and the filament left on it, with a warning when a plate needs more than a spool has.
            </Text>

            {spools.map((spool) => {
              const pct = Math.min(
                100,
                Math.max(0, Math.round((spool.remainingGrams / spool.spoolWeightGrams) * 100))
              );
              const isLow = hasLowStockWarnings && spool.remainingGrams <= spool.lowStockThresholdGrams;
              const costPerGram = getSpoolCostPerGram(spool) ?? 0;

              return (
                <View
                  key={spool.id}
                  style={[styles.itemCard, isLow && styles.itemCardLowStock]}
                >
                  <View style={styles.itemHeader}>
                    <View style={styles.spoolTitleWrap}>
                      <View
                        style={[
                          styles.colorSwatch,
                          { backgroundColor: spool.colorHex || '#38BDF8' },
                        ]}
                      />
                      <View style={{ flex: 1, flexShrink: 1 }}>
                        <Text style={styles.itemTitle}>{spool.name}</Text>
                        <Text style={styles.itemMeta}>
                          {spool.brand} • {spool.material} • ${spool.spoolPrice.toFixed(2)} /{' '}
                          {spool.spoolWeightGrams}g (${costPerGram.toFixed(3)}/g)
                        </Text>
                      </View>
                    </View>
                    {isLow && (
                      <View style={styles.lowStockPill}>
                        <Text style={styles.lowStockPillText}>⚠️ LOW STOCK</Text>
                      </View>
                    )}
                  </View>

                  {/* Fuel gauge bar */}
                  <View style={styles.gaugeTrack}>
                    <View
                      style={[
                        styles.gaugeFill,
                        {
                          width: `${pct}%`,
                          backgroundColor: isLow
                            ? '#F59E0B'
                            : pct > 50
                            ? '#10B981'
                            : '#38BDF8',
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.spoolFooter}>
                    <Text style={styles.remainingText}>
                      <Text style={styles.remainingStrong}>{spool.remainingGrams}g</Text> /{' '}
                      {spool.spoolWeightGrams}g remaining ({pct}%)
                    </Text>

                    <View style={styles.spoolActions}>
                      <TouchableOpacity
                        style={styles.quickBtn}
                        onPress={() => handleAdjustSpoolGrams(spool, -50)}
                      >
                        <Text style={styles.quickBtnText}>-50g</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.quickBtn}
                        onPress={() => handleAdjustSpoolGrams(spool, 50)}
                      >
                        <Text style={styles.quickBtnText}>+50g</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.refillBtn}
                        onPress={() => refillSpool(spool.id, spool.spoolWeightGrams)}
                      >
                        <Text style={styles.refillBtnText}>↻ Fresh Spool</Text>
                      </TouchableOpacity>
                      {spools.length > 1 && (
                        <TouchableOpacity
                          style={styles.deleteBtn}
                          onPress={() => deleteSpool(spool.id)}
                        >
                          <Text style={styles.deleteBtnText}>✕</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                </View>
              );
            })}
          </View>

          {/* Add New Spool Card */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Add New Filament Spool</Text>
            <View style={styles.formGrid}>
              <View style={styles.fieldFull}>
                <Text style={styles.label}>Spool / Color Name</Text>
                <TextInput
                  style={styles.input}
                  value={spoolName}
                  onChangeText={setSpoolName}
                  placeholder="e.g. Galaxy Nebula Purple"
                  placeholderTextColor="#64748B"
                />
              </View>
              <View style={styles.fieldHalf}>
                <Text style={styles.label}>Brand</Text>
                <TextInput
                  style={styles.input}
                  value={spoolBrand}
                  onChangeText={setSpoolBrand}
                  placeholder="Bambu Lab"
                  placeholderTextColor="#64748B"
                />
              </View>
              <View style={styles.fieldHalf}>
                <Text style={styles.label}>Hex Swatch</Text>
                <TextInput
                  style={styles.input}
                  value={spoolColorHex}
                  onChangeText={setSpoolColorHex}
                  placeholder="#8B5CF6"
                  placeholderTextColor="#64748B"
                />
              </View>
              <View style={styles.fieldHalf}>
                <Text style={styles.label}>Spool Price ($)</Text>
                <TextInput
                  style={styles.input}
                  value={spoolPrice}
                  onChangeText={setSpoolPrice}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={styles.fieldHalf}>
                <Text style={styles.label}>Spool Net Weight (g)</Text>
                <TextInput
                  style={styles.input}
                  value={spoolWeight}
                  onChangeText={setSpoolWeight}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <Text style={[styles.label, { marginTop: 10 }]}>Material Type</Text>
            <View style={styles.pillRow}>
              {MATERIAL_OPTIONS.map((mat) => (
                <TouchableOpacity
                  key={mat}
                  style={[styles.pill, spoolMaterial === mat && styles.pillActive]}
                  onPress={() => setSpoolMaterial(mat)}
                >
                  <Text
                    style={[styles.pillText, spoolMaterial === mat && styles.pillTextActive]}
                  >
                    {mat}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={styles.primaryAddBtn} onPress={handleAddSpool}>
              <Text style={styles.primaryAddBtnText}>+ Add Spool to Locker</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      {/* PRINTERS SUB-TAB */}
      {subTab === 'printers' && (
        <>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>3D Printer Fleet & Hourly Wear Rates</Text>
            <Text style={styles.sectionSub}>
              Automatically factors machine depreciation, nozzle/belt maintenance, and wattage draw into every print hour.
            </Text>

            {printers.map((printer) => {
              const depPerHr = printer.purchasePrice / Math.max(1, printer.lifespanHours);
              const totalHourlyWear = depPerHr + printer.maintenancePerHour;

              return (
                <View key={printer.id} style={styles.itemCard}>
                  <View style={styles.itemHeader}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.itemTitle}>{printer.name}</Text>
                      <Text style={styles.itemMeta}>
                        {printer.brand} • {printer.unset?.includes('powerWatts') ? 'watts not entered' : `${printer.powerWatts}W avg draw`} •{' '}
                        {printer.unset?.includes('purchasePrice') ? 'price not entered' : `$${printer.purchasePrice}`} •{' '}
                        {printer.unset?.includes('lifespanHours') ? 'life not entered' : `over ${printer.lifespanHours} hrs`}
                      </Text>
                    </View>
                    {printers.length > 1 && (
                      <TouchableOpacity
                        style={styles.deleteBtn}
                        onPress={() => deletePrinter(printer.id)}
                      >
                        <Text style={styles.deleteBtnText}>✕</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {printer.unset?.length ? (
                    <View style={{ marginBottom: 8 }}>
                      <Text style={{ color: '#FBBF24', fontSize: 12, marginBottom: 6 }}>
                        Nothing is priced on this printer until you enter your own numbers. Leave a field empty if you do not know it yet.
                      </Text>
                      {PRINTER_NUMBER_FIELDS.filter((k) => printer.unset?.includes(k)).map((k) => (
                        <View key={k} style={{ marginBottom: 6 }}>
                          <Text style={{ color: '#94A3B8', fontSize: 11 }}>{PRINTER_FIELD_LABEL[k]}</Text>
                          <TextInput
                            value={numEdits[printer.id]?.[k] ?? ''}
                            onChangeText={(t) => setNumEdits((p) => ({ ...p, [printer.id]: { ...p[printer.id], [k]: t } }))}
                            keyboardType="decimal-pad"
                            placeholder="Enter your number"
                            placeholderTextColor="#64748B"
                            style={styles.input}
                          />
                        </View>
                      ))}
                      <TouchableOpacity
                        style={styles.primaryAddBtn}
                        onPress={() => { addOrUpdatePrinter(withEnteredNumbers(printer, numEdits[printer.id] ?? {})); setNumEdits((p) => ({ ...p, [printer.id]: {} })); }}
                      >
                        <Text style={styles.primaryAddBtnText}>Save these numbers</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                  <View style={styles.printerMetricsRow}>
                    <View style={styles.metricBadge}>
                      <Text style={styles.metricLabel}>Depreciation/hr</Text>
                      <Text style={styles.metricVal}>{printer.unset?.includes('purchasePrice') || printer.unset?.includes('lifespanHours') ? 'not entered' : `$${depPerHr.toFixed(2)}/hr`}</Text>
                    </View>
                    <View style={styles.metricBadge}>
                      <Text style={styles.metricLabel}>Maintenance/hr</Text>
                      <Text style={styles.metricVal}>
                        {printer.unset?.includes('maintenancePerHour') ? 'not entered' : `$${printer.maintenancePerHour.toFixed(2)}/hr`}
                      </Text>
                    </View>
                    <View style={styles.metricBadge}>
                      <Text style={styles.metricLabel}>Total Machine/hr</Text>
                      <Text style={[styles.metricVal, { color: '#38BDF8' }]}>
                        {printer.unset?.length ? 'not entered' : `$${totalHourlyWear.toFixed(2)}/hr`}
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Find your printer</Text>
            <Text style={styles.sectionSub}>Tap a printer to add it by name. Its watts, price and life are yours to enter.</Text>
            <PrinterPicker
              isSelected={(r) => printers.some((p) => p.libraryId === r.id)}
              onToggle={(r) => {
                if (printers.some((p) => p.libraryId === r.id)) return;
                if (!canAddPrinterProfile(effectiveTier, printers.filter((p) => !DEFAULT_PRINTERS.some((d) => d.id === p.id)).length) && !requireFeature('amsBatchOptimizer')) return;
                addOrUpdatePrinter(profileFromLibrary(r));
              }}
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Add Printer to Fleet</Text>
            <View style={styles.formGrid}>
              <View style={styles.fieldFull}>
                <Text style={styles.label}>Printer Model Name</Text>
                <TextInput
                  style={styles.input}
                  value={printerName}
                  onChangeText={setPrinterName}
                  placeholder="e.g. Bambu Lab P1S #2"
                  placeholderTextColor="#64748B"
                />
              </View>
              <View style={styles.fieldHalf}>
                <Text style={styles.label}>Purchase Price ($)</Text>
                <TextInput
                  style={styles.input}
                  value={printerPrice}
                  onChangeText={setPrinterPrice}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={styles.fieldHalf}>
                <Text style={styles.label}>Lifespan (Hours)</Text>
                <TextInput
                  style={styles.input}
                  value={printerLifespan}
                  onChangeText={setPrinterLifespan}
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.fieldHalf}>
                <Text style={styles.label}>Avg Power Draw (Watts)</Text>
                <TextInput
                  style={styles.input}
                  value={printerWatts}
                  onChangeText={setPrinterWatts}
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.fieldHalf}>
                <Text style={styles.label}>Maint. & Nozzles ($/hr)</Text>
                <TextInput
                  style={styles.input}
                  value={printerMaint}
                  onChangeText={setPrinterMaint}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>
            <TouchableOpacity style={styles.primaryAddBtn} onPress={handleAddPrinter}>
              <Text style={styles.primaryAddBtnText}>+ Add Printer Profile</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      {/* HARDWARE / BOM SUB-TAB */}
      {subTab === 'hardware' && (
        <>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Non-Printed Hardware & BOM Parts</Text>
            <Text style={styles.sectionSub}>
              Enter bulk pack prices (magnets, M3 inserts, keyrings, LEDs, boxes) and LayerCost works out the cost per piece.
            </Text>

            {hardware.map((item) => {
              const unitCost = item.packPrice / Math.max(1, item.packQuantity);
              return (
                <View key={item.id} style={styles.itemCard}>
                  <View style={styles.itemHeader}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.itemTitle}>{item.name}</Text>
                      <Text style={styles.itemMeta}>
                        Category: {item.category.toUpperCase()} • Pack: $
                        {item.packPrice.toFixed(2)} for {item.packQuantity} pcs
                      </Text>
                    </View>
                    <View style={styles.hwRight}>
                      <Text style={styles.hwUnitCost}>${unitCost.toFixed(3)} / ea</Text>
                      <TouchableOpacity
                        style={styles.deleteBtn}
                        onPress={() => deleteHardware(item.id)}
                      >
                        <Text style={styles.deleteBtnText}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Add Hardware / BOM Component</Text>
            <View style={styles.formGrid}>
              <View style={styles.fieldFull}>
                <Text style={styles.label}>Part Name</Text>
                <TextInput
                  style={styles.input}
                  value={hwName}
                  onChangeText={setHwName}
                  placeholder="e.g. 10x3mm Neodymium Magnet"
                  placeholderTextColor="#64748B"
                />
              </View>
              <View style={styles.fieldHalf}>
                <Text style={styles.label}>Bulk Pack Price ($)</Text>
                <TextInput
                  style={styles.input}
                  value={hwPackPrice}
                  onChangeText={setHwPackPrice}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={styles.fieldHalf}>
                <Text style={styles.label}>Pieces in Pack</Text>
                <TextInput
                  style={styles.input}
                  value={hwPackQty}
                  onChangeText={setHwPackQty}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <Text style={[styles.label, { marginTop: 10 }]}>Category</Text>
            <View style={styles.pillRow}>
              {(
                ['magnet', 'insert', 'keyring', 'electronics', 'packaging', 'other'] as const
              ).map((cat) => (
                <TouchableOpacity
                  key={cat}
                  style={[styles.pill, hwCategory === cat && styles.pillActive]}
                  onPress={() => setHwCategory(cat)}
                >
                  <Text style={[styles.pillText, hwCategory === cat && styles.pillTextActive]}>
                    {cat.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={styles.primaryAddBtn} onPress={handleAddHardware}>
              <Text style={styles.primaryAddBtnText}>+ Add BOM Component</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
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
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  tabBtnActive: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  tabBtnText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '700',
  },
  tabBtnTextActive: {
    color: '#090D16',
  },
  lowBadge: {
    backgroundColor: '#F59E0B',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  lowBadgeText: {
    color: '#090D16',
    fontSize: 10,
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
  itemCard: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  itemCardLowStock: {
    borderColor: '#F59E0B',
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  spoolTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  colorSwatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#334155',
  },
  itemTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
  },
  itemMeta: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  lowStockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  lowStockPillText: {
    color: '#F59E0B',
    fontSize: 10,
    fontWeight: '800',
  },
  gaugeTrack: {
    height: 8,
    backgroundColor: '#1E293B',
    borderRadius: 4,
    overflow: 'hidden',
    marginVertical: 10,
  },
  gaugeFill: {
    height: '100%',
    borderRadius: 4,
  },
  spoolFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  remainingText: {
    color: '#94A3B8',
    fontSize: 12,
  },
  remainingStrong: {
    color: '#F8FAFC',
    fontWeight: '800',
  },
  spoolActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
  },
  quickBtnText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },
  refillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#10B981',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
  },
  refillBtnText: {
    color: '#090D16',
    fontSize: 11,
    fontWeight: '800',
  },
  deleteBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  deleteBtnText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '800',
  },
  printerMetricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  metricBadge: {
    flex: 1,
    backgroundColor: '#111827',
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  metricLabel: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '600',
  },
  metricVal: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  hwRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  hwUnitCost: {
    color: '#10B981',
    fontSize: 14,
    fontWeight: '800',
  },
  formGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
  },
  fieldFull: {
    width: '100%',
  },
  fieldHalf: {
    flex: 1,
    minWidth: 140,
  },
  label: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#090D16',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: '#F8FAFC',
    fontSize: 13,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
    marginBottom: 14,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#090D16',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  pillActive: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  pillText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  pillTextActive: {
    color: '#090D16',
  },
  primaryAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#38BDF8',
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 8,
  },
  primaryAddBtnText: {
    color: '#090D16',
    fontSize: 13,
    fontWeight: '800',
  },
});
