const { withFinalizedMod } = require('expo/config-plugins');
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const { join } = require('node:path');

module.exports = function withCenteredAndroidIcon(config) {
  return withFinalizedMod(config, ['android', async mod => {
    const resources = join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
    const drawables = join(resources, 'drawable');
    const adaptive = join(resources, 'mipmap-anydpi-v26');
    await mkdir(drawables, { recursive: true });

    // The stem makes the P visually heavier at the upper left. Inset the
    // source art and shift the resulting layer slightly right and down.
    const layers = ['foreground', 'monochrome'];
    for (const layer of layers) {
      await writeFile(join(drawables, `pochette_launcher_${layer}.xml`), [
        '<inset xmlns:android="http://schemas.android.com/apk/res/android"',
        `    android:drawable="@mipmap/ic_launcher_${layer}"`,
        '    android:insetLeft="9%" android:insetRight="3%"',
        '    android:insetTop="8%" android:insetBottom="3%" />',
        '',
      ].join('\n'));
    }

    for (const name of ['ic_launcher', 'ic_launcher_round']) {
      const file = join(adaptive, name + '.xml');
      const source = await readFile(file, 'utf8');
      const updated = source.replace(/@mipmap\/ic_launcher_(foreground|monochrome)/g, '@drawable/pochette_launcher_$1');
      if (source !== updated) await writeFile(file, updated);
    }
    return mod;
  }]);
};
