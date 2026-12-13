const EARTH_RADIUS_M = 6371000;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance between two WGS84 coordinates in meters.
 */
export function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
  const nLat1 = Number(lat1);
  const nLng1 = Number(lng1);
  const nLat2 = Number(lat2);
  const nLng2 = Number(lng2);
  if ([nLat1, nLng1, nLat2, nLng2].some((v) => !Number.isFinite(v))) {
    return null;
  }

  const dLat = toRad(nLat2 - nLat1);
  const dLng = toRad(nLng2 - nLng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(nLat1)) * Math.cos(toRad(nLat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_M * c);
}

/**
 * Evaluates a teacher check-in location against branch GPS geofence.
 */
export function evaluateCheckinGps(branch, coords) {
  const hasTeacherGps =
    coords &&
    coords.latitude !== null &&
    coords.latitude !== undefined &&
    coords.longitude !== null &&
    coords.longitude !== undefined &&
    Number.isFinite(Number(coords.latitude)) &&
    Number.isFinite(Number(coords.longitude));

  if (!hasTeacherGps) {
    return {
      hasTeacherGps: false,
      latitude: null,
      longitude: null,
      accuracy_m: null,
      distance_m: null,
      location_status: 'Không có GPS',
    };
  }

  const lat = Number(coords.latitude);
  const lng = Number(coords.longitude);
  const acc = coords.accuracy_m != null && Number.isFinite(Number(coords.accuracy_m)) ? Math.round(Number(coords.accuracy_m)) : null;

  const hasBranchGps =
    branch &&
    branch.latitude !== null &&
    branch.latitude !== undefined &&
    branch.longitude !== null &&
    branch.longitude !== undefined &&
    Number.isFinite(Number(branch.latitude)) &&
    Number.isFinite(Number(branch.longitude));

  if (!hasBranchGps) {
    return {
      hasTeacherGps: true,
      latitude: lat,
      longitude: lng,
      accuracy_m: acc,
      distance_m: null,
      location_status: 'Chưa gắn GPS cơ sở',
    };
  }

  const distance = calculateDistanceMeters(lat, lng, branch.latitude, branch.longitude);
  const radius = Math.max(20, Number(branch.gps_radius_m) || 150);
  const within = distance !== null && distance <= radius;

  return {
    hasTeacherGps: true,
    latitude: lat,
    longitude: lng,
    accuracy_m: acc,
    distance_m: distance,
    location_status: within ? 'Hợp lệ' : 'Ngoài phạm vi',
  };
}
