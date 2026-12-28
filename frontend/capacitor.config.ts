import type { CapacitorConfig } from '@capacitor/cli'

// The Android app: the built web app inside an APK, served from https://localhost (see src/app/server.ts).
const config: CapacitorConfig = {
  appId: 'de.jamdevlab.listhaven',
  appName: 'ListHaven',
  webDir: 'dist',
  android: { path: '../android' },
}

export default config
