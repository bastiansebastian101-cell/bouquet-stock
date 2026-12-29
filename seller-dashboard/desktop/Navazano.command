#!/bin/sh
cd "$(dirname "$0")" || exit 1
exec "./program/node-$(uname -m)" --no-warnings "./program/app/desktop/desktop.js"
