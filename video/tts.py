import json, subprocess, time
segs = json.load(open("segments.json"))
for s in segs:
    out = f"work/vo_{s['id']}.mp3"
    for attempt in range(6):
        for voice in ("en-US-AndrewNeural", "en-US-GuyNeural", "en-US-ChristopherNeural"):
            r = subprocess.run(["edge-tts", "--voice", voice, "--rate", "+6%", "--text", s["text"], "--write-media", out], capture_output=True)
            d = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out], capture_output=True, text=True).stdout.strip()
            if r.returncode == 0 and d:
                s["dur"] = float(d); s["voice"] = voice; break
            time.sleep(2)
        if "dur" in s: break
    print(s["id"], s.get("voice"), s.get("dur"), flush=True)
json.dump(segs, open("work/segments_timed.json", "w"), indent=1)
print("total", sum(s["dur"] for s in segs))
