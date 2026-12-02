// Nama aplikasi yang terlihat di launcher dan activity harus konsisten.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(path, 'utf8');
const strings = read('android/app/src/main/res/values/strings.xml');
const manifest = read('android/app/src/main/AndroidManifest.xml');
const config = read('capacitor.config.ts');
assert.match(strings, /<string name="app_name">Boosteryuk<\/string>/);
assert.match(strings, /<string name="title_activity_main">Boosteryuk<\/string>/);
assert.match(manifest, /<application\b[^>]*android:label="@string\/app_name"/s);
assert.match(manifest, /<activity\b[^>]*android:label="@string\/title_activity_main"/s);
assert.match(config, /appName:\s*'Boosteryuk'/);
assert.match(config, /appId:\s*'com\.boosteryuk\.app'/);
assert.match(read('android/app/build.gradle'), /applicationId\s+"com\.boosteryuk\.app"/);
console.log('PASS: nama aplikasi Boosteryuk pada launcher, activity, dan Capacitor; applicationId tetap.');
