#!/bin/bash
# sheet.sh <video> <out.jpg> [step_s]  -> contact sheet, one frame every step_s seconds, timestamp burned in
FF=/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg
step=${3:-2}
$FF -nostdin -hide_banner -loglevel error -y -i "$1" -vf "fps=1/$step,scale=180:-2,drawtext=text='%{pts\:hms}':x=4:y=4:fontsize=16:fontcolor=yellow:box=1:boxcolor=black@0.6,tile=10x4:padding=3" -frames:v 1 -update 1 "$2"
