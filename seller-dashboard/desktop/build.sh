#!/bin/sh
# Makes the downloads for Windows and Mac in desktop/dist. Needs curl, unzip, tar, zip and sha256sum.
set -e
cd "$(dirname "$0")"
V=v24.24.0
mkdir -p dist/cache
cd dist/cache
WIN=node-$V-win-x64; ARM=node-$V-darwin-arm64; X64=node-$V-darwin-x64
for f in SHASUMS256.txt $WIN.zip $ARM.tar.gz $X64.tar.gz; do [ -f "$f" ] || curl -fsSO "https://nodejs.org/dist/$V/$f"; done
sha256sum -c --ignore-missing SHASUMS256.txt
cd ..
rm -rf win mac Navazano-Windows.zip Navazano-Mac.zip
for os in win mac; do
  mkdir -p "$os/Navazano/program/app/desktop"
  cp -r ../../lib ../../public ../../server.js ../../reset-owner.js ../../package.json ../../README.md ../../Dockerfile ../../docker-compose.yml ../../.env.example ../../.dockerignore "$os/Navazano/program/app/"
  cp ../desktop.js "$os/Navazano/program/app/desktop/"
done
unzip -qj cache/$WIN.zip $WIN/node.exe $WIN/LICENSE -d win/Navazano/program
cp ../Navazano.cmd ../READ-ME-WINDOWS.txt win/Navazano/
tar xzf cache/$ARM.tar.gz -O $ARM/bin/node > mac/Navazano/program/node-arm64
tar xzf cache/$X64.tar.gz -O $X64/bin/node > mac/Navazano/program/node-x86_64
tar xzf cache/$X64.tar.gz -O $X64/LICENSE > mac/Navazano/program/LICENSE
chmod +x mac/Navazano/program/node-*
cp ../Navazano.command ../READ-ME-MAC.txt mac/Navazano/
(cd win && zip -qr ../Navazano-Windows.zip Navazano)
(cd mac && zip -qr ../Navazano-Mac.zip Navazano)
rm -rf win mac
ls -lh ./*.zip
