const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

/**
 * Pins the Gradle properties the Expo template does not write in `android/gradle.properties`.
 *
 * 1. The Gradle daemon JVM heap, at 4 GB, with 1 GB of Metaspace.
 *
 *    The release build runs R8 with minification and the `proguard-android-optimize.txt`
 *    preset, which holds every class and the whole call graph in memory at once. On the
 *    template default (`-Xmx2048m -XX:MaxMetaspaceSize=512m`) the minifier task dies with
 *    `java.lang.OutOfMemoryError: Metaspace`, takes the daemon down with it, and Gradle only
 *    reports "Could not receive a message from the daemon" — which EAS then mislabels as a
 *    credentials problem.
 *
 * 2. `android.enableShrinkResourcesInReleaseBuilds=true` together with
 *    `android.r8.optimizedResourceShrinking=true`.
 *
 *    Without the second, resource shrinking runs as a separate pass after R8 and keeps, out of
 *    caution, anything reachable through `Resources.getIdentifier(...)`. With it (AGP 8.5+), R8
 *    shrinks code and resources against one reference graph, so a resource only reached from
 *    removed code goes too. It needs `shrinkResources`, which the first flag turns on; the pair
 *    is written together so a half-applied state cannot ship. The failure mode to watch is a
 *    resource looked up by a string name disappearing from the release build.
 *
 * `expo-build-properties` is where the heap ought to live, but the version this project pins has
 * no `extraGradleProperties` support, so the values cannot be expressed through `app.json` alone.
 * The heap was hand-edited into the committed `android/gradle.properties`, which holds only until
 * the next `expo prebuild`: that command regenerates the file with the template defaults and
 * nothing in the repository would show the setting had ever been there.
 *
 * Written as a plugin, and not only as an edit to the committed file, because that tree is
 * generated: the plugin re-applies the lines after every prebuild. Each key is replaced in place
 * when the file already has it and appended otherwise, so running it twice never duplicates a line.
 *
 * Applied after `expo-build-properties`, like the other Android plugins here.
 */

const PROPERTIES = [
  { key: 'org.gradle.jvmargs', value: '-Xmx4096m -XX:MaxMetaspaceSize=1024m' },
  { key: 'org.gradle.caching', value: 'true' },
  { key: 'org.gradle.workers.max', value: '8' },
  { key: 'org.gradle.configureondemand', value: 'true' },
  { key: 'android.enableShrinkResourcesInReleaseBuilds', value: 'true' },
  { key: 'android.r8.optimizedResourceShrinking', value: 'true' },
];

const escapeRegExp = (input) => input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const applyProperties = (contents) =>
  PROPERTIES.reduce((current, { key, value }) => {
    const line = `${key}=${value}`;
    const pattern = new RegExp(`^${escapeRegExp(key)}=.*$`, 'm');

    if (pattern.test(current)) {
      return current.replace(pattern, line);
    }

    const separator = current.length > 0 && !current.endsWith('\n') ? '\n' : '';
    return `${current}${separator}${line}\n`;
  }, contents);

const withAndroidGradleProperties = (config) => {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const gradleProperties = path.join(
        config.modRequest.platformProjectRoot,
        'gradle.properties'
      );

      const contents = await fs.promises.readFile(gradleProperties, 'utf8');
      const updated = applyProperties(contents);

      if (updated !== contents) {
        await fs.promises.writeFile(gradleProperties, updated, 'utf8');
      }

      return config;
    },
  ]);
};

module.exports = withAndroidGradleProperties;
module.exports.PROPERTIES = PROPERTIES;
