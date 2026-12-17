import { useEffect, useMemo } from "react";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as ExpoLinking from "expo-linking";
import { StoreProvider, useStore } from "./src/context/StoreProvider";
import { EmailPasswordForm } from "./src/components/EmailPasswordForm";
import { Page } from "./src/components/Page";
import { AdminScreen } from "./src/screens/AdminScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { ProductScreen } from "./src/screens/ProductScreen";
import { ProfileScreen } from "./src/screens/ProfileScreen";
import { getMobileSupabase, isSupabaseConfigured } from "./src/lib/supabase";
import type { RootStackParamList } from "./src/lib/types";
import { palette } from "./src/theme";
import { Text, StyleSheet } from "react-native";

const Stack = createNativeStackNavigator<RootStackParamList>();

function AdminRoute() {
  const { session, profile, profileLoading, settings, authError } = useStore();
  const accent = settings?.accent_color ?? "#2563eb";
  if (!session) {
    return (
      <Page contentStyle={styles.centered}>
        <Text style={[styles.eyebrow, { color: accent }]}>Shop team</Text>
        <Text style={styles.title}>Admin sign in</Text>
        <Text style={styles.body}>Sign in with the email and password for your shop admin account.</Text>
        {authError && <Text style={styles.authError}>{authError}</Text>}
        <EmailPasswordForm accent={accent} />
      </Page>
    );
  }
  if (profileLoading || !profile) {
    return <Page contentStyle={styles.centered}><Text style={styles.body}>Checking shop access…</Text></Page>;
  }
  if (profile.role !== "admin") {
    return <Page contentStyle={styles.centered}><Text style={styles.title}>Shop team only</Text><Text style={styles.body}>This account doesn’t have admin access.</Text></Page>;
  }
  return <AdminScreen />;
}

function AppNavigation() {
  const { settings } = useStore();
  const accent = settings?.accent_color ?? "#2563eb";
  const navigationTheme = useMemo(() => ({
    ...DefaultTheme,
    colors: { ...DefaultTheme.colors, primary: accent, background: palette.background, card: palette.surface, text: palette.ink, border: palette.line },
  }), [accent]);

  return (
    <NavigationContainer theme={navigationTheme}>
      <StatusBar style="dark" />
      <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.background } }}>
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Product" component={ProductScreen} />
        <Stack.Screen name="Profile" component={ProfileScreen} />
        <Stack.Screen name="Admin" component={AdminRoute} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

function AuthCallbackHandler() {
  const { setAuthError } = useStore();

  useEffect(() => {
    const handleUrl = async (url: string) => {
      const { queryParams } = ExpoLinking.parse(url);
      const code = queryParams?.code;
      if (typeof code !== "string") {
        const description = queryParams?.error_description;
        if (typeof description === "string") setAuthError(description);
        return;
      }
      const { error } = await getMobileSupabase().auth.exchangeCodeForSession(code);
      if (error) setAuthError(error.message);
    };

    void ExpoLinking.getInitialURL().then((url) => {
      if (url) return handleUrl(url);
    }).catch((error: unknown) => {
      setAuthError(error instanceof Error ? error.message : "Could not complete email confirmation.");
    });
    const subscription = ExpoLinking.addEventListener("url", ({ url }) => {
      void handleUrl(url).catch((error: unknown) => {
        setAuthError(error instanceof Error ? error.message : "Could not complete email confirmation.");
      });
    });
    return () => subscription.remove();
  }, [setAuthError]);

  return null;
}

export default function App() {
  if (!isSupabaseConfigured) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.configScreen}>
          <Text style={styles.eyebrow}>Almost there</Text>
          <Text style={styles.title}>Connect your shop.</Text>
          <Text style={styles.body}>Add the client’s Supabase URL and anon key to apps/mobile/.env, then restart Expo.</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }
  return (
    <SafeAreaProvider>
      <StoreProvider><AuthCallbackHandler /><AppNavigation /></StoreProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centered: { flexGrow: 1, justifyContent: "center", gap: 12 },
  configScreen: { flex: 1, justifyContent: "center", padding: 22, gap: 12, backgroundColor: palette.background },
  eyebrow: { color: "#2563eb", fontWeight: "700", fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase" },
  title: { color: palette.ink, fontSize: 28, fontWeight: "700" },
  body: { color: palette.muted, lineHeight: 20, fontSize: 13 },
  authError: { color: palette.danger, lineHeight: 18, fontSize: 12 },
});
