const { withAndroidManifest, withAppBuildGradle, withDangerousMod, withGradleProperties, withProjectBuildGradle } = require('expo/config-plugins');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');

const preview = () => process.env.POCHETTE_APP_FUNCTIONS === '1';
const namespace = 'http://schemas.android.com/apk/res/android';
const marker = '// Pochette AppFunctions preview';

function putMetadata(parent, type, attributes) {
  parent[type] = [...(parent[type] ?? []).filter(item => item.$['android:name'] !== attributes['android:name']), { $: attributes }];
}

module.exports = function withAssistantShortcuts(config) {
  config = withGradleProperties(config, (mod) => {
    const key = 'expo.inlineModules.watchedDirectories';
    // This directory contains Swift only. The Android SDK 58 task would pass
    // its quoted path list through Windows process argument parsing.
    mod.modResults = mod.modResults.filter(item => item.type !== 'property' || item.key !== key);
    mod.modResults.push({ type: 'property', key, value: '[]' });
    return mod;
  });
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application[0];
    const main = app.activity.find(activity => activity['intent-filter']?.some(filter =>
      filter.action?.some(action => action.$['android:name'] === 'android.intent.action.MAIN')));
    if (!main) throw new Error('Pochette launcher activity not found');
    putMetadata(main, 'meta-data', { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/pochette_assistant_shortcuts' });
    app.service = (app.service ?? []).filter(service => service.$['android:name'] !== 'com.pochette.assistants.PochetteAppFunctionService');
    app.property = (app.property ?? []).filter(property => property.$['android:name'] !== 'android.app.appfunctions.app_metadata');
    if (preview()) {
      app.service.push({
        $: { 'android:name': 'com.pochette.assistants.PochetteAppFunctionService',
          'android:permission': 'android.permission.BIND_APP_FUNCTION_SERVICE', 'android:exported': 'true' },
        property: [
          { $: { 'android:name': 'android.app.appfunctions.schema', 'android:value': 'app_functions_schema.xsd' } },
          { $: { 'android:name': 'android.app.appfunctions.v2', 'android:value': 'pochette_app_functions.xml' } },
        ],
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.app.appfunctions.AppFunctionService' } }] }],
      });
      putMetadata(app, 'property', { 'android:name': 'android.app.appfunctions.app_metadata', 'android:resource': '@xml/pochette_app_metadata' });
    }
    return mod;
  });
  config = withDangerousMod(config, ['android', async (mod) => {
    const root = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
    const packageName = mod.android.package;
    const items = [['voice', 'Voice'], ['expense', 'Add expense'], ['spending', 'Spending'], ['activity', 'Activity']];
    await Promise.all(['xml', 'values'].map(dir => mkdir(path.join(root, dir), { recursive: true })));
    await writeFile(path.join(root, 'xml', 'pochette_assistant_shortcuts.xml'), `<shortcuts xmlns:android="${namespace}">
${items.map(([id]) => `  <shortcut android:shortcutId="pochette_${id}" android:enabled="true"
      android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/pochette_shortcut_${id}">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="${packageName}"
        android:targetClass="${packageName}.MainActivity" android:data="pochette://assistant-action?action=${id}" />
  </shortcut>`).join('\n')}
</shortcuts>
`);
    await writeFile(path.join(root, 'values', 'pochette_assistant_shortcuts.xml'), `<resources>
${items.map(([id, title]) => `  <string name="pochette_shortcut_${id}">${title}</string>`).join('\n')}
</resources>
`);
    await writeFile(path.join(root, 'xml', 'pochette_app_metadata.xml'),
      '<AppFunctionAppMetadata xmlns:appfn="http://schemas.android.com/apk/androidx.appfunctions" appfn:instructions="Open Pochette for review. All amounts and results stay in the app. Transfers are local ledger movements. Never report a transaction as saved."/>\n');
    return mod;
  }]);
  config = withProjectBuildGradle(config, (mod) => {
    const contents = mod.modResults.contents.replace(/^.*\/\/ Pochette AppFunctions preview\r?\n/gm, '');
    mod.modResults.contents = preview()
      ? contents.replace('    classpath(\'com.android.tools.build:gradle\')',
        `    classpath('com.google.devtools.ksp:symbol-processing-gradle-plugin:2.3.6') ${marker}\n    classpath('com.android.tools.build:gradle')`)
      : contents;
    return mod;
  });
  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents.split(marker)[0].trimEnd();
    const localRelease = "if (project.hasProperty('pochetteLocalRelease')) { applicationIdSuffix '.localrelease' }";
    if (!contents.includes(localRelease)) {
      contents = contents.replace(/(buildTypes\s*\{[\s\S]*?\brelease\s*\{)/, `$1\n            ${localRelease}`);
    }
    if (process.env.POCHETTE_ANDROID_SIDE_BY_SIDE === '1') {
      const defaultConfig = /defaultConfig\s*\{/;
      if (!defaultConfig.test(contents)) throw new Error('Could not configure the Pochette side-by-side Android ID');
      contents = contents.replace(defaultConfig, "defaultConfig {\n        applicationIdSuffix '.preview'");
    }
    mod.modResults.contents = preview() ? contents + `

${marker}
apply plugin: 'com.google.devtools.ksp'
android.sourceSets.main.java.srcDir(rootProject.file('../native/android-assistants'))
dependencies {
    implementation project(':pochette-voice')
    implementation 'androidx.appfunctions:appfunctions:1.0.0-rc01'
    ksp 'androidx.appfunctions:appfunctions-compiler:1.0.0-rc01'
}
` : contents + '\n';
    return mod;
  });
};
