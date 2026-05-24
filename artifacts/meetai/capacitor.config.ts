import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.meetai.app",
  appName: "MeetAI",
  webDir: "dist/public",
  server: {
    androidScheme: "https",
    // For live reload during development only — remove for production builds:
    // url: "http://YOUR_LOCAL_IP:18997",
    // cleartext: true,
  },
  plugins: {
    Permissions: {
      // Android runtime permissions
    },
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: "always",
    scrollEnabled: true,
  },
};

export default config;
