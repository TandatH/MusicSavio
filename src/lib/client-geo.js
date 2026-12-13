export function requestBrowserGps() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Trình duyệt không hỗ trợ định vị GPS'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy_m: Math.round(pos.coords.accuracy || 0),
        });
      },
      (err) => {
        if (err.code === 1) reject(new Error('Bạn chưa cấp quyền truy cập vị trí GPS'));
        else if (err.code === 2) reject(new Error('Không xác định được tín hiệu GPS'));
        else reject(new Error('Hết thời gian chờ lấy tọa độ GPS'));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  });
}

export function clientDistanceMeters(lat1, lng1, lat2, lng2) {
  const vals = [lat1, lng1, lat2, lng2].map(Number);
  if (vals.some((v) => !Number.isFinite(v))) return null;
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(vals[2] - vals[0]);
  const dLng = toRad(vals[3] - vals[1]);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(vals[0])) * Math.cos(toRad(vals[2])) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function googleMapsUrl(lat, lng) {
  return `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
}
