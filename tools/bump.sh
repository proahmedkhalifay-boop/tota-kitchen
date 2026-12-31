#!/bin/bash
# يحدّث رقم الإصدار على ملفات الـ css/js وservice worker قبل كل رفع
set -e
cd "$(dirname "$0")/.."
V=$(date +%Y%m%d%H%M)
sed -i -E "s/(href|src)=\"(css\/(style|admin)\.css|js\/(config|app|admin)\.js)(\?v=[^\"]*)?\"/\1=\"\2?v=$V\"/g" index.html admin.html
sed -i -E "s/var CACHE = '[^']*';/var CACHE = 'tota-$V';/" sw.js
echo "build $V"
