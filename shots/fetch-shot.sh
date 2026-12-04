#!/bin/bash
# Fetch a box screenshot (base64) in 15k slices and save it on the VM.
# Usage: fetch-shot.sh <name> <b64len>
set -e
NAME="$1"
TOTAL="$2"
OUT="/home/hatch/workspace/long-tail/apecheck/shots/$NAME.jpg"
TMP="/tmp/b64-$NAME.txt"
: > "$TMP"
START=1
while [ "$START" -le "$TOTAL" ]; do
  END=$((START + 14999))
  [ "$END" -gt "$TOTAL" ] && END="$TOTAL"
  cat > /tmp/slice-args.json << ARGS_EOF
{"command": "base64 -w0 /tmp/shot-$NAME.jpg | cut -c $START-$END"}
ARGS_EOF
  python3 ~/workspace/custom-connectors/custom.simular-box/bin/client.py call-tool --name shell --arguments-file /tmp/slice-args.json \
    | python3 -c "import json,sys; d=json.load(sys.stdin); t=d['content'][0]['text']; t=t.split('[exit status')[0]; sys.stdout.write(t.strip())" >> "$TMP"
  echo "slice $START-$END done"
  START=$((END + 1))
done
python3 -c "
import base64
s=open('$TMP').read().strip()
raw=base64.b64decode(s, validate=True)
open('$OUT','wb').write(raw)
print('saved $OUT', len(raw), 'bytes, magic', raw[:2].hex())
"
