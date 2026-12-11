#!/usr/bin/env python3
# 种子查找器八种珍奇和重氢的小图标（用户 12/10 挑的「官方裁边」；珍奇卡片、星图名字后面、左栏找种子的格子用）：取 DSQ 的 Scripts/data.json 里游戏原版的物品图标（80×80，
# 计算器的图集也是从这来的），去掉四周空白和最淡的一圈光晕（不透明度 ≤ 40 的抠掉）、补成正方形留 4% 边，缩到 48×48，
# 存成 WebP 写进 seed-rare-icons.js（页面上 20 像素，高清屏刚好够）。
# 用法：python3 web/src/make-rare-icons.py [DSQ 的目录]（要装 Pillow；不写目录就用 out/DSQ），再 npm run build:web。
import base64, io, json, os, re, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
DSQ = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', 'out', 'DSQ')
SIZE = 48
THRESHOLD = 40
PAD = 0.04
# 物品编号 → DSQ 里的名字（同 seed-scan.js 的 RARE_ITEM）
ITEMS = {1011: '可燃冰', 1012: '金伯利矿石', 1013: '分形硅石', 1117: '有机晶体', 1014: '光栅石', 1015: '刺笋结晶', 1016: '单极磁石', 1116: '硫酸', 1121: '重氢'}

src = json.load(open(os.path.join(DSQ, 'Scripts', 'data.json'), encoding='utf-8'))
raw = {}
for key in ('icons1', 'icons2'):
    for ic in src.get(key, []):
        raw[re.sub(r'^\d-\d{1,2}-', '', ic['name'])] = base64.b64decode(ic['value'])


def trim(im):
    a = im.split()[3].point(lambda v: 255 if v > THRESHOLD else 0)
    c = im.crop(a.getbbox())
    side = round(max(c.size) * (1 + 2 * PAD))
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.alpha_composite(c, ((side - c.width) // 2, (side - c.height) // 2))
    px = sq.load()
    for y in range(side):
        for x in range(side):
            r, g, b, al = px[x, y]
            if al <= THRESHOLD:
                px[x, y] = (r, g, b, 0)
    return sq.resize((SIZE, SIZE), Image.LANCZOS)


out = {}
for iid, name in ITEMS.items():
    buf = io.BytesIO()
    trim(Image.open(io.BytesIO(raw[name])).convert('RGBA')).save(buf, 'WEBP', quality=90, method=6)
    out[iid] = 'data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode()

path = os.path.join(HERE, 'seed-rare-icons.js')
with open(path, 'w', encoding='utf-8') as f:
    f.write('// make-rare-icons.py 生成，别手改。八种珍奇和重氢的图标：游戏原版物品图标裁边后 48×48 的 WebP（物品编号 → data URL）\n')
    f.write('export const RARE_ICONS = {\n')
    for iid, url in out.items():
        f.write(f"  {iid}: '{url}', // {ITEMS[iid]}\n")
    f.write('};\n')
print(path, sum(len(u) for u in out.values()) // 1024, 'KB')
