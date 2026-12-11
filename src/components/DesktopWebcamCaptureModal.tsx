import React, { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, SwitchCamera, X } from 'lucide-react';
import { Language } from '../types';
import { appToast } from '../services/dialogService';

interface DesktopWebcamCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapturedFile: (file: File) => void;
  onFallbackToFilePicker: () => void;
  language: Language;
}

export const DesktopWebcamCaptureModal: React.FC<DesktopWebcamCaptureModalProps> = ({
  isOpen,
  onClose,
  onCapturedFile,
  onFallbackToFilePicker,
  language
}) => {
  const isVi = language === 'vi';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isMountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  const [isInitializing, setIsInitializing] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [availableCameras, setAvailableCameras] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceIndex, setActiveDeviceIndex] = useState(0);
  const [videoResolution, setVideoResolution] = useState<{ w: number; h: number } | null>(null);

  const stopWebcamStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        try {
          track.stop();
        } catch {
          // ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {
        // ignore pause errors
      }
      videoRef.current.srcObject = null;
    }
  };

  const handleClose = () => {
    requestSeqRef.current++;
    stopWebcamStream();
    onClose();
  };

  const startWebcamStream = async (preferredDeviceId?: string, nextIdx?: number) => {
    const seq = ++requestSeqRef.current;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      stopWebcamStream();
      onClose();
      appToast(
        isVi
          ? 'Không tìm thấy camera trên máy tính. Đang mở hộp thoại chọn ảnh...'
          : 'No camera found on this computer. Opening file picker...',
        'warning',
        3600
      );
      onFallbackToFilePicker();
      return;
    }

    stopWebcamStream();
    setIsInitializing(true);
    setVideoResolution(null);

    const requestWithConstraints = async (constraints: MediaStreamConstraints) => {
      return await navigator.mediaDevices.getUserMedia(constraints);
    };

    try {
      let stream: MediaStream;

      if (preferredDeviceId) {
        try {
          stream = await requestWithConstraints({
            video: {
              deviceId: { exact: preferredDeviceId },
              width: { ideal: 1920 },
              height: { ideal: 1080 }
            },
            audio: false
          });
        } catch (err: any) {
          if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
            throw err;
          }
          stream = await requestWithConstraints({
            video: { deviceId: { exact: preferredDeviceId } },
            audio: false
          });
        }
      } else {
        try {
          stream = await requestWithConstraints({
            video: {
              facingMode: 'environment',
              width: { ideal: 1920 },
              height: { ideal: 1080 }
            },
            audio: false
          });
        } catch (err1: any) {
          if (
            err1?.name === 'NotAllowedError' ||
            err1?.name === 'PermissionDeniedError' ||
            err1?.name === 'NotFoundError' ||
            err1?.name === 'DevicesNotFoundError'
          ) {
            throw err1;
          }
          try {
            stream = await requestWithConstraints({
              video: {
                width: { ideal: 1920 },
                height: { ideal: 1080 }
              },
              audio: false
            });
          } catch (err2: any) {
            if (
              err2?.name === 'NotAllowedError' ||
              err2?.name === 'PermissionDeniedError' ||
              err2?.name === 'NotFoundError' ||
              err2?.name === 'DevicesNotFoundError'
            ) {
              throw err2;
            }
            stream = await requestWithConstraints({
              video: true,
              audio: false
            });
          }
        }
      }

      if (!isMountedRef.current || seq !== requestSeqRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }

      streamRef.current = stream;

      if (videoRef.current) {
        const video = videoRef.current;
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        video.muted = true;
        await video.play().catch(() => {});
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          setVideoResolution({ w: video.videoWidth, h: video.videoHeight });
        }
      }

      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (isMountedRef.current && seq === requestSeqRef.current) {
          const videoInputs = devices.filter(d => d.kind === 'videoinput');
          setAvailableCameras(videoInputs);
          const activeTrack = stream.getVideoTracks()[0];
          const activeDeviceId = activeTrack?.getSettings?.().deviceId;
          if (typeof nextIdx === 'number') {
            setActiveDeviceIndex(nextIdx);
          } else if (activeDeviceId) {
            const matchedIdx = videoInputs.findIndex(d => d.deviceId === activeDeviceId);
            setActiveDeviceIndex(matchedIdx >= 0 ? matchedIdx : 0);
          } else {
            setActiveDeviceIndex(0);
          }
        }
      } catch {
        // Ignore enumerateDevices failures
      }
    } catch (err: any) {
      if (!isMountedRef.current || seq !== requestSeqRef.current) return;
      console.warn('Desktop webcam error:', err);
      stopWebcamStream();
      onClose();

      const isPermissionDenied =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      appToast(
        isVi
          ? isPermissionDenied
            ? 'Không tìm thấy camera trên máy tính hoặc quyền camera bị từ chối. Đang mở hộp thoại chọn tệp...'
            : 'Không tìm thấy camera trên máy tính. Đang mở hộp thoại chọn tệp...'
          : isPermissionDenied
            ? 'Camera permission denied or no camera found. Opening file picker...'
            : 'No camera found on this computer. Opening file picker...',
        'warning',
        3800
      );
      onFallbackToFilePicker();
    } finally {
      if (isMountedRef.current && seq === requestSeqRef.current) {
        setIsInitializing(false);
      }
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestSeqRef.current++;
      stopWebcamStream();
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setAvailableCameras([]);
      setActiveDeviceIndex(0);
      void startWebcamStream();
    } else {
      requestSeqRef.current++;
      stopWebcamStream();
    }
  }, [isOpen]);

  const handleSwitchCamera = () => {
    if (availableCameras.length <= 1 || isInitializing) return;
    const nextIdx = (activeDeviceIndex + 1) % availableCameras.length;
    const targetDevice = availableCameras[nextIdx];
    if (targetDevice?.deviceId) {
      void startWebcamStream(targetDevice.deviceId, nextIdx);
    }
  };

  const handleCapturePhoto = async () => {
    const video = videoRef.current;
    if (!video || !streamRef.current || isCapturing || isInitializing) return;
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      appToast(
        isVi ? 'Camera đang khởi động, vui lòng đợi 1 giây...' : 'Camera warming up...',
        'info'
      );
      return;
    }

    setIsCapturing(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas context unavailable');
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob | null>(resolve => {
        canvas.toBlob(result => resolve(result), 'image/jpeg', 0.94);
      });

      let capturedFile: File;
      if (blob) {
        capturedFile = new File([blob], `webcam_${Date.now()}.jpg`, {
          type: 'image/jpeg'
        });
      } else {
        const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
        const res = await fetch(dataUrl);
        const fallbackBlob = await res.blob();
        capturedFile = new File([fallbackBlob], `webcam_${Date.now()}.jpg`, {
          type: 'image/jpeg'
        });
      }

      // Immediately release webcam tracks before closing & grading
      requestSeqRef.current++;
      stopWebcamStream();
      onClose();
      onCapturedFile(capturedFile);
    } catch (err: any) {
      console.error('Webcam capture failed:', err);
      appToast(
        isVi ? 'Không thể chụp ảnh từ webcam. Vui lòng thử lại.' : 'Failed to capture photo.',
        'error'
      );
    } finally {
      if (isMountedRef.current) {
        setIsCapturing(false);
      }
    }
  };

  if (!isOpen) return null;

  const activeCameraLabel =
    availableCameras[activeDeviceIndex]?.label ||
    (availableCameras.length > 1
      ? `Camera ${activeDeviceIndex + 1}/${availableCameras.length}`
      : isVi
        ? 'Webcam máy tính'
        : 'Desktop Webcam');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
      onClick={e => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[94dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900 truncate">
                {isVi ? 'Chụp Ảnh Phiếu Thi Từ Webcam' : 'Capture Exam Sheet from Webcam'}
              </h3>
              <p className="text-[11px] text-slate-600 truncate">
                {activeCameraLabel}
                {videoResolution ? ` • ${videoResolution.w}×${videoResolution.h}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg bg-white hover:bg-slate-200 text-slate-600 border border-slate-200 flex items-center justify-center transition shrink-0"
            title={isVi ? 'Đóng' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Video Stage */}
        <div className="relative bg-slate-950 flex-1 min-h-[300px] sm:min-h-[420px] flex items-center justify-center overflow-hidden">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={() => {
              const v = videoRef.current;
              if (v && v.videoWidth > 0 && v.videoHeight > 0) {
                setVideoResolution({ w: v.videoWidth, h: v.videoHeight });
              }
            }}
            className="w-full h-full max-h-[66dvh] object-contain"
          />

          {/* Framing Hint Overlay */}
          {!isInitializing && (
            <div className="pointer-events-none absolute inset-4 sm:inset-6 border-2 border-dashed border-emerald-400/55 rounded-xl flex items-start justify-center p-2">
              <span className="px-3 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-bold border border-white/15 shadow-sm">
                {isVi
                  ? 'Đặt 4 mốc đen góc phiếu rõ nét trong khung rồi bấm "Chụp ảnh"'
                  : 'Align all 4 corner markers clearly in frame, then click Capture'}
              </span>
            </div>
          )}

          {isInitializing && (
            <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-2.5 text-white">
              <RefreshCw className="w-7 h-7 animate-spin text-emerald-400" />
              <span className="text-xs font-semibold">
                {isVi ? 'Đang khởi động camera máy tính...' : 'Starting computer camera...'}
              </span>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            {availableCameras.length > 1 && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                disabled={isInitializing || isCapturing}
                className="min-h-[42px] px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50"
                title={isVi ? 'Chuyển sang webcam/camera khác' : 'Switch to another camera'}
              >
                <SwitchCamera className="w-4 h-4 text-indigo-600" />
                <span>
                  {isVi
                    ? `Đổi camera (${activeDeviceIndex + 1}/${availableCameras.length})`
                    : `Switch Camera (${activeDeviceIndex + 1}/${availableCameras.length})`}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[42px] px-4 py-2 bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 rounded-xl text-xs font-bold transition"
            >
              {isVi ? 'Đóng' : 'Close'}
            </button>
            <button
              type="button"
              onClick={() => void handleCapturePhoto()}
              disabled={isInitializing || isCapturing}
              className="min-h-[42px] px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-extrabold shadow-md inline-flex items-center gap-2 transition disabled:opacity-50"
            >
              <Camera className="w-4 h-4" />
              <span>{isCapturing ? (isVi ? 'Đang chụp...' : 'Capturing...') : isVi ? 'Chụp ảnh' : 'Capture Photo'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
