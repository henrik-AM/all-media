import sys,os
from PIL import Image
n=sys.argv[2:]; o=Image.new('RGB',(330*len(n),716))
for i,p in enumerate(n):
    if os.path.exists(p+'.png'): o.paste(Image.open(p+'.png').convert('RGB').resize((330,716)),(i*330,0))
o.save(sys.argv[1])
