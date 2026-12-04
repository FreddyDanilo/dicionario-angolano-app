import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const withAndroidGradleProperties = require('../../../plugins/android-gradle-properties.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(here, '../../..');

/**
 * Runs the plugin against a throwaway `android/` tree, the same way `expo prebuild` would.
 *
 * @param {string} contents Initial contents of `gradle.properties`.
 * @returns {Promise<string>} The file after the mod runs.
 */
async function applyTo(contents) {
  const platformProjectRoot = await mkdtemp(path.join(tmpdir(), 'gradle-props-'));
  const file = path.join(platformProjectRoot, 'gradle.properties');
  await writeFile(file, contents, 'utf8');

  const config = withAndroidGradleProperties({});
  await config.mods.android.dangerous({ modRequest: { platformProjectRoot } });

  return readFile(file, 'utf8');
}

test('substitui o heap de 2 GB pelo de 4 GB com 1 GB de Metaspace', async () => {
  const out = await applyTo('org.gradle.jvmargs=-Xmx2048m -XX:MaxMetaspaceSize=512m\n');

  assert.match(out, /^org\.gradle\.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m$/m);
  assert.doesNotMatch(out, /-Xmx2048m/);
});

test('acrescenta o heap quando o ficheiro não tem a chave', async () => {
  const out = await applyTo('android.useAndroidX=true\n');

  assert.match(out, /^org\.gradle\.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m$/m);
  assert.match(out, /^android\.useAndroidX=true$/m);
});

test('escreve o par de resource shrinking sem duplicar linhas', async () => {
  const out = await applyTo(
    'android.enableShrinkResourcesInReleaseBuilds=false\n' +
      'android.r8.optimizedResourceShrinking=false\n'
  );

  for (const key of [
    'android.enableShrinkResourcesInReleaseBuilds',
    'android.r8.optimizedResourceShrinking',
  ]) {
    assert.equal(out.match(new RegExp(`^${key}=`, 'gm')).length, 1, `${key} duplicada`);
    assert.match(out, new RegExp(`^${key}=true$`, 'm'));
  }
});

test('é idempotente: a segunda passagem não altera o ficheiro', async () => {
  /* Sem newline final, que é como o template do Expo deixa o ficheiro. */
  const once = await applyTo('android.useAndroidX=true');
  const twice = await applyTo(once);

  assert.equal(twice, once);
  for (const { key, value } of withAndroidGradleProperties.PROPERTIES) {
    assert.equal(once.match(new RegExp(`^${key}=`, 'gm')).length, 1, `${key} duplicada`);
    assert.ok(once.includes(`${key}=${value}`), `${key} em falta`);
  }
});

test('o gradle.properties commitado diz o mesmo que o plugin', async () => {
  /* A árvore commitada é o que um build local lê: não pode ficar atrás do plugin. */
  const committed = await readFile(path.join(repositoryRoot, 'android/gradle.properties'), 'utf8');

  for (const { key, value } of withAndroidGradleProperties.PROPERTIES) {
    assert.match(
      committed,
      new RegExp(`^${key.replace(/\./g, '\\.')}=${value}$`, 'm'),
      `${key} divergente do plugin`
    );
  }
});
