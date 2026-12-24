import sys
from PIL import Image
o=sys.argv[1]; ims=[Image.open(f).convert('RGB') for f in sys.argv[2:]]; h=850
ims=[i.resize((int(i.width*h/i.height),h)) for i in ims]
r=Image.new('RGB',(sum(i.width+8 for i in ims),h),'red'); x=0
for i in ims: r.paste(i,(x,0)); x+=i.width+8
r.save(o)
