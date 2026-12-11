import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import type { PrinterModelRecord } from '../library/printerRecord';
import { listPrinters, brandList } from '../library/picker';
import { ALL_PRINTERS, NON_AFFILIATION_NOTICE } from '../library';

const PAGE = 30;

interface Props {
  isSelected: (r: PrinterModelRecord) => boolean;
  onToggle: (r: PrinterModelRecord) => void;
  onCustom?: (name: string, brand: string) => void;
}

/** Search, brand filter and the whole bundled library. Everything wraps inside its container. */
export function PrinterPicker({ isSelected, onToggle, onCustom }: Props) {
  const [query, setQuery] = useState('');
  const [brand, setBrand] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [custom, setCustom] = useState(false);
  const [brandsOpen, setBrandsOpen] = useState(false);
  const [cName, setCName] = useState('');
  const [cBrand, setCBrand] = useState('');
  const results = useMemo(() => listPrinters({ query, brand }), [query, brand]);
  const brands = useMemo(() => brandList(), []);
  const showing = results.slice(0, shown);

  return (
    <View style={{ alignSelf: 'stretch' }}>
      <TextInput
        value={query}
        onChangeText={(t) => { setQuery(t); setShown(PAGE); }}
        placeholder={`Search ${ALL_PRINTERS.length} printers`}
        placeholderTextColor="#64748B"
        autoCapitalize="none"
        autoCorrect={false}
        style={{ backgroundColor: '#0F172A', color: '#F1F5F9', borderRadius: 8, borderWidth: 1, borderColor: '#334155', padding: 10, fontSize: 14, marginBottom: 8 }}
      />
      <Pressable
        onPress={() => setBrandsOpen(!brandsOpen)}
        accessibilityRole="button"
        style={{ paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: '#334155', marginBottom: 8 }}
      >
        <Text style={{ color: '#CBD5E1', fontSize: 13, fontWeight: '700', flexShrink: 1 }}>
          Brand: {brand ?? 'all brands'} {brandsOpen ? '(hide list)' : '(change)'}
        </Text>
      </Pressable>
      {brandsOpen ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {[null, ...brands].map((b) => (
            <Pressable
              key={b ?? 'all'}
              onPress={() => { setBrand(b); setShown(PAGE); setBrandsOpen(false); }}
              style={{ paddingVertical: 5, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: brand === b ? '#38BDF8' : '#334155', backgroundColor: brand === b ? '#38BDF8' : 'transparent', maxWidth: '100%' }}
            >
              <Text style={{ color: brand === b ? '#090D16' : '#CBD5E1', fontSize: 12, fontWeight: '700', flexShrink: 1 }}>{b ?? 'All brands'}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Text style={{ color: '#94A3B8', fontSize: 12, marginBottom: 6, flexShrink: 1 }}>
        {results.length} {results.length === 1 ? 'printer' : 'printers'}{!query.trim() && !brand ? ', common ones first' : ''}
      </Text>
      {showing.map((r) => {
        const on = isSelected(r);
        return (
          <Pressable
            key={r.id}
            onPress={() => onToggle(r)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={{ borderWidth: 1, borderColor: on ? '#38BDF8' : '#334155', backgroundColor: on ? 'rgba(56,189,248,0.12)' : '#0F172A', borderRadius: 8, padding: 10, marginBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 10 }}
          >
            <Text style={{ color: '#38BDF8', fontSize: 16, fontWeight: '800' }}>{on ? '✓' : '+'}</Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: '#F1F5F9', fontSize: 14, fontWeight: '700', flexShrink: 1 }}>{r.brand} {r.model}</Text>
            </View>
          </Pressable>
        );
      })}
      {results.length > shown ? (
        <Pressable onPress={() => setShown(shown + PAGE)} style={{ padding: 10, alignItems: 'center' }}>
          <Text style={{ color: '#38BDF8', fontWeight: '800' }}>Show more ({results.length - shown} left)</Text>
        </Pressable>
      ) : null}
      {results.length === 0 ? <Text style={{ color: '#FBBF24', fontSize: 13, marginBottom: 6 }}>Nothing matches. Add it as a custom printer below.</Text> : null}
      {onCustom ? (
        <View style={{ marginTop: 6 }}>
          {!custom ? (
            <Pressable onPress={() => { setCustom(true); setCName(query); }} style={{ padding: 10, borderWidth: 1, borderColor: '#334155', borderRadius: 8 }}>
              <Text style={{ color: '#38BDF8', fontWeight: '800' }}>My printer is not listed. Add a custom printer</Text>
            </Pressable>
          ) : (
            <View style={{ borderWidth: 1, borderColor: '#334155', borderRadius: 8, padding: 10 }}>
              <Text style={{ color: '#CBD5E1', fontSize: 12, marginBottom: 4 }}>Printer name</Text>
              <TextInput value={cName} onChangeText={setCName} placeholder="Model name" placeholderTextColor="#64748B" style={{ backgroundColor: '#0F172A', color: '#F1F5F9', borderRadius: 8, borderWidth: 1, borderColor: '#334155', padding: 8, marginBottom: 8 }} />
              <Text style={{ color: '#CBD5E1', fontSize: 12, marginBottom: 4 }}>Brand (optional)</Text>
              <TextInput value={cBrand} onChangeText={setCBrand} placeholder="Brand" placeholderTextColor="#64748B" style={{ backgroundColor: '#0F172A', color: '#F1F5F9', borderRadius: 8, borderWidth: 1, borderColor: '#334155', padding: 8, marginBottom: 8 }} />
              <Pressable
                onPress={() => { if (cName.trim()) { onCustom(cName, cBrand); setCustom(false); setCName(''); setCBrand(''); } }}
                style={{ backgroundColor: '#38BDF8', borderRadius: 8, padding: 10, alignItems: 'center' }}
              >
                <Text style={{ color: '#090D16', fontWeight: '800' }}>Add this printer</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}
      <Text style={{ color: '#64748B', fontSize: 11, marginTop: 8, flexShrink: 1 }}>{NON_AFFILIATION_NOTICE}</Text>
    </View>
  );
}
