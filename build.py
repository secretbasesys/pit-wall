#!/usr/bin/env python3
"""PIT WALL single-file build: subset fonts from the actual text, inline assets."""
import base64, json, os, re, sys
from fontTools import subset as ftsubset

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/pit-wall.html"
SRC = ["src/data.js", "src/track.js", "src/sim.js", "src/art.js", "src/audio.js", "src/main.js", "src/ui.js"]

html = open(os.path.join(ROOT, "src/page.html"), encoding="utf-8").read()
css = open(os.path.join(ROOT, "src/style.css"), encoding="utf-8").read()
js = {p: open(os.path.join(ROOT, p), encoding="utf-8").read() for p in SRC}
all_text = html + css + "".join(js.values())
chars = set(all_text) | set("0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
                            " .,:;·—–-+×%/()[]{}<>!?@#$&*=_'\"”“‘’★●○▓▲▼—…")
chars = {c for c in chars if ord(c) >= 32}


def subset_font(src, out, flavor="woff2"):
    opts = ftsubset.Options()
    opts.flavor = flavor
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    opts.recalc_bounds = True
    opts.drop_tables += ["DSIG"]
    font = ftsubset.load_font(src, opts)
    s = ftsubset.Subsetter(options=opts)
    s.populate(text="".join(sorted(chars)))
    s.subset(font)
    font.save(out)
    return os.path.getsize(out)


os.makedirs(os.path.join(ROOT, "src/fonts"), exist_ok=True)
b1 = subset_font(os.path.join(ROOT, "src/fonts/bhs.ttf"), os.path.join(ROOT, "src/fonts/bhs.woff2"))
b2 = subset_font(os.path.join(ROOT, "src/fonts/oswald700.woff2"), os.path.join(ROOT, "src/fonts/oswald.woff2"))
print("fonts: bhs", b1 // 1024, "KB · oswald", b2 // 1024, "KB ·", len(chars), "chars")


def data_uri(path, mime):
    with open(path, "rb") as f:
        return "data:" + mime + ";base64," + base64.b64encode(f.read()).decode()


css = css.replace('url("fonts/bhs.woff2")', 'url("%s")' % data_uri(os.path.join(ROOT, "src/fonts/bhs.woff2"), "font/woff2"))
css = css.replace('url("fonts/oswald.woff2")', 'url("%s")' % data_uri(os.path.join(ROOT, "src/fonts/oswald.woff2"), "font/woff2"))

assets = {}
adir = os.path.join(ROOT, "assets")
total_a = 0
for f in sorted(os.listdir(adir)):
    if f.endswith((".webp", ".png")):
        key = f.rsplit(".", 1)[0]
        mime = "image/webp" if f.endswith(".webp") else "image/png"
        assets[key] = data_uri(os.path.join(adir, f), mime)
        total_a += len(assets[key])

html = html.replace('<link rel="stylesheet" href="src/style.css">', "<style>\n" + css + "\n</style>")

for p in SRC:
    html = html.replace('<script src="%s"></script>' % p, "")
bundle = ("<script>window.PW_ASSETS=" + json.dumps(assets, ensure_ascii=False) + ";</script>\n"
          + "<script>\n" + "\n".join("/* ==== %s ==== */\n%s" % (p, js[p]) for p in SRC) + "\n</script>\n"
          + "<script>window.addEventListener('DOMContentLoaded',function(){loadMeta();loadArt();UI.init();UI.screenTitle();requestAnimationFrame(loop);});</script>")
html = html.replace("</body>", bundle + "\n</body>")

os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
open(OUT, "w", encoding="utf-8").write(html)
print("built", OUT, round(os.path.getsize(OUT) / 1024 / 1024, 2), "MB | assets", len(assets), round(total_a / 1024 / 1024, 2), "MB b64")
