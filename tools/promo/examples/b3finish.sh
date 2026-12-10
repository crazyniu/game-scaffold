# b3finish.sh : quiet check of the 70 second-daily videos, copy 发布文案_2 next to them + desktop copy, upload to media.littlejoy.dev, merge the schedule
FF=/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg; G=/Volumes/Lexar/游戏素材; P=$G/_shared/tools/promo/b2; D=~/Desktop/推广视频_每天第二条_12-10至12-23
mkdir -p "$D"
for n in 10 11 12 13 14 15 16 17 18 19 20 21 22 23; do d=2026-12-$n
  mkdir -p "$D/$d"; : > "$D/$d/发布文案_2.md"
  for g in fishsort flowersort animalout birdsort hungrybirds; do
    f=$(ls $G/$g/推广视频/$d/*_12${n}b.mp4)
    q=$($FF -nostdin -hide_banner -i "$f" -af "asetnsamples=48000,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level" -f null - 2>&1 | grep -o 'RMS_level=[-0-9.inf]*' | cut -d= -f2 | awk '{ if ($1=="-inf" || $1 < -40) q=q" "NR-1 } END {print q}')
    echo "CHK $(basename $f) $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f")s quiet:[$q]"
    cp "$P/copy3/$g/$d/发布文案_2.md" "$G/$g/推广视频/$d/发布文案_2.md"
    cp "$f" "$D/$d/"
    cat "$P/copy3/$g/$d/发布文案_2.md" >> "$D/$d/发布文案_2.md"; printf '\n---\n\n' >> "$D/$d/发布文案_2.md"
    k=$(basename "$f" | tr A-Z a-z)
    echo "UP $(curl -s -X PUT -H 'x-token: TOKEN' --data-binary @"$f" https://media-upload-tmp.<sub>.workers.dev/social/$k)"
  done
done
du -sh "$D"; echo B3FIN_DONE
