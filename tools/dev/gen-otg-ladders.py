# One-off generator: converts the original TIERS arrays into technology.json ladder nodes and
# equipment items, applying the original cost scaling round(c * (1 + 0.09 * i)).
import json, re
T = {
 'carry': ('Carry', 'capacity', [('Tiny Pockets',10,0,'Barely room for a pebble.'),('Deep Pockets',40,25,'Sewn extra deep by a patient tailor.'),('Cargo Pants',160,120,'Six pockets. Questionable fashion.'),('Fanny Pack',700,600,'Bold. Practical. Sandy.'),('Burlap Sack',3000,3000,'Scratchy, roomy, timeless.'),('Hiking Backpack',12000,14000,'Forty liters of pure ambition.'),('Wheelbarrow',60000,70000,'One wheel, endless possibilities.'),('Big Wheelbarrow',250000,350000,'Two wheels. Living large.'),('Mine Cart',1.2e6,1.8e6,'Rails not included. Works anyway.'),('Vacuum Bag',6e6,9e6,'Clips onto your vacuum.'),('Bigger Vacuum Bag',3e7,4.5e7,'Double-stitched, extra puffy.'),('Industrial Vacuum Bag',1.5e8,2.4e8,'Could swallow a whole dune.'),('Dump Truck',8e8,1.3e9,'Beep. Beep. Beep.'),('Mining Haul Truck',4e9,7e9,'Tires taller than a house.'),('Cargo Zeppelin',2e10,4e10,'Floats over the dunes, full of sand.'),('Pocket Dimension',1e11,2e11,'Much bigger on the inside.')]),
 'tool': ('Dig tool', None, [('Fingertips',1,.3,.55,0,'One grain at a time. Humble beginnings.'),('Pinch',3,.3,.6,15,'Thumb and finger, three grains strong.'),('Cupped Hand',12,.35,.7,90,'A proper handful.'),('Two Hands',45,.4,.8,450,'Both hands, working together.'),('Spade',180,.45,1.0,2200,'A garden spade. Now we are digging.'),('Big Spade',700,.45,1.2,10000,'More spade per spade.'),('Shovel',3000,.5,1.5,50000,'The real deal.'),('Big Shovel',12000,.5,1.8,240000,'Requires a strong back.'),('Grain Scoop',50000,.5,2.2,1.2e6,'Wide aluminum scoop for loose stuff.'),('Shop Vac',200000,.25,3,7e6,'Sucks sand up fast. Very fast.'),('Industrial Vacuum',1e6,.25,4,4e7,'Jet-engine suction.'),('Backhoe',8e6,.6,5,2.5e8,'Hydraulic arm, bucket full of teeth.'),('Excavator',5e7,.6,7,1.5e9,'Moves dunes before lunch.'),('Bucket-Wheel Excavator',3e8,.5,11,1e10,'A spinning wheel of buckets the size of a building.'),('Gravity Well',2.5e9,.5,18,8e10,'Bends space a little. Sand falls in.')]),
 'gloves': ('Gloves', 'extractionSpeed', [('Bare Hands',1,0,'Soft, for now.'),('Work Gloves',1.3,60,'No more blisters.'),('Leather Gloves',1.7,1500,'Supple and tough.'),('Grip Gloves',2.2,40000,'Rubberized palms for speed.'),('Power Gloves',3,1.5e6,'Servo-assisted fingers.'),('Hydraulic Arms',4,8e7,'Pistons for forearms.'),('Exosuit',5.5,5e9,'Full-body power frame.')]),
 'feet': ('Footwear & rides', 'movementSpeed', [('Bare Feet',6,0,'Hot sand. Ouch.'),('Flip-Flops',7,40,'Slap, slap, slap.'),('Running Shoes',8.5,400,'Built for distance.'),('Desert Boots',10,5000,'The sand stays out.'),('Sand Skis',12,80000,'Glide over the dunes.'),('Camel',15,1.5e6,'Loyal, fast, opinionated.'),('Dune Buggy',20,4e7,'Open-air sand machine.'),('Sand Rail',27,1e9,'Long-travel suspension, big grin.'),('Hoverboard',36,3e10,'Who needs friction?')]),
 'sight': ('Treasure sight', 'scanRange', [('Squinting',16,0,'You will spot a glint if it is close.'),('Sunglasses',28,250,'Cut the glare, see farther.'),('Metal Detector',50,8000,'Beeps near treasure and marks finds on your map.'),('Pro Detector',90,1e6,'Longer range, louder beeps.'),('Ground Radar',160,1e8,'Sees deep and wide.'),('Satellite Survey',999,2e10,'Every treasure in the desert, on your map.')]),
}
EYE = [1.65,1.65,1.65,1.65,1.7,2.9,1.6,1.65,2.1]
GLOVE = [[0.85,0.63,0.47],[0.86,0.72,0.42],[0.45,0.27,0.14],[0.18,0.18,0.2],[0.8,0.16,0.12],[0.55,0.58,0.62],[0.9,0.9,0.94]]
slug = lambda s: re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-')
nodes, items, tracks = [], [], []
for track,(label,stat,tiers) in T.items():
    tracks.append({'id':track,'name':label,'ladder':True,'icon':track})
    prev=None
    for i,t in enumerate(tiers):
        name=t[0]; desc=t[-1]; base=t[-2] if track!='tool' else t[4]
        cost=round(base*(1+0.09*i))
        iid=slug(name); nid=f'{track}-{iid}'
        item={'id':iid,'name':name,'slot':track,'tier':i,'description':desc}
        if track=='carry': item['stats']={'capacity':t[1]}
        elif track=='tool':
            item['stats']={'extractionAmount':t[1],'extractionInterval':t[2],'extractionRadius':t[3],'reach':round(3.1+t[3]*1.25,4),'excavationPower':1+i//4}
            item['visual']={'viewmodel':'vm-tool','tool':i}
        elif track=='gloves': item['stats']={'extractionSpeed':t[1]}; item['visual']={'color':GLOVE[i]}
        elif track=='feet':
            item['stats']={'movementSpeed':t[1],'eyeHeight':EYE[i],'hover':0.15 if i==8 else 0,'vehicle':1 if i>=4 else 0}
            item['visual']={'ride':f'ride-{iid}' if i>=4 else None}
        elif track=='sight': item['stats']={'scanRange':t[1],'collectibleSlots':10+2*i,'detector':0 if i<2 else (1 if i==2 else 2),'mapFinds':1 if i>=2 else 0}
        items.append(item)
        n={'id':nid,'name':name,'description':desc,'track':track,'tier':i,'cost':{'dollars':cost},'requires':[prev] if prev else [],'effects':[{'type':'equip','item':iid}]}
        if track=='carry' and name.endswith('Vacuum Bag'): n['requires'].append('tool-shop-vac')
        nodes.append(n); prev=nid
json.dump({'tracks':tracks,'nodes':nodes,'equipment':items}, open('/tmp/otg-ladders.json','w'), indent=1)
print(len(nodes), 'nodes', len(items), 'items')
