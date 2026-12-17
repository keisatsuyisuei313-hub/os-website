import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: process.env.EXPO_PUBLIC_STORE_NAME || "Small Shop",
  slug: "small-shop",
  version: "1.0.0",
  platforms: ["ios", "android"],
  orientation: "portrait",
  scheme: process.env.EXPO_PUBLIC_APP_SCHEME || "smallshop",
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: true,
    bundleIdentifier: process.env.EXPO_PUBLIC_IOS_BUNDLE_ID || "com.example.smallshop",
  },
  android: {
    package: process.env.EXPO_PUBLIC_ANDROID_PACKAGE || "com.example.smallshop",
  },
  plugins: [
    [
      "expo-image-picker",
      {
        photosPermission: "Allow $(PRODUCT_NAME) to choose product photos.",
        cameraPermission: false,
      },
    ],
  ],
  extra: {
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    storeUrl: process.env.EXPO_PUBLIC_STORE_URL,
  },
};

export default config;
