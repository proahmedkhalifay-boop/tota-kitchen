#!/bin/bash
# يحدّث رقم الإصدار على ملفات الـ css/js وservice worker قبل كل رفع
set -e
cd "$(dirname "$0")/.."
V=$(date +%Y%m%d%H%M)
sed -i -E "s/(href|src)=\"((css\/(style|admin)\.css)|(js\/(config|app|admin|update|demo|shared)\.js)|(js\/vendor\/supabase\.js))(\?v=[^\"]*)?\"/\1=\"\2?v=$V\"/g" index.html admin.html
sed -i -E "s/var CACHE = '[^']*';/var CACHE = 'tota-$V';/" sw.js
sed -i -E "s/(BUILD: ')[^']*'/\1$V'/" js/config.js
printf '{"build":"%s"}\n' "$V" > build.json
echo "build $V"
