import React from 'react';
import '../src/ui/textDefaults';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '../src/ui/ErrorBoundary';
import { LayerCostProvider, useLayerCost } from '../src/store/useLayerCostStore';
import { EntitlementProvider } from '../src/services/EntitlementProvider';

function Guarded({ children }: { children: React.ReactNode }) {
  const { resetDemoData } = useLayerCost();
  return <ErrorBoundary onReset={resetDemoData}>{children}</ErrorBoundary>;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LayerCostProvider>
        <Guarded>
        <EntitlementProvider>
          <StatusBar style="light" />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          </Stack>
        </EntitlementProvider>
        </Guarded>
      </LayerCostProvider>
    </SafeAreaProvider>
  );
}

