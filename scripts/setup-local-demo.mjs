#!/usr/bin/env node
/**
 * Ensures local Firebase placeholder config files exist after a fresh `git clone`.
 *
 * - Never overwrites existing real `google-services.json` or `GoogleService-Info.plist` files.
 * - Allows `npm run android`, `npm run ios`, `npm start`, and `npm run verify`
 *   to work immediately out of the box without any external Firebase account.
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const COPIES = [
  {
    src: "config/templates/google-services.mock.json",
    dest: "google-services.json",
  },
  {
    src: "config/templates/google-services.mock.json",
    dest: "android/app/google-services.json",
  },
  {
    src: "config/templates/GoogleService-Info.mock.plist",
    dest: "GoogleService-Info.plist",
  },
  {
    src: "config/templates/GoogleService-Info.mock.plist",
    dest: "ios/Dicionarioangolano/GoogleService-Info.plist",
  },
];

let created = 0;

for (const { src, dest } of COPIES) {
  const srcPath = join(ROOT, src);
  const destPath = join(ROOT, dest);

  if (!existsSync(srcPath) || existsSync(destPath)) {
    continue;
  }

  mkdirSync(dirname(destPath), { recursive: true });
  copyFileSync(srcPath, destPath);
  created += 1;
}

if (created > 0) {
  console.log(
    `[setup:local] Created ${created} mock Firebase config file(s) for local development.`,
  );
}
