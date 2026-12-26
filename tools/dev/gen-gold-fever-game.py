#!/usr/bin/env python3
"""Writes games/gold-fever/game.json. Kept as a script because the camp layout (buildings,
colliders, labels and emitters) is easier to keep consistent from one table."""
import json, os, math
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'games', 'gold-fever', 'game.json')
PI = math.pi
W = -PI / 2  # front faces -x (west, towards the river)
E = PI / 2   # front faces +x
N = PI       # front faces -z (north)
# camp buildings: asset, position, rotation y, when, collider box half-size (w/2, d/2) or radius
camp = [
 ('camp-wash-station', [-11, 0, 226], W, None, None),
 ('camp-assay-office', [6, 0, 207], 0, None, (4.2, 3.2)),
 ('camp-outfitter', [27, 0, 214], W, None, (3.4, 4.2)),
 ('camp-noticeboard', [12, 0, 226], 0, None, 0.6),
 ('camp-map-table', [21, 0, 230], 0, None, 1.3),
 ('camp-tent', [-1, 0, 240], 0.4, None, 1.7),
 ('camp-campfire', [8, 0, 236], 0, None, 0.7),
 ('camp-spoil-heap', [30, 0, 252], 0, None, None),
 ('camp-tailings-pile', [-2, 0, 214], 0, {'counter': 'produced:tailings', 'gte': 1}, None),
 ('camp-sign', [16, 0, 246], 0, None, 0.3),
 ('rocker-box', [-12, 0, 235], W, 'processing-rocker-box', None),
 ('sluice-box', [-12, 0, 219], W - 0.15, 'processing-sluice-box', None),
 ('long-tom', [-9, 0, 236], W + 0.1, 'processing-long-tom', None),
 ('trommel', [-4, 0, 230], W, 'processing-mechanical-trommel', (1.4, 2.4)),
 ('mechanical-sluice', [-12, 0, 212], W, 'automation-mechanical-sluice', None),
 ('ore-bin', [-1, 0, 252], 0, None, None),
 ('stamp-mill', [-1, 0, 258], 0, 'processing-stamp-mill', (5, 4)),
 ('steam-shed', [10, 0, 266], 0, 'power-steam-engine', (3, 2.5)),
 ('refinery', [38, 0, 206], W, 'processing-refinery', (4, 3)),
 ('centrifuge-plant', [-2, 0, 204], W, 'processing-centrifugal-concentrator', (3, 3)),
 ('mobile-plant', [-6, 0, 194], W, 'automation-mobile-plant', (4, 2.5)),
 ('bunkhouse', [42, 0, 234], W, {'agents': '*', 'gte': 1}, (2.6, 5)),
 ('cookhouse', [44, 0, 220], W, 'camp-cookhouse', (2.5, 3)),
 ('mule-corral', [30, 0, 238], 0, {'any': ['transport-mule-cart', 'automation-pack-mule']}, None),
 ('machine-shed', [46, 0, 252], W, {'any': ['automation-dredge', 'extraction-hydraulic-excavator', 'automation-excavator']}, (4, 5)),
 ('control-room', [34, 0, 196], 0, 'automation-integrated-operation', (3, 2.5)),
 ('power-pole-line', [0, 0, 0], 0, 'power-grid', None),
 ('miner-tent', [36, 0, 244], 0.3, {'agents': 'hired-miner', 'gte': 1}, 1.6),
 ('miner-tent', [40, 0, 247], -0.2, {'agents': 'hired-miner', 'gte': 2}, 1.6),
 ('miner-tent', [44, 0, 244], 0.1, {'agents': 'hired-miner', 'gte': 3}, 1.6),
 ('miner-tent', [38, 0, 250], 0.5, {'agents': 'hired-miner', 'gte': 4}, 1.6),
]
def when_of(w):
    if w is None: return None
    return {'tech': w} if isinstance(w, str) else w
buildings, colliders = [], []
for asset, pos, rot, w, col in camp:
    # onSurface: position y is measured from the ground, so nothing floats off the camp terrace
    b = {'asset': asset, 'position': pos}
    if pos[0] or pos[2]: b['onSurface'] = True
    if asset == 'power-pole-line': b['followGround'] = True
    if rot: b['rotation'] = [0, round(rot, 4), 0]
    if when_of(w): b['when'] = when_of(w)
    buildings.append(b)
    n = len(colliders)
    if isinstance(col, tuple):
        hx, hz = col
        if abs(math.sin(rot)) > 0.7: hx, hz = hz, hx
        colliders.append({'box': [pos[0] - hx, pos[2] - hz, pos[0] + hx, pos[2] + hz]})
    elif isinstance(col, (int, float)): colliders.append({'x': pos[0], 'z': pos[2], 'r': col})
    # a building that is not there yet must not block the way
    if when_of(w) and len(colliders) > n: colliders[-1]['when'] = when_of(w)
buildings += [
 {'asset': 'river-water', 'position': [0, 0, 0], 'material': 'river', 'alpha': 0.86},
 {'asset': 'valley-dressing', 'position': [0, 0, 0], 'followGround': True},
 {'asset': 'trail-marker', 'site': 'alder-mouth', 'offset': [3, 0, 4]},
 {'asset': 'trail-marker', 'site': 'cabin', 'offset': [-6, 0, 5]},
 {'asset': 'trail-marker', 'site': 'settlement', 'offset': [8, 0, 6]},
 {'asset': 'fence-ruin', 'site': 'old-claim', 'offset': [-3, 0, -6], 'onGround': True},
 {'asset': 'claim-wreck', 'discovery': 'broken-sluice', 'onGround': True},
 {'asset': 'miners-cabin', 'discovery': 'alder-cabin', 'onGround': True},
 {'asset': 'settlement-ruins', 'discovery': 'settlement-ruins', 'onGround': True},
 {'asset': 'settlement-restored', 'discovery': 'settlement-ruins', 'onGround': True, 'when': {'flag': 'settlement-restored'}},
 {'asset': 'quartz-vein-face', 'discovery': 'impossible-vein', 'onGround': True, 'emissive': [0.22, 0.22, 0.2]},
 {'asset': 'vein-lattice', 'discovery': 'impossible-vein', 'onGround': True, 'when': {'discovery': 'impossible-vein', 'state': 'investigated'}, 'emissive': [0.5, 0.42, 0.2], 'pulse': {'speed': 1.3}},
 {'asset': 'mine-adit', 'discovery': 'old-adit', 'onGround': True},
 {'asset': 'ancient-structure', 'discovery': 'mother-lode', 'onBedrock': True, 'when': {'discovery': 'mother-lode', 'state': 'exposed'}},
 {'asset': 'ancient-glow', 'discovery': 'mother-lode', 'onBedrock': True, 'when': {'discovery': 'mother-lode', 'state': 'investigated'}, 'emissive': [0.9, 0.75, 0.35], 'pulse': {'speed': 0.8}, 'alpha': 0.55},
]
for b in buildings:
    if 'site' in b and 'offset' not in b: pass
emitters = [
 {'kind': 'smoke', 'position': [8, 0.6, 236], 'interval': 0.35, 'spread': 0.3, 'size': 0.7, 'alpha': 0.25, 'color': [0.55, 0.55, 0.55]},
 {'kind': 'smoke', 'position': [11.5, 6.4, 266.5], 'interval': 0.12, 'when': {'tech': 'power-steam-engine'}, 'spread': 0.5},
 {'kind': 'smoke', 'position': [39.5, 9.2, 207.5], 'interval': 0.1, 'when': {'tech': 'processing-refinery'}, 'spread': 0.4, 'color': [0.45, 0.45, 0.47]},
 {'kind': 'smoke', 'position': [-3.2, 8.4, 255.5], 'interval': 0.18, 'when': {'tech': 'processing-stamp-mill'}, 'spread': 0.4, 'heatFacility': 'ore-bin'},
 {'kind': 'mist', 'site': 'falls-lower', 'offset': [0, 0, 3], 'spread': 7, 'height': 2, 'rate': 0.8},
 {'kind': 'splash', 'site': 'falls-lower', 'offset': [0, 0, 2], 'spread': 6, 'count': 2},
 {'kind': 'mist', 'site': 'falls-upper', 'offset': [0, 0, 3], 'spread': 6, 'height': 2, 'rate': 0.7},
 {'kind': 'splash', 'site': 'falls-upper', 'offset': [0, 0, 2], 'spread': 5, 'count': 2},
 {'kind': 'splash', 'site': 'wash-site', 'offset': [-3, 0.2, 0], 'spread': 1.2, 'count': 1, 'heatFacility': 'wash-station', 'when': {'counter': 'delivered:gravel-low', 'gte': 0}},
]
for em in emitters:
    if em.get('heatFacility') == 'wash-station': em.pop('heatFacility')
S = lambda *l: list(l)
game = {
 'id': 'gold-fever', 'version': '1.0.0', 'title': 'Gold Fever: The Mother Lode',
 'tagline': 'A gold pan, a small sack, and a rumour about Alder Creek. Read the river, find the pay dirt, build a mining empire, and learn why the miners of 1854 vanished.',
 'description': 'A first-person gold-rush prospecting game in a Sierra Nevada river valley.',
 'seed': 1849,
 'extensions': ['./extensions/geology.js', './extensions/prospecting.js', './extensions/assets.js'],
 'definitions': {k: f'./{k}.json' for k in ['resources', 'technology', 'recipes', 'discoveries', 'narrative', 'objectives', 'automation', 'assets']},
 'economy': {'currency': 'dollars', 'symbol': '$', 'startingBalance': 0},
 'systems': {
  'survey': {'cell': 2, 'unknownWeight': 0.04, 'regions': [
     {'id': 'lower-river', 'name': 'the lower river', 'site': 'camp', 'radius': 120, 'water': True},
     {'id': 'canyon', 'name': 'the canyon and falls', 'site': 'falls-lower', 'radius': 110, 'water': True},
     {'id': 'alder-creek', 'name': 'Alder Creek', 'site': 'cabin', 'radius': 90},
     {'id': 'mill-creek', 'name': 'Mill Creek', 'site': 'mill-mouth', 'radius': 80},
     {'id': 'mountain', 'name': 'the mountain', 'site': 'mother-lode', 'radius': 80}],
   'leads': [{'discovery': 'broken-sluice', 'when': {'counter': 'trips', 'gte': 2}}, {'discovery': 'impossible-vein', 'when': {'entry': 'survey-ledger'}},
             {'discovery': 'mother-lode', 'when': {'all': [{'stat': 'gpr', 'gte': 1}, {'any': [{'entry': 'survey-ledger'}, {'entry': 'the-adit'}]}]}}]},
  'ledger': {'gold': 'gold', 'nuggetResource': 'gold-nuggets'},
 },
 'world': {
  'adapter': 'heightfield', 'generator': 'alder-valley', 'size': 201, 'cell': 3.25, 'edgeMargin': 6,
  'materials': ['topsoil', 'river-sand', 'gravel-low', 'gravel-medium', 'gravel-high', 'black-sand', 'clay', 'quartz-ore', 'high-grade-ore', 'rock'],
  'layers': 8, 'amountPerMeter': 100, 'colliders': colliders,
 },
 'player': {
  'controller': 'ground', 'spawn': [9, 0, 240], 'yaw': 0.15, 'pitch': -0.12,
  'stats': {'capacity': 8, 'extractionAmount': 1, 'extractionInterval': 0.42, 'extractionRadius': 0.6, 'reach': 3.3, 'movementSpeed': 5, 'scanRange': 30, 'eyeHeight': 1.65,
            'digPower': 0, 'rockPower': 0, 'surveyAccuracy': 1.1, 'surveyRadius': 0, 'surveyDepth': 0.25, 'sampleTime': 1, 'surveyReport': 0, 'detector': 0, 'gpr': 0, 'gprRange': 0,
            'washLines': 0, 'millLines': 0, 'panSpeed': 1, 'agentSurvey': 0, 'vehicle': 0, 'hover': 0, 'collectibleSlots': 6},
  'inventory': {'rules': [{'type': 'mass', 'stat': 'capacity'}]},
  'startingTech': ['extraction-gold-pan', 'transport-small-sack', 'survey-visual-inspection'],
 },
 'stats': {
  'capacity': {'label': 'Carry', 'unit': 'kg'}, 'extractionAmount': {'label': 'Per scoop', 'unit': 'kg'}, 'extractionInterval': {'label': 'Scoop time', 'unit': 's'},
  'movementSpeed': {'label': 'Speed', 'unit': 'm/s'}, 'reach': {'label': 'Reach', 'unit': 'm'}, 'extractionRadius': {'label': 'Dig width', 'unit': 'm'},
  'digPower': {'label': 'Digging power'}, 'rockPower': {'label': 'Rock-breaking power'},
  'surveyAccuracy': {'label': 'Sample error (lower is better)'}, 'surveyRadius': {'label': 'Sample spread', 'unit': 'cells'}, 'surveyDepth': {'label': 'Sample depth', 'unit': 'm'}, 'sampleTime': {'label': 'Time per sample', 'unit': 's'},
  'detector': {'label': 'Metal detector'}, 'gpr': {'label': 'Ground radar'}, 'washLines': {'label': 'Extra wash lines'}, 'millLines': {'label': 'Extra stamp batteries'},
  'sellPrice': {'label': 'Price paid'}, 'processingSpeed': {'label': 'Processing speed'}, 'energyGeneration': {'label': 'Power', 'unit': '/s'}, 'energyCapacity': {'label': 'Power storage'},
  'agentSurvey': {'label': 'Crews use the survey map'}, 'agentSpeed': {'label': 'Crew speed'}, 'agentCapacity': {'label': 'Crew carry'}, 'agentYield': {'label': 'Crew scoop'}, 'agentRate': {'label': 'Crew pace'},
 },
 'presentation': {
  'environment': 'valley', 'sun': [0.45, 0.62, 0.64], 'sunColor': [1, 0.93, 0.8], 'ambientSky': [0.55, 0.66, 0.82], 'ambientGround': [0.36, 0.38, 0.26],
  'fog': [0.72, 0.8, 0.86], 'fogDensity': 0.0021, 'far': 2600, 'fov': 72,
  'sky': {'type': 'gradient', 'zenith': [0.3, 0.52, 0.82], 'clouds': True},
  'water': {'shallow': [0.26, 0.42, 0.38], 'deep': [0.06, 0.17, 0.21]},
  'titleCamera': {'center': [-14, 2, 150], 'radius': 70, 'height': 26, 'speed': 0.035, 'look': [-18, 0, 120], 'pitch': -0.22},
  'terrain': {'textures': [{'file': 'textures/sand.jpg', 'tile': 2.5, 'materials': ['river-sand']},
                          {'file': 'textures/gravel.jpg', 'tile': 2.2, 'materials': ['gravel-low', 'gravel-medium', 'gravel-high', 'black-sand']},
                          {'file': 'textures/grass.jpg', 'tile': 3.0, 'materials': ['topsoil']}],
              'grassCenter': [9999, 9999], 'grassRadius': 0, 'sand': [0.55, 0.54, 0.5], 'rock': [0.42, 0.4, 0.37], 'rock2': [0.36, 0.35, 0.33], 'grass': [0.33, 0.47, 0.2], 'outerRing': True, 'outerMaterial': 'topsoil',
              'materials': {'topsoil': [0.33, 0.47, 0.2], 'river-sand': [0.8, 0.72, 0.53], 'gravel-low': [0.63, 0.6, 0.54], 'gravel-medium': [0.63, 0.6, 0.54], 'gravel-high': [0.63, 0.6, 0.54],
                            'black-sand': [0.3, 0.29, 0.3], 'clay': [0.55, 0.43, 0.35], 'quartz-ore': [0.86, 0.85, 0.8], 'high-grade-ore': [0.85, 0.76, 0.52], 'rock': [0.43, 0.41, 0.38]}},
  'map': {'background': '#e8dcc0'},
  'glints': {'collectible': [1, 0.93, 0.72], 'rare': [1, 0.82, 0.4], 'artifact': [0.7, 1, 0.9]},
  'particles': {'sand': [0.5, 0.48, 0.44], 'treasure': [1, 0.84, 0.32]},
  'markers': {'structure': '#4a2e14', 'artifact': '#2f7a5a'},
  'decorDistance': 380,
  'emitters': emitters,
 },
 'buildings': buildings,
 'ui': {
  'theme': {'accent': '#2f5e3b', 'accentDark': '#1d3a25', 'panel': 'rgba(43,28,15,.74)', 'ink': '#fbf2dd', 'card': '#f4e8cc', 'cardInk': '#3a2513', 'gold': '#f0c04f',
            'glass': '#bfe6cf', 'soft': '#ead9b2', 'line': '#c9ab78', 'good': '#2f7a4a', 'font': 'Alegreya Sans', 'display': 'IM Fell English SC',
            'fontsUrl': 'https://fonts.googleapis.com/css2?family=Alegreya+Sans:wght@500;700;800;900&family=IM+Fell+English+SC&display=swap',
            'titleGradient': 'linear-gradient(180deg,rgba(20,40,30,0) 25%,rgba(30,18,8,.7))', 'titleShadow': '0 3px 0 #6b4a1f,0 10px 30px rgba(20,10,0,.55)', 'titleColor': '#fbf0d6', 'titleAccent': '#f0c04f'},
  'title': {'heading': ['Gold Fever', 'The Mother Lode'], 'button': 'Stake your claim', 'continue': 'Back to the creek'},
  'pauseText': 'The creek keeps running. Your claim waits for you.',
  'terms': {'extract': 'dig', 'full': '{carry} full! Pan it at the water (R) or take it to the {home}', 'aim': 'Aim at the ground at your feet', 'empty': 'Nothing left to dig here',
            'blocked': 'Too hard for your tool', 'storage': 'Your gold', 'journal': "Prospector's journal", 'shop': 'Outfitter', 'returnHome': 'Camp', 'perAction': 'per scoop',
            'cargo': 'Sack', 'touchPrimary': 'DIG', 'upgradesTab': 'Outfitter', 'researchTab': 'Research', 'processingTab': 'Processing', 'marketTab': 'Assay office',
            'walletLabel': 'Cash', 'menu': 'Menu', 'revealed': 'Something is buried here', 'revealedSub': 'Dig carefully around it.', 'glint': 'Something glints in the ground. Dig right on top of it!',
            'outOfRange': 'Too far from camp', 'floaterUnit': ' kg', 'storageEmpty': 'Nothing in storage yet. Wash some gravel first.'},
  'hud': {'carrySlot': 'carry', 'toolSlot': 'tool', 'rideSlot': 'carry', 'goal': 'economic-victory', 'home': 'wash-station', 'homeLabel': 'Camp', 'homeArrowDistance': 30, 'siteLabelRange': 70,
          'storage': [{'resource': 'gold-dust', 'label': 'Gold dust'}, {'resource': 'gold-nuggets', 'label': 'Nuggets'}, {'resource': 'refined-gold', 'label': 'Gold bars'}, {'resource': 'gold-concentrate', 'label': 'Concentrate'}],
          'labels': [{'facility': 'wash-station', 'text': 'Wash station', 'height': 3.2}, {'facility': 'assay-office', 'text': 'Assay office', 'height': 6.2},
                     {'facility': 'outfitter', 'text': 'Outfitter', 'height': 5.6}, {'facility': 'map-table', 'text': 'Map table', 'height': 2.8}, {'facility': 'noticeboard', 'text': 'Noticeboard', 'height': 3.2},
                     {'facility': 'spoil-heap', 'text': 'Spoil heap', 'height': 3.5}, {'facility': 'ore-bin', 'text': 'Ore bin', 'height': 4}, {'facility': 'refinery', 'text': 'Refinery', 'height': 9.5}]},
  'tabs': ['upgrades', 'research', 'survey', 'machines', 'inventory', 'processing', 'market', 'journal', 'goals', 'ledger', 'settings'],
  'itemStats': {'tool': ['extractionAmount', 'digPower', 'rockPower'], 'carry': ['capacity', 'movementSpeed'], 'survey': ['surveyAccuracy', 'surveyDepth', 'surveyRadius']},
  'glyphs': {
   'five-dots': 'M12 4a1.6 1.6 0 1 0 0.01 0M19.6 9.5a1.6 1.6 0 1 0 0.01 0M16.7 18.5a1.6 1.6 0 1 0 0.01 0M7.3 18.5a1.6 1.6 0 1 0 0.01 0M4.4 9.5a1.6 1.6 0 1 0 0.01 0',
   'pan': 'M3 11h18l-2 5c-1 2-3 3-7 3s-6-1-7-3zM9 14h1M12 15h1M15 14h1', 'map': 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
   'cabin': 'M3 12l9-7 9 7M5 11v9h14v-9M10 20v-5h4v5', 'coin': 'M12 4a8 8 0 1 0 0.01 0M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4',
   'quartz': 'M12 3l5 6-2 11H9L7 9zM12 3v17M7 9h10', 'mountain': 'M2 20l7-12 4 6 3-4 6 10z', 'eye': 'M3 12c3-5 15-5 18 0c-3 5-15 5-18 0zM12 9.5a2.5 2.5 0 1 0 0.01 0',
   'ledger': 'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM8 8h8M8 11h8M8 14h5'},
  'tutorial': [
   {'when': {'not': {'counter': 'extracted', 'gte': 0.5}}, 'text': 'Walk down to the grey gravel bar by the river, look at the ground and hold the mouse button to scoop', 'textTouch': 'Walk down to the grey gravel bar by the river, look at the ground and hold DIG'},
   {'when': {'all': [{'not': {'counter': 'produced:gold-dust', 'gte': 0.001}}, {'not': {'counter': 'extracted', 'gte': 6}}]}, 'text': 'Keep scooping until your sack is full'},
   {'when': {'not': {'counter': 'produced:gold-dust', 'gte': 0.001}}, 'text': 'Stand at the edge of the water and press R to pan your gravel (or walk it into the wash station)', 'textTouch': 'Stand at the edge of the water and tap PAN (or walk it into the wash station)'},
   {'when': {'not': {'counter': 'sold:gold-dust', 'gte': 0.001}}, 'text': 'Colour! Take your gold up to the Assay office to sell it'},
   {'when': {'not': {'counter': 'tech:bought', 'gte': 4}}, 'text': 'Press E at the Outfitter to buy a bigger tool or a bucket', 'textTouch': 'Tap USE at the Outfitter to buy a bigger tool or a bucket'},
   {'when': {'not': {'counter': 'survey:samples', 'gte': 3}}, 'text': 'Press Q to inspect the ground before you dig: rich gravel looks just like poor gravel', 'textTouch': 'Tap TEST to inspect the ground before you dig: rich gravel looks just like poor gravel'},
   {'when': {'not': {'tech': 'survey-test-pan'}}, 'text': 'Buy the Test pan at the Outfitter: Q will then tell you the grade of the ground'},
   {'when': {'not': {'counter': 'survey:rich', 'gte': 1}}, 'text': 'Test-pan the inside of river bends and gravel bars. Your map colours every sample: look for orange and red'},
   {'when': {'not': {'tech': 'processing-sluice-box'}}, 'text': 'A rocker box and then a sluice box catch more of the gold you wash: see Research'},
  ],
 },
 'audio': {
  'sounds': {
   'scoop': [{'burst': 2400, 'q': 1.3, 'dur': 0.1, 'gain': 0.12, 'jitter': 400}, {'burst': 5200, 'q': 2, 'dur': 0.06, 'gain': 0.04, 'delay': 0.04}],
   'shovel': [{'burst': 1300, 'q': 1.1, 'dur': 0.16, 'gain': 0.22, 'jitter': 250}, {'burst': 3600, 'q': 2.5, 'dur': 0.09, 'gain': 0.06, 'delay': 0.05}],
   'pick': [{'tone': 2100, 'dur': 0.12, 'wave': 'triangle', 'gain': 0.1, 'to': 1700}, {'burst': 900, 'q': 1.2, 'dur': 0.16, 'gain': 0.24, 'delay': 0.02}],
   'auger': [{'burst': 420, 'q': 0.9, 'dur': 0.3, 'gain': 0.22, 'filter': 'lowpass', 'to': 160}, {'tone': 110, 'dur': 0.25, 'wave': 'sawtooth', 'gain': 0.03}],
   'bucket': [{'burst': 220, 'q': 0.8, 'dur': 0.45, 'gain': 0.34, 'filter': 'lowpass', 'to': 70}, {'burst': 1600, 'q': 1, 'dur': 0.3, 'gain': 0.07, 'delay': 0.08}],
   'drill': [{'tone': 85, 'dur': 0.3, 'wave': 'square', 'gain': 0.05}, {'burst': 700, 'q': 1.4, 'dur': 0.22, 'gain': 0.2}],
   'step': [{'burst': 1100, 'jitter': 300, 'q': 0.9, 'dur': 0.06, 'gain': 0.05, 'filter': 'bandpass'}],
   'deposit': [{'burst': 900, 'q': 0.5, 'dur': 0.9, 'gain': 0.22, 'filter': 'bandpass', 'to': 2400}, {'burst': 300, 'q': 0.7, 'dur': 0.5, 'gain': 0.16, 'filter': 'lowpass'}],
   'wash': [{'burst': 1400, 'q': 0.6, 'dur': 0.7, 'gain': 0.12, 'to': 600}, {'burst': 3000, 'q': 1.5, 'dur': 0.4, 'gain': 0.04, 'delay': 0.2}],
   'pan-gold': [{'tone': 3150, 'dur': 0.09, 'wave': 'sine', 'gain': 0.07}, {'tone': 4200, 'dur': 0.12, 'wave': 'sine', 'gain': 0.05, 'delay': 0.06}, {'tone': 3700, 'dur': 0.2, 'wave': 'sine', 'gain': 0.04, 'delay': 0.13}],
   'nugget': [{'tone': 1568, 'dur': 0.35, 'wave': 'sine', 'gain': 0.13}, {'tone': 2093, 'dur': 0.35, 'wave': 'sine', 'gain': 0.12, 'delay': 0.11}, {'tone': 3136, 'dur': 0.8, 'wave': 'sine', 'gain': 0.1, 'delay': 0.22}, {'tone': 6272, 'dur': 0.6, 'wave': 'sine', 'gain': 0.025, 'delay': 0.3}],
   'sell': [{'burst': 5200, 'q': 3, 'dur': 0.08, 'gain': 0.08, 'filter': 'highpass'}, {'tone': 1760, 'dur': 0.12, 'wave': 'triangle', 'gain': 0.08, 'delay': 0.06}, {'tone': 2637, 'dur': 0.45, 'wave': 'triangle', 'gain': 0.1, 'delay': 0.14}],
   'buy': [{'tone': 392, 'dur': 0.18, 'wave': 'triangle', 'gain': 0.13}, {'tone': 494, 'dur': 0.18, 'wave': 'triangle', 'gain': 0.13, 'delay': 0.08}, {'tone': 587, 'dur': 0.3, 'wave': 'triangle', 'gain': 0.13, 'delay': 0.16}],
   'find': [{'tone': 784, 'dur': 0.2, 'wave': 'triangle', 'gain': 0.12}, {'tone': 1175, 'dur': 0.3, 'wave': 'triangle', 'gain': 0.12, 'delay': 0.08}],
   'find-rare': [{'tone': 587, 'dur': 0.25, 'wave': 'triangle', 'gain': 0.13}, {'tone': 784, 'dur': 0.25, 'wave': 'triangle', 'gain': 0.13, 'delay': 0.09}, {'tone': 1175, 'dur': 0.5, 'wave': 'triangle', 'gain': 0.13, 'delay': 0.18}],
   'full': [{'tone': 196, 'dur': 0.18, 'wave': 'square', 'gain': 0.05, 'to': 140}],
   'beep': [{'tone': 1900, 'dur': 0.05, 'wave': 'sine', 'gain': 0.05}],
   'chirp': [{'tone': 900, 'dur': 0.08, 'wave': 'square', 'gain': 0.035, 'to': 1800}],
   'sample': [{'burst': 1800, 'q': 0.8, 'dur': 0.5, 'gain': 0.08, 'to': 900}, {'tone': 2400, 'dur': 0.08, 'wave': 'sine', 'gain': 0.04, 'delay': 0.45}],
   'machine': [{'burst': 160, 'q': 0.7, 'dur': 0.3, 'gain': 0.1, 'filter': 'lowpass'}],
   'bird': [{'tone': 2800, 'dur': 0.09, 'wave': 'sine', 'gain': 0.025, 'to': 3600}, {'tone': 3200, 'dur': 0.12, 'wave': 'sine', 'gain': 0.022, 'to': 2500, 'delay': 0.13}],
   'bird2': [{'tone': 1900, 'dur': 0.22, 'wave': 'sine', 'gain': 0.022, 'to': 2700}, {'tone': 2700, 'dur': 0.18, 'wave': 'sine', 'gain': 0.018, 'to': 1800, 'delay': 0.26}],
   'dump': [{'burst': 500, 'q': 0.6, 'dur': 0.5, 'gain': 0.2, 'filter': 'lowpass', 'to': 150}],
   'discovery': [{'tone': 262, 'dur': 0.5, 'wave': 'triangle', 'gain': 0.11}, {'tone': 330, 'dur': 0.5, 'wave': 'triangle', 'gain': 0.11, 'delay': 0.14}, {'tone': 392, 'dur': 0.5, 'wave': 'triangle', 'gain': 0.11, 'delay': 0.28}, {'tone': 494, 'dur': 0.9, 'wave': 'triangle', 'gain': 0.1, 'delay': 0.42}],
   'journal': [{'burst': 4000, 'q': 0.6, 'dur': 0.25, 'gain': 0.05, 'to': 2000}, {'tone': 880, 'dur': 0.3, 'wave': 'sine', 'gain': 0.05, 'delay': 0.15}],
  },
  'loops': {
   'wind': {'noise': 'lowpass', 'f': 520, 'q': 0.5, 'gain': 0.035},
   'river': {'noise': 'bandpass', 'f': 850, 'q': 0.45},
   'falls': {'noise': 'lowpass', 'f': 1400, 'q': 0.3},
   'motor': {'osc': 'sawtooth', 'f': 62, 'lowpass': 420},
   'diesel': {'osc': 'sawtooth', 'f': 44, 'lowpass': 260},
   'drill': {'osc': 'square', 'f': 92, 'lowpass': 700},
   'rails': {'noise': 'bandpass', 'f': 2400, 'q': 2},
   'engine': {'osc': 'sawtooth', 'f': 55, 'lowpass': 320},
   'hum': {'osc': 'sine', 'f': 120, 'lowpass': 1600},
   'mill': {'noise': 'lowpass', 'f': 240, 'q': 1.2},
  },
  'ambient': 'wind',
 },
 'controls': [['W A S D', 'walk'], ['Mouse', 'look'], ['Hold click', 'dig'], ['R', 'pan at the water'], ['Q', 'sample the ground'], ['G', 'dump the load'], ['H', 'survey heatmap'], ['E', 'shop / use'], ['J', 'journal'], ['Shift', 'run'], ['M', 'mute']],
}
with open(OUT, 'w') as f: json.dump(game, f, indent=1); f.write('\n')
print('game.json:', len(buildings), 'buildings,', len(colliders), 'colliders')
