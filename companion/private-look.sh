#!/bin/sh
# Builds the Windows app with a look that is kept out of this repository: sh private-look.sh <folder> [npm script, normally dist]
# The folder holds only the files that differ, laid out as here (src/, web/). They go over a copy of this folder in build-private/, never into this one.
set -e; look=$(cd "$1" && pwd); cd "$(dirname "$0")"; rm -rf build-private; mkdir build-private
for f in *; do case $f in build|build-private|release) ;; node_modules|models) cp -al "$f" build-private/ ;; *) cp -r "$f" build-private/ ;; esac; done
cp -r "$look"/. build-private/; cd build-private; npm run "${2:-dist}"
