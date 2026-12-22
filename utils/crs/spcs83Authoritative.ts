/**
 * Authoritative NAD83 State Plane (SPCS83) realizations in U.S. survey feet.
 *
 * Keyed by the stable internal zone id used by utils/projections.ts. Every
 * entry is an exact match to an EPSG-published "NAD83 / ... (ftUS)" CRS:
 * same state, same zone, same US survey foot unit. Zones that only exist in
 * metres, international feet, or another datum are deliberately absent —
 * they remain private SPCS83 registry ids rather than borrowing an EPSG code.
 *
 * Generated from the epsg-index dataset (EPSG Geodetic Parameter Dataset,
 * https://epsg.org/). Do not hand-edit; regenerate when the audit expands.
 */
export interface AuthoritativeSpcs83Zone {
  /** Authoritative EPSG code for the US survey foot realization. */
  epsg: number;
  /** EPSG CRS name. */
  name: string;
  /** EPSG-published proj4 definition, with +type=crs removed. */
  proj4: string;
}

export const authoritativeSpcs83Zones: Record<number, AuthoritativeSpcs83Zone> = {
  26941: { epsg: 2225, name: "NAD83 / California zone 1 (ftUS)", proj4: "+proj=lcc +lat_0=39.3333333333333 +lon_0=-122 +lat_1=41.6666666666667 +lat_2=40 +x_0=2000000.0001016 +y_0=500000.0001016 +datum=NAD83 +units=us-ft +no_defs" },
  26942: { epsg: 2226, name: "NAD83 / California zone 2 (ftUS)", proj4: "+proj=lcc +lat_0=37.6666666666667 +lon_0=-122 +lat_1=39.8333333333333 +lat_2=38.3333333333333 +x_0=2000000.0001016 +y_0=500000.0001016 +datum=NAD83 +units=us-ft +no_defs" },
  26943: { epsg: 2227, name: "NAD83 / California zone 3 (ftUS)", proj4: "+proj=lcc +lat_0=36.5 +lon_0=-120.5 +lat_1=38.4333333333333 +lat_2=37.0666666666667 +x_0=2000000.0001016 +y_0=500000.0001016 +datum=NAD83 +units=us-ft +no_defs" },
  26944: { epsg: 2228, name: "NAD83 / California zone 4 (ftUS)", proj4: "+proj=lcc +lat_0=35.3333333333333 +lon_0=-119 +lat_1=37.25 +lat_2=36 +x_0=2000000.0001016 +y_0=500000.0001016 +datum=NAD83 +units=us-ft +no_defs" },
  26945: { epsg: 2229, name: "NAD83 / California zone 5 (ftUS)", proj4: "+proj=lcc +lat_0=33.5 +lon_0=-118 +lat_1=35.4666666666667 +lat_2=34.0333333333333 +x_0=2000000.0001016 +y_0=500000.0001016 +datum=NAD83 +units=us-ft +no_defs" },
  26946: { epsg: 2230, name: "NAD83 / California zone 6 (ftUS)", proj4: "+proj=lcc +lat_0=32.1666666666667 +lon_0=-116.25 +lat_1=33.8833333333333 +lat_2=32.7833333333333 +x_0=2000000.0001016 +y_0=500000.0001016 +datum=NAD83 +units=us-ft +no_defs" },
  26951: { epsg: 2231, name: "NAD83 / Colorado North (ftUS)", proj4: "+proj=lcc +lat_0=39.3333333333333 +lon_0=-105.5 +lat_1=40.7833333333333 +lat_2=39.7166666666667 +x_0=914401.828803657 +y_0=304800.609601219 +datum=NAD83 +units=us-ft +no_defs" },
  26952: { epsg: 2232, name: "NAD83 / Colorado Central (ftUS)", proj4: "+proj=lcc +lat_0=37.8333333333333 +lon_0=-105.5 +lat_1=39.75 +lat_2=38.45 +x_0=914401.828803657 +y_0=304800.609601219 +datum=NAD83 +units=us-ft +no_defs" },
  26953: { epsg: 2233, name: "NAD83 / Colorado South (ftUS)", proj4: "+proj=lcc +lat_0=36.6666666666667 +lon_0=-105.5 +lat_1=38.4333333333333 +lat_2=37.2333333333333 +x_0=914401.828803657 +y_0=304800.609601219 +datum=NAD83 +units=us-ft +no_defs" },
  26954: { epsg: 2234, name: "NAD83 / Connecticut (ftUS)", proj4: "+proj=lcc +lat_0=40.8333333333333 +lon_0=-72.75 +lat_1=41.8666666666667 +lat_2=41.2 +x_0=304800.609601219 +y_0=152400.30480061 +datum=NAD83 +units=us-ft +no_defs" },
  26955: { epsg: 2235, name: "NAD83 / Delaware (ftUS)", proj4: "+proj=tmerc +lat_0=38 +lon_0=-75.4166666666667 +k=0.999995 +x_0=200000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26956: { epsg: 2236, name: "NAD83 / Florida East (ftUS)", proj4: "+proj=tmerc +lat_0=24.3333333333333 +lon_0=-81 +k=0.999941177 +x_0=200000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26957: { epsg: 2237, name: "NAD83 / Florida West (ftUS)", proj4: "+proj=tmerc +lat_0=24.3333333333333 +lon_0=-82 +k=0.999941177 +x_0=200000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26958: { epsg: 2238, name: "NAD83 / Florida North (ftUS)", proj4: "+proj=lcc +lat_0=29 +lon_0=-84.5 +lat_1=30.75 +lat_2=29.5833333333333 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26959: { epsg: 2239, name: "NAD83 / Georgia East (ftUS)", proj4: "+proj=tmerc +lat_0=30 +lon_0=-82.1666666666667 +k=0.9999 +x_0=200000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26960: { epsg: 2240, name: "NAD83 / Georgia West (ftUS)", proj4: "+proj=tmerc +lat_0=30 +lon_0=-84.1666666666667 +k=0.9999 +x_0=699999.999898399 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26971: { epsg: 3433, name: "NAD83 / Arkansas North (ftUS)", proj4: "+proj=lcc +lat_0=34.3333333333333 +lon_0=-92 +lat_1=36.2333333333333 +lat_2=34.9333333333333 +x_0=399999.99998984 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26972: { epsg: 3434, name: "NAD83 / Arkansas South (ftUS)", proj4: "+proj=lcc +lat_0=32.6666666666667 +lon_0=-92 +lat_1=34.7666666666667 +lat_2=33.3 +x_0=399999.99998984 +y_0=399999.99998984 +datum=NAD83 +units=us-ft +no_defs" },
  26973: { epsg: 3435, name: "NAD83 / Illinois East (ftUS)", proj4: "+proj=tmerc +lat_0=36.6666666666667 +lon_0=-88.3333333333333 +k=0.999975 +x_0=300000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26974: { epsg: 3436, name: "NAD83 / Illinois West (ftUS)", proj4: "+proj=tmerc +lat_0=36.6666666666667 +lon_0=-90.1666666666667 +k=0.999941177 +x_0=699999.99998984 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26975: { epsg: 2965, name: "NAD83 / Indiana East (ftUS)", proj4: "+proj=tmerc +lat_0=37.5 +lon_0=-85.6666666666667 +k=0.999966667 +x_0=99999.9998983997 +y_0=249999.9998984 +datum=NAD83 +units=us-ft +no_defs" },
  26976: { epsg: 2966, name: "NAD83 / Indiana West (ftUS)", proj4: "+proj=tmerc +lat_0=37.5 +lon_0=-87.0833333333333 +k=0.999966667 +x_0=900000 +y_0=249999.9998984 +datum=NAD83 +units=us-ft +no_defs" },
  26977: { epsg: 3417, name: "NAD83 / Iowa North (ftUS)", proj4: "+proj=lcc +lat_0=41.5 +lon_0=-93.5 +lat_1=43.2666666666667 +lat_2=42.0666666666667 +x_0=1500000 +y_0=999999.999989839 +datum=NAD83 +units=us-ft +no_defs" },
  26978: { epsg: 3418, name: "NAD83 / Iowa South (ftUS)", proj4: "+proj=lcc +lat_0=40 +lon_0=-93.5 +lat_1=41.7833333333333 +lat_2=40.6166666666667 +x_0=500000.00001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26993: { epsg: 3759, name: "NAD83 / Hawaii zone 3 (ftUS)", proj4: "+proj=tmerc +lat_0=21.1666666666667 +lon_0=-158 +k=0.99999 +x_0=500000.00001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26996: { epsg: 2241, name: "NAD83 / Idaho East (ftUS)", proj4: "+proj=tmerc +lat_0=41.6666666666667 +lon_0=-112.166666666667 +k=0.999947368 +x_0=200000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26997: { epsg: 2242, name: "NAD83 / Idaho Central (ftUS)", proj4: "+proj=tmerc +lat_0=41.6666666666667 +lon_0=-114 +k=0.999947368 +x_0=500000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  26998: { epsg: 2243, name: "NAD83 / Idaho West (ftUS)", proj4: "+proj=tmerc +lat_0=41.6666666666667 +lon_0=-115.75 +k=0.999933333 +x_0=800000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27003: { epsg: 3419, name: "NAD83 / Kansas North (ftUS)", proj4: "+proj=lcc +lat_0=38.3333333333333 +lon_0=-98 +lat_1=39.7833333333333 +lat_2=38.7166666666667 +x_0=399999.99998984 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27004: { epsg: 3420, name: "NAD83 / Kansas South (ftUS)", proj4: "+proj=lcc +lat_0=36.6666666666667 +lon_0=-98.5 +lat_1=38.5666666666667 +lat_2=37.2666666666667 +x_0=399999.99998984 +y_0=399999.99998984 +datum=NAD83 +units=us-ft +no_defs" },
  27005: { epsg: 2246, name: "NAD83 / Kentucky North (ftUS)", proj4: "+proj=lcc +lat_0=37.5 +lon_0=-84.25 +lat_1=37.9666666666667 +lat_2=38.9666666666667 +x_0=500000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27006: { epsg: 2247, name: "NAD83 / Kentucky South (ftUS)", proj4: "+proj=lcc +lat_0=36.3333333333333 +lon_0=-85.75 +lat_1=37.9333333333333 +lat_2=36.7333333333333 +x_0=500000.0001016 +y_0=500000.0001016 +datum=NAD83 +units=us-ft +no_defs" },
  27007: { epsg: 3451, name: "NAD83 / Louisiana North (ftUS)", proj4: "+proj=lcc +lat_0=30.5 +lon_0=-92.5 +lat_1=32.6666666666667 +lat_2=31.1666666666667 +x_0=999999.999989839 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27008: { epsg: 3452, name: "NAD83 / Louisiana South (ftUS)", proj4: "+proj=lcc +lat_0=28.5 +lon_0=-91.3333333333333 +lat_1=30.7 +lat_2=29.3 +x_0=999999.999989839 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27009: { epsg: 26847, name: "NAD83 / Maine East (ftUS)", proj4: "+proj=tmerc +lat_0=43.6666666666667 +lon_0=-68.5 +k=0.9999 +x_0=300000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27010: { epsg: 26848, name: "NAD83 / Maine West (ftUS)", proj4: "+proj=tmerc +lat_0=42.8333333333333 +lon_0=-70.1666666666667 +k=0.999966667 +x_0=900000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27011: { epsg: 2248, name: "NAD83 / Maryland (ftUS)", proj4: "+proj=lcc +lat_0=37.6666666666667 +lon_0=-77 +lat_1=39.45 +lat_2=38.3 +x_0=399999.9998984 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27012: { epsg: 2249, name: "NAD83 / Massachusetts Mainland (ftUS)", proj4: "+proj=lcc +lat_0=41 +lon_0=-71.5 +lat_1=42.6833333333333 +lat_2=41.7166666666667 +x_0=200000.0001016 +y_0=750000 +datum=NAD83 +units=us-ft +no_defs" },
  27013: { epsg: 2250, name: "NAD83 / Massachusetts Island (ftUS)", proj4: "+proj=lcc +lat_0=41 +lon_0=-70.5 +lat_1=41.4833333333333 +lat_2=41.2833333333333 +x_0=500000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27017: { epsg: 26849, name: "NAD83 / Minnesota North (ftUS)", proj4: "+proj=lcc +lat_0=46.5 +lon_0=-93.1 +lat_1=48.6333333333333 +lat_2=47.0333333333333 +x_0=800000.00001016 +y_0=99999.9999898399 +datum=NAD83 +units=us-ft +no_defs" },
  27018: { epsg: 26850, name: "NAD83 / Minnesota Central (ftUS)", proj4: "+proj=lcc +lat_0=45 +lon_0=-94.25 +lat_1=47.05 +lat_2=45.6166666666667 +x_0=800000.00001016 +y_0=99999.9999898399 +datum=NAD83 +units=us-ft +no_defs" },
  27019: { epsg: 26851, name: "NAD83 / Minnesota South (ftUS)", proj4: "+proj=lcc +lat_0=43 +lon_0=-94 +lat_1=45.2166666666667 +lat_2=43.7833333333333 +x_0=800000.00001016 +y_0=99999.9999898399 +datum=NAD83 +units=us-ft +no_defs" },
  27020: { epsg: 2254, name: "NAD83 / Mississippi East (ftUS)", proj4: "+proj=tmerc +lat_0=29.5 +lon_0=-88.8333333333333 +k=0.99995 +x_0=300000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27021: { epsg: 2255, name: "NAD83 / Mississippi West (ftUS)", proj4: "+proj=tmerc +lat_0=29.5 +lon_0=-90.3333333333333 +k=0.99995 +x_0=699999.999898399 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27026: { epsg: 26852, name: "NAD83 / Nebraska (ftUS)", proj4: "+proj=lcc +lat_0=39.8333333333333 +lon_0=-100 +lat_1=43 +lat_2=40 +x_0=500000.00001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27027: { epsg: 3421, name: "NAD83 / Nevada East (ftUS)", proj4: "+proj=tmerc +lat_0=34.75 +lon_0=-115.583333333333 +k=0.9999 +x_0=200000.00001016 +y_0=8000000.00001016 +datum=NAD83 +units=us-ft +no_defs" },
  27028: { epsg: 3422, name: "NAD83 / Nevada Central (ftUS)", proj4: "+proj=tmerc +lat_0=34.75 +lon_0=-116.666666666667 +k=0.9999 +x_0=500000.00001016 +y_0=6000000 +datum=NAD83 +units=us-ft +no_defs" },
  27029: { epsg: 3423, name: "NAD83 / Nevada West (ftUS)", proj4: "+proj=tmerc +lat_0=34.75 +lon_0=-118.583333333333 +k=0.9999 +x_0=800000.00001016 +y_0=3999999.99998984 +datum=NAD83 +units=us-ft +no_defs" },
  27030: { epsg: 3437, name: "NAD83 / New Hampshire (ftUS)", proj4: "+proj=tmerc +lat_0=42.5 +lon_0=-71.6666666666667 +k=0.999966667 +x_0=300000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27031: { epsg: 3424, name: "NAD83 / New Jersey (ftUS)", proj4: "+proj=tmerc +lat_0=38.8333333333333 +lon_0=-74.5 +k=0.9999 +x_0=150000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27032: { epsg: 2257, name: "NAD83 / New Mexico East (ftUS)", proj4: "+proj=tmerc +lat_0=31 +lon_0=-104.333333333333 +k=0.999909091 +x_0=165000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27033: { epsg: 2258, name: "NAD83 / New Mexico Central (ftUS)", proj4: "+proj=tmerc +lat_0=31 +lon_0=-106.25 +k=0.9999 +x_0=500000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27034: { epsg: 2259, name: "NAD83 / New Mexico West (ftUS)", proj4: "+proj=tmerc +lat_0=31 +lon_0=-107.833333333333 +k=0.999916667 +x_0=830000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27035: { epsg: 2260, name: "NAD83 / New York East (ftUS)", proj4: "+proj=tmerc +lat_0=38.8333333333333 +lon_0=-74.5 +k=0.9999 +x_0=150000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27036: { epsg: 2261, name: "NAD83 / New York Central (ftUS)", proj4: "+proj=tmerc +lat_0=40 +lon_0=-76.5833333333333 +k=0.9999375 +x_0=249999.9998984 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27037: { epsg: 2262, name: "NAD83 / New York West (ftUS)", proj4: "+proj=tmerc +lat_0=40 +lon_0=-78.5833333333333 +k=0.9999375 +x_0=350000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27038: { epsg: 2263, name: "NAD83 / New York Long Island (ftUS)", proj4: "+proj=lcc +lat_0=40.1666666666667 +lon_0=-74 +lat_1=41.0333333333333 +lat_2=40.6666666666667 +x_0=300000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27039: { epsg: 2264, name: "NAD83 / North Carolina (ftUS)", proj4: "+proj=lcc +lat_0=33.75 +lon_0=-79 +lat_1=36.1666666666667 +lat_2=34.3333333333333 +x_0=609601.219202438 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27042: { epsg: 3734, name: "NAD83 / Ohio North (ftUS)", proj4: "+proj=lcc +lat_0=39.6666666666667 +lon_0=-82.5 +lat_1=41.7 +lat_2=40.4333333333333 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27043: { epsg: 3735, name: "NAD83 / Ohio South (ftUS)", proj4: "+proj=lcc +lat_0=38 +lon_0=-82.5 +lat_1=40.0333333333333 +lat_2=38.7333333333333 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27044: { epsg: 2267, name: "NAD83 / Oklahoma North (ftUS)", proj4: "+proj=lcc +lat_0=35 +lon_0=-98 +lat_1=36.7666666666667 +lat_2=35.5666666666667 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27045: { epsg: 2268, name: "NAD83 / Oklahoma South (ftUS)", proj4: "+proj=lcc +lat_0=33.3333333333333 +lon_0=-98 +lat_1=35.2333333333333 +lat_2=33.9333333333333 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27048: { epsg: 2271, name: "NAD83 / Pennsylvania North (ftUS)", proj4: "+proj=lcc +lat_0=40.1666666666667 +lon_0=-77.75 +lat_1=41.95 +lat_2=40.8833333333333 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27049: { epsg: 2272, name: "NAD83 / Pennsylvania South (ftUS)", proj4: "+proj=lcc +lat_0=39.3333333333333 +lon_0=-77.75 +lat_1=40.9666666666667 +lat_2=39.9333333333333 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27050: { epsg: 3438, name: "NAD83 / Rhode Island (ftUS)", proj4: "+proj=tmerc +lat_0=41.0833333333333 +lon_0=-71.5 +k=0.99999375 +x_0=99999.9999898399 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27052: { epsg: 4457, name: "NAD83 / South Dakota North (ftUS)", proj4: "+proj=lcc +lat_0=43.8333333333333 +lon_0=-100 +lat_1=45.6833333333333 +lat_2=44.4166666666667 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27053: { epsg: 3455, name: "NAD83 / South Dakota South (ftUS)", proj4: "+proj=lcc +lat_0=42.3333333333333 +lon_0=-100.333333333333 +lat_1=44.4 +lat_2=42.8333333333333 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27054: { epsg: 2274, name: "NAD83 / Tennessee (ftUS)", proj4: "+proj=lcc +lat_0=34.3333333333333 +lon_0=-86 +lat_1=36.4166666666667 +lat_2=35.25 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27055: { epsg: 2275, name: "NAD83 / Texas North (ftUS)", proj4: "+proj=lcc +lat_0=34 +lon_0=-101.5 +lat_1=36.1833333333333 +lat_2=34.65 +x_0=200000.0001016 +y_0=999999.999898399 +datum=NAD83 +units=us-ft +no_defs" },
  27056: { epsg: 2276, name: "NAD83 / Texas North Central (ftUS)", proj4: "+proj=lcc +lat_0=31.6666666666667 +lon_0=-98.5 +lat_1=33.9666666666667 +lat_2=32.1333333333333 +x_0=600000 +y_0=2000000.0001016 +datum=NAD83 +units=us-ft +no_defs" },
  27057: { epsg: 2277, name: "NAD83 / Texas Central (ftUS)", proj4: "+proj=lcc +lat_0=29.6666666666667 +lon_0=-100.333333333333 +lat_1=31.8833333333333 +lat_2=30.1166666666667 +x_0=699999.999898399 +y_0=3000000 +datum=NAD83 +units=us-ft +no_defs" },
  27058: { epsg: 2278, name: "NAD83 / Texas South Central (ftUS)", proj4: "+proj=lcc +lat_0=27.8333333333333 +lon_0=-99 +lat_1=30.2833333333333 +lat_2=28.3833333333333 +x_0=600000 +y_0=3999999.9998984 +datum=NAD83 +units=us-ft +no_defs" },
  27059: { epsg: 2279, name: "NAD83 / Texas South (ftUS)", proj4: "+proj=lcc +lat_0=25.6666666666667 +lon_0=-98.5 +lat_1=27.8333333333333 +lat_2=26.1666666666667 +x_0=300000 +y_0=5000000.0001016 +datum=NAD83 +units=us-ft +no_defs" },
  27060: { epsg: 3560, name: "NAD83 / Utah North (ftUS)", proj4: "+proj=lcc +lat_0=40.3333333333333 +lon_0=-111.5 +lat_1=41.7833333333333 +lat_2=40.7166666666667 +x_0=500000.00001016 +y_0=999999.999989839 +datum=NAD83 +units=us-ft +no_defs" },
  27061: { epsg: 3566, name: "NAD83 / Utah Central (ftUS)", proj4: "+proj=lcc +lat_0=38.3333333333333 +lon_0=-111.5 +lat_1=40.65 +lat_2=39.0166666666667 +x_0=500000.00001016 +y_0=2000000.00001016 +datum=NAD83 +units=us-ft +no_defs" },
  27062: { epsg: 3567, name: "NAD83 / Utah South (ftUS)", proj4: "+proj=lcc +lat_0=36.6666666666667 +lon_0=-111.5 +lat_1=38.35 +lat_2=37.2166666666667 +x_0=500000.00001016 +y_0=3000000 +datum=NAD83 +units=us-ft +no_defs" },
  27063: { epsg: 5646, name: "NAD83 / Vermont (ftUS)", proj4: "+proj=tmerc +lat_0=42.5 +lon_0=-72.5 +k=0.999964286 +x_0=500000.00001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27064: { epsg: 2283, name: "NAD83 / Virginia North (ftUS)", proj4: "+proj=lcc +lat_0=37.6666666666667 +lon_0=-78.5 +lat_1=39.2 +lat_2=38.0333333333333 +x_0=3500000.0001016 +y_0=2000000.0001016 +datum=NAD83 +units=us-ft +no_defs" },
  27065: { epsg: 2284, name: "NAD83 / Virginia South (ftUS)", proj4: "+proj=lcc +lat_0=36.3333333333333 +lon_0=-78.5 +lat_1=37.9666666666667 +lat_2=36.7666666666667 +x_0=3500000.0001016 +y_0=999999.999898399 +datum=NAD83 +units=us-ft +no_defs" },
  27066: { epsg: 2285, name: "NAD83 / Washington North (ftUS)", proj4: "+proj=lcc +lat_0=47 +lon_0=-120.833333333333 +lat_1=48.7333333333333 +lat_2=47.5 +x_0=500000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27067: { epsg: 2286, name: "NAD83 / Washington South (ftUS)", proj4: "+proj=lcc +lat_0=45.3333333333333 +lon_0=-120.5 +lat_1=47.3333333333333 +lat_2=45.8333333333333 +x_0=500000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27068: { epsg: 26853, name: "NAD83 / West Virginia North (ftUS)", proj4: "+proj=lcc +lat_0=38.5 +lon_0=-79.5 +lat_1=40.25 +lat_2=39 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27069: { epsg: 26854, name: "NAD83 / West Virginia South (ftUS)", proj4: "+proj=lcc +lat_0=37 +lon_0=-81 +lat_1=38.8833333333333 +lat_2=37.4833333333333 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27070: { epsg: 2287, name: "NAD83 / Wisconsin North (ftUS)", proj4: "+proj=lcc +lat_0=45.1666666666667 +lon_0=-90 +lat_1=46.7666666666667 +lat_2=45.5666666666667 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27071: { epsg: 2288, name: "NAD83 / Wisconsin Central (ftUS)", proj4: "+proj=lcc +lat_0=43.8333333333333 +lon_0=-90 +lat_1=45.5 +lat_2=44.25 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27072: { epsg: 2289, name: "NAD83 / Wisconsin South (ftUS)", proj4: "+proj=lcc +lat_0=42 +lon_0=-90 +lat_1=44.0666666666667 +lat_2=42.7333333333333 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27073: { epsg: 3736, name: "NAD83 / Wyoming East (ftUS)", proj4: "+proj=tmerc +lat_0=40.5 +lon_0=-105.166666666667 +k=0.9999375 +x_0=200000.00001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27074: { epsg: 3737, name: "NAD83 / Wyoming East Central (ftUS)", proj4: "+proj=tmerc +lat_0=40.5 +lon_0=-107.333333333333 +k=0.9999375 +x_0=399999.99998984 +y_0=99999.9999898399 +datum=NAD83 +units=us-ft +no_defs" },
  27075: { epsg: 3738, name: "NAD83 / Wyoming West Central (ftUS)", proj4: "+proj=tmerc +lat_0=40.5 +lon_0=-108.75 +k=0.9999375 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs" },
  27076: { epsg: 3739, name: "NAD83 / Wyoming West (ftUS)", proj4: "+proj=tmerc +lat_0=40.5 +lon_0=-110.083333333333 +k=0.9999375 +x_0=800000.00001016 +y_0=99999.9999898399 +datum=NAD83 +units=us-ft +no_defs" },
};
