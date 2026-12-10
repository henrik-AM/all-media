import json,sys
S=sys.argv[1]
L=json.load(open(S+'/lokal.json')); V=json.load(open(S+'/live_raw.json'))[0]['k']
out={}
for teil in L:
    l={x['k']:x for x in (L[teil] or [])}; v={x['k']:x for x in (V.get(teil) or [])}
    nurL=sorted(set(l)-set(v)); nurV=sorted(set(v)-set(l))
    anders=[]
    for k in sorted(set(l)&set(v)):
        felder=[f for f in l[k] if f!='k' and l[k].get(f)!=v[k].get(f)]
        if felder: anders.append((k,felder))
    out[teil]=(nurL,nurV,anders)
    print(f"{teil}: nur lokal {len(nurL)}, nur live {len(nurV)}, verschieden {len(anders)}")
json.dump({t:{'nur_lokal':a,'nur_live':b,'anders':c} for t,(a,b,c) in out.items()},open(S+'/diff.json','w'),indent=1)
