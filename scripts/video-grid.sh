#!/bin/sh
# 시안을 만들고 데스크톱과 휴대폰의 카드 사진을 한 장씩으로 묶는다. 쓰기: scripts/video-grid.sh <폴더>
S=$1; mkdir -p "$S/m"; cd "$(dirname "$0")/.." || exit 1; VIDEO_DRAFT=1 node landing/build.mjs </dev/null 2>&1 | grep -E "ERROR|Error" 
node scripts/video-shots.mjs "$S" 1440 900 </dev/null & node scripts/video-shots.mjs "$S/m" 375 667 </dev/null & wait
ffmpeg -v error -y -i "$S/s0.png" -i "$S/s1.png" -i "$S/s2.png" -i "$S/s3.png" -i "$S/s4.png" -i "$S/s5.png" -filter_complex "[0][1]hstack[a];[2][3]hstack[b];[4][5]hstack[c];[a][b][c]vstack=3,scale=1800:-1" "$S/grid.png" </dev/null
ffmpeg -v error -y -i "$S/m/s0.png" -i "$S/m/s1.png" -i "$S/m/s2.png" -i "$S/m/s3.png" -i "$S/m/s4.png" -i "$S/m/s5.png" -filter_complex "hstack=6,scale=1900:-1" "$S/m/grid.png" </dev/null
