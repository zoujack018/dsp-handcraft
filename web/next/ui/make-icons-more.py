#!/usr/bin/env python3
# 图集（web/calc/calc-icons）里没有的几样图标另拼一小张：icons-more.webp，一行，64 像素一格，次序同 icon.js 的 MORE。
# 图集是 DSQ 那边的，旧版计算器也在用，所以不往里加。原图在 web/dist/icons/。重跑：python3 web/next/ui/make-icons-more.py（要装 Pillow）
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
FROM = os.path.join(HERE, '..', '..', 'dist', 'icons')
NAMES = ['storage-tank', 'water-pump', 'accumulator', 'accumulator-full', 'turret-plasma-ground', 'fuel-plant']
sheet = Image.new('RGBA', (64 * len(NAMES), 64), (0, 0, 0, 0))
for i, n in enumerate(NAMES):
    sheet.paste(Image.open(os.path.join(FROM, f'{n}.png')).convert('RGBA').resize((64, 64), Image.LANCZOS), (i * 64, 0))
sheet.save(os.path.join(HERE, 'icons-more.webp'), 'WEBP', quality=85, method=6)
