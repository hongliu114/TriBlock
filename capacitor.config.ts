import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.triblock.app",
  appName: "TriBlock",
  webDir: "dist",
  android: {
    allowMixedContent: false,
    backgroundColor: "#ebebeb",
  },
  plugins: {
    LocalNotifications: {
      iconColor: "#4ca318",
    },
  },
};

export default config;
