#!/usr/bin/env bash
# Install the iOS Simulator + Android emulator + Flutter MCP gateway as a
# macOS LaunchAgent, so agents in Docker can boot iPhone simulators and
# Android emulators, build and launch Flutter apps and take screenshots on
# this Mac (docs/MOBILE.md).
#
#   scripts/install-sim-mcp-gateway.sh            # install or update, start
#   scripts/install-sim-mcp-gateway.sh uninstall  # stop and remove
#
# Reads SIM_MCP_TOKEN (and SIM_MCP_PORT, SIM_MCP_FLUTTER_BIN,
# SIM_MCP_EXTRA_PATH_MAP, PROJECTS_DIR, DOCUMENTS_DIR,
# ANDROID_HOME, JAVA_HOME, EMU_WINDOW) from docker/.env. Without ANDROID_HOME
# or JAVA_HOME it uses the environment, then `flutter config` (android-sdk,
# jdk-dir), then ~/Library/Android/sdk and /usr/libexec/java_home. Runs scripts/sim-mcp.mjs behind the same stdio → HTTP gateway
# as pen.dev, copied out of the repo. Listens on 127.0.0.1 only.
set -euo pipefail

LABEL="dev.openhands.sim-mcp-gateway"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
# No spaces: the gateway splits its server arguments on whitespace.
APP_DIR="$HOME/.openhands-sim-mcp"
LOG_DIR="$HOME/Library/Logs"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$REPO/docker/.env}"

if [ "${1:-}" = "uninstall" ]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  rm -rf "$APP_DIR"
  echo "Simulator MCP gateway removed."
  exit 0
fi

[ "$(uname)" = "Darwin" ] || { echo "macOS only (Xcode and the Simulator run here)." >&2; exit 1; }
xcrun simctl help >/dev/null 2>&1 || { echo "Xcode command line tools not found (xcode-select -p)." >&2; exit 1; }
NODE="$(command -v node || true)"
[ -n "$NODE" ] || { echo "node not found in PATH." >&2; exit 1; }
AXE="$(command -v axe || true)"

env_value() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- || true; }
FLUTTER="${SIM_MCP_FLUTTER_BIN:-$(env_value SIM_MCP_FLUTTER_BIN)}"
if [ -n "$FLUTTER" ]; then
  [[ "$FLUTTER" = /* && -f "$FLUTTER" && -x "$FLUTTER" ]] || {
    echo "SIM_MCP_FLUTTER_BIN must be an absolute path to an executable Flutter binary." >&2
    exit 1
  }
else
  FLUTTER="$(command -v flutter || true)"
fi
TOKEN="$(env_value SIM_MCP_TOKEN)"
PORT="$(env_value SIM_MCP_PORT)"
PORT="${PORT:-8932}"
[ -n "$TOKEN" ] || { echo "Set SIM_MCP_TOKEN in $ENV_FILE first." >&2; exit 1; }

# Android SDK and JDK, so the emulator tools and Gradle work from launchd.
flutter_config() {
  [ -n "$FLUTTER" ] || return 0
  "$FLUTTER" config --list 2>/dev/null | sed -n "s/^ *$1: *//p" | grep -v "(Not set)" | head -1 || true
}
ANDROID_SDK="$(env_value ANDROID_HOME)"
ANDROID_SDK="${ANDROID_SDK:-${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}}"
[ -n "$ANDROID_SDK" ] || ANDROID_SDK="$(flutter_config android-sdk)"
[ -n "$ANDROID_SDK" ] || { [ -d "$HOME/Library/Android/sdk" ] && ANDROID_SDK="$HOME/Library/Android/sdk"; }
[ -n "$ANDROID_SDK" ] && [ ! -x "$ANDROID_SDK/platform-tools/adb" ] && ANDROID_SDK=""
JDK="$(env_value JAVA_HOME)"
JDK="${JDK:-${JAVA_HOME:-}}"
[ -n "$JDK" ] || JDK="$(flutter_config jdk-dir)"
[ -n "$JDK" ] || JDK="$(/usr/libexec/java_home 2>/dev/null || true)"
[ -n "$JDK" ] && [ ! -x "$JDK/bin/java" ] && JDK=""
EMU_WINDOW="$(env_value EMU_WINDOW)"

# Container folder → host folder, the same mounts as docker/compose.yml.
host_dir() {
  local value="$1" fallback="$2"
  value="${value:-$fallback}"
  case "$value" in
    /*) ;;
    ~*) value="${value/#\~/$HOME}" ;;
    *) value="$REPO/docker/$value" ;;
  esac
  (cd "$value" 2>/dev/null && pwd) || echo "$value"
}
PATH_MAP="/projects=$(host_dir "$(env_value PROJECTS_DIR)" ./projects)"
PATH_MAP="$PATH_MAP,/documents=$(host_dir "$(env_value DOCUMENTS_DIR)" ./documents)"
EXTRA_PATH_MAP="$(env_value SIM_MCP_EXTRA_PATH_MAP)"
if [ -n "$EXTRA_PATH_MAP" ]; then
  PATH_MAP="$PATH_MAP,$EXTRA_PATH_MAP"
fi

TOOL_PATH="/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin"
[ -n "$FLUTTER" ] && TOOL_PATH="$(dirname "$FLUTTER"):$TOOL_PATH"
[ -n "$AXE" ] && TOOL_PATH="$(dirname "$AXE"):$TOOL_PATH"
xml_text() { printf '%s' "$1" | sed 's/\&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g'; }

mkdir -p "$APP_DIR" "$(dirname "$PLIST")" "$LOG_DIR"
PIXEL_DIFF_BUILD="$(mktemp -d "${TMPDIR:-/tmp}/openhands-pixel-diff.XXXXXX")"
trap 'rm -rf "$PIXEL_DIFF_BUILD"' EXIT
xcrun swiftc -O "$REPO/scripts/mobile-pixel-diff.swift" -o "$PIXEL_DIFF_BUILD/mobile-pixel-diff"
install -m 0755 "$PIXEL_DIFF_BUILD/mobile-pixel-diff" "$APP_DIR/mobile-pixel-diff"
cp "$REPO/scripts/pen-mcp-gateway.mjs" "$APP_DIR/mcp-gateway.mjs"
cp "$REPO/scripts/sim-mcp.mjs" "$APP_DIR/sim-mcp.mjs"
cp "$REPO/scripts/android-emu.mjs" "$APP_DIR/android-emu.mjs"
cp "$REPO/scripts/mobile-captures.mjs" "$APP_DIR/mobile-captures.mjs"

ANDROID_ENV=""
[ -n "$ANDROID_SDK" ] && ANDROID_ENV="$ANDROID_ENV    <key>ANDROID_HOME</key><string>$ANDROID_SDK</string>
"
[ -n "$JDK" ] && ANDROID_ENV="$ANDROID_ENV    <key>JAVA_HOME</key><string>$JDK</string>
"
[ -n "$EMU_WINDOW" ] && ANDROID_ENV="$ANDROID_ENV    <key>EMU_WINDOW</key><string>$EMU_WINDOW</string>
"

umask 077
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE</string>
    <string>$APP_DIR/mcp-gateway.mjs</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PEN_MCP_BIN</key><string>$NODE</string>
    <key>PEN_MCP_ARGS</key><string>$APP_DIR/sim-mcp.mjs</string>
    <key>PEN_MCP_TOKEN</key><string>$TOKEN</string>
    <key>PEN_MCP_PORT</key><string>$PORT</string>
    <key>PEN_MCP_HOST</key><string>127.0.0.1</string>
    <key>PEN_MCP_TIMEOUT_MS</key><string>1800000</string>
    <key>PEN_MCP_RESUME_IDLE</key><string>true</string>
    <key>SIM_MCP_PATH_MAP</key><string>$(xml_text "$PATH_MAP")</string>
    <key>SIM_MCP_PIXEL_DIFF_BIN</key><string>$(xml_text "$APP_DIR/mobile-pixel-diff")</string>
    <key>FLUTTER_BIN</key><string>$(xml_text "$FLUTTER")</string>
    <key>PATH</key><string>$(xml_text "$TOOL_PATH")</string>
    <key>HOME</key><string>$HOME</string>
$ANDROID_ENV  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <!-- Emulators started by emu_boot keep running when the gateway restarts. -->
  <key>AbandonProcessGroup</key><true/>
  <key>StandardOutPath</key><string>$LOG_DIR/sim-mcp-gateway.log</string>
  <key>StandardErrorPath</key><string>$LOG_DIR/sim-mcp-gateway.log</string>
</dict>
</plist>
PLIST
chmod 600 "$PLIST"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
# Right after a bootout, bootstrap can fail with "5: Input/output error"
# while launchd finishes unloading; retry a few times.
for attempt in 1 2 3 4 5; do
  launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null && break
  [ "$attempt" = 5 ] && { launchctl bootstrap "gui/$(id -u)" "$PLIST"; exit 1; }
  sleep 1
done
ok=""
for _ in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then ok=1; break; fi
  sleep 0.5
done
if [ -n "$ok" ]; then
  echo "Simulator MCP gateway running on http://127.0.0.1:$PORT/mcp (log: $LOG_DIR/sim-mcp-gateway.log)"
  echo "Shared folders: $PATH_MAP"
  [ -n "$FLUTTER" ] || echo "Note: flutter not found in PATH; flutter_run_ios and flutter_cmd won't work." >&2
  [ -n "$AXE" ] || echo "Note: AXe not found; sim_ui (tap/swipe/type) needs: brew install cameroncooke/axe/axe" >&2
  if [ -n "$ANDROID_SDK" ]; then echo "Android SDK: $ANDROID_SDK"; else echo "Note: Android SDK not found; set ANDROID_HOME in $ENV_FILE for the emu_* tools." >&2; fi
  if [ -n "$JDK" ]; then echo "JDK: $JDK"; else echo "Note: no JDK found; set JAVA_HOME in $ENV_FILE for flutter_run_android." >&2; fi
else
  echo "Installed, but the health check failed; see $LOG_DIR/sim-mcp-gateway.log" >&2
  exit 1
fi
