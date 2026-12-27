const { withFinalizedMod } = require('expo/config-plugins');
const { copyFile, mkdir, rm, writeFile } = require('node:fs/promises');
const { join } = require('node:path');

const DENSITY_BUCKETS = [
  'drawable-mdpi',
  'drawable-hdpi',
  'drawable-xhdpi',
  'drawable-xxhdpi',
  'drawable-xxxhdpi',
];

/**
 * Replaces expo-splash-screen's pre-downscaled density PNGs (which get double-resampled
 * and look soft on 420dpi / non-integer Android screens) with a single full-resolution
 * drawable-nodpi asset wrapped in an Android inset drawable sized for Android 12+ splash.
 */
module.exports = function withCrispAndroidSplash(config) {
  return withFinalizedMod(config, [
    'android',
    async (mod) => {
      const { projectRoot, platformProjectRoot } = mod.modRequest;
      const resDir = join(platformProjectRoot, 'app', 'src', 'main', 'res');
      const drawableDir = join(resDir, 'drawable');
      const nodpiDir = join(resDir, 'drawable-nodpi');

      await mkdir(drawableDir, { recursive: true });
      await mkdir(nodpiDir, { recursive: true });

      await copyFile(
        join(projectRoot, 'assets', 'images', 'splash-icon.png'),
        join(nodpiDir, 'pochette_splash_hd.png'),
      );

      await writeFile(
        join(drawableDir, 'splashscreen_logo.xml'),
        [
          '<inset xmlns:android="http://schemas.android.com/apk/res/android"',
          '    android:drawable="@drawable/pochette_splash_hd"',
          '    android:inset="16%" />',
          '',
        ].join('\n'),
      );

      for (const bucket of DENSITY_BUCKETS) {
        await rm(join(resDir, bucket, 'splashscreen_logo.png'), { force: true });
      }

      return mod;
    },
  ]);
};
