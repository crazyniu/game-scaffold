#!/usr/bin/env python3
"""Build a 9:16 promo video (1080x1920, 30 fps) from a JSON cut list. Works for every game.

    python3 promo_build.py <cut.json>

Runs on the Mac (ffmpeg-full). A cut list names the footage, captions and end card; the
script cuts each segment, adds the caption pop-in, joins them with the listed transitions,
builds the sound from the footage's own game audio (music + effects, sped up with the
picture) plus caption pops, normalises to -14 LUFS (TikTok / Reels / Shorts) and writes
<root>/推广视频/<date>/<file>.mp4 (date defaults to today, file to name); the contact sheet and
stills for checking go to /tmp/promo_build/<game>/<name>/.

cut.json:
{
  "name": "social_9x16_en_01",            # cut id (temp folder; also the file name unless "file" is set)
  "file": "BubbleFish_9x16_en",            # optional: finished file name (no extension)
  "date": "2026-12-09",                    # optional: dated folder under 推广视频/ (default: today)
  "root": "/Volumes/<drive>/游戏素材/fishsort",  # game folder; relative paths below start here
  "caption_y": 724,                        # caption centre (px from top); keep in 300..1500 (safe zone)
  "caption_w": 940,                        # caption width in px
  "pop": "audio/pop_1.wav",                # optional: sound when a caption pops in
  "bgm": "audio/bgm.mp3",                  # optional: music under image / end-card segments and under clips without sound
  "segments": [
    {"id": "hook", "src": "raw/L12.mp4", "start": 3.0, "len": 3.0, "speed": 1.0,
     "caption": "overlays/social01/f_hook.png", "into": ["fade", 0.25]},
    {"id": "end", "kind": "end", "src": "overlays/play01/endcard_play_en.png", "len": 3.0, "into": ["fade", 0.4]}
  ]
}
Segment fields: overlays = [{"src", "y", "w", "at", "fade"}] still pictures (fade in unless "fade": false,
e.g. a logo on the end card, or a caption held steady across several quick cuts);
kind = clip (default) | image (poster on a blurred copy of itself) | end (full-frame
end card, slow push-in); start / len in source seconds / output seconds; speed > 1 plays faster
(clip reads len*speed source seconds); caption (PNG with alpha) with optional caption_at (s after
segment start) and caption_y; into = [xfade transition, seconds] from the previous segment
(omit for a hard cut).
Style fields (batch 2, so videos don't all look alike):
  clip "zoom": [z0, z1, fx, fy, ramp_s]  push in / out from z0 to z1 (1 = full frame) in ramp_s seconds (eased),
        keeping the point (fx, fy) (0..1 of the frame) in view - e.g. [1, 1.35, 0.5, 0.45, 0.4] punch-in on a power-up
  clip "layout": "card"  gameplay shrunk to a framed card ("card_w", default 840, top at "card_y", default 380) on a blurred,
        darkened copy of itself - leaves room for a caption above
  "timer": {"y": 300, "at": 0.3, "d": 12}  a draining countdown bar
  overlay "x" (centre x, default middle), "to" (hide after this many seconds), "pop": true (pop in like a caption)
  clip "split": {"src", "start", "fy": [0.5, 0.5]}  split screen: this clip's middle band on top, the second clip's below,
        a white line between (sound from the first) - e.g. an early level above a late one
  top-level "grade": extra ffmpeg filters on the whole video, e.g. "eq=saturation=1.12:contrast=1.04,vignette=PI/6"
The footage is recorded with rec_web.sh (same folder)."""
import datetime, json, subprocess, sys
from pathlib import Path

FF = '/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg'
FP = '/opt/homebrew/opt/ffmpeg-full/bin/ffprobe'
ENC = ['-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-r', '30']
POP = "if(lt(t,0.12),0.55+3.75*t,if(lt(t,0.22),1.0-(t-0.22)*0.5,1))"


def run(args):
    subprocess.run([FF, '-hide_banner', '-loglevel', 'error', '-y'] + args, check=True)


def dur(p):
    return float(subprocess.check_output([FP, '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)], text=True))


def has_audio(p):
    out = subprocess.check_output([FP, '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', str(p)], text=True)
    return bool(out.strip())


def main(cfg_path):
    cfg = json.loads(Path(cfg_path).read_text())
    root = Path(cfg['root'])
    P = lambda s: Path(s) if str(s).startswith('/') else root / s
    name = cfg['name']
    tmp = Path('/tmp/promo_build') / root.name / name
    tmp.mkdir(parents=True, exist_ok=True)
    # finished videos: <game>/推广视频/<YYYY-MM-DD>/ (user 2026-12-09: by project, then date)
    outdir = root / '推广视频' / cfg.get('date', datetime.date.today().isoformat())
    outdir.mkdir(parents=True, exist_ok=True)
    cy0, cw = cfg.get('caption_y', 724), cfg.get('caption_w', 940)
    bgm = P(cfg['bgm']) if cfg.get('bgm') else None
    segs = cfg['segments']
    bgm_pos = float(cfg.get('bgm_start', 0))  # where silent clips pick up the music

    vids, auds = [], []
    for i, s in enumerate(segs):
        sid, kind, ln = s['id'], s.get('kind', 'clip'), float(s['len'])
        v, a = tmp / f'{i:02d}_{sid}.mp4', tmp / f'{i:02d}_{sid}.wav'
        vids.append(v); auds.append(a)
        # still pictures on top: the caption (pops in) and any "overlays" (fade in), e.g. a logo on an end card
        cap = s.get('caption')
        layers = []
        if cap:
            layers.append(dict(src=cap, y=s.get('caption_y', cy0), w=s.get('caption_w', cw), at=float(s.get('caption_at', 0)), pop=True))
        for o in s.get('overlays', []):
            layers.append(dict(src=o['src'], y=o['y'], w=o.get('w', 800), at=float(o.get('at', 0)), pop=bool(o.get('pop')), fade=o.get('fade', True),
                               x=o.get('x'), to=o.get('to')))
        capin, capfx, last = [], '', 'b'
        for k, L in enumerate(layers, start=1):
            capin += ['-loop', '1', '-framerate', '30', '-i', str(P(L['src']))]
            anim = f"scale=w='iw*{POP}':h=-1:eval=frame," if L['pop'] else ('fade=t=in:st=0:d=0.3:alpha=1,' if L.get('fade', True) else '')
            xx = f"{L['x']}-w/2" if L.get('x') is not None else '(W-w)/2'
            en = f"between(t,{L['at']},{L['to']})" if L.get('to') is not None else f"gte(t,{L['at']})"
            capfx += (f";[{k}:v]format=rgba,scale={L['w']}:-1,{anim}setpts=PTS+{L['at']}/TB[o{k}];"
                      f"[{last}][o{k}]overlay=x='{xx}':y='{L['y']}-h/2':eof_action=pass:enable='{en}'[l{k}]")
            last = f'l{k}'
        tm = s.get('timer')
        if tm:
            k = len(layers) + 1
            ty, tat, td = int(tm.get('y', 300)), float(tm.get('at', 0.3)), float(tm.get('d', ln))
            capin += ['-f', 'lavfi', '-t', str(ln), '-i', f'color=c=0xFF5C3C:s=880x26:r=30']
            capfx += (f";[{last}]drawbox=x=92:y={ty - 21}:w=896:h=42:color=white@0.92:t=fill[tb{k}]"
                      f";[{k}:v]format=rgba,pad=1760:26:0:0:color=0x00000000,crop=880:26:x='min(880,880*max(0,t-{tat})/{td})':y=0[bar{k}]"
                      f";[tb{k}][bar{k}]overlay=x=100:y={ty - 13}:eof_action=pass[l{k}]")
            last = f'l{k}'
        capfx += f';[{last}]null[v]'
        if kind == 'clip':
            sp = float(s.get('speed', 1.0))
            src = P(s['src'])
            inp = ['-ss', str(s.get('start', 0)), '-t', f'{ln * sp:.3f}', '-i', str(src)]
            fc = f"[0:v]setpts=PTS/{sp},fps=30,scale=1080:1920,setsar=1"
            if s.get('zoom'):
                zz = list(s['zoom']); zz += [1, 1, 0.5, 0.5, ln][len(zz):]
                z0, z1, fx, fy, zr = zz
                Z = f"({z0}+({z1}-{z0})*(1-cos(PI*min(t/{zr},1)))/2)"
                fc += f",scale=w='2*trunc(540*{Z})':h='2*trunc(960*{Z})':eval=frame,crop=1080:1920:x='(iw-1080)*{fx}':y='(ih-1920)*{fy}',setsar=1"
            if s.get('layout') == 'card':
                cw_, cy_ = int(s.get('card_w', 840)), int(s.get('card_y', 380))
                fc += (f",split[cx][cy];[cx]gblur=sigma=36,eq=brightness=-0.08:saturation=1.1[cbg];"
                       f"[cy]scale={cw_ - 16}:-2,pad=iw+16:ih+16:8:8:color=white[cfg];[cbg][cfg]overlay=x=(W-w)/2:y={cy_}")
            if s.get('split'):
                sl = s['split']; fy0, fy1 = sl.get('fy', [0.5, 0.5]); k2 = capin.count('-i') + 1
                capin += ['-ss', str(sl.get('start', 0)), '-t', f'{ln * sp:.3f}', '-i', str(P(sl['src']))]
                fc = (f"[0:v]setpts=PTS/{sp},fps=30,scale=1080:1920,setsar=1,crop=1080:960:0:(ih-960)*{fy0}[top];"
                      f"[{k2}:v]setpts=PTS/{sp},fps=30,scale=1080:1920,setsar=1,crop=1080:960:0:(ih-960)*{fy1}[bot];"
                      f"[top][bot]vstack,drawbox=x=0:y=954:w=1080:h=12:color=white:t=fill")
            fc += "[b]" + capfx
            run(inp + capin + ['-filter_complex', fc, '-map', '[v]', '-t', str(ln), '-an'] + ENC + [str(v)])
            if has_audio(src):
                tempo = []
                r = sp
                while r > 2.0: tempo.append('atempo=2.0'); r /= 2.0
                tempo.append(f'atempo={r:.4f}')
                run(inp + ['-vn', '-af', ','.join(tempo) + f',apad,atrim=0:{ln},aresample=48000', '-ac', '2', '-t', str(ln), str(a)])
            elif bgm:
                # footage without sound (older clips): the music carries on from where the last silent clip left it
                off = float(s.get('bgm_at', bgm_pos)); bgm_pos = off + ln
                run(['-ss', str(off), '-t', str(ln), '-i', str(bgm), '-af', f'apad,atrim=0:{ln},aresample=48000', '-ac', '2', str(a)])
            else:
                run(['-f', 'lavfi', '-t', str(ln), '-i', 'anullsrc=r=48000:cl=stereo', str(a)])
        else:
            src = P(s['src'])
            if kind == 'image':
                fc = (f"[0:v]split[x][y];[x]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,gblur=sigma=40[bg];"
                      f"[y]scale=w='-2':h='1920*(1+0.05*t/{ln})':eval=frame[fg];[bg][fg]overlay=x='(W-w)/2':y='(H-h)/2'[b]")
            else:  # end card: slow push-in towards the lower part (the PLAY NOW button)
                fc = (f"[0:v]scale=1080:1920,setsar=1,scale=w='1080*(1+0.04*t/{ln})':h=-1:eval=frame,"
                      f"crop=1080:1920:x='(iw-1080)/2':y='(ih-1920)*0.7'[b]")
            run(['-loop', '1', '-framerate', '30', '-t', str(ln), '-i', str(src)] + capin +
                ['-filter_complex', fc + capfx, '-map', '[v]', '-t', str(ln)] + ENC + [str(v)])
            if bgm:
                off = float(s.get('bgm_at', 0))
                run(['-ss', str(off), '-t', str(ln), '-i', str(bgm), '-af', f'apad,atrim=0:{ln},aresample=48000', '-ac', '2', str(a)])
            else:
                run(['-f', 'lavfi', '-t', str(ln), '-i', 'anullsrc=r=48000:cl=stereo', str(a)])
        print('seg', sid, round(dur(v), 2), flush=True)

    # join: xfade / acrossfade with the same durations keeps picture and sound in step
    vin, ain, vfc, afc, starts = [], [], [], [], []
    vcur = acur = None
    t = 0.0
    for i, (v, a, s) in enumerate(zip(vids, auds, segs)):
        vin += ['-i', str(v)]; ain += ['-i', str(a)]
        vfc.append(f"[{i}:v]settb=1/30,setpts=N/30/TB,fps=30,format=yuv420p[n{i}]")
        afc.append(f"[{i}:a]aresample=48000,asetpts=PTS-STARTPTS[m{i}]")
        d = dur(v)
        if i == 0:
            vcur, acur, t = '[n0]', '[m0]', d; starts.append(0.0); continue
        tr = s.get('into')
        if tr:
            k, td = tr[0], float(tr[1])
            vfc.append(f"{vcur}[n{i}]xfade=transition={k}:duration={td}:offset={t - td:.3f}[j{i}]")
            afc.append(f"{acur}[m{i}]acrossfade=d={td}:c1=tri:c2=tri[k{i}]")
            starts.append(t - td); t += d - td
        else:
            vfc.append(f"{vcur}[n{i}]concat=n=2:v=1,settb=1/30[j{i}]")
            afc.append(f"{acur}[m{i}]concat=n=2:v=0:a=1[k{i}]")
            starts.append(t); t += d
        vcur, acur = f'[j{i}]', f'[k{i}]'
    total = t
    video, audio = tmp / 'video.mp4', tmp / 'audio.wav'
    if cfg.get('grade'):
        vfc.append(f"{vcur}{cfg['grade']}[graded]"); vcur = '[graded]'
    run(vin + ['-filter_complex', ';'.join(vfc), '-map', vcur] + ENC + [str(video)])
    run(ain + ['-filter_complex', ';'.join(afc), '-map', acur, str(audio)])

    # caption pops on top, then loudness for the short-video apps
    mix_in, parts, labs = ['-i', str(audio)], [f"[0:a]atrim=0:{total:.3f},afade=t=in:d=0.2,afade=t=out:st={total - 1.0:.3f}:d=1.0[g]"], ['[g]']
    if cfg.get('pop'):
        k = 0
        for s, st in zip(segs, starts):
            if not s.get('caption'): continue
            k += 1
            mix_in += ['-i', str(P(cfg['pop']))]
            parts.append(f"[{k}:a]volume=0.8,adelay={int((st + float(s.get('caption_at', 0)) + 0.05) * 1000)}:all=1[p{k}]")
            labs.append(f'[p{k}]')
    parts.append(''.join(labs) + f"amix=inputs={len(labs)}:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]")
    mixed = tmp / 'mixed.m4a'
    run(mix_in + ['-filter_complex', ';'.join(parts), '-map', '[a]', '-t', f'{total:.3f}', '-c:a', 'aac', '-b:a', '192k', str(mixed)])

    out = outdir / f'{cfg.get("file", name)}.mp4'
    run(['-i', str(video), '-i', str(mixed), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', str(out)])
    run(['-i', str(out), '-vf', 'fps=2,scale=216:-2,tile=10x6:padding=4', '-frames:v', '1', '-update', '1', str(tmp / 'sheet.jpg')])
    for i, (s, st) in enumerate(zip(segs, starts)):
        run(['-ss', f'{st + min(1.0, float(s["len"]) / 2):.2f}', '-i', str(out), '-frames:v', '1', '-update', '1', '-vf', 'scale=540:-2', str(tmp / f'still_{i:02d}_{s["id"]}.jpg')])
    print('OUT', out, round(dur(out), 2), 'starts', [round(x, 2) for x in starts], flush=True)


if __name__ == '__main__':
    main(sys.argv[1])
