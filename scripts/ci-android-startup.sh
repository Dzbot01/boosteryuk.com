#!/usr/bin/env bash
# Publikasikan diagnostik terbatas sebagai anotasi Actions jika uji emulator gagal.
set -uo pipefail
TASK="${1:-connectedDebugAndroidTest}"
LOG="${RUNNER_TEMP:-/tmp}/android-startup-test.log"
LOGCAT="${RUNNER_TEMP:-/tmp}/android-startup-logcat.log"
cd android || exit 1
./gradlew "$TASK" --no-daemon > "$LOG" 2>&1
status=$?
cat "$LOG"
if [ "$status" -ne 0 ]; then
  adb logcat -d -v brief AndroidRuntime:E chromium:I '*:S' > "$LOGCAT" 2>/dev/null || true
  echo '::error title=Versi WebView emulator::Pemeriksaan versi WebView menyusul di log diagnostik.'
  for pkg in com.google.android.webview com.android.webview com.android.chrome; do
    info=$(adb shell dumpsys package "$pkg" 2>/dev/null | grep -m 1 'versionName=' || true)
    if [ -n "$info" ]; then
      echo "::error title=WebView emulator::$pkg $info"
    fi
  done
  python3 - "$LOG" "$LOGCAT" <<'PY'
import glob, os, re, sys, xml.etree.ElementTree as ET

secrets = [os.environ.get(k, '') for k in ('KEYSTORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD')]
def redact(text):
    for secret in secrets:
        if secret:
            text = text.replace(secret, '[REDACTED]')
    return text

def annotation(text):
    text = redact(text[:5000]).replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')
    print('::error title=Android startup diagnostics::' + text)

failures = []
for filename in glob.glob('**/build/outputs/androidTest-results/connected/**/*.xml', recursive=True):
    try:
        for failure in ET.parse(filename).iter('failure'):
            failures.append((failure.get('message') or '') + '\n' + (failure.text or '')[:1500])
    except ET.ParseError:
        pass
if failures:
    annotation('Instrumented test failures:\n' + '\n'.join(failures[:3]))
with open(sys.argv[1], errors='replace') as f:
    lines = f.read().splitlines()
# Batasi jumlah anotasi per langkah, dan jangan memenuhi kuota dengan baris task Gradle.
meaningful = [line for line in lines if not line.startswith('> Task ') and line.strip()]
annotation('Gradle output tail:\n' + '\n'.join(meaningful[-35:]))
if os.path.exists(sys.argv[2]):
    with open(sys.argv[2], errors='replace') as f:
        crash = [line for line in f if re.search(r'FATAL EXCEPTION|Caused by:|com\.boosteryuk\.app|chromium.*(SyntaxError|Uncaught|JS ERROR)', line)]
    if crash:
        annotation('Emulator crash log:\n' + ''.join(crash[-15:]))
PY
fi
exit "$status"
