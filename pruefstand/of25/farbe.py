"""Farbe im mittleren Teil eines Bilds: größter Kanalabstand und Helligkeit der drei Streifen. farbe.py bild [x0 y0 x1 y1 als Anteile]"""
import json, sys
from PIL import Image
b = Image.open(sys.argv[1]).convert('RGB'); a = [float(x) for x in sys.argv[2:6]] or [0.3, 0.3, 0.7, 0.7]
w, h = b.size; t = b.crop((int(a[0]*w), int(a[1]*h), int(a[2]*w), int(a[3]*h))); d = sorted(max(p)-min(p) for p in t.get_flattened_data())
m = t.size[0] // 2; toene = []
for y in range(t.size[1]):
    p = t.getpixel((m, y)); g = round(sum(p)/3)
    if not toene or abs(toene[-1][0]-g) > 8: toene.append([g, 1])
    else: toene[-1][1] += 1
print(json.dumps({'abstand': d[int(len(d)*0.98)], 'toene': [g for g, n in toene if n > t.size[1]*0.05]}))
