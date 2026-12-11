import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function ToolScreen({ title, children }: { title: string; children: React.ReactNode }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.back}>
          <Text style={s.backText}>Back</Text>
        </Pressable>
        <Text style={s.title} numberOfLines={1}>{title}</Text>
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </View>
  );
}

export function Card({ children, tone }: { children: React.ReactNode; tone?: 'warn' | 'ok' }) {
  return <View style={[s.card, tone === 'warn' && s.cardWarn, tone === 'ok' && s.cardOk]}>{children}</View>;
}
export const H = ({ children }: { children: React.ReactNode }) => <Text style={s.h}>{children}</Text>;
export const P = ({ children, dim }: { children: React.ReactNode; dim?: boolean }) => <Text style={[s.p, dim && s.dim]}>{children}</Text>;

export function Field({ label, value, onChange, placeholder, numeric, secure }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; numeric?: boolean; secure?: boolean }) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#475569" keyboardType={numeric ? 'decimal-pad' : 'default'} style={s.input} autoCapitalize="none" secureTextEntry={secure} autoCorrect={false} />
    </View>
  );
}

export function Btn({ label, onPress, quiet }: { label: string; onPress: () => void; quiet?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[s.btn, quiet && s.btnQuiet]}>
      <Text style={[s.btnText, quiet && s.btnQuietText]}>{label}</Text>
    </Pressable>
  );
}

export function Chips<T extends string>({ options, value, onPick }: { options: { id: T; label: string }[]; value: T | null; onPick: (id: T) => void }) {
  return (
    <View style={s.chips}>
      {options.map((o) => (
        <Pressable key={o.id} onPress={() => onPick(o.id)} style={[s.chip, value === o.id && s.chipOn]} accessibilityRole="button">
          <Text style={[s.chipText, value === o.id && s.chipTextOn]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const num = (t: string): number | null => {
  const n = parseFloat(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

export const todayIso = () => new Date().toISOString().slice(0, 10);

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#090D16' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  back: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#111827', borderWidth: 1, borderColor: '#1E293B' },
  backText: { color: '#E2E8F0', fontWeight: '700' },
  title: { flex: 1, color: '#F8FAFC', fontSize: 20, fontWeight: '800' },
  content: { padding: 16, paddingBottom: 48, maxWidth: 960, width: '100%', alignSelf: 'center', gap: 12 },
  card: { backgroundColor: '#111827', borderRadius: 14, borderWidth: 1, borderColor: '#1E293B', padding: 14, gap: 8 },
  cardWarn: { borderColor: '#B45309' },
  cardOk: { borderColor: '#15803D' },
  h: { color: '#F8FAFC', fontSize: 16, fontWeight: '800' },
  p: { color: '#CBD5E1', fontSize: 14, lineHeight: 20 },
  dim: { color: '#94A3B8', fontSize: 12 },
  field: { gap: 4 },
  label: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  input: { backgroundColor: '#0B1220', borderWidth: 1, borderColor: '#1E293B', borderRadius: 10, color: '#F8FAFC', paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  btn: { backgroundColor: '#0EA5E9', borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  btnQuiet: { backgroundColor: '#111827', borderWidth: 1, borderColor: '#1E293B' },
  btnText: { color: '#04121F', fontWeight: '800', fontSize: 15 },
  btnQuietText: { color: '#E2E8F0' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: '#0B1220', borderWidth: 1, borderColor: '#1E293B' },
  chipOn: { backgroundColor: '#0C4A6E', borderColor: '#0EA5E9' },
  chipText: { color: '#CBD5E1', fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: '#F8FAFC' },
  link: { color: '#38BDF8', fontSize: 12, textDecorationLine: 'underline' },
});
