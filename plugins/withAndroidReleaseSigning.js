const { withAppBuildGradle } = require('@expo/config-plugins');

const SIGNING_MARKER = '// POCHETTE_RELEASE_SIGNING';

const RELEASE_SIGNING_BLOCK = `
${SIGNING_MARKER}
def pochetteKeystoreProps = new Properties()
def pochetteKeystoreCandidates = [
    rootProject.file('keystore.properties'),
    new File(System.getProperty('user.home'), '.pochette-keystore/keystore.properties'),
]
def pochetteKeystoreFile = pochetteKeystoreCandidates.find { it.exists() }
if (pochetteKeystoreFile != null) {
    pochetteKeystoreFile.withInputStream { pochetteKeystoreProps.load(it) }
}
def pochetteStoreFile = findProperty('POCHETTE_UPLOAD_STORE_FILE') ?: System.getenv('POCHETTE_UPLOAD_STORE_FILE') ?: pochetteKeystoreProps.getProperty('storeFile')
def pochetteStorePassword = findProperty('POCHETTE_UPLOAD_STORE_PASSWORD') ?: System.getenv('POCHETTE_UPLOAD_STORE_PASSWORD') ?: pochetteKeystoreProps.getProperty('storePassword')
def pochetteKeyAlias = findProperty('POCHETTE_UPLOAD_KEY_ALIAS') ?: System.getenv('POCHETTE_UPLOAD_KEY_ALIAS') ?: pochetteKeystoreProps.getProperty('keyAlias')
def pochetteKeyPassword = findProperty('POCHETTE_UPLOAD_KEY_PASSWORD') ?: System.getenv('POCHETTE_UPLOAD_KEY_PASSWORD') ?: pochetteKeystoreProps.getProperty('keyPassword')
def pochetteHasReleaseSigning = Boolean.valueOf(pochetteStoreFile && pochetteStorePassword && pochetteKeyAlias && pochetteKeyPassword)
`;

/**
 * Configures Android release signing from external keystore.properties or env/Gradle properties
 * (never committed to Git). Falls back to debug signing only for local APK builds or when
 * `-PallowDebugSigning` is explicitly passed; refuses unsigned/debug-signed Play Store bundles.
 */
module.exports = function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;
    if (contents.includes(SIGNING_MARKER)) {
      return mod;
    }

    contents = contents.replace(
      'android {',
      `${RELEASE_SIGNING_BLOCK}\nandroid {`,
    );

    contents = contents.replace(
      /signingConfigs\s*\{\s*debug\s*\{([\s\S]*?)\}\s*\}/,
      `signingConfigs {
        debug {$1}
        release {
            if (pochetteHasReleaseSigning) {
                storeFile file(pochetteStoreFile)
                storePassword pochetteStorePassword
                keyAlias pochetteKeyAlias
                keyPassword pochetteKeyPassword
            }
        }
    }`,
    );

    contents = contents.replace(
      /release\s*\{([\s\S]*?)signingConfig signingConfigs\.debug/,
      `release {$1signingConfig pochetteHasReleaseSigning ? signingConfigs.release : signingConfigs.debug`,
    );

    contents += `
gradle.taskGraph.whenReady { taskGraph ->
    def buildingPlayBundle = taskGraph.allTasks.any { it.path == ':app:bundleRelease' }
    if (buildingPlayBundle && !pochetteHasReleaseSigning && !project.hasProperty('allowDebugSigning')) {
        throw new GradleException(
            'Release signing credentials are required for :app:bundleRelease. ' +
            'Configure ~/.pochette-keystore/keystore.properties or POCHETTE_UPLOAD_* env vars ' +
            '(see docs/GOOGLE-PLAY-LAUNCH.md). Pass -PallowDebugSigning only for local dry-run verification.'
        )
    }
}
`;

    mod.modResults.contents = contents;
    return mod;
  });
};
