import type { ConfigPlugin } from "@expo/config-plugins";
import { AndroidConfig, withAndroidManifest, withDangerousMod } from "@expo/config-plugins";
import type { ConfigContext, ExpoConfig } from "expo/config";
import fs from "node:fs";
import path from "node:path";

import { ENVIRONMENTS, resolveAppEnv } from "./config/environments";

const appEnv = resolveAppEnv(process.env.APP_ENV);
const env = ENVIRONMENTS[appEnv];

const APP_VERSION = "2.0.0";

const existsInProject = (relativePath: string) => fs.existsSync(path.resolve(__dirname, relativePath));

const resolveWithFallback = (candidatePath: string, fallbackPath: string) =>
  existsInProject(candidatePath) ? candidatePath : fallbackPath;

const icon = resolveWithFallback(env.iconPath, ENVIRONMENTS.production.iconPath);
const notificationLargeIcon = "./assets/images/logo.png";
const adaptiveIconForeground = resolveWithFallback(
  env.adaptiveIconForegroundPath,
  ENVIRONMENTS.production.adaptiveIconForegroundPath,
);

// Shown in the in-app update popup. Every EAS Update carries this config, so
// the installed app reads the notes of a new OTA before downloading it.
// Edit release-notes.json before each release (merge to main).
const readReleaseNotes = () => {
  try {
    return JSON.parse(fs.readFileSync(path.resolve(__dirname, "release-notes.json"), "utf8")) as unknown;
  } catch {
    return undefined;
  }
};

const googleServicesFile = existsInProject(env.googleServicesFile) ? env.googleServicesFile : undefined;

if (!googleServicesFile) {
  console.warn(
    `[app.config.ts] Missing ${env.googleServicesFile} — push notifications (FCM) will be disabled for ` +
      `"${env.androidPackage}" until a Firebase Android app is registered for that package and its ` +
      `google-services.json is placed at ${env.googleServicesFile}.`,
  );
}

// Native Google sign-in. iOS opens Google's sheet through a URL scheme that is the
// reversed iOS OAuth client ID; Android needs no native config. Until the iOS client
// ID is set the plugin is left out, so builds keep working (the app then explains
// Google sign-in isn't available on iOS).
const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
const googleIosUrlScheme = googleIosClientId
  ? `com.googleusercontent.apps.${googleIosClientId.replace(/\.apps\.googleusercontent\.com$/, "")}`
  : undefined;

const withSalonOxLargeNotificationIcon: ConfigPlugin = (config) => {
  const resourceName = "notification_large_icon";
  const metaDataName = "expo.modules.notifications.large_notification_icon";

  config = withAndroidManifest(config, (config) => {
    const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(
      mainApplication,
      metaDataName,
      `@drawable/${resourceName}`,
      "resource",
    );

    return config;
  });

  config = withDangerousMod(config, [
    "android",
    async (config) => {
      const sourcePath = path.resolve(config.modRequest.projectRoot, notificationLargeIcon);
      const destinationDirectory = path.join(
        config.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
        "drawable-nodpi",
      );
      const destinationPath = path.join(destinationDirectory, `${resourceName}.png`);

      await fs.promises.mkdir(destinationDirectory, { recursive: true });
      await fs.promises.copyFile(sourcePath, destinationPath);

      return config;
    },
  ]);

  return config;
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const expoConfig: ExpoConfig = {
    ...config,
    owner: "adityaaas-team",
    name: env.appName,
    slug: "SalonOX",
    version: APP_VERSION,
    orientation: "default",
    icon,
    scheme: env.scheme,
    userInterfaceStyle: "automatic",
    updates: {
      url: "https://u.expo.dev/f049c562-d124-4c6d-a1be-a4405a64d9ec",
    },
    runtimeVersion: `${appEnv}-${APP_VERSION}-product-scanner-v1`,
    ios: {
      ...config.ios,
      icon,
      bundleIdentifier: env.iosBundleIdentifier,
      // Without this an iPad runs the iPhone build in compatibility mode: a
      // phone-shaped window scaled up, letterboxed, with blurry text. The app
      // only gets the iPad's real screen once it declares iPad support, and
      // TabletFrame keeps the content column readable at that size.
      supportsTablet: true,
    },
    android: {
      ...config.android,
      package: env.androidPackage,
      adaptiveIcon: {
        backgroundColor: "#FAFBFA",
        foregroundImage: adaptiveIconForeground,
        backgroundImage: "./assets/images/android-launcher-background.png",
      },
      // Edge-to-edge (SDK 54 default) must stay ON. Turning it off made
      // Android reserve opaque status/navigation bars painted with the flat
      // theme colour (#F6F7FA), which does not match the Pearl gradient — so
      // release builds showed a pale strip under the tab bar and an unmerged
      // band behind the status bar, while dev clients (built before the flag)
      // looked correct. The tab bar already offsets itself by
      // insets.bottom (AppTabLayout) and screens use SafeAreaView/
      // useSafeAreaInsets, so content stays clear of both bars.
      // Android 15+ forces edge-to-edge for targetSdk 35+ regardless.
      predictiveBackGestureEnabled: false,
      softwareKeyboardLayoutMode: "resize",
      permissions: [
        "android.permission.ACCESS_COARSE_LOCATION",
        "android.permission.ACCESS_FINE_LOCATION",
        "android.permission.POST_NOTIFICATIONS",
      ],
      // expo-screen-capture ships READ_MEDIA_IMAGES in its own manifest. It
      // needs that only for addScreenshotListener, which this app never calls
      // (useBlockScreenCapture only prevents/allows capture). Google Play
      // treats it as photo and video access and rejects every upload with HTTP
      // 403 until a Photo and Video Permissions declaration is filed, so the
      // permission is stripped from the merged manifest instead.
      blockedPermissions: [
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_MEDIA_VIDEO",
      ],
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    web: {
      output: "static",
      favicon: "./assets/images/favicon.png",
    },
    plugins: [
      "expo-router",
      [
        // R8 is off by default in the Expo Android template, so every release
        // AAB shipped unobfuscated and Play Console reported "DEX code
        // optimization is below our threshold — Obfuscation (1%)". Turning
        // minify on lets R8 shrink and rename the app and its libraries.
        // Resource shrinking is deliberately left off: it strips drawables
        // that are only reached by name (notification and launcher icons),
        // and it is not what the Play warning measures.
        "expo-build-properties",
        {
          android: {
            enableMinifyInReleaseBuilds: true,
          },
        },
      ],
      ["expo-camera", { cameraPermission: "Allow SalonOX to scan product barcodes and recognize product packaging for inventory audits.", recordAudioAndroid: false }],
      ["expo-secure-store", { configureAndroidBackup: true, faceIDPermission: false }],
      "./plugins/with-launcher-logo-padding",
      "./plugins/with-plain-launch-screen",
      [
        "expo-location",
        {
          locationWhenInUsePermission:
            "Allow SalonOX to use your location to detect your salon address and to record your attendance check-in and check-out.",
        },
      ],
      [
        "expo-splash-screen",
        {
          backgroundColor: "#f8f7fc",
          dark: {
            backgroundColor: "#f8f7fc",
          },
        },
      ],
      [
        "expo-image-picker",
        {
          photosPermission: "Allow SalonOX to access your photos so you can set a profile picture and send photos in WhatsApp chats.",
          cameraPermission: "Allow SalonOX to use your camera so you can take a profile picture and send photos in WhatsApp chats.",
        },
      ],
      [
        "expo-contacts",
        {
          contactsPermission: "Allow SalonOX to access your contacts so you can import them as clients.",
        },
      ],
      "@react-native-community/datetimepicker",
      ...(googleIosUrlScheme
        ? [["@react-native-google-signin/google-signin", { iosUrlScheme: googleIosUrlScheme }] as [string, { iosUrlScheme: string }]]
        : []),
      [
        "expo-notifications",
        {
          icon: "./assets/images/notification-icon.png",
          color: "#2f80ed",
          defaultChannel: "salonox",
          enableBackgroundRemoteNotifications: true,
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
    },
    extra: {
      ...config.extra,
      router: {},
      appEnv,
      releaseNotes: readReleaseNotes(),
      eas: {
        projectId: "f049c562-d124-4c6d-a1be-a4405a64d9ec",
      },
    },
  };

  return withSalonOxLargeNotificationIcon(expoConfig) as ExpoConfig;
};
