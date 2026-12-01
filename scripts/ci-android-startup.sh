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
  adb logcat -d -v brief AndroidRuntime:E chromium:E '*:S' > "$LOGCAT" 2>/dev/null || true
  python3 - "$LOG" "$LOGCAT" <<'PY'
import glob, os, re, sys, xml.etree.ElementTree as ET

secrets = [os.environ.get(k, '') for k in ('KEYSTORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD')]
def redact(text):
    for secret in secrets:
        if secret:
            text = text.replace(secret, '[REDACTED]')
    return text

def annotation(text):
    text = redact(text[:1200]).replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')
    print('::error title=Android startup diagnostics::' + text)

for filename in glob.glob('app/build/outputs/androidTest-results/connected/**/*.xml', recursive=True):
    try:
        for failure in ET.parse(filename).iter('failure'):
            annotation((failure.get('message') or '') + '\n' + (failure.text or '')[:1000])
    except ET.ParseError:
        pass
with open(sys.argv[1], errors='replace') as f:
    lines = f.read().splitlines()
matched = [line for line in lines if re.search(r'(^.*\.java:\d+: error:|^FAILURE:|^\* What went wrong:|^> | FAILED$| tests? completed|^.*Exception:)', line)]
for line in matched[-20:]:
    annotation(line)
if os.path.exists(sys.argv[2]):
    with open(sys.argv[2], errors='replace') as f:
        crash = [line for line in f if re.search(r'FATAL EXCEPTION|Caused by:|com\.boosteryuk\.app|chromium.*(SyntaxError|Uncaught)', line)]
    for line in crash[-15:]:
        annotation(line.strip())
PY
fi
exit "$status"
