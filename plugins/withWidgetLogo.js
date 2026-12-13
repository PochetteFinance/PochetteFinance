const { withDangerousMod, withProjectBuildGradle } = require('expo/config-plugins');
const { copyFile, mkdir } = require('node:fs/promises');
const path = require('node:path');

module.exports = function withWidgetLogo(config) {
  config = withDangerousMod(config, ['android', async (config) => {
    const { projectRoot, platformProjectRoot } = config.modRequest;
    const drawableDir = path.join(platformProjectRoot, 'app', 'src', 'main', 'res', 'drawable-nodpi');
    await mkdir(drawableDir, { recursive: true });
    await copyFile(path.join(projectRoot, 'assets', 'pochette_mic.xml'), path.join(drawableDir, 'pochette_mic.xml'));
    await copyFile(
      path.join(projectRoot, 'assets', 'images', 'pochette-mark.png'),
      path.join(drawableDir, 'pochette_widget_logo.png'),
    );
    return config;
  }]);

  return withProjectBuildGradle(config, (config) => {
    const marker = '// Pochette widget layout inputs';
    if (!config.modResults.contents.includes(marker)) {
      // The Expo SDK 58 task tracks the registry config but omits the layout files it loads.
      config.modResults.contents += `
${marker}
project(":expo-widgets").tasks.configureEach { task ->
    if (task.name == "generateExpoWidgetsLayoutRegistry") {
        task.inputs.files(rootProject.fileTree("../src/widgets") {
            include "**/*.ts", "**/*.tsx"
        })
    }
}
`;
    }
    return config;
  });
};
