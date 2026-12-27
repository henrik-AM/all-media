#!/bin/bash
# OF Allein 24, beide Geräte in einem Zug: RUNDEN=6 ZWECK=Geräte bash pruefstand/of24/lauf.sh 'bash pruefstand/of24/geraete.sh "ios android"'
# Startet Metro und die Geräte und beendet am Ende nur, was es selbst gestartet hat.
cd "$(dirname "$0")/../.." || exit 1
H="$HOME/Library/CloudStorage/OneDrive-Persönlich/Business/AI/Henrik"; KI="$H/Claude/Uebergabe/ki-abgleich.sh"
SDK=/opt/homebrew/share/android-commandlinetools; ADB=$SDK/platform-tools/adb; SIM=5453D173-7080-4986-8A0D-B0765EDC1841; L=$HOME/allmedia-wt/_logs
MEINE=(); PIDS=(); SIMAN=""
ende() { [ -z "$SIMAN" ] || xcrun simctl shutdown $SIM; for p in "${PIDS[@]}"; do pkill -P "$p" 2>/dev/null; kill "$p" 2>/dev/null; done; for s in "${MEINE[@]}"; do bash "$KI" freigeben claude "$s" >/dev/null; done; }
trap ende EXIT
nimm() { bash "$KI" belegen claude "$1" "OF Allein 24: Geräteablauf" >/dev/null || { echo "ABBRUCH: $1 belegt"; exit 9; }; MEINE+=("$1"); }
for g in $1; do [ $g = ios ] && nimm simulator || nimm android-emulator; done
lsof -nP -iTCP:8191 -sTCP:LISTEN >/dev/null && { echo "ABBRUCH: 8191 belegt"; exit 9; }
bash pruefstand/of24/metro.sh > $L/of24-metro.log 2>&1 & PIDS+=($!)
for g in $1; do
  if [ $g = ios ]; then xcrun simctl list devices booted | grep -q $SIM || { xcrun simctl boot $SIM && SIMAN=1; }
  elif ! $ADB devices | grep -q "^emulator-5554"; then $SDK/emulator/emulator -avd AllMediaAndroid -gpu swiftshader_indirect -no-window -no-audio -no-boot-anim > $L/of24-emu.log 2>&1 & PIDS+=($!); fi
done
for i in $(seq 60); do curl -sf localhost:8191/status >/dev/null && break; sleep 2; done
for g in $1; do
  if [ $g = ios ]; then xcrun simctl bootstatus $SIM >/dev/null
  else for i in $(seq 90); do [ "$($ADB -s emulator-5554 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 2; done; for p in 8191 3220 54321; do $ADB -s emulator-5554 reverse tcp:$p tcp:$p >/dev/null; done; fi
  # Bündel vorwärmen, damit der erste Start nicht in die Wartezeit läuft
  curl -s "localhost:8191/index.bundle?platform=$g&dev=true" -o /dev/null
done
A=0; for g in $1; do bash pruefstand/of24/geraet-lauf.sh $g "${2:-lizenzen,fundstelle}" > $L/of24-$g.log 2>&1 || A=1; grep -E "^OK|^FEHL|Runde|bestanden|ABBRUCH" $L/of24-$g.log | cut -c1-200 | sed "s/^/$g /"; done
exit $A
