#!/usr/bin/env bash
# Одинаковая пропорция входа и выхода. Только оригинальные записи «Котосада».
set -eu
from=${1:?Папка с двумя исходными MP4 из комплекта материалов}
out=${2:?Новая папка экспорта}
mkdir -p "$out"
(cd "$from" && sha256sum -c - <<'HASH'
65b9c9f2d6ba7a549ea6121d36ff0b612c8af41db31c47b95f7093c9ba69d6a7  gameplay.mp4
cb4393d44fd2f779447a9238cf8e18e0b3470b048fca584c256396d3f3cf828c  gameplay-vertical.mp4
HASH
)
cp -n "$from"/gameplay{,-vertical}.mp4 "$out/"
render(){
  input=$1; name=$2; offset=$3; duration=$4; filters=$5; shift 5
  ffmpeg -threads 2 -n -v error -ss "$offset" -i "$from/$input.mp4" -t "$duration" \
    -vf "setsar=1,fps=30$filters" -c:v libx264 -threads 2 -preset fast -crf 20 -pix_fmt yuv420p \
    -movflags +faststart -map_metadata -1 "$@" "$out/$name.mp4"
}
audio=(-c:a aac -ac 2 -b:a 128k)
render gameplay promo 0 15 '' "${audio[@]}" -af afade=t=out:st=14.5:d=0.5
render gameplay highlight 5 11 '' -an
for shape in 16x9 9x16; do
  src=gameplay; size=48; dur=14
  if [[ "$shape" == 9x16 ]]; then src=gameplay-vertical; size=39; dur=11; fi
  style="font='DejaVu Sans':fontsize=$size:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2:box=1:boxborderw=18:boxcolor=0x14322d@0.91"
  render "$src" "ad-$shape" 0 "$dur" ",drawtext=$style:text='Где третья плитка?':enable='lt(t,1.4)',drawtext=$style:text='Котосад':enable='gte(t,$((dur-2)))'" "${audio[@]}" -af "afade=t=out:st=$((dur-1)):d=1"
done
