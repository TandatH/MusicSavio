'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import jsQR from 'jsqr';
import {
  Camera,
  CheckCircle2,
  MapPin,
  Navigation,
  QrCode,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
} from 'lucide-react';
import { apiJson } from '../../components/AppShell';
import { clientDistanceMeters, googleMapsUrl, requestBrowserGps } from '../../lib/client-geo';

function extractBranchCode(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    return parsed.searchParams.get('code') || raw;
  } catch {
    return raw;
  }
}

function CheckinCameraFlow() {
  const [info, setInfo] = useState(null);
  const [scannedBranch, setScannedBranch] = useState(null);
  const [teacherId, setTeacherId] = useState('');
  const [action, setAction] = useState('checkin');
  const [note, setNote] = useState('');

  // Camera scanner state
  const [facingMode, setFacingMode] = useState('environment');
  const [camStatus, setCamStatus] = useState('idle'); // 'idle' | 'starting' | 'active' | 'error'
  const [camError, setCamError] = useState('');
  const [scanHint, setScanHint] = useState('Đưa mã QR tại cơ sở Happy Days vào khung camera');

  // GPS state
  const [gps, setGps] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');

  // Submit state
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const infoRef = useRef(null);

  useEffect(() => {
    infoRef.current = info;
  }, [info]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const fetchGps = useCallback(async () => {
    setGpsLoading(true);
    setGpsError('');
    try {
      const coords = await requestBrowserGps();
      setGps(coords);
    } catch (err) {
      setGpsError(err.message);
    } finally {
      setGpsLoading(false);
    }
  }, []);

  const applyDecodedQr = useCallback(
    async (rawText) => {
      const extracted = extractBranchCode(rawText);
      if (!extracted) return false;
      try {
        const verified = await apiJson(`/api/public/checkin-info?code=${encodeURIComponent(extracted)}`);
        const matched = verified?.branch;
        if (!matched) {
          setScanHint('Mã QR vừa quét không phải mã cơ sở Happy Days. Vui lòng quét lại.');
          return false;
        }
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate(120);
        }
        stopCamera();
        setCamStatus('idle');
        setError('');
        setResult(null);
        setScannedBranch({ ...matched, qr_secret: extracted });

        const loggedTeacher = verified?.loggedInTeacher || infoRef.current?.loggedInTeacher;
        const openMap = verified?.openCheckinsByTeacher || infoRef.current?.openCheckinsByTeacher || {};
        if (loggedTeacher) {
          setTeacherId(String(loggedTeacher.id));
          const openSession = openMap[loggedTeacher.id];
          if (openSession) {
            setAction('checkout');
          } else {
            setAction('checkin');
          }
        }
        return true;
      } catch {
        setScanHint('Không xác thực được mã QR. Vui lòng thử quét lại.');
        return false;
      }
    },
    [stopCamera]
  );

  const startCamera = useCallback(
    async (preferredFacing = facingMode) => {
      stopCamera();
      setCamStatus('starting');
      setCamError('');
      setScanHint('Đưa mã QR tại cơ sở Happy Days vào khung camera');

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCamStatus('error');
        setCamError(
          'Trình duyệt không hỗ trợ mở camera trực tiếp tại địa chỉ này (yêu cầu HTTPS hoặc localhost trên điện thoại).'
        );
        return;
      }

      try {
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: preferredFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) {
          stopCamera();
          return;
        }
        video.srcObject = stream;
        await video.play();
        setCamStatus('active');

        const hasNativeDetector = typeof window !== 'undefined' && 'BarcodeDetector' in window;
        const detector = hasNativeDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
        let lastScanAt = 0;

        const scanFrame = async (ts) => {
          if (!streamRef.current || !videoRef.current) return;
          const vid = videoRef.current;
          if (vid.readyState >= 2 && vid.videoWidth > 0 && ts - lastScanAt >= 140) {
            lastScanAt = ts;
            try {
              if (detector) {
                const codes = await detector.detect(vid);
                if (codes.length && codes[0].rawValue) {
                  if (await applyDecodedQr(codes[0].rawValue)) return;
                }
              }
              const canvas = canvasRef.current;
              if (canvas) {
                const targetW = Math.min(640, vid.videoWidth);
                const targetH = Math.round((vid.videoHeight / vid.videoWidth) * targetW);
                if (canvas.width !== targetW) canvas.width = targetW;
                if (canvas.height !== targetH) canvas.height = targetH;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(vid, 0, 0, targetW, targetH);
                  const imgData = ctx.getImageData(0, 0, targetW, targetH);
                  const decoded = jsQR(imgData.data, targetW, targetH, { inversionAttempts: 'dontInvert' });
                  if (decoded?.data) {
                    if (await applyDecodedQr(decoded.data)) return;
                  }
                }
              }
            } catch {
              // Continue scanning next frame
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        stopCamera();
        setCamStatus('error');
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          setCamError('Bạn chưa cấp quyền Camera. Vui lòng cho phép trình duyệt truy cập Camera rồi bấm Thử lại.');
        } else {
          setCamError('Không mở được Camera trên thiết bị này. Kiểm tra quyền Camera hoặc mở bằng kết nối HTTPS.');
        }
      }
    },
    [applyDecodedQr, facingMode, stopCamera]
  );

  useEffect(() => {
    apiJson('/api/public/checkin-info')
      .then((res) => {
        setInfo(res);
        infoRef.current = res;
        if (res.loggedInTeacher) {
          setTeacherId(String(res.loggedInTeacher.id));
        }
      })
      .catch((err) => setError(err.message));
    fetchGps();
  }, [fetchGps]);

  // Automatically request phone camera as soon as page & info load (only QR scanner mode)
  useEffect(() => {
    if (info && !scannedBranch && !result) {
      startCamera(facingMode);
    }
    return () => stopCamera();
  }, [info, scannedBranch, result, facingMode, startCamera, stopCamera]);

  const handleTeacherChange = (nextTeacherId) => {
    setTeacherId(nextTeacherId);
    const openSession = info?.openCheckinsByTeacher?.[Number(nextTeacherId)];
    if (openSession) {
      setAction('checkout');
    } else {
      setAction('checkin');
    }
  };

  const handleResetToScanner = () => {
    setScannedBranch(null);
    setResult(null);
    setError('');
    setNote('');
  };

  const liveDist =
    gps && scannedBranch?.latitude != null && scannedBranch?.longitude != null
      ? clientDistanceMeters(gps.latitude, gps.longitude, scannedBranch.latitude, scannedBranch.longitude)
      : null;
  const radius = scannedBranch?.gps_radius_m || 150;
  const withinRadius = liveDist !== null ? liveDist <= radius : null;

  const submit = async (e) => {
    e.preventDefault();
    if (!scannedBranch) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await apiJson('/api/public/qr-checkin', {
        method: 'POST',
        body: {
          teacher_id: Number(teacherId),
          qr_secret: scannedBranch.qr_secret,
          action,
          note,
          latitude: gps?.latitude ?? null,
          longitude: gps?.longitude ?? null,
          accuracy_m: gps?.accuracy_m ?? null,
        },
      });
      setResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!info) {
    return (
      <div className="boot-loader">
        <div className="spinner" />
      </div>
    );
  }

  return (
    <main className="auth-screen">
      <div className="auth-card" style={{ maxWidth: 480 }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src="/images/logo-emblem.jpg" alt="Happy Days Music Center" style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
            <div>
              <span className="badge badge-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <QrCode size={13} /> Quét QR Chấm công Giáo viên
              </span>
              <h1 style={{ margin: '6px 0 2px', fontSize: 19 }}>
                {scannedBranch ? scannedBranch.name : 'Trung tâm Âm nhạc Happy Days'}
              </h1>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                {info.loggedInTeacher ? `GV: ${info.loggedInTeacher.short_name} • ` : ''}
                Ngày {info.today} • {info.nowTime}
              </p>
            </div>
          </div>
          {scannedBranch && !result && (
            <button type="button" className="btn btn-sm" onClick={handleResetToScanner}>
              <RotateCcw size={13} /> Quét lại
            </button>
          )}
        </div>

        {/* STAGE 1: CAMERA QR SCANNER ONLY */}
        {!scannedBranch && !result && (
          <div>
            <div
              style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '3 / 4',
                maxHeight: 410,
                borderRadius: 16,
                overflow: 'hidden',
                background: '#0f172a',
                border: '2px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  display: camStatus === 'active' ? 'block' : 'none',
                }}
              />
              <canvas ref={canvasRef} style={{ display: 'none' }} />

              {/* Viewfinder frame overlay when active */}
              {camStatus === 'active' && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    pointerEvents: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'radial-gradient(circle, transparent 42%, rgba(15, 23, 42, 0.52) 100%)',
                  }}
                >
                  <div
                    style={{
                      width: 220,
                      height: 220,
                      borderRadius: 18,
                      border: '3px solid rgba(255,255,255,0.9)',
                      boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.25)',
                    }}
                  />
                  <div
                    style={{
                      marginTop: 18,
                      padding: '6px 12px',
                      borderRadius: 999,
                      background: 'rgba(15, 23, 42, 0.78)',
                      color: '#fff',
                      fontSize: 12.5,
                      fontWeight: 600,
                      textAlign: 'center',
                      maxWidth: '88%',
                    }}
                  >
                    {scanHint}
                  </div>
                </div>
              )}

              {/* Camera permission / loading / error overlay */}
              {camStatus !== 'active' && (
                <div style={{ padding: 24, textAlign: 'center', color: '#f8fafc', maxWidth: 320 }}>
                  <Camera size={42} style={{ marginBottom: 10, opacity: 0.9 }} />
                  <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>
                    {camStatus === 'starting' ? 'Đang mở Camera điện thoại...' : 'Cho phép Camera để quét mã QR'}
                  </div>
                  <p style={{ fontSize: 13, opacity: 0.85, margin: '0 0 14px', lineHeight: 1.5 }}>
                    {camError || 'Trang chấm công sử dụng camera điện thoại quét trực tiếp bảng mã QR dán tại cơ sở.'}
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => startCamera(facingMode)}
                    disabled={camStatus === 'starting'}
                    style={{ width: '100%' }}
                  >
                    <Camera size={16} /> {camStatus === 'error' ? 'Cho phép / Thử mở lại Camera' : 'Bật Camera quét QR'}
                  </button>
                </div>
              )}
            </div>

            {/* Minimal scanner controls */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 12, fontSize: 12.5 }}>
              <span style={{ color: gps ? 'var(--success-fg)' : gpsError ? 'var(--danger-fg)' : 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <MapPin size={13} />
                {gps ? `GPS sẵn sàng (±${gps.accuracy_m}m)` : gpsLoading ? 'Đang định vị GPS...' : 'Chưa bật GPS'}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                  title="Đổi camera trước/sau"
                >
                  <SwitchCamera size={14} /> Đổi cam
                </button>
                <button type="button" className="btn btn-sm" onClick={fetchGps} disabled={gpsLoading} title="Lấy lại vị trí GPS">
                  <RefreshCw size={13} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STAGE 2: ONLY SHOWN AFTER SUCCESSFUL CAMERA QR SCAN */}
        {scannedBranch && !result && (
          <form onSubmit={submit} className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
            <div style={{ padding: 12, borderRadius: 10, background: 'var(--success-bg)', color: 'var(--success-fg)', fontSize: 13 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                <CheckCircle2 size={16} /> Đã quét hợp lệ mã QR: {scannedBranch.name}
              </div>
              {gps ? (
                <div style={{ marginTop: 4, fontSize: 12.5 }}>
                  {liveDist !== null ? (
                    <>
                      Vị trí cách cơ sở <strong>{liveDist}m</strong> •{' '}
                      <strong>{withinRadius ? `Hợp lệ (≤ ${radius}m)` : `Ngoài phạm vi (> ${radius}m)`}</strong>
                    </>
                  ) : (
                    <>Đã ghi nhận tọa độ GPS (±{gps.accuracy_m}m)</>
                  )}{' '}
                  •{' '}
                  <a href={googleMapsUrl(gps.latitude, gps.longitude)} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>
                    <Navigation size={11} /> Bản đồ
                  </a>
                </div>
              ) : (
                <div style={{ marginTop: 4, fontSize: 12.5 }}>
                  {gpsError || 'Chưa có tọa độ GPS.'}{' '}
                  <button type="button" onClick={fetchGps} style={{ textDecoration: 'underline', background: 'none', border: 0, cursor: 'pointer', color: 'inherit', padding: 0 }}>
                    Lấy GPS
                  </button>
                </div>
              )}
            </div>

            <div className="field">
              <label>Giáo viên *</label>
              <select className="select" required value={teacherId} onChange={(e) => handleTeacherChange(e.target.value)}>
                <option value="">-- Chọn tên giáo viên --</option>
                {info.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.short_name} — {t.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Loại chấm công</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className={`btn ${action === 'checkin' ? 'btn-primary' : ''}`}
                  onClick={() => setAction('checkin')}
                >
                  Check-in (Vào ca)
                </button>
                <button
                  type="button"
                  className={`btn ${action === 'checkout' ? 'btn-primary' : ''}`}
                  onClick={() => setAction('checkout')}
                >
                  Check-out (Tan ca)
                </button>
              </div>
              {teacherId && info.openCheckinsByTeacher?.[Number(teacherId)] && (
                <div style={{ fontSize: 12, color: 'var(--primary)', marginTop: 4 }}>
                  Hệ thống phát hiện bạn đã Check-in lúc {info.openCheckinsByTeacher[Number(teacherId)].checkin_time}, gợi ý chọn Check-out.
                </div>
              )}
            </div>

            <div style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--bg-subtle)', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Số ca thực dạy (1-1 / 2HV / Nhóm) được hệ thống tự động tính từ <strong>Lịch &amp; Điểm danh</strong>. Nếu có việc đột xuất phải về sớm, vui lòng ghi chú rõ bên dưới để Giáo vụ xử lý.
            </div>

            <div className="field">
              <label>Ghi chú (tùy chọn / lý do nếu về sớm đột xuất)</label>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Dạy 2 ca chiều, hoặc Về sớm đột xuất lúc 17:50..." />
            </div>

            <button type="submit" disabled={submitting} className="btn btn-primary" style={{ width: '100%', minHeight: 46 }}>
              {submitting ? 'Đang ghi nhận...' : action === 'checkout' ? 'Xác nhận Check-out (Tan ca)' : 'Xác nhận Check-in (Vào ca)'}
            </button>
          </form>
        )}

        {error && (
          <div style={{ marginTop: 12, padding: 10, borderRadius: 8, background: 'var(--danger-bg)', color: 'var(--danger-fg)', fontSize: 13 }}>
            {error}
          </div>
        )}

        {/* STAGE 3: RESULT */}
        {result && (
          <div style={{ padding: 16, borderRadius: 12, background: 'var(--success-bg)', color: 'var(--success-fg)', display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 700 }}>
              <CheckCircle2 size={20} />
              Đã {result.action === 'checkout' ? 'Check-out (Tan ca)' : 'Check-in (Vào ca)'} thành công lúc {result.time}
            </div>
            <div style={{ fontSize: 13 }}>
              Cơ sở: <strong>{result.branch}</strong> • Định vị: <strong>{result.location_status}</strong>
              {result.distance_m != null ? ` (cách cơ sở ${result.distance_m}m)` : ''}
            </div>
            {result.early_leave_minutes > 0 && (
              <div style={{ fontSize: 12.5, padding: '8px 10px', borderRadius: 8, background: 'var(--warning-bg)', color: 'var(--warning-fg)' }}>
                Lưu ý: Hệ thống ghi nhận bạn Check-out sớm <strong>{result.early_leave_minutes} phút</strong> so với lịch ca dạy hôm nay và đã chuyển Giáo vụ kiểm tra.
              </div>
            )}
            <button type="button" className="btn btn-primary" style={{ marginTop: 6 }} onClick={handleResetToScanner}>
              <QrCode size={15} /> Mở Camera quét lượt khác
            </button>
          </div>
        )}

        <div style={{ marginTop: 16, textAlign: 'center' }}>
          <Link href="/quan-ly" style={{ fontSize: 13 }}>Quay lại hệ thống quản lý</Link>
        </div>
      </div>
    </main>
  );
}

export default function CheckinPage() {
  return (
    <Suspense fallback={<div className="boot-loader"><div className="spinner" /></div>}>
      <CheckinCameraFlow />
    </Suspense>
  );
}
