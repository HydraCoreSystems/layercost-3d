import re, subprocess, sys, time, os
import xml.etree.ElementTree as ET
OUT = 'shots'; os.makedirs(OUT, exist_ok=True)
def adb(*a): return subprocess.run(['adb', *a], check=True, capture_output=True).stdout
def nodes():
    adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml')
    for n in ET.fromstring(adb('exec-out', 'cat', '/sdcard/u.xml')).iter('node'):
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', n.get('bounds')))
        yield (n.get('text') or n.get('content-desc') or ''), (x1 + x2) // 2, (y1 + y2) // 2
def find(t):
    return next(((x, y) for s, x, y in nodes() if t.lower() in s.lower()), None)
def tap(t, wait=2, required=True):
    for _ in range(6):
        p = find(t)
        if p:
            adb('shell', 'input', 'tap', str(p[0]), str(p[1])); time.sleep(wait); return True
        time.sleep(2)
    if required:
        shot('debug'); print([s for s, _, _ in nodes() if s]); sys.exit('not found: ' + t)
def swipe(dy):
    adb('shell', 'input', 'swipe', '540', '1300', '540', str(1300 - dy), '900'); time.sleep(1.5)
def scroll_to(t, top=520):
    for _ in range(14):
        p = find(t)
        if p and p[1] < 1500:
            if p[1] > top + 80: swipe(p[1] - top)
            return

def shot(name):
    open(f'{OUT}/{name}.png', 'wb').write(adb('exec-out', 'screencap', '-p'))

shot_prefix = 'w360-'
def sh(n): shot(shot_prefix + n)
adb('shell', 'wm', 'size', '1080x2160'); adb('shell', 'wm', 'density', '480'); time.sleep(20); tap('Wait', required=False)
def launch():
    adb('shell', 'am', 'force-stop', 'com.layercost3d.app')
    adb('shell', 'am', 'start', '-n', 'com.layercost3d.app/.MainActivity'); time.sleep(20)
    tap('Wait', required=False, wait=1); tap('Skip Intro', required=False); tap('Skip', required=False)
launch(); tap('FREE TIER'); sh('plans-top')
swipe(700); sh('plans-mid'); swipe(700); sh('plans-low')
launch(); sh('calculator-top')
tap('Catalog & Live'); sh('catalog')
tap('Spools & Fleet'); sh('spools')
tap('Studio Pass', required=False); sh('studio')
tap('Settings'); sh('settings')
adb('shell', 'wm', 'size', 'reset'); adb('shell', 'wm', 'density', 'reset')
