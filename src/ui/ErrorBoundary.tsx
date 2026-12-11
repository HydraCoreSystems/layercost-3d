import React from 'react';
import { Pressable, Text, View } from 'react-native';

interface Props { children: React.ReactNode; onReset?: () => void }
interface State { failed: boolean }

/** Catches a render crash so a bad record cannot lock the person out of the app. */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { failed: false };
  static getDerivedStateFromError(): State { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: '#0B1220', padding: 24, justifyContent: 'center', gap: 12 }}>
        <Text style={{ color: '#F8FAFC', fontSize: 20, fontWeight: '800' }}>Something went wrong</Text>
        <Text style={{ color: '#CBD5E1', fontSize: 15 }}>
          Your data is still on this device. Try again first. If it keeps failing, a damaged record may be the cause, and you can clear this device's shop data and restore a backup.
        </Text>
        <Pressable accessibilityRole="button" onPress={() => this.setState({ failed: false })} style={{ backgroundColor: '#10B981', padding: 14, borderRadius: 10 }}>
          <Text style={{ color: '#04130D', fontWeight: '800', textAlign: 'center' }}>Try again</Text>
        </Pressable>
        {this.props.onReset ? (
          <Pressable accessibilityRole="button" onPress={() => { this.props.onReset?.(); this.setState({ failed: false }); }} style={{ borderColor: '#F87171', borderWidth: 1, padding: 14, borderRadius: 10 }}>
            <Text style={{ color: '#F87171', fontWeight: '800', textAlign: 'center' }}>Clear shop data on this device</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
}
