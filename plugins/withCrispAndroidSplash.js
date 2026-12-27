const { withFinalizedMod } = require('expo/config-plugins');
const { copyFile, mkdir, rm } = require('node:fs/promises');
const { join } = require('node:path');

const DENSITY_BUCKETS = [
  'drawable-mdpi',
  'drawable-hdpi',
  'drawable-xhdpi',
  'drawable-xxhdpi',
  'drawable-xxxhdpi',
];

/**
 * Replaces expo-splash-screen's raster density PNGs (which get resampled and look
 * blurry or jagged on 420dpi / non-integer Android screens) with a pure Android
 * VectorDrawable (288dp viewport, 116dp centered P mark) rendered natively at
 * full hardware pixel sharpness on every screen density.
 */
module.exports = function withCrispAndroidSplash(config) {
  return withFinalizedMod(config, [
    'android',
    async (mod) => {
      const { projectRoot, platformProjectRoot } = mod.modRequest;
      const resDir = join(platformProjectRoot, 'app', 'src', 'main', 'res');
      const drawableDir = join(resDir, 'drawable');

      await mkdir(drawableDir, { recursive: true });

      await copyFile(
        join(projectRoot, 'assets', 'pochette_splash_vector.xml'),
        join(drawableDir, 'splashscreen_logo.xml'),
      );

      await rm(join(resDir, 'drawable-nodpi', 'pochette_splash_hd.png'), { force: true });
      for (const bucket of DENSITY_BUCKETS) {
        await rm(join(resDir, bucket, 'splashscreen_logo.png'), { force: true });
      }

      return mod;
    },
  ]);
};
