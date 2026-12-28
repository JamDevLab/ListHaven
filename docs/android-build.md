# Building the Android app

The APK is a Capacitor build of the web app (`android/`). You need JDK 21 and the Android SDK command-line tools; Gradle downloads the rest (platform, build tools) on the first build.

## Install the Android SDK (once, Ubuntu / WSL)

1. Copy the link of "Command line tools only → Linux" from https://developer.android.com/studio#command-line-tools-only, then:

   ```bash
   sudo apt install -y unzip
   mkdir -p ~/Android/Sdk/cmdline-tools && cd ~/Android/Sdk/cmdline-tools
   wget <the copied link> -O tools.zip
   unzip tools.zip && mv cmdline-tools latest && rm tools.zip
   ```

2. Add to `~/.bashrc` and open a new shell:

   ```bash
   export ANDROID_HOME=$HOME/Android/Sdk
   export PATH=$PATH:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools
   ```

3. Accept the licenses and install the platform tools:

   ```bash
   yes | sdkmanager --licenses
   sdkmanager "platform-tools"
   ```

Check: `sdkmanager --version` prints a version, `echo $ANDROID_HOME` prints the path.

## Build a debug APK

```bash
cd frontend
npm run build
npx cap sync android
cd ../android && ./gradlew assembleDebug :app:testDebugUnitTest
```

The APK is `android/app/build/outputs/apk/debug/app-debug.apk`. Copy it to the phone and open it (allow "install unknown apps" for the file manager once).

## Release key

Releases are signed with one key that never changes: Android installs an update only when the key is the same. Create it once, outside the repository, and keep a copy in a safe place:

```bash
keytool -genkeypair -v -keystore ~/keys/listhaven-release.jks -storetype PKCS12 -alias listhaven -keyalg EC -groupname secp256r1 -validity 10000
```

The release workflow reads it from the repository secrets `SIGNING_KEYSTORE_BASE64` (output of `base64 -w0 ~/keys/listhaven-release.jks`) and `SIGNING_STORE_PASSWORD`. For a signed build at home, set `SIGNING_KEYSTORE`, `SIGNING_STORE_PASSWORD`, `SIGNING_KEY_ALIAS` and `SIGNING_KEY_PASSWORD` and run `./gradlew assembleRelease`.

A release APK cannot be installed over a debug build (other key): uninstall the debug app first. Save a backup first (Options → Backup and import) or sign in to an account, or its local lists are lost.

## Reminders on the phone

The app schedules local notifications with `@capacitor/local-notifications` (they fire offline). Notes for testing:

- Android 13+ needs the notification permission. The app asks for it when a due date is set; Options → Reminders has a button too.
- Reminders of the next 7 days are handed to Android (at most 200). Without an account, a phone on which the app is not opened for a week goes silent after that.
- Reminders are not exact, so the app does not ask for "Alarms & reminders". Android delivers them within about ten minutes. When the phone lies unused (Doze) or saves battery, it can take up to an hour or longer.

## Share menu and background sync

Both open the web app's own files in a second WebView (`HostedPage.java`) with the app's origin, so they use the same database and the same sync code. The pages are in `frontend/src/native/`.

The background sync is an Android job (`SyncJob.java`). To run it at once on a connected phone, sign in, leave the app and enter:

```bash
adb shell cmd jobscheduler run -f de.jamdevlab.listhaven 1
```

Some manufacturers stop background jobs of apps that are not excluded from battery optimization.
