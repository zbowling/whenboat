"""The areas, their tiles, and the way from real metres to the table."""
import math
from functools import cache
from pathlib import Path
import numpy as np, shapely as sh
from scipy import ndimage as nd

# The table of landscape.py. Its metres times 36,000 are real ones, x to the east and y to the north, within 0.2%.
LON, LAT, X, Y, SCALE = -122.35, 37.89, 2.44, 3.09, 36000
TALL = 1.25   # buildings, as in models.py
RELIEF = 1.65  # hills above LOW, as in coast.py
LOW = 8.0
BANK = .0003  # the level ground of bay.glb, in metres of the table
FLAT = .00012  # the tiles' own: 4 real metres above the water, as high as a ferry dock's shore

SIDE = .02    # a tile, in metres of the table: 720 real metres
EDGE = 130    # real metres read around a tile
# The scans count their degrees in NAD 83, and the maps in WGS 84. In metres east and north, this is how far that puts a scan
# off the maps, measured where buildings stand. By the definitions it is 1.5 and -.2.
SCAN = 1., -.2
CELL = .5

# San Francisco's tiles go on down the Peninsula. They end at the airport, the highways 380 and 280 to Daly City, and Highway 1
# down to the ocean. In degrees, clockwise from the north-west.
INSIDE = [(-122.5300, 37.8200), (-122.3500, 37.8200), (-122.3500, 37.6385), (-122.3850, 37.6385), (-122.3998, 37.6385),
          (-122.4009, 37.6382), (-122.4040, 37.6360), (-122.4058, 37.6347), (-122.4078, 37.6341), (-122.4100, 37.6340),
          (-122.4128, 37.6341), (-122.4145, 37.6344), (-122.4168, 37.6339), (-122.4188, 37.6331), (-122.4209, 37.6321),
          (-122.4232, 37.6310), (-122.4259, 37.6299), (-122.4363, 37.6314), (-122.4380, 37.6333), (-122.4394, 37.6362),
          (-122.4404, 37.6377), (-122.4419, 37.6395), (-122.4445, 37.6422), (-122.4485, 37.6446), (-122.4498, 37.6458),
          (-122.4524, 37.6497), (-122.4533, 37.6513), (-122.4542, 37.6523), (-122.4641, 37.6601), (-122.4653, 37.6619),
          (-122.4655, 37.6634), (-122.4659, 37.6673), (-122.4659, 37.6689), (-122.4664, 37.6704), (-122.4678, 37.6730),
          (-122.4693, 37.6749), (-122.4707, 37.6765), (-122.4728, 37.6760), (-122.4740, 37.6741), (-122.4756, 37.6719),
          (-122.4819, 37.6704), (-122.4852, 37.6681), (-122.4855, 37.6653), (-122.4851, 37.6638), (-122.4838, 37.6610),
          (-122.4850, 37.6582), (-122.4870, 37.6575), (-122.5300, 37.6575)]
# The East Bay's end: Point Pinole, Richmond Parkway and I-80 past San Pablo, the parks along the ridge to Lake Chabot, then I-580, I-238
# and I-880.
EAST = [(-122.4500, 37.9300), (-122.4350, 37.9600), (-122.4350, 37.9971), (-122.3490, 37.9971), (-122.3471, 37.9953), (-122.3462, 37.9948),
        (-122.3452, 37.9947), (-122.3419, 37.9947), (-122.3404, 37.9944), (-122.3390, 37.9939), (-122.3375, 37.9930), (-122.3364, 37.9911),
        (-122.3354, 37.9913), (-122.3343, 37.9914), (-122.3304, 37.9901), (-122.3295, 37.9900), (-122.3281, 37.9901), (-122.3262, 37.9906),
        (-122.3254, 37.9906), (-122.3235, 37.9899), (-122.3212, 37.9886), (-122.3174, 37.9871), (-122.3165, 37.9869), (-122.3159, 37.9848),
        (-122.3178, 37.9785), (-122.3216, 37.9675), (-122.3230, 37.9660), (-122.3275, 37.9635), (-122.3262, 37.9634), (-122.3215, 37.9634),
        (-122.3165, 37.9628), (-122.3140, 37.9592), (-122.3148, 37.9545), (-122.3163, 37.9510), (-122.3125, 37.9468), (-122.3101, 37.9450),
        (-122.2952, 37.9314), (-122.2906, 37.9292), (-122.2913, 37.9276), (-122.2867, 37.9243), (-122.2811, 37.9187), (-122.2745, 37.9195),
        (-122.2700, 37.9140), (-122.2682, 37.9060), (-122.2676, 37.9043), (-122.2640, 37.9037), (-122.2613, 37.9014), (-122.2567, 37.8997),
        (-122.2561, 37.8962), (-122.2527, 37.8952), (-122.2502, 37.8933), (-122.2492, 37.8871), (-122.2452, 37.8840), (-122.2436, 37.8811),
        (-122.2396, 37.8834), (-122.2385, 37.8790), (-122.2340, 37.8755), (-122.2290, 37.8705), (-122.2188, 37.8647), (-122.2163, 37.8626),
        (-122.2148, 37.8602), (-122.2107, 37.8576), (-122.2088, 37.8531), (-122.2080, 37.8528), (-122.2043, 37.8529), (-122.2019, 37.8522),
        (-122.1997, 37.8490), (-122.1992, 37.8487), (-122.1978, 37.8484), (-122.1957, 37.8465), (-122.1952, 37.8447), (-122.1940, 37.8435),
        (-122.1934, 37.8421), (-122.1926, 37.8416), (-122.1915, 37.8416), (-122.1909, 37.8413), (-122.1903, 37.8403), (-122.1883, 37.8382),
        (-122.1863, 37.8381), (-122.1848, 37.8385), (-122.1837, 37.8380), (-122.1831, 37.8346), (-122.1832, 37.8332), (-122.1843, 37.8319),
        (-122.1843, 37.8310), (-122.1862, 37.8294), (-122.1867, 37.8273), (-122.1854, 37.8246), (-122.1856, 37.8214), (-122.1850, 37.8208),
        (-122.1831, 37.8206), (-122.1809, 37.8194), (-122.1790, 37.8197), (-122.1775, 37.8194), (-122.1770, 37.8187), (-122.1770, 37.8173),
        (-122.1755, 37.8161), (-122.1755, 37.8149), (-122.1753, 37.8144), (-122.1744, 37.8137), (-122.1728, 37.8135), (-122.1722, 37.8128),
        (-122.1724, 37.8121), (-122.1729, 37.8109), (-122.1727, 37.8093), (-122.1718, 37.8078), (-122.1703, 37.8066), (-122.1698, 37.8065),
        (-122.1683, 37.8061), (-122.1659, 37.8054), (-122.1652, 37.8048), (-122.1653, 37.8036), (-122.1649, 37.8028), (-122.1630, 37.8020),
        (-122.1616, 37.8019), (-122.1605, 37.8013), (-122.1598, 37.7999), (-122.1581, 37.7989), (-122.1577, 37.7976), (-122.1573, 37.7971),
        (-122.1561, 37.7967), (-122.1550, 37.7959), (-122.1527, 37.7953), (-122.1515, 37.7942), (-122.1496, 37.7934), (-122.1480, 37.7934),
        (-122.1469, 37.7928), (-122.1456, 37.7927), (-122.1446, 37.7918), (-122.1435, 37.7914), (-122.1428, 37.7907), (-122.1418, 37.7902),
        (-122.1414, 37.7896), (-122.1415, 37.7888), (-122.1423, 37.7879), (-122.1424, 37.7865), (-122.1410, 37.7852), (-122.1395, 37.7846),
        (-122.1379, 37.7830), (-122.1375, 37.7821), (-122.1379, 37.7810), (-122.1376, 37.7803), (-122.1367, 37.7799), (-122.1349, 37.7799),
        (-122.1336, 37.7786), (-122.1317, 37.7781), (-122.1313, 37.7774), (-122.1317, 37.7760), (-122.1305, 37.7740), (-122.1296, 37.7736),
        (-122.1279, 37.7737), (-122.1272, 37.7732), (-122.1270, 37.7724), (-122.1277, 37.7714), (-122.1277, 37.7706), (-122.1272, 37.7699),
        (-122.1257, 37.7688), (-122.1218, 37.7612), (-122.1207, 37.7601), (-122.1202, 37.7586), (-122.1170, 37.7545), (-122.1171, 37.7535),
        (-122.1151, 37.7503), (-122.1150, 37.7494), (-122.1153, 37.7484), (-122.1182, 37.7465), (-122.1185, 37.7460), (-122.1185, 37.7454),
        (-122.1171, 37.7431), (-122.1180, 37.7390), (-122.1203, 37.7335), (-122.1203, 37.7329), (-122.1108, 37.7221), (-122.1099, 37.7216),
        (-122.1093, 37.7192), (-122.1075, 37.7180), (-122.1046, 37.7149), (-122.1090, 37.7130), (-122.1122, 37.7130), (-122.1157, 37.7142),
        (-122.1173, 37.7166), (-122.1182, 37.7173), (-122.1197, 37.7178), (-122.1211, 37.7173), (-122.1216, 37.7168), (-122.1218, 37.7160),
        (-122.1208, 37.7112), (-122.1221, 37.7094), (-122.1221, 37.7086), (-122.1216, 37.7080), (-122.1198, 37.7071), (-122.1190, 37.7063),
        (-122.1162, 37.7050), (-122.1084, 37.7001), (-122.1011, 37.6923), (-122.0994, 37.6913), (-122.0974, 37.6908), (-122.0985, 37.6902),
        (-122.1114, 37.6887), (-122.1140, 37.6888), (-122.1290, 37.6909), (-122.1355, 37.6904), (-122.1370, 37.6899), (-122.1174, 37.6764),
        (-122.1125, 37.6728), (-122.1108, 37.6711), (-122.1100, 37.6600), (-122.4500, 37.6600)]
# Marin's end: the Golden Gate Bridge and the headlands, the parks around Mill Valley, Kentfield and Fairfax, the ridge over San Anselmo,
# Lucas Valley Road and Smith Ranch Road, and where the bridge to Richmond starts.
NORTH = [(-122.4783, 37.8226), (-122.4787, 37.8285), (-122.4792, 37.8314), (-122.4812, 37.8334), (-122.4829, 37.8335),
         (-122.4867, 37.8386), (-122.4860, 37.8418), (-122.4869, 37.8468), (-122.4930, 37.8536), (-122.5022, 37.8600),
         (-122.5034, 37.8602), (-122.5067, 37.8620), (-122.5080, 37.8643), (-122.5089, 37.8652), (-122.5134, 37.8671),
         (-122.5178, 37.8674), (-122.5184, 37.8679), (-122.5193, 37.8695), (-122.5208, 37.8705), (-122.5223, 37.8708),
         (-122.5239, 37.8706), (-122.5252, 37.8700), (-122.5265, 37.8689), (-122.5296, 37.8677), (-122.5306, 37.8676),
         (-122.5350, 37.8684), (-122.5366, 37.8701), (-122.5382, 37.8710), (-122.5401, 37.8711), (-122.5435, 37.8705),
         (-122.5444, 37.8709), (-122.5462, 37.8723), (-122.5486, 37.8730), (-122.5495, 37.8742), (-122.5497, 37.8767),
         (-122.5512, 37.8783), (-122.5516, 37.8791), (-122.5502, 37.8831), (-122.5504, 37.8842), (-122.5518, 37.8865),
         (-122.5517, 37.8872), (-122.5507, 37.8883), (-122.5501, 37.8895), (-122.5503, 37.8911), (-122.5509, 37.8923),
         (-122.5521, 37.8931), (-122.5540, 37.8935), (-122.5555, 37.8933), (-122.5573, 37.8926), (-122.5584, 37.8926),
         (-122.5592, 37.8930), (-122.5605, 37.8946), (-122.5618, 37.8952), (-122.5657, 37.8959), (-122.5680, 37.8967),
         (-122.5704, 37.8967), (-122.5719, 37.8976), (-122.5721, 37.8987), (-122.5710, 37.9012), (-122.5714, 37.9027),
         (-122.5723, 37.9037), (-122.5749, 37.9052), (-122.5775, 37.9072), (-122.5791, 37.9092), (-122.5791, 37.9104),
         (-122.5774, 37.9124), (-122.5737, 37.9133), (-122.5715, 37.9148), (-122.5709, 37.9156), (-122.5705, 37.9168),
         (-122.5706, 37.9177), (-122.5722, 37.9198), (-122.5724, 37.9204), (-122.5712, 37.9224), (-122.5698, 37.9229),
         (-122.5677, 37.9223), (-122.5665, 37.9223), (-122.5643, 37.9231), (-122.5610, 37.9263), (-122.5592, 37.9271),
         (-122.5579, 37.9281), (-122.5565, 37.9286), (-122.5554, 37.9295), (-122.5547, 37.9308), (-122.5544, 37.9338),
         (-122.5547, 37.9347), (-122.5555, 37.9357), (-122.5576, 37.9368), (-122.5590, 37.9380), (-122.5616, 37.9390),
         (-122.5639, 37.9391), (-122.5648, 37.9395), (-122.5664, 37.9424), (-122.5685, 37.9438), (-122.5706, 37.9445),
         (-122.5716, 37.9454), (-122.5728, 37.9481), (-122.5716, 37.9513), (-122.5718, 37.9537), (-122.5726, 37.9551),
         (-122.5746, 37.9563), (-122.5750, 37.9569), (-122.5747, 37.9597), (-122.5752, 37.9608), (-122.5765, 37.9623),
         (-122.5760, 37.9650), (-122.5770, 37.9672), (-122.5785, 37.9682), (-122.5810, 37.9685), (-122.5818, 37.9689),
         (-122.5823, 37.9694), (-122.5826, 37.9708), (-122.5832, 37.9719), (-122.5844, 37.9728), (-122.5859, 37.9732),
         (-122.5891, 37.9728), (-122.5914, 37.9737), (-122.5932, 37.9738), (-122.5953, 37.9732), (-122.5979, 37.9730),
         (-122.6013, 37.9714), (-122.6032, 37.9713), (-122.6056, 37.9715), (-122.6075, 37.9710), (-122.6095, 37.9709),
         (-122.6120, 37.9700), (-122.6158, 37.9714), (-122.6187, 37.9715), (-122.6198, 37.9719), (-122.6208, 37.9726),
         (-122.6213, 37.9736), (-122.6210, 37.9746), (-122.6167, 37.9769), (-122.6147, 37.9794), (-122.6136, 37.9797),
         (-122.6097, 37.9794), (-122.6071, 37.9801), (-122.6038, 37.9828), (-122.6030, 37.9839), (-122.6029, 37.9859),
         (-122.6046, 37.9884), (-122.6050, 37.9902), (-122.6059, 37.9915), (-122.6077, 37.9932), (-122.6074, 37.9955),
         (-122.6089, 38.0001), (-122.6087, 38.0009), (-122.6065, 38.0035), (-122.6032, 38.0045), (-122.6014, 38.0044),
         (-122.5999, 38.0047), (-122.5984, 38.0057), (-122.5974, 38.0073), (-122.5973, 38.0088), (-122.5978, 38.0099),
         (-122.6001, 38.0117), (-122.6028, 38.0128), (-122.6033, 38.0137), (-122.6029, 38.0147), (-122.6017, 38.0153),
         (-122.5989, 38.0155), (-122.5951, 38.0170), (-122.5939, 38.0182), (-122.5932, 38.0201), (-122.5920, 38.0208),
         (-122.5891, 38.0208), (-122.5869, 38.0197), (-122.5845, 38.0194), (-122.5824, 38.0186), (-122.5808, 38.0186),
         (-122.5796, 38.0189), (-122.5784, 38.0197), (-122.5762, 38.0220), (-122.5759, 38.0231), (-122.5764, 38.0249),
         (-122.5763, 38.0258), (-122.5758, 38.0266), (-122.5749, 38.0270), (-122.5740, 38.0270), (-122.5729, 38.0264),
         (-122.5719, 38.0249), (-122.5704, 38.0240), (-122.5653, 38.0235), (-122.5638, 38.0238), (-122.5618, 38.0249),
         (-122.5581, 38.0256), (-122.5544, 38.0270), (-122.5504, 38.0270), (-122.5436, 38.0242), (-122.5410, 38.0222),
         (-122.5374, 38.0204), (-122.5358, 38.0199), (-122.5306, 38.0194), (-122.5279, 38.0185), (-122.5255, 38.0185),
         (-122.5210, 38.0195), (-122.4200, 38.0195), (-122.4100, 37.9900), (-122.4100, 37.9500), (-122.4866, 37.9500),
         (-122.4850, 37.9481), (-122.4816, 37.9465), (-122.4787, 37.9462), (-122.4752, 37.9474), (-122.4742, 37.9471),
         (-122.4734, 37.9464), (-122.4734, 37.9456), (-122.4739, 37.9448), (-122.4772, 37.9436), (-122.4786, 37.9419),
         (-122.4796, 37.9412), (-122.4796, 37.9330), (-122.4099, 37.9330), (-122.4100, 37.8226)]
# Vallejo's and Mare Island's end at the highways to the north and east, and at the strait.
VALLEJO = [(-122.3100, 38.1180), (-122.2989, 38.1174), (-122.2897, 38.1175), (-122.2868, 38.1180), (-122.2774, 38.1215),
           (-122.2730, 38.1232), (-122.2708, 38.1245), (-122.2610, 38.1333), (-122.2568, 38.1391), (-122.2543, 38.1414),
           (-122.2501, 38.1425), (-122.2425, 38.1419), (-122.2384, 38.1415), (-122.2331, 38.1414), (-122.2228, 38.1413),
           (-122.2183, 38.1420), (-122.2203, 38.1388), (-122.2223, 38.1357), (-122.2260, 38.1297), (-122.2284, 38.1262),
           (-122.2298, 38.1233), (-122.2303, 38.1203), (-122.2302, 38.1169), (-122.2297, 38.1120), (-122.2296, 38.1036),
           (-122.2299, 38.0957), (-122.2301, 38.0931), (-122.2305, 38.0913), (-122.2323, 38.0873), (-122.2331, 38.0845),
           (-122.2334, 38.0816), (-122.2328, 38.0784), (-122.2317, 38.0760), (-122.2289, 38.0721), (-122.2269, 38.0692),
           (-122.2260, 38.0672), (-122.2252, 38.0612), (-122.2254, 38.0570), (-122.3100, 38.0570)]
# Each area: the tiles from its south-west to its north-east corner, and the laser scans that cover it, with
# `older` ones for their holes. `land` holds a place on each piece of land to build, on the table, or it is the largest.
# `shore` is how many tiles inland it reaches, and `highway` the one it ends at in the east or `within` its outline, so
# that no street of homes is cut in two.
AREAS = {
    "sf": dict(box=(-22, -39, 0, -10), older=["ARRA-CA_SanFranCoast_2010"], scans=["CA_SanFrancisco_1_B23", "CA_CaliforniaGaps_3_B23"], within=INSIDE),
    "al": dict(box=(1, -23, 17, -14), older=["ARRA-CA_SanFranCoast_2010"], scans=["CA_AlamedaCo_2_2021", "CA_AlamedaCo_3_2021"], land=[(.20, -.36), (.152, -.378)]),
    "ti": dict(box=(-4, -14, 0, -8), scans=["CA_SanFrancisco_1_B23"], land=[(-.045, -.205)]),
    "ok": dict(box=(0, -23, 29, -9), older=["ARRA-CA_SanFranCoast_2010"], scans=["CA_AlamedaCo_2_2021", "CA_AlamedaCo_3_2021", "CA_AlamedaCo_1_2021"], land=[(.20, -.26), (.245, -.333), (.271, -.449), (.332, -.449), (.369, -.447)], within=EAST),
    "bf": dict(box=(8, -33, 32, -23), older=["ARRA-CA_SanFranCoast_2010"], scans=["CA_AlamedaCo_1_2021", "CA_AlamedaCo_2_2021", "CA_AlamedaCo_3_2021"], land=[(.30, -.52)], within=EAST),
    "by": dict(box=(2, -9, 21, 1), older=["USGS_LPC_CA_NoCAL_Wildfires_B5b_2018", "ARRA-CA_SanFranCoast_2010"], scans=["CA_AlamedaCo_2_2021", "CA_AlamedaCo_3_2021"], within=EAST,
               land=[(.2, -.05), (.0674, .0184)]),
    "ri": dict(box=(-11, 1, 13, 17), older=["CA_NoCAL_Wildfires_TL_QL2_2018"], scans=["CA_AlamedaCo_3_2021", "USGS_LPC_CA_NoCAL_Wildfires_B5b_2018"], within=EAST),
    "mn": dict(box=(-34, -11, -8, 22), scans=["USGS_LPC_CA_NoCal_Wildfires_B5b_QL1_2018"], within=NORTH,
               land=[(-.392, .0), (-.29, -.03), (-.20, -.085), (-.3294, -.102), (-.3855, .179), (-.335, .163)]),
    # Alcatraz, Brooks Island, Red Rock, and the two Marin Islands off San Rafael.
    "az": dict(box=(-11, -11, -7, -8), scans=["CA_SanFrancisco_1_B23"], land=[(-.1778, -.1955)]),
    "bi": dict(box=(-5, -2, 1, 3), scans=[], land=[(-.0189, .0239)]),
    "rr": dict(box=(-12, 4, -8, 8), scans=[], land=[(-.1976, .1211)]),
    "mi": dict(box=(-17, 10, -13, 13), scans=["USGS_LPC_CA_NoCal_Wildfires_B5b_QL1_2018"], land=[(-.2996, .2345), (-.2881, .2303)]),
    "va": dict(box=(4, 25, 17, 40), scans=["CA_SolanoCounty_1_A23"], within=VALLEJO, land=[(.23, .64), (.18, .60)]),
}
# Land that is level, whatever heaps of earth stood on it the day it was scanned, on the table: west, south, east, north.
# Treasure Island, Alameda Point's old airfield, and the airport's south field inside its dike.
LEVEL = [(-.0720, -.2325, -.0150, -.1600), (.0300, -.3570, .0990, -.2950), (.2400, -.6000, .3400, -.5150),
         (.1630, -.3083, .1726, -.3020),   # Alameda Landing's building site
         (.0925, -.2420, .1080, -.2330)]  # a warehouse at the Port of Oakland that is newer than the scan
# Where the scan has a factory that is gone from the map since, whose roofs would be trees: west, south, east, north.
GONE = [(.2950, -.3745, .3010, -.3630)]  # beside the Fruitvale bridge
# The inland sides of the tiles, where their ground eases down or up to the map's own, in real metres. make.py finds them.
INLAND = []
# Where the sand along the water is a beach, not a bare lot: west, south, east, north.
BEACHES = [(.1720, -.4460, .2720, -.3680)]  # Alameda's, from Crab Cove to Elsie Roemer
# Where OpenStreetMap's beaches are drawn as it has them: the ocean's, from Baker Beach to Mussel Rock.
SANDS = (-.4200, -.6900, -.3180, -.2800)


def table(lon, lat):
    """Real metres on the table's plane."""
    return (np.asarray(lon) - LON) * X * SCALE, (np.asarray(lat) - LAT) * Y * SCALE


def degrees(x, y):
    return x / SCALE / X + LON, y / SCALE / Y + LAT


def scanned(i, j):
    """The corner of a tile's scan and photo, moved onto the maps."""
    x, y = bounds(i, j, EDGE)[:2]
    return x - SCAN[0], y - SCAN[1]


def bounds(i, j, edge=0):
    s = SIDE * SCALE
    return i * s - edge, j * s - edge, (i + 1) * s + edge, (j + 1) * s + edge


@cache
def beside(i, j):
    """The inland sides close enough to a tile to matter there: the whole of them takes long to measure from."""
    sides = sh.clip_by_rect(INLAND[0], *bounds(i, j, 1400))
    sh.prepare(sides)
    return sides


def ease(x, y):
    """0 at the inland sides, 1 from 350 m of them."""
    if not INLAND:
        return np.ones(np.shape(x))
    x, y = np.asarray(x, "f8"), np.asarray(y, "f8")
    if not x.size:
        return np.ones(x.shape)
    low, top = (x.min(), y.min()), (x.max(), y.max())
    i, j = (int(v // (SIDE * SCALE)) for v in low)
    sides = beside(i, j) if max(top[0] - bounds(i, j)[2], top[1] - bounds(i, j)[3]) < 1000 else INLAND[0]
    if sides.is_empty:
        return np.ones(x.shape)
    t = np.clip(sh.distance(sides, sh.points(x, y)) / 350, 0, 1)
    return t * t * (3 - 2 * t)


@cache
def kept():
    """The places where the map keeps its own ground and models, in real metres."""
    def shape(k):
        if len(k) == 3:
            return sh.Point(k[0] * SCALE, k[1] * SCALE).buffer(k[2] * SCALE)
        return sh.box(*(v * SCALE for v in k)) if len(k) == 4 else sh.Polygon(np.array(k) * SCALE)
    return sh.union_all([shape(k) for k in KEEP])


def joins(x, y):
    """1 where the tiles meet the map's own ground around a kept place, 0 from 70 m of it."""
    t = np.clip(1 - sh.distance(kept(), sh.points(x, y)) / 70, 0, 1)
    return t * t * (3 - 2 * t)


# Where the ground is the hill of coast.py, which holds the bridge's tunnel: Yerba Buena. The map's own bridge and ramps cross it.
HILL = (-.0540, -.2600, -.0190, -.2325)


STEP = .0002


@cache
def ours():
    """The triangles of bay.glb's ground: east, north and up. Bridges, ships and piers are too small to be land."""
    import crossings, split
    tri = next(t for name, t in split.layers(Path(__file__).parents[5] / "web/brand/bay/bay.glb") if name == "bay")
    thing = crossings.parts(tri)
    tri = np.stack([tri[..., 0], -tri[..., 2], tri[..., 1]], -1)
    a, b = tri[:, 1, :2] - tri[:, 0, :2], tri[:, 2, :2] - tri[:, 0, :2]
    return tri, np.bincount(thing, abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2)[thing] > 1e-4


def shown(west, south, east, north):
    """The low ground of bay.glb above the water in a box of the table with its banks, without its bridges."""
    tri, land = ours()
    here = land & (tri[..., 0].max(1) > west) & (tri[..., 0].min(1) < east) & (tri[..., 1].max(1) > south) & (tri[..., 1].min(1) < north)
    plan = tri[here & (tri[..., 2].max(1) > .00004) & (tri[..., 2].max(1) < .0005)][..., :2]
    shape = sh.polygons(np.concatenate([plan, plan[:, :1]], 1)) if len(plan) else np.array([])
    return sh.union_all(shape[sh.area(shape) > 1e-11], grid_size=1e-7) if len(plan) else sh.Polygon()


@cache
def lawns():
    """The bare level ground of bay.glb in the kept places, one color whatever is there: its shape in real metres, and its height
    as a function of a place. What is higher is the deck of a bridge."""
    tri, land = ours()
    normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    level = abs(normal[:, 2]) > .99 * np.linalg.norm(normal, axis=1)
    west, south, east, north = np.array(kept().bounds) / SCALE
    near = level & (tri[..., 0].max(1) > west) & (tri[..., 0].min(1) < east) & (tri[..., 1].max(1) > south) & (tri[..., 1].min(1) < north)
    high = tri[..., 2].max(1)
    # A triangle can rise a little toward a far corner. At that corner's height it would cover what stands beside it.
    slopes = high - tri[..., 2].min(1) > 4e-6

    def on(corner, n):
        return lambda x, y: corner[2] - ((x / SCALE - corner[0]) * n[0] + (y / SCALE - corner[1]) * n[1]) / n[2]

    def plan(some):
        t = tri[some][..., :2] * SCALE
        return sh.make_valid(sh.polygons(np.concatenate([t, t[:, :1]], 1)))
    out = []
    some = near & land & (high > .0001) & (high < .001)
    for k in np.flatnonzero(some & slopes):
        shape = sh.intersection(plan([k])[0], kept())
        if shape.area > 1:
            out.append((shape, on(tri[k, 0], normal[k])))
    for h in np.unique(high[some & ~slopes].round(5)):
        ground = plan(near & land & ~slopes & (abs(high - h) < 6e-6))
        shape = sh.union_all(ground[sh.intersects(ground, kept())]).intersection(kept())
        if shape.area > 1:
            out.append((shape, lambda x, y, h=h: np.full(np.shape(x), h)))
    return out


@cache
def docks():
    """The floats and docks of bay.glb that stand low in the water, on the table. Tiles leave them as they are."""
    import split
    out = []
    for name, tri in split.layers(Path(__file__).parents[5] / "web/brand/bay/bay.glb"):
        if name == "trees":
            continue
        thing, low, high = split.pieces_of(tri)
        some = (((high - low)[:, [0, 2]].max(1) < split.SHIP) | split.afloat(low, high)) & (low[:, 1] < .00014) & (low[:, 1] > -.0005) & (high[:, 1] < .0004)
        plan = np.stack([tri[..., 0], -tri[..., 2]], -1)[some[thing]]
        shape = sh.polygons(np.concatenate([plan, plan[:, :1]], 1))
        out.append(sh.union_all(shape[sh.area(shape) > 1e-11]))
    return sh.union_all(out)


@cache
def raster(west, south, east, north, island=False):
    """The height of bay.glb's ground over a box of the table, every STEP."""
    tri, land = ours()
    if island:
        import split
        land = split.island(np.stack([tri[..., 0], tri[..., 2], -tri[..., 1]], -1))
    tri = tri[land & (tri[..., 0].max(1) > west) & (tri[..., 0].min(1) < east) & (tri[..., 1].max(1) > south) & (tri[..., 1].min(1) < north)]
    out = np.zeros((round((north - south) / STEP) + 1, round((east - west) / STEP) + 1))
    for t in tri:
        low = np.maximum(np.floor((t[:, :2].min(0) - (west, south)) / STEP).astype(int), 0)
        top = np.ceil((t[:, :2].max(0) - (west, south)) / STEP).astype(int) + 1
        part = out[low[1]:top[1], low[0]:top[0]]
        y, x = np.mgrid[low[1]:low[1] + part.shape[0], low[0]:low[0] + part.shape[1]] * STEP
        x, y, (a, b, c) = x + west, y + south, t
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            continue
        u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d
        v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d
        inside = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)
        part[inside] = np.maximum(part[inside], (u * a[2] + v * b[2] + (1 - u - v) * c[2])[inside])
    return out


def look(box, x, y, island=False):
    spot = [(np.asarray(v) / SCALE - low) / STEP for v, low in ((y, box[1]), (x, box[0]))]
    return nd.map_coordinates(raster(*box, island), np.reshape(spot, (2, -1)), order=1, mode="nearest").reshape(np.shape(x))


def before(x, y):
    """The height of bay.glb's ground, at least the tiles' own."""
    x, y = np.asarray(x, "f8"), np.asarray(y, "f8")
    out, side = np.full(x.shape, FLAT), SIDE * SCALE
    i, j = np.floor(x / side), np.floor(y / side)
    for a, b in {*zip(i.ravel().tolist(), j.ravel().tolist())}:
        here = (i == a) & (j == b)
        out[here] = np.maximum(look((a * SIDE - .001, b * SIDE - .001, (a + 1) * SIDE + .001, (b + 1) * SIDE + .001), x[here], y[here]), FLAT)
    return out


def on_hill(x, y):
    west, south, east, north = (v * SCALE for v in HILL)
    return (x > west) & (x < east) & (y > south) & (y < north)


def stand(x, y, z, base=None):
    """The table's height of ground z metres above the sea. Low ground is level, but for the banks and ramps that rise
    from `base`, the ground around them."""
    for west, south, east, north in LEVEL:
        inside = (x > west * SCALE) & (x < east * SCALE) & (y > south * SCALE) & (y < north * SCALE)
        z, base = np.where(inside, 0, z), base if base is None else np.where(inside, 0, base)
    old = np.maximum(1 - ease(x, y), joins(x, y))
    out = FLAT + np.maximum(z - LOW, 0) * RELIEF * (1 - old) / SCALE
    if np.any(old > 0):
        out = out + old * np.where(old > 0, before(x, y) - FLAT, 0)
    here = on_hill(x, y)
    if np.any(here):
        old = look(HILL, x, y, True)
        t = np.clip((HILL[3] - np.asarray(y) / SCALE) / .003, 0, 1)
        return np.where(here, np.maximum(old * t + FLAT * (1 - t), FLAT), out)
    if base is None:
        return out
    up = np.minimum(z, LOW) - np.minimum(base, LOW)
    return out + up * np.clip((up - .6) / .8, 0, 1) * TALL / SCALE


def mercator(lon, lat):
    return lon * 111319.49079327358, math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * 6378137


# Where the hand-built models of models.py stand, with the ground around them, on the table: west, south, east, north.
KEEP = [
    (-.1298, -.2940, -.1278, -.2921),  # Transamerica Pyramid
    (-.1155, -.3107, -.1135, -.3087),  # Salesforce Tower
    # The Ferry Building, its gates and Pier 14
    [(-0.1091, -0.2902), (-0.1053, -0.2947), (-0.1032, -0.2978), (-0.1021, -0.2973), (-0.1016, -0.2985), (-0.1012, -0.2985),
     (-0.0965, -0.2953), (-0.0970, -0.2947), (-0.0988, -0.2946), (-0.1002, -0.2908), (-0.1014, -0.2894), (-0.1048, -0.2871),
     (-0.1052, -0.2871), (-0.1089, -0.2897)],
    # Oracle Park's docks and the palms beside them
    [(-0.09308, -0.34608), (-0.09253, -0.34581), (-0.09231, -0.34553), (-0.09231, -0.34436), (-0.09181, -0.34436),
     (-0.09139, -0.34508), (-0.08847, -0.34508), (-0.08847, -0.34686), (-0.09308, -0.34686)],
    # Bohol Circle, its dock and the promenade
    [(0.1694, -0.3023), (0.1727, -0.3028), (0.1727, -0.3022), (0.1751, -0.3027), (0.1752, -0.3035), (0.1747, -0.3044),
     (0.1743, -0.3048), (0.1743, -0.3058), (0.1732, -0.3058), (0.1729, -0.3055), (0.1718, -0.3052), (0.1719, -0.3036),
     (0.1694, -0.3030)],
    # Jack London Square: its docks, the ferry lawn with the glass hall, the hotel and the steps to the water
    [(.1693, -.29155), (.1713, -.29155), (.1717, -.2919), (.17205, -.29165), (.1742, -.29265), (.17405, -.2932), (.1742, -.29345),
     (.17455, -.2932), (.17498, -.29342), (.17478, -.29385), (.17585, -.2944), (.17615, -.2943), (.1763, -.2937), (.17715, -.2941),
     (.17735, -.29435), (.17765, -.2943), (.1783, -.2949), (.17794, -.29575), (.17735, -.2960), (.1772, -.2963), (.17725, -.2968),
     (.1769, -.2970), (.1763, -.2978), (.1750, -.2980), (.1728, -.2968), (.1720, -.2962), (.1705, -.2963), (.1693, -.2957)],
    (.1000, -.3530, .1040, -.3512), (.1180, -.3542, .1226, -.3500),  # Alameda Point's piers
    # Seaplane Lagoon: the float, its ramp and the tent
    [(.1228, -.3492), (.1228, -.3480), (.12555, -.3480), (.12555, -.34838), (.12625, -.3484), (.12625, -.34892), (.12555, -.34892), (.12555, -.3492)],
    [(.12193, -.36421), (.12193, -.36382), (.1230, -.36387), (.12358, -.3639), (.12358, -.36434), (.1229, -.3643), (.1229, -.3649),
     (.12255, -.3649), (.12255, -.36424)],  # the ferries' maintenance yard: its building and the pier to its floats
    (.1346, -.3073, .1380, -.3052),    # Main Street
    # Harbor Bay: the float, the shelter, and the shore path with its rocks to the north
    [(.2235, -.4768), (.2235, -.4735), (.2262, -.4735), (.2253, -.47165), (.2248, -.47065), (.2242, -.4688), (.2247, -.46865), (.2257, -.4704),
     (.22655, -.4721), (.2272, -.4735), (.2274, -.4733), (.2282, -.47415), (.2278, -.4749), (.2272, -.4768)],
    (.3649, -.4275, .0047), (.3589, -.4317, .0028),  # the Coliseum and its arena
    (-.0620, -.2310, -.0558, -.2262), (-.0558, -.2277, -.0547, -.2267),  # Treasure Island's ferry dock
    # The Golden Gate Bridge with its road onto the bluff, and Fort Point under it
    [(-.3084, -.2513), (-.3074, -.2533), (-.3059, -.2552), (-.3052, -.2559), (-.3066, -.2574), (-.3075, -.2566), (-.3092, -.2545),
     (-.3104, -.2521), (-.3111, -.2495), (-.3113, -.2474), (-.3119, -.2474), (-.3119, -.2430), (-.3180, -.1892), (-.3146, -.1890), (-.3089, -.2430), (-.3086, -.2474),
     (-.3092, -.2474), (-.3091, -.2491)],
    # Richmond: the Craneway, the waiting room and the float
    [(-.0240, .0577), (-.0178, .0577), (-.0178, .0606), (-.0183, .0606), (-.0183, .0685), (-.0222, .0685), (-.0222, .0608), (-.0240, .0608)],
    # Larkspur: the space frame, the floats, the parking lot and the marsh beside it
    [(-.3942, .1644), (-.3922, .1633), (-.3887, .1632), (-.3839, .1642), (-.3854, .1665), (-.3859, .1678), (-.3856, .1689),
     (-.3866, .1709), (-.3896, .1727), (-.3906, .1729), (-.3915, .1718), (-.3933, .1716), (-.3942, .1689)],
    (-.3139, -.1053, -.3100, -.1037), (-.3150, -.1045, -.3139, -.10385),  # Sausalito's landing, and its walkway from the street
    # Tiburon
    [(-.2592, -.0550), (-.2563, -.0550), (-.2563, -.0528), (-.25675, -.0528), (-.25675, -.0518), (-.2592, -.0518)],
    (-.2094, -.0680, -.2069, -.0648),  # Angel Island's Ayala Cove
    (-.0674, -.7031, -.0657, -.6986),  # South San Francisco's Oyster Point
    [(.1964, .6533), (.1964, .6527), (.1973, .6518), (.1989, .6518), (.1989, .6533)], (.2111, .6478, .2138, .6498),  # Mare Island and Vallejo
    (.2993, .5380, .3047, .5451),  # the Carquinez Bridge's road onto the bluff
]

# The container cranes of Oakland's port and San Francisco's Pier 80, where OpenStreetMap has them. cranes.py draws them.
CRANES = [(.1036, -.2953), (.0832, -.2886), (.0331, -.2505), (.1051, -.2958), (.0655, -.2828), (.0827, -.2281),
          (.0895, -.2195), (.1168, -.2972), (.0637, -.2823), (.0970, -.2931), (.0647, -.2475), (.0776, -.2345),
          (.0546, -.2462), (.1520, -.2933), (.0189, -.2602), (.1178, -.2972), (.1627, -.2939), (.0789, -.2328),
          (.0882, -.2903), (.0729, -.2853), (.1025, -.2948), (.0587, -.2467), (.0637, -.2473), (.1583, -.2936),
          (.0805, -.2307), (.1651, -.2940), (.0268, -.2547), (.1214, -.2974), (.1203, -.2974), (.0258, -.2554),
          (.1615, -.2937), (.0674, -.2464), (.1391, -.2970), (.0245, -.2563), (-.0744, -.4373), (-.0648, -.4366),
          (-.0694, -.4263), (-.0715, -.4265)]

# Where tiles draw the docks from the map, in place of bay.glb's: the two marinas beside Pier 39, and Alcatraz.
MARINAS = [(-.1470, -.2531, -.1403, -.2425), (-.1512, -.2490, -.1478, -.2443), (-.1760, -.1965, -.1715, -.1935)]
# Ships of models.py at a generated pier, by their middle and heading. They stay.
SHIPS = [(-.13873, -.25129, 1.628)]
SHIP = .0032, .0006  # half the length and width of the space around a ship
# Models of models.py that tiles draw anew: the middle, heading, and half the length and width.
ANEW = [(-.0274, -.5254, .62, .0048, .0013),
        # Cranes at Oakland's Inner Harbor, 2.4 times their size, with booms that reach out over the water.
        (.0736, -.2862, -.315, .0012, .0044), (.0765, -.2872, -.315, .0012, .0044), (.0924, -.2924, -.315, .0012, .0044),
        (.1274, -.2958, .061, .0012, .0044)]

# The Bay Bridge of models.py hangs over the shore from the first of these on. The highway on the hill gives
# way to bridge.py's model BLOCK metres past SHORE, at the height BLOCK_TOP. The map's old approach starts at OLD.
BRIDGE = (-.0940, -.3150), (-.0410, -.2520)
SHORE, OLD = (-.1021, -.3231), (-.1095, -.3305)
BRIDGE_HALF = .0018
OLD_SHORE = .0500, -.2110, .0760, -.2000  # the map's own land is wider here, north of the highway
LANDING = .0542  # how far east the bridge reaches the ground in Oakland
BLOCK, BLOCK_TOP, PIER_TOP = 122, .00178, .00203  # the last is its road's height at the first pier
# The estuary's bridges, by their streets, each by the ends of its model, how far the model reaches to its right and left, how
# much of its width is left at the road's real one, and the road's middle from the foot of one ramp to the other. With `ramps`,
# its ramps have that paint, the deck's, and start where the deck ends, not under it.
CROSSINGS = {
    "Park Street Bridge": dict(ends=((.2755, -.3676), (.2782, -.3635)), reach=(.0017, .0017), across=.58,
                               path=((.27498, -.36839), (.27872, -.36271))),
    "Fruitvale Avenue": dict(ends=((.2909, -.37595), (.29345, -.37213)), reach=(.0008, .0021), across=.56,
                             path=((.29044, -.37661), (.29152, -.37494), (.29283, -.37285), (.29391, -.37120))),
    "High Street": dict(ends=((.30321, -.38973), (.30672, -.38578)), reach=(.0017, .0017), across=.58,
                        path=((.30285, -.39014), (.30401, -.38884), (.30597, -.38666), (.30697, -.38551))),
    # The road to Coast Guard Island, which bends too much for its model: a deck this wide in metres, on bents.
    "Dennison Street": dict(ends=((.25253, -.33914), (.26165, -.3420)), reach=(.0022, .0022), wide=10.5, path=(
        (.25312, -.33949), (.25359, -.33984), (.25409, -.34019), (.25462, -.34053), (.25520, -.34086), (.25581, -.34116),
        (.25639, -.34140), (.25704, -.34162), (.25762, -.34178), (.25831, -.34193), (.25891, -.34202), (.25954, -.34209), (.26016, -.34210))),
    "Bay Farm Island Bridge": dict(ends=((.2777, -.43148), (.27732, -.44035)), reach=(.0014, .0025), across=.56, ramps="98a5ab", path=(
        (.27772, -.43134), (.27770, -.43261), (.27756, -.43459), (.27748, -.43561), (.27731, -.43806), (.27732, -.43857),
        (.27737, -.43906), (.27748, -.43960), (.27768, -.44015), (.27790, -.44069), (.27816, -.44105))),
}
# Banks beside a bridge's ramp that the shoreline leaves as strips of water, by area.
BANKS = dict(ok=[[(.27795, -.43950), (.27835, -.43945), (.27840, -.44070), (.27810, -.44070)]])
# OpenStreetMap numbers its outlines in order. Those from this number on were drawn after an area's scan, so where the scan has bare
# ground, the building is new. Its height is mapped, or comes from its kind and size.
DRAWN = dict(sf=1130e6, ti=1130e6, al=930e6, ok=930e6, bf=930e6, by=930e6, ri=590e6, mn=590e6, mi=590e6, bi=590e6, rr=590e6, az=1130e6, va=1130e6)
# Heights from the floors seen in the aerial photos of 2026, for new buildings mapped without one: west, south, east and north in real
# metres, and the height. The first that holds the building counts.
NEW = [
    (6100, -11150, 6255, -10985, 14.2),   # the flats along 5th Street at Alameda Landing
    (6105, -10975, 6200, -10955, 4.),     # the small house at its waterfront
    (5985, -11060, 6025, -11005, 9.),     # its detached homes
    (6038, -11080, 6085, -11060, 9.), (6035, -11000, 6090, -10975, 9.),
    (5870, -11085, 6200, -10890, 10.8),   # its rows of homes
    (4900, -12220, 5010, -12080, 13.2),   # two blocks at Alameda Point
    (6020, -11830, 6130, -11720, 3.8),    # classrooms beside the running track
    (-4010, -13400, -3940, -13320, 16.),  # the school at Mission Bay
    (-6110, -12480, -6070, -12450, 25.),  # the Kelsey Civic Center
]
# Neighborhoods built since 2020, all light walls and white or gray roofs: west, south, east and north in real metres.
LIGHT = [(5870, -11090, 6275, -10890), (6135, -11170, 6250, -11090)]  # Alameda Landing
# Mapped as new, but the photos show none.
NONE = [(8812, -8908), (11670, -11418), (11744, -13699), (-4473, -13436)]
COIT = (-.1362, -.2707)
