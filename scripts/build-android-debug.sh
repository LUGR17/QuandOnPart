#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TOOLS_DIR="${QUANDONPART_TOOLS_DIR:-$HOME/workspace/tools/quandonpart-android}"

export JAVA_HOME="${JAVA_HOME:-$TOOLS_DIR/jdk-21}"
export ANDROID_HOME="${ANDROID_HOME:-$TOOLS_DIR/android-sdk}"
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
export GRADLE_USER_HOME="${GRADLE_USER_HOME:-$TOOLS_DIR/gradle-home}"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"

if [[ ! -x "$JAVA_HOME/bin/java" ]]; then
  echo "JDK 21 introuvable dans $JAVA_HOME" >&2
  exit 1
fi

if [[ ! -f "$ANDROID_HOME/platforms/android-36/android.jar" ]]; then
  echo "SDK Android 36 introuvable dans $ANDROID_HOME" >&2
  exit 1
fi

mkdir -p "$GRADLE_USER_HOME"
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > "$PROJECT_DIR/android/local.properties"

cd "$PROJECT_DIR"
npm run build
npx cap sync android
cd android

# Dans l'environnement Muse, les processus Java ne peuvent pas ouvrir
# directement les connexions TCP du démon Gradle ni télécharger les
# dépendances Maven. On force donc Gradle à rester dans le processus client
# (options JVM identiques à celles du démon) et, si un dépôt Maven local
# pré-téléchargé existe sous ~/workspace/tools, on l'utilise hors ligne.
export GRADLE_OPTS='-XX:MaxMetaspaceSize=512m -XX:+HeapDumpOnOutOfMemoryError -Xms512m -Xmx2048m --add-exports=jdk.compiler/com.sun.tools.javac.api=ALL-UNNAMED --add-exports=jdk.compiler/com.sun.tools.javac.util=ALL-UNNAMED -Dfile.encoding=UTF-8 -Duser.country=US -Duser.language=en -Duser.variant'
unset JAVA_OPTS JAVA_TOOL_OPTIONS || true

GRADLE_ARGS=(
  --no-daemon
  -Dorg.gradle.jvmargs='-XX:MaxMetaspaceSize=512m -XX:+HeapDumpOnOutOfMemoryError -Xms512m -Xmx2048m --add-exports=jdk.compiler/com.sun.tools.javac.api=ALL-UNNAMED --add-exports=jdk.compiler/com.sun.tools.javac.util=ALL-UNNAMED'
)

if [[ -d "$TOOLS_DIR/maven-local" ]]; then
  export QUANDONPART_MAVEN_LOCAL="$TOOLS_DIR/maven-local"
  GRADLE_ARGS+=(--offline -I "$PROJECT_DIR/scripts/local-maven.init.gradle")
fi

# Le wrapper Java ne sait pas traverser le proxy authentifié de Muse.
# Si Gradle a été installé localement sous ~/workspace/tools, on l'utilise ;
# sinon le wrapper standard reste le comportement par défaut.
GRADLE_BIN="${GRADLE_BIN:-$TOOLS_DIR/gradle-8.14.3/bin/gradle}"
if [[ -x "$GRADLE_BIN" ]]; then
  "$GRADLE_BIN" "${GRADLE_ARGS[@]}" assembleDebug bundleDebug
else
  ./gradlew "${GRADLE_ARGS[@]}" assembleDebug bundleDebug
fi

APK="$PROJECT_DIR/android/app/build/outputs/apk/debug/app-debug.apk"
AAB="$PROJECT_DIR/android/app/build/outputs/bundle/debug/app-debug.aab"
FILES_DIR="$(cd "$PROJECT_DIR/../files" && pwd)"
mkdir -p "$FILES_DIR"
VERSION="$(node -p "require('$PROJECT_DIR/package.json').version")"
cp "$APK" "$FILES_DIR/QuandOnPart-$VERSION-debug.apk"
cp "$AAB" "$FILES_DIR/QuandOnPart-$VERSION-debug.aab"

echo "APK debug : $FILES_DIR/QuandOnPart-$VERSION-debug.apk"
echo "AAB debug (non publiable) : $FILES_DIR/QuandOnPart-$VERSION-debug.aab"
