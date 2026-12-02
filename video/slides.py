from PIL import Image, ImageDraw, ImageFont, ImageFilter
import glob
def font(sz, bold=False):
    f = ImageFont.truetype("/usr/share/fonts/truetype/sand-box/google/Noto Sans/NotoSans-VariableFont_wdth,wght.ttf", sz)
    try: f.set_variation_by_name("Bold" if bold else "Regular")
    except Exception: pass
    return f
    for p in (["/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"] if bold else ["/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"]) + glob.glob("/usr/share/fonts/**/NotoSans*%s*.ttf" % ("Bold" if bold else "Regular"), recursive=True) + glob.glob("/usr/share/fonts/**/DejaVuSans%s.ttf" % ("-Bold" if bold else ""), recursive=True):
        try: return ImageFont.truetype(p, sz)
        except Exception: pass
    return ImageFont.load_default()
W, H = 1280, 720
def base():
    im = Image.new("RGB", (W, H), (11, 15, 23)); d = ImageDraw.Draw(im)
    g = Image.new("RGB", (W, H), (0, 0, 0)); gd = ImageDraw.Draw(g)
    gd.ellipse((-200, -300, 600, 400), fill=(20, 120, 90)); gd.ellipse((800, 400, 1600, 1100), fill=(70, 30, 130))
    im = Image.blend(im, g.filter(ImageFilter.GaussianBlur(160)), 0.35); return im
def center(d, y, text, f, fill):
    w = d.textlength(text, font=f); d.text(((W - w) / 2, y), text, font=f, fill=fill)
im = base(); d = ImageDraw.Draw(im)
logo = Image.new("RGBA", (96, 96), (0, 0, 0, 0)); ld = ImageDraw.Draw(logo)
ld.polygon([(48, 6), (12, 20), (12, 46), (24, 74), (48, 90), (72, 74), (84, 46), (84, 20)], fill=(40, 200, 160))
ld.line([(31, 50), (43, 62), (66, 36)], fill=(11, 15, 23), width=9); im.paste(logo, ((W - 96) // 2, 120), logo)
center(d, 240, "VND Wallet Lens", font(72, True), (255, 255, 255))
center(d, 340, "Your Solana wallet in đồng, gold and plain words", font(34), (185, 255, 227))
center(d, 420, "Paper value vs. what you can really sell · plain-language risk checks · VI / EN", font(24), (160, 170, 190))
center(d, 560, "Price data by CoinGecko · On-chain data by GeckoTerminal & Solana RPC", font(22), (138, 150, 171))
center(d, 600, "Long Tail hackathon · Consumer Apps track · VN Data Tools", font(22), (138, 150, 171))
im.save("work/slide_title.png")
im = base(); d = ImageDraw.Draw(im)
im.paste(logo, ((W - 96) // 2, 70), logo)
center(d, 180, "Try it: vnd-wallet-lens.surge.sh", font(48, True), (20, 241, 149))
center(d, 250, "github.com/phunggiakhanhevn-dot/vnd-wallet-lens", font(28), (230, 236, 247))
rows = [("CoinGecko API", "tokens/multi + top_pools · token info · top_holders · wallet PnL · trending_pools · exchange_rates (VND, gold)"),
        ("Solana", "getTokenAccountsByOwner (SPL + Token-2022) · mint authorities & Token-2022 extensions · read-only Phantom")]
y = 340
for k, v in rows:
    center(d, y, k, font(26, True), (255, 255, 255)); center(d, y + 40, v, font(20), (160, 170, 190)); y += 110
center(d, 600, "Runs with one command: node server.mjs · keys stay server-side · MIT", font(22), (138, 150, 171))
center(d, 640, "Information only, not financial advice. Data by CoinGecko.", font(20), (110, 120, 140))
im.save("work/slide_outro.png")
