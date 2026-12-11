import random, math
random.seed(1500)
W,H=1600,900
o=[]
a=o.append
a(f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
<defs>
 <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#1a0a1c"/><stop offset="0.35" stop-color="#4a1424"/>
  <stop offset="0.62" stop-color="#a8361c"/><stop offset="0.78" stop-color="#f08a2a"/><stop offset="1" stop-color="#ffd27a"/>
 </linearGradient>
 <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
  <stop offset="0" stop-color="#fff6d0"/><stop offset="0.25" stop-color="#ffd27a"/><stop offset="0.6" stop-color="#ff8a2a" stop-opacity="0.5"/><stop offset="1" stop-color="#ff5a1a" stop-opacity="0"/>
 </radialGradient>
 <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#e0782a"/><stop offset="0.4" stop-color="#5a2028"/><stop offset="1" stop-color="#1a0c16"/>
 </linearGradient>
 <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#3a1a14"/><stop offset="1" stop-color="#0c0608"/>
 </linearGradient>
 <linearGradient id="steel" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#1a1418"/><stop offset="0.6" stop-color="#3a3036"/><stop offset="0.85" stop-color="#e8b070"/><stop offset="1" stop-color="#fff0c0"/>
 </linearGradient>
 <linearGradient id="skin" x1="1" y1="0" x2="0" y2="0">
  <stop offset="0" stop-color="#1c0c0c"/><stop offset="0.65" stop-color="#3a1810"/><stop offset="1" stop-color="#d0702a"/>
 </linearGradient>
 <radialGradient id="spark" cx="0.5" cy="0.5" r="0.5">
  <stop offset="0" stop-color="#ffffff"/><stop offset="0.2" stop-color="#fff3b0"/><stop offset="0.5" stop-color="#ffaa30" stop-opacity="0.6"/><stop offset="1" stop-color="#ff6a10" stop-opacity="0"/>
 </radialGradient>
 <radialGradient id="vig" cx="0.5" cy="0.48" r="0.75">
  <stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.75"/>
 </radialGradient>
 <filter id="brush" x="-10%" y="-10%" width="120%" height="120%">
  <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="7" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="7" xChannelSelector="R" yChannelSelector="G"/>
 </filter>
 <filter id="soft"><feGaussianBlur stdDeviation="18"/></filter>
 <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>
 <filter id="grain" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3"/>
  <feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.4  0 0 0 0 0.35  0 0 0 0.55 0"/>
 </filter>
 <filter id="canvas" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency="0.012 0.06" numOctaves="4" seed="11"/>
  <feColorMatrix values="0 0 0 0 0.1  0 0 0 0 0.05  0 0 0 0 0.05  0 0 0 0.35 0"/>
 </filter>
''')

# ---- Spaniard silhouette (facing right) ----
spaniard='''
 <g id="spaniard">
  <path d="M590,500 Q560,540 536,596 L558,606 Q596,560 624,516 Z" fill="#120a10"/>
  <polyline points="546,600 512,650 492,694" fill="none" stroke="#120a10" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M618,500 Q668,530 704,582 L682,600 Q650,566 610,530 Z" fill="#120a10"/>
  <polyline points="693,590 700,640 702,694" fill="none" stroke="#120a10" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
  <ellipse cx="600" cy="530" rx="34" ry="30" fill="#120a10"/><ellipse cx="640" cy="528" rx="34" ry="28" fill="#120a10"/>
  <path d="M470,702 l40,-14 l6,14 z M688,700 l44,-6 l2,12 l-46,2 z" fill="#120a10"/>
  <path d="M586,492 L650,492 L662,540 L574,540 Z" fill="#120a10"/>
  <path d="M588,505 L646,505 Q690,440 692,372 Q660,346 620,350 Q600,420 588,505 Z" fill="#120a10"/>
  <polyline points="674,374 726,352" fill="none" stroke="#120a10" stroke-width="30" stroke-linecap="round"/>
  <polyline points="726,352 762,318" fill="none" stroke="#120a10" stroke-width="20" stroke-linecap="round"/>
  <polyline points="636,362 650,420 670,432" fill="none" stroke="#120a10" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="656" y="330" width="18" height="24" fill="#120a10"/>
  <circle cx="668" cy="318" r="22" fill="#120a10"/>
  <path d="M630,318 Q640,309 650,312 Q651,268 668,262 L668,252 L672,252 L672,262 Q690,268 690,312 Q700,309 708,316 Q668,330 630,318 Z" fill="#120a10"/>
  <circle cx="666" cy="430" r="54" fill="#120a10"/>
  <path d="M748,330 L778,306 M752,304 L774,332" stroke="#120a10" stroke-width="7" stroke-linecap="round"/>
  <path d="M762,318 L884,246 L888,251 L767,324 Z" fill="#120a10"/>
 </g>'''
native='''
 <g id="native">
  <polyline points="994,514 934,598" fill="none" stroke="#120a10" stroke-width="36" stroke-linecap="round"/>
  <polyline points="934,598 914,650 902,694" fill="none" stroke="#120a10" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
  <polyline points="1014,514 1070,596" fill="none" stroke="#120a10" stroke-width="36" stroke-linecap="round"/>
  <polyline points="1070,596 1100,646 1124,690" fill="none" stroke="#120a10" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M880,702 l36,-12 l6,12 z M1110,698 l38,-4 l2,12 l-40,0 z" fill="#120a10"/>
  <path d="M984,514 L1026,514 Q1036,450 1022,380 Q990,352 952,362 Q960,430 984,514 Z" fill="#120a10"/>
  <path d="M980,505 L1026,505 L1040,548 Q1060,560 1072,552 L1030,572 L994,566 Z" fill="#120a10"/>
  <polyline points="962,370 936,322" fill="none" stroke="#120a10" stroke-width="27" stroke-linecap="round"/>
  <polyline points="936,322 920,286" fill="none" stroke="#120a10" stroke-width="19" stroke-linecap="round"/>
  <polyline points="1010,376 976,320" fill="none" stroke="#120a10" stroke-width="27" stroke-linecap="round"/>
  <polyline points="976,320 930,292" fill="none" stroke="#120a10" stroke-width="19" stroke-linecap="round"/>
  <rect x="972" y="340" width="20" height="26" fill="#120a10"/>
  <circle cx="984" cy="328" r="21" fill="#120a10"/>
  <path d="M968,312 Q1000,296 1030,316 Q1072,338 1092,330 Q1078,360 1040,362 Q1010,358 992,346 Z" fill="#120a10"/>
  <path d="M996,310 Q1010,272 1030,256 Q1018,286 1004,312 Z M1004,314 Q1030,286 1054,282 Q1032,300 1010,318 Z" fill="#120a10"/>
  <path d="M942,300 L888,262 L894,254 L948,292 Z" fill="#120a10"/>
  <path d="M892,262 Q868,262 840,232 Q826,214 836,206 Q852,206 872,228 Q896,250 896,256 Z" fill="#120a10"/>
 </g>'''
a(spaniard.replace('#120a10','currentColor')); a(native.replace('#120a10','currentColor'))
a('</defs>')

# sky
a(f'<rect width="{W}" height="{H}" fill="url(#sky)"/>')
# painterly cloud bands
for i in range(26):
    y=random.uniform(60,470); x=random.uniform(-100,W)
    w=random.uniform(220,620); h=random.uniform(14,46)
    col=random.choice(['#2a0c1a','#5a1a22','#8a2a1c','#c0501e','#f09a40'])
    if y<250 and col in('#c0501e','#f09a40'): col='#5a1a22'
    a(f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="{w/2:.0f}" ry="{h/2:.0f}" fill="{col}" opacity="{random.uniform(0.35,0.75):.2f}" filter="url(#soft)" transform="rotate({random.uniform(-6,3):.1f} {x:.0f} {y:.0f})"/>')
# sun + god rays
a('<circle cx="820" cy="560" r="330" fill="url(#sun)"/>')
for i in range(14):
    ang=math.radians(-170+i*12+random.uniform(-3,3))
    x2=820+math.cos(ang)*1100; y2=560+math.sin(ang)*1100
    a(f'<path d="M820,560 L{x2:.0f},{y2:.0f} L{x2+60:.0f},{y2+30:.0f} Z" fill="#ffd27a" opacity="0.06"/>')
# sea
a(f'<rect x="0" y="560" width="{W}" height="140" fill="url(#sea)"/>')
for i in range(40):
    y=random.uniform(565,690); x=random.uniform(300,1400); w=random.uniform(30,160)*(1-(y-560)/260)
    a(f'<rect x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="2" fill="#ffc070" opacity="{random.uniform(0.15,0.5):.2f}"/>')
# distant carrack
a('''<g fill="#3a1420" opacity="0.85">
 <path d="M1268,552 L1362,552 L1352,566 L1278,566 Z M1262,548 L1280,540 L1282,552 Z M1350,552 L1368,542 L1366,552 Z"/>
 <rect x="1298" y="496" width="2.5" height="56"/><rect x="1324" y="506" width="2.5" height="46"/><rect x="1346" y="520" width="2" height="32"/>
 <path d="M1286,504 Q1300,514 1312,504 L1312,528 Q1300,536 1286,528 Z M1314,512 Q1326,520 1336,512 L1336,532 Q1326,538 1314,532 Z M1346,522 L1360,544 L1346,544 Z"/>
</g>''')
# beach / ground
a(f'<path d="M0,640 Q400,676 800,688 Q1200,676 {W},630 L{W},{H} L0,{H} Z" fill="url(#ground)"/>')
# palms
def palm(x,y,h,lean,scale=1,col='#0e070a'):
    tx=x+lean; ty=y-h
    s=[f'<path d="M{x},{y} Q{x+lean*0.2:.0f},{y-h*0.5:.0f} {tx},{ty}" fill="none" stroke="{col}" stroke-width="{14*scale:.0f}" stroke-linecap="round"/>']
    for k in range(9):
        ang=math.radians(-180+k*22+random.uniform(-6,6)); L=random.uniform(90,140)*scale
        ex=tx+math.cos(ang)*L; ey=ty+math.sin(ang)*L*0.35+L*0.55
        cx=tx+math.cos(ang)*L*0.55; cy=ty+math.sin(ang)*L*0.4-35*scale
        s.append(f'<path d="M{tx},{ty} Q{cx:.0f},{cy:.0f} {ex:.0f},{ey:.0f}" fill="none" stroke="{col}" stroke-width="{4*scale:.1f}" stroke-linecap="round"/>')
        for j in range(1,16):
            t=j/16
            px=(1-t)**2*tx+2*(1-t)*t*cx+t*t*ex; py=(1-t)**2*ty+2*(1-t)*t*cy+t*t*ey
            dx=2*(1-t)*(cx-tx)+2*t*(ex-cx); dy=2*(1-t)*(cy-ty)+2*t*(ey-cy); n=math.hypot(dx,dy) or 1
            ll=(1-t*0.7)*26*scale
            for sgn in (1,-1):
                qx=px+(-dy/n*sgn*0.6+dx/n*0.5)*ll; qy=py+(dx/n*sgn*0.6+dy/n*0.5)*ll+ll*0.6
                s.append(f'<path d="M{px:.0f},{py:.0f} L{qx:.0f},{qy:.0f}" stroke="{col}" stroke-width="{3*scale:.1f}" stroke-linecap="round"/>')
    return ''.join(s)
a('<g filter="url(#brush)">')
a('<path d="M0,420 Q60,380 120,430 Q170,470 240,520 L300,700 L0,720 Z" fill="#160a0e"/>')
a(palm(70,700,420,120,1.3)); a(palm(190,690,300,60,1.0)); a(palm(1530,700,440,-150,1.35)); a(palm(1420,690,280,-60,0.9))
a(f'<path d="M1600,400 Q1540,420 1480,470 Q1420,540 1380,700 L1600,720 Z" fill="#160a0e"/>')
a('</g>')
# dust behind fighters
for i in range(18):
    x=random.uniform(520,1160); y=random.uniform(650,710)
    a(f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="{random.uniform(40,110):.0f}" ry="{random.uniform(14,30):.0f}" fill="#d07a3a" opacity="{random.uniform(0.12,0.3):.2f}" filter="url(#soft)"/>')
# fighters: glowing rim copy (offset toward the sun), then the dark body on top
a('<g filter="url(#brush)">')
a('<use href="#spaniard" xlink:href="#spaniard" transform="translate(6,-4)" style="color:#ffb04a" filter="url(#glow)"/>')
a('<use href="#spaniard" xlink:href="#spaniard" transform="translate(4,-3)" style="color:#ffd88a"/>')
a('<use href="#native" xlink:href="#native" transform="translate(-6,-4)" style="color:#ffb04a" filter="url(#glow)"/>')
a('<use href="#native" xlink:href="#native" transform="translate(-4,-3)" style="color:#ffd88a"/>')
a('<use href="#spaniard" xlink:href="#spaniard" style="color:#140b10"/>')
a('<use href="#native" xlink:href="#native" style="color:#170a0c"/>')
# interior details: steel sheen, shield, paint
a("""<g>
 <path d="M612,488 L640,488 L676,376 L650,366 Z" fill="url(#steel)" opacity="0.55"/>
 <path d="M672,266 Q688,272 688,310 L700,312" fill="none" stroke="#ffd88a" stroke-width="3" opacity="0.8"/>
 <circle cx="666" cy="430" r="46" fill="none" stroke="#6a4a3a" stroke-width="3" opacity="0.7"/>
 <circle cx="666" cy="430" r="11" fill="#3a2a26"/><circle cx="669" cy="427" r="4" fill="#ffd88a"/>
 <path d="M714,400 A54,54 0 0 0 690,382" fill="none" stroke="#ffcf7a" stroke-width="3"/>
 <path d="M770,316 L884,249" stroke="#fff4d0" stroke-width="2.2"/>
 <path d="M970,402 L1004,396 M972,420 L1006,414 M974,438 L1008,432" stroke="#b02a1a" stroke-width="4" opacity="0.8"/>
 <path d="M970,322 L984,320" stroke="#b02a1a" stroke-width="5" opacity="0.85"/>
 <circle cx="972" cy="326" r="2.2" fill="#ffd88a"/>
 <path d="M978,312 Q996,304 1012,312" fill="none" stroke="#e0b030" stroke-width="4"/>
 <path d="M846,226 Q866,240 884,256" stroke="#ffcf7a" stroke-width="2" opacity="0.7"/>
</g>""")
a('</g>')
# clash spark
cx,cy=874,252
a(f'<circle cx="{cx}" cy="{cy}" r="110" fill="url(#spark)" opacity="0.8"/>')
for k in range(22):
    ang=random.uniform(0,2*math.pi); r1=random.uniform(8,20); r2=r1+random.uniform(30,110)
    a(f'<path d="M{cx+math.cos(ang)*r1:.0f},{cy+math.sin(ang)*r1:.0f} L{cx+math.cos(ang)*r2:.0f},{cy+math.sin(ang)*r2:.0f}" stroke="#fff1b0" stroke-width="{random.uniform(1,3):.1f}" stroke-linecap="round" opacity="{random.uniform(0.5,1):.2f}"/>')
a('<g filter="url(#brush)" fill="#140b10"><path d="M942,300 L888,262 L894,254 L948,292 Z"/><path d="M892,262 Q868,262 840,232 Q826,214 836,206 Q852,206 872,228 Q896,250 896,256 Z"/><path d="M800,298 L884,246 L888,251 L804,304 Z"/></g>')
a('<path d="M838,208 Q852,208 870,228" fill="none" stroke="#ffe7a0" stroke-width="2.5"/><path d="M806,297 L884,249" stroke="#fff4d0" stroke-width="2"/>')
# embers
for k in range(90):
    x=random.uniform(0,W); y=random.uniform(80,820); r=random.uniform(0.8,3.2)
    a(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="#ffb050" opacity="{random.uniform(0.3,0.9):.2f}"/>')
# foreground dust + grass blades
for k in range(10):
    x=random.uniform(0,W); y=random.uniform(790,900)
    a(f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="{random.uniform(120,260):.0f}" ry="{random.uniform(20,40):.0f}" fill="#0a0406" opacity="0.6" filter="url(#soft)"/>')
for k in range(140):
    x=random.uniform(0,W)
    if 420<x<1180: continue
    y=random.uniform(760,900); h=random.uniform(30,110); lean=random.uniform(-25,25)
    a(f'<path d="M{x:.0f},{y:.0f} q{lean/2:.0f},{-h/2:.0f} {lean:.0f},{-h:.0f}" stroke="#070305" stroke-width="{random.uniform(2,5):.1f}" fill="none"/>')
# texture, grain, vignette, letterbox
a(f'<rect width="{W}" height="{H}" filter="url(#canvas)" style="mix-blend-mode:multiply"/>')
a(f'<rect width="{W}" height="{H}" filter="url(#grain)" opacity="0.18" style="mix-blend-mode:overlay"/>')
a(f'<rect width="{W}" height="{H}" fill="url(#vig)"/>')
a(f'<rect width="{W}" height="70" fill="#000"/><rect y="{H-70}" width="{W}" height="70" fill="#000"/>')
a(f'<text x="{W-40}" y="{H-28}" text-anchor="end" font-family="Georgia, serif" font-size="22" letter-spacing="6" fill="#c9a46a">HISPANIOLA · 1500</text>')
a('</svg>')
open('/home/zero/game_isometric/art/battle_1500.svg','w').write('\n'.join(o))
