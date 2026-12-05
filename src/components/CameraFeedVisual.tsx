import React, { useCallback, useEffect, useRef, useState } from 'react';

export type CameraStatus = 'off' | 'requesting' | 'active' | 'denied';

interface CameraFeedVisualProps {
  alt: string;
  enabled?: boolean;
  aiReady?: boolean;
  onEnableRequest?: () => void;
  onVideoElement?: (el: HTMLVideoElement | null) => void;
  onStatusChange?: (status: CameraStatus) => void;
  tiltAngle?: { rotateY: number; rotateX: number };
  compact?: boolean;
}

export const CameraFeedVisual: React.FC<CameraFeedVisualProps> = ({
  alt,
  enabled = true,
  aiReady = true,
  onEnableRequest,
  onVideoElement,
  onStatusChange,
  tiltAngle,
  compact = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>(enabled ? 'requesting' : 'off');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [retryCount, setRetryCount] = useState(0);

  const updateStatus = useCallback(
    (next: CameraStatus) => {
      setStatus(next);
      onStatusChange?.(next);
    },
    [onStatusChange],
  );

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    onVideoElement?.(videoRef.current);
    return () => {
      onVideoElement?.(null);
    };
  }, [onVideoElement]);

  useEffect(() => {
    if (!enabled) {
      stopStream();
      updateStatus('off');
      setErrorMessage('');
      return;
    }

    let cancelled = false;

    async function initWebcam() {
      updateStatus('requesting');
      setErrorMessage('');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!cancelled) {
          updateStatus('denied');
          setErrorMessage('Camera API is not supported in this browser.');
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {
            // Autoplay fallback handled by autoPlay + muted attributes
          });
          onVideoElement?.(videoRef.current);
        }
        updateStatus('active');
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setErrorMessage('Camera permission denied. Allow camera access to view the live feed.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setErrorMessage('No camera device was detected on this device.');
        } else {
          setErrorMessage('Unable to access webcam. Check browser camera permissions.');
        }
        updateStatus('denied');
      }
    }

    initWebcam();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [enabled, retryCount, stopStream, updateStatus, onVideoElement]);

  const hasTilt = Boolean(tiltAngle && (tiltAngle.rotateY !== 0 || tiltAngle.rotateX !== 0));
  const tiltWrapperStyle = hasTilt
    ? {
        transform: `perspective(600px) rotateY(${tiltAngle!.rotateY}deg) rotateX(${tiltAngle!.rotateX}deg) scale(1.08)`,
        transition: 'transform 240ms cubic-bezier(0.2, 0, 0, 1)',
      }
    : undefined;

  const isInitializingCameraOrAi =
    enabled && status !== 'off' && status !== 'denied' && (status === 'requesting' || !aiReady);

  return (
    <div
      className={`absolute inset-0 w-full h-full overflow-hidden ${
        isInitializingCameraOrAi ? 'bg-slate-100' : 'bg-slate-950'
      }`}
      style={tiltWrapperStyle}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label={alt}
        className={`absolute inset-0 w-full h-full object-cover object-center -scale-x-100 transition-opacity duration-300 ${
          enabled && status === 'active' && aiReady ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {status === 'off' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEnableRequest?.();
          }}
          className="absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-3 bg-slate-100 text-slate-800 p-6 text-center hover:bg-slate-200/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-600"
        >
          <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 text-indigo-700 shadow-sm flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
              videocam_off
            </span>
          </div>
          <span className="font-label text-sm font-semibold text-slate-900 max-w-[220px] leading-snug">
            Camera is off — tap to start
          </span>
        </button>
      )}

      {isInitializingCameraOrAi && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-100 text-slate-800 p-4 text-center skeleton-shimmer"
        >
          {/* Pulsing 3D mesh & portrait silhouette skeleton */}
          <div
            aria-hidden="true"
            className={`flex flex-col items-center justify-center gap-2.5 animate-pulse ${
              compact ? 'scale-90' : ''
            }`}
          >
            <div
              className={`${
                compact ? 'w-16 h-16' : 'w-24 h-24'
              } rounded-full border-2 border-dashed border-indigo-300 bg-indigo-100/70 flex items-center justify-center`}
            >
              <span className="material-symbols-outlined text-[28px] text-indigo-700">
                face
              </span>
            </div>
            {!compact && (
              <div className="flex flex-col items-center gap-1.5">
                <div className="h-2.5 w-32 rounded-full bg-slate-200" />
                <div className="h-2 w-20 rounded-full bg-indigo-200/80" />
              </div>
            )}
          </div>

          <div
            className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/95 border border-indigo-200 shadow-sm ${
              compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2'
            }`}
          >
            <span
              className="inline-block w-2 h-2 rounded-full bg-indigo-600 animate-ping shrink-0"
              aria-hidden="true"
            />
            <span
              className={`font-label font-semibold text-indigo-950 ${
                compact ? 'text-[11px] leading-tight' : 'text-xs'
              }`}
            >
              Starting camera &amp; 3D mesh...
            </span>
          </div>
        </div>
      )}

      {status === 'denied' && (
        <div
          role="status"
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 text-white p-6 text-center"
        >
          <div className="w-12 h-12 rounded-2xl bg-red-500/20 text-red-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              videocam_off
            </span>
          </div>
          <div className="flex flex-col gap-1 max-w-[260px]">
            <p className="font-label text-sm font-semibold text-white">
              {compact ? 'Camera Unavailable' : 'Live Camera Feed Unavailable'}
            </p>
            {!compact && (
              <p className="font-body text-xs leading-relaxed text-slate-300">{errorMessage}</p>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRetryCount((c) => c + 1);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-indigo-700/80 bg-indigo-600 text-white px-3 h-8 font-label text-xs font-semibold tracking-tight shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(15,23,42,0.2)] hover:bg-indigo-500 active:scale-[0.97] transition-all"
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              refresh
            </span>
            <span>Retry Camera</span>
          </button>
        </div>
      )}
    </div>
  );
};
