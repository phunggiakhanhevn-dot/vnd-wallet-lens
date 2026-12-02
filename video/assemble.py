import json, subprocess
segs = {s["id"]: s for s in json.load(open("work/segments_timed.json"))}
M = json.load(open("work/marks.json")); m = M["marks"]; V = M["video"]
T1 = segs["intro"]["dur"] + 1.0                      # title slide length
S = m["wallet"] - 0.4                                 # recording start offset
REC = m["end"] - S                                    # recording length used
O = max(2.5, segs["outro"]["dur"] - (m["end"] - m["outro"]) + 1.8)  # outro slide length
total = T1 + REC + O
starts = {"intro": 0.5}
for k in ["wallet", "flags", "token", "usdc", "pnl", "outro"]: starts[k] = T1 + (m[k] - S)
def ts(x): return f"{int(x//3600)}:{int(x%3600//60):02d}:{x%60:05.2f}"
ass = ["[Script Info]", "ScriptType: v4.00+", "PlayResX: 1280", "PlayResY: 720", "", "[V4+ Styles]",
 "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
 "Style: Cap,Noto Sans,27,&H00FFFFFF,&H00FFFFFF,&H00000000,&H A0101318,0,0,0,0,100,100,0,0,3,10,0,2,110,110,26,1".replace("&H A0", "&HA0"), "", "[Events]",
 "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
for k, st in starts.items():
    s = segs[k]; words = s["text"].replace("vnd wallet lens dot surge dot s h", "vnd-wallet-lens.surge.sh").split()
    chunks, cur = [], []
    for w in words:
        cur.append(w)
        if len(" ".join(cur)) > 60 or (w.endswith((".", ":", "?", ",")) and len(" ".join(cur)) > 34): chunks.append(" ".join(cur)); cur = []
    if cur: chunks.append(" ".join(cur))
    tot = sum(len(c) for c in chunks); tt = st
    for c in chunks:
        d = s["dur"] * len(c) / tot; ass.append(f"Dialogue: 0,{ts(tt)},{ts(tt+d)},Cap,,0,0,0,,{c}"); tt += d
open("work/captions.ass", "w").write("\n".join(ass) + "\n")
inputs = ["-loop", "1", "-t", f"{T1:.2f}", "-i", "work/slide_title.png", "-ss", f"{S:.2f}", "-t", f"{REC:.2f}", "-i", V, "-loop", "1", "-t", f"{O:.2f}", "-i", "work/slide_outro.png"]
filt = ["[0:v]fps=25,format=yuv420p,setsar=1[v0]", "[1:v]fps=25,scale=1280:720,format=yuv420p,setsar=1[v1]", "[2:v]fps=25,format=yuv420p,setsar=1[v2]",
        "[v0][v1][v2]concat=n=3:v=1:a=0,ass=work/captions.ass[vout]"]
keys = list(starts)
for i, k in enumerate(keys):
    inputs += ["-i", f"work/vo_{k}.mp3"]; ms = int(starts[k] * 1000)
    filt.append(f"[{i+3}:a]adelay={ms}|{ms},aresample=48000[a{i}]")
filt.append("".join(f"[a{i}]" for i in range(len(keys))) + f"amix=inputs={len(keys)}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad,atrim=0:{total:.2f}[aout]")
out = "vnd-wallet-lens-demo.mp4"
subprocess.run(["ffmpeg", "-y", "-v", "error"] + inputs + ["-filter_complex", ";".join(filt), "-map", "[vout]", "-map", "[aout]", "-c:v", "libx264", "-preset", "medium", "-crf", "21",
  "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-t", f"{total:.2f}", out], check=True)
print("total", round(total, 1), {k: round(v, 1) for k, v in starts.items()})
print(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration,size", "-of", "compact", out], capture_output=True, text=True).stdout)
