const DEFAULT_RADIUS_KM = Number(process.env.DELIVERY_RADIUS_KM) || 15;

export const STORE_HUBS = [
  {
    id: 'blr-1',
    name: 'DK Market Koramangala Hub',
    city: 'Bangalore',
    area: 'Koramangala 4th Block, 560034',
    lat: 12.9352,
    lng: 77.6245,
    radiusKm: DEFAULT_RADIUS_KM,
    pinPrefix: '560',
  },
  {
    id: 'blr-2',
    name: 'DK Market Indiranagar Hub',
    city: 'Bangalore',
    area: 'Indiranagar 100ft Road, 560038',
    lat: 12.9784,
    lng: 77.6408,
    radiusKm: DEFAULT_RADIUS_KM,
    pinPrefix: '560',
  },
  {
    id: 'blr-3',
    name: 'DK Market HSR Layout Hub',
    city: 'Bangalore',
    area: 'HSR Layout Sector 2, 560102',
    lat: 12.9121,
    lng: 77.6446,
    radiusKm: DEFAULT_RADIUS_KM,
    pinPrefix: '560',
  },
  {
    id: 'mum-1',
    name: 'DK Market Bandra West Hub',
    city: 'Mumbai',
    area: 'Bandra West, 400050',
    lat: 19.0596,
    lng: 72.8295,
    radiusKm: DEFAULT_RADIUS_KM,
    pinPrefix: '400',
  },
  {
    id: 'del-1',
    name: 'DK Market Connaught Place Hub',
    city: 'Delhi',
    area: 'Connaught Place, 110001',
    lat: 28.6315,
    lng: 77.2167,
    radiusKm: DEFAULT_RADIUS_KM,
    pinPrefix: '110',
  },
  {
    id: 'hyd-1',
    name: 'DK Market Jubilee Hills Hub',
    city: 'Hyderabad',
    area: 'Jubilee Hills, 500033',
    lat: 17.4326,
    lng: 78.4071,
    radiusKm: DEFAULT_RADIUS_KM,
    pinPrefix: '500',
  },
];

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function checkDeliveryServiceability({ lat = null, lng = null, city = '', pincode = '' } = {}) {
  const hasCoords =
    lat !== null &&
    lng !== null &&
    lat !== '' &&
    lng !== '' &&
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lng));

  if (hasCoords) {
    const nLat = Number(lat);
    const nLng = Number(lng);
    let nearest = STORE_HUBS[0];
    let minKm = Infinity;
    for (const hub of STORE_HUBS) {
      const d = haversineKm(nLat, nLng, hub.lat, hub.lng);
      if (d < minKm) {
        minKm = d;
        nearest = hub;
      }
    }
    const distanceKm = Number(minKm.toFixed(2));
    const serviceable = distanceKm <= nearest.radiusKm;
    const estimatedMins = distanceKm <= 5 ? 10 : distanceKm <= 10 ? 20 : 30;
    return {
      serviceable,
      distanceKm,
      maxRadiusKm: nearest.radiusKm,
      estimatedMins: serviceable ? estimatedMins : null,
      nearestStore: {
        id: nearest.id,
        name: nearest.name,
        city: nearest.city,
        area: nearest.area,
      },
      message: serviceable
        ? `Delivery Available (${distanceKm} km from ${nearest.name}, ~${estimatedMins} mins)`
        : 'Sorry, delivery is not available at your location yet.',
    };
  }

  // Fallback for manual address entry without GPS coordinates
  const cleanPin = String(pincode || '').trim();
  const cleanCity = String(city || '').trim().toLowerCase();
  const cityAliases = {
    bangalore: '560',
    bengaluru: '560',
    mumbai: '400',
    delhi: '110',
    'new delhi': '110',
    hyderabad: '500',
  };
  const matchedHub = STORE_HUBS.find(
    (h) =>
      (cleanPin.length === 6 && cleanPin.startsWith(h.pinPrefix)) ||
      (cleanCity && (h.city.toLowerCase() === cleanCity || cityAliases[cleanCity] === h.pinPrefix))
  );

  if (matchedHub && /^\d{6}$/.test(cleanPin) && cleanPin.startsWith(matchedHub.pinPrefix)) {
    return {
      serviceable: true,
      distanceKm: null,
      maxRadiusKm: matchedHub.radiusKm,
      estimatedMins: 20,
      nearestStore: {
        id: matchedHub.id,
        name: matchedHub.name,
        city: matchedHub.city,
        area: matchedHub.area,
      },
      message: `Delivery Available via ${matchedHub.name}`,
    };
  }

  return {
    serviceable: false,
    distanceKm: null,
    maxRadiusKm: DEFAULT_RADIUS_KM,
    estimatedMins: null,
    nearestStore: null,
    message: 'Sorry, delivery is not available at your location yet.',
  };
}

export async function reverseGeocodeCoordinates(lat, lng) {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng) || nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) {
    const err = new Error('Invalid GPS coordinates.');
    err.status = 400;
    throw err;
  }

  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
    nLat
  )}&lon=${encodeURIComponent(nLng)}&addressdetails=1`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'DKMarketGroceryApp/1.0 (contact@dkmarket.in)',
        'Accept-Language': 'en-IN,en',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = new Error(`Reverse geocoding service unavailable (HTTP ${res.status}).`);
      err.status = 502;
      throw err;
    }
    const data = await res.json();
    const a = data.address || {};

    const houseNo = a.house_number || '';
    const street = a.road || a.pedestrian || a.residential || a.footway || '';
    const area =
      a.suburb || a.neighbourhood || a.quarter || a.city_district || a.village || a.town || '';
    const city = a.city || a.town || a.state_district || a.county || '';
    const state = a.state || '';
    const pincode = (a.postcode || '').replace(/\s+/g, '').slice(0, 6);

    const line1 = [houseNo, street].filter(Boolean).join(', ') || area || data.name || '';
    const address = {
      houseNo,
      street,
      area,
      line1,
      city,
      state,
      pincode,
      latitude: Number(nLat.toFixed(6)),
      longitude: Number(nLng.toFixed(6)),
      formattedAddress: data.display_name || [line1, area, city, state, pincode].filter(Boolean).join(', '),
    };

    const serviceability = checkDeliveryServiceability({
      lat: nLat,
      lng: nLng,
      city,
      pincode,
    });

    return { address, serviceability };
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('Location lookup timed out. Please try again or enter your address manually.');
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
