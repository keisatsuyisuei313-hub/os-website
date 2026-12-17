import type { ReactNode, RefObject } from "react";
import { ScrollView, StyleSheet, View, type NativeSyntheticEvent, type NativeScrollEvent, type ScrollViewInstance, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { palette } from "../theme";
import { ShopHeader } from "./ShopHeader";

export function Page({
  children,
  contentStyle,
  scrollRef,
  onScroll,
}: {
  children: ReactNode;
  contentStyle?: ViewStyle;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}) {
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.safe}>
      <ShopHeader />
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, contentStyle]}
        onScroll={onScroll}
        scrollEventThrottle={onScroll ? 16 : 0}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  content: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 44 },
});
