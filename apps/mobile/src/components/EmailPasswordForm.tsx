import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as ExpoLinking from "expo-linking";
import { useStore } from "../context/StoreProvider";
import { getMobileSupabase } from "../lib/supabase";
import { palette } from "../theme";

export function EmailPasswordForm({ accent }: { accent: string }) {
  const { setAuthError } = useStore();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setAuthError(null);
    setMessage(null);
    setError(null);
    try {
      const supabase = getMobileSupabase();
      if (mode === "sign-in") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: ExpoLinking.createURL("auth/callback") },
        });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setMessage("Check your email to confirm your account, then sign in.");
        }
      }
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Could not authenticate.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      <TextInput
        style={styles.input}
        placeholder="Email"
        placeholderTextColor={palette.muted}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        value={email}
        onChangeText={setEmail}
      />
      <TextInput
        style={styles.input}
        placeholder="Password (at least 6 characters)"
        placeholderTextColor={palette.muted}
        autoCapitalize="none"
        autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
        textContentType={mode === "sign-in" ? "password" : "newPassword"}
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      {message && <Text style={styles.message}>{message}</Text>}
      {error && <Text style={styles.error}>{error}</Text>}
      <Pressable
        style={[styles.submit, { backgroundColor: accent }, busy && styles.disabled]}
        disabled={busy || !email.trim() || password.length < 6}
        onPress={() => void submit()}
      >
        <Text style={styles.submitText}>
          {busy ? "Please wait…" : mode === "sign-in" ? "Sign in" : "Create account"}
        </Text>
      </Pressable>
      <Pressable
        style={styles.toggle}
        onPress={() => {
          setMode(mode === "sign-in" ? "sign-up" : "sign-in");
          setMessage(null);
          setError(null);
        }}
      >
        <Text style={[styles.toggleText, { color: accent }]}>
          {mode === "sign-in" ? "New here? Create an account" : "Already have an account? Sign in"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { width: "100%", gap: 11 },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface, paddingHorizontal: 14, color: palette.ink },
  submit: { minHeight: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  submitText: { color: "#fff", fontWeight: "700" },
  toggle: { alignItems: "center", paddingVertical: 8 },
  toggleText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  message: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  error: { color: palette.danger, fontSize: 12, lineHeight: 18 },
  disabled: { opacity: 0.55 },
});
