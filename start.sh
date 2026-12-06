#!/bin/bash
# chatgpt-bridge launcher
# Auto-detects the platform and ensures Node.js is on PATH before building
# and launching Electron.

set -e

case "$(uname -s)" in
  Darwin)
    if [ -d /opt/homebrew/bin ]; then
      export PATH="/opt/homebrew/bin:$PATH"
    fi
    if [ -d /usr/local/bin ]; then
      export PATH="/usr/local/bin:$PATH"
    fi
    ;;
  Linux)
    for dir in /usr/local/bin /usr/bin; do
      if [ -d "$dir" ] && [ -x "$dir/node" ]; then
        export PATH="$dir:$PATH"
        break
      fi
    done
    ;;
esac

cd "$(dirname "$0")"
npm run build
npx electron . "$@"
