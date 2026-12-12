#!/data/data/com.termux/files/usr/bin/bash
# MEGHNAAD phone bridge: runs on an Android phone with a SIM, in Termux (docs/PHONE-BRIDGE.md).
# Every missed call and SMS this phone receives goes to MEGHNAAD; MEGHNAAD's replies go back out as SMS.
# Needs Termux and Termux:API (both from F-Droid) and: pkg install termux-api jq curl
#
#   export MEGHNAAD_URL=https://<your public link>      (no trailing slash)
#   export PHONE_BRIDGE_KEY=<the same key as PHONE_BRIDGE_KEY in the server's .env>
#   bash termux-bridge.sh            # run the bridge
#   bash termux-bridge.sh --check    # print what it would send, send nothing
set -u
: "${MEGHNAAD_URL:?set MEGHNAAD_URL to the public MEGHNAAD link}"
: "${PHONE_BRIDGE_KEY:?set PHONE_BRIDGE_KEY to the key in the server .env}"
for t in termux-call-log termux-sms-list termux-sms-send jq curl; do
  command -v "$t" >/dev/null || { echo "missing $t: pkg install termux-api jq curl (and install the Termux:API app)"; exit 1; }
done

CHECK=0; [ "${1:-}" = "--check" ] && CHECK=1
SEEN="$HOME/.meghnaad-seen"; touch "$SEEN"
# Only calls and messages from after the bridge started (dates sort as text: "YYYY-MM-DD HH:MM:SS").
START=$(date '+%Y-%m-%d %H:%M:%S')
echo "MEGHNAAD bridge started $START -> $MEGHNAAD_URL"
termux-wake-lock 2>/dev/null

post() {   # $1 = JSON event
  if [ "$CHECK" = 1 ]; then echo "would post: $1"; return; fi
  curl -fsS -m 30 -H 'content-type: application/json' -H "x-bridge-key: $PHONE_BRIDGE_KEY" \
    -d "$1" "$MEGHNAAD_URL/api/phone/inbound" >/dev/null && echo "sent: $1" || echo "post failed: $1"
}
seen() { grep -qxF "$1" "$SEEN"; }
mark() { echo "$1" >> "$SEEN"; }

while true; do
  # Missed (or rejected) calls: each one is posted; the server groups 1, 2 or 3 calls within 45 s.
  termux-call-log -l 30 | jq -c --arg s "$START" \
    '.[] | select((.type == "MISSED" or .type == "REJECTED") and .date >= $s) | {from: .phone_number, at: .date}' |
  while read -r c; do
    k="call|$(echo "$c" | jq -r '.from + "|" + .at')"
    seen "$k" && continue; mark "$k"
    post "$(echo "$c" | jq -c '{from, kind: "missed"}')"
  done

  # Incoming SMS: "GAON CHITAL", "kal baarish hogi?", "do ghante tez baarish hui"...
  termux-sms-list -l 30 -t inbox | jq -c --arg s "$START" \
    '.[] | select(.received >= $s) | {from: .number, at: .received, text: .body}' |
  while read -r m; do
    k="sms|$(echo "$m" | md5sum | cut -c1-16)"
    seen "$k" && continue; mark "$k"
    post "$(echo "$m" | jq -c '{from, kind: "sms", text}')"
  done

  # Replies: send each queued SMS, then tell the server which ones went out.
  if [ "$CHECK" = 0 ]; then
    out=$(curl -fsS -m 30 -H "x-bridge-key: $PHONE_BRIDGE_KEY" "$MEGHNAAD_URL/api/phone/outbox") || out='[]'
    ids=()
    while read -r s; do
      [ -z "$s" ] && continue
      to=$(echo "$s" | jq -r .to); text=$(echo "$s" | jq -r .text); id=$(echo "$s" | jq -r .id)
      if termux-sms-send -n "$to" "$text"; then ids+=("$id"); echo "sms to ...${to: -4}: $text"; fi
    done < <(echo "$out" | jq -c '.[]')
    if [ "${#ids[@]}" -gt 0 ]; then
      curl -fsS -m 30 -H 'content-type: application/json' -H "x-bridge-key: $PHONE_BRIDGE_KEY" \
        -d "$(printf '%s\n' "${ids[@]}" | jq -R . | jq -sc '{ids: .}')" "$MEGHNAAD_URL/api/phone/outbox/ack" >/dev/null
    fi
  fi
  sleep 4
done
