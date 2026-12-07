# Convierte el arte de objetos (DDS) a WebP del tamaño del inventario (celda de 64 px).
# Uso: python -I scripts/dds-to-webp.py jobs.json [--portrait]   (jobs: [{src, dst}])
import json
import sys

from PIL import Image

CELL = 64  # Celda del panel: 64 px se ve nítido y pesa poco.

jobs = json.load(open(sys.argv[1], encoding='utf8'))
PORTRAIT = '--portrait' in sys.argv
bad = 0
for j in jobs:
    try:
        im = Image.open(j['src'])
        im.load()
        im = im.convert('RGBA')
        if PORTRAIT:
            # Ilustraciones de clase: recorte del contenido visible y 320 px de alto como mucho.
            box = im.getbbox()
            if box:
                im = im.crop(box)
            if im.height > 320:
                im = im.resize((round(im.width * 320 / im.height), 320), Image.LANCZOS)
            im.save(j['dst'], 'WEBP', quality=84, method=6)
            continue
        # Tamaño en celdas: el arte de PoE2 usa celdas de ~105 px (212x420 = 2x4); el antiguo, de 78.
        def err(base):
            return sum(abs(v / base - max(1, round(v / base))) for v in (im.width, im.height))
        base = min((105, 78), key=err)
        cw, ch = max(1, round(im.width / base)), max(1, round(im.height / base))
        im = im.resize((cw * CELL, ch * CELL), Image.LANCZOS)
        im.save(j['dst'], 'WEBP', quality=82, method=6)
    except Exception as e:  # noqa: BLE001
        bad += 1
        print('ERR', j['src'], e)
print(f'{len(jobs) - bad} convertidas, {bad} con error')
