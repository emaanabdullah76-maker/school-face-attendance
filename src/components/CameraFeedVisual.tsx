import React, { useCallback, useEffect, useRef, useState } from 'react';

export type CameraStatus = 'off' | 'requesting' | 'active' | 'denied';

interface CameraFeedVisualProps {
  alt: string;
  enabled?: boolean;
  onEnableRequest?: () => void;
  onVideoElement?: (el: HTMLVideoElement | null) => void;
  onStatusChange?: (status: CameraStatus) => void;
  tiltAngle?: { rotateY: number; rotateX: number };
  compact?: boolean;
}

export const CameraFeedVisual: React.FC<CameraFeedVisualProps> = ({
  alt,
  enabled = true,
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

  return (
    <div
      className="absolute inset-0 w-full h-full overflow-hidden bg-light-inverse-surface"
      style={tiltWrapperStyle}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label={alt}
        className={`absolute inset-0 w-full h-full object-cover object-center -scale-x-100 transition-opacity duration-200 ${
          enabled && status === 'active' ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {status === 'off' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEnableRequest?.();
          }}
          className="absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-gutter-sm bg-light-surface-container-low text-light-on-surface-variant p-gutter-md text-center hover:bg-light-surface-container/60 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-light-primary"
        >
          <div className="w-12 h-12 rounded-full bg-light-surface-container text-light-on-surface-variant flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              videocam_off
            </span>
          </div>
          <span className="font-label text-label-md text-light-on-surface max-w-[160px] leading-snug">
            Camera is off — tap to start
          </span>
        </button>
      )}

      {status === 'requesting' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-gutter-sm bg-light-surface-container-low text-light-on-surface-variant p-gutter-md text-center">
          <span
            className="material-symbols-outlined text-[32px] text-light-primary"
            aria-hidden="true"
          >
            videocam
          </span>
          <span className="font-label text-label-md">Connecting to live camera...</span>
        </div>
      )}

      {status === 'denied' && (
        <div
          role="status"
          className="absolute inset-0 flex flex-col items-center justify-center gap-gutter-sm bg-light-surface-container-low text-light-on-surface p-gutter-md text-center"
        >
          <div className="w-11 h-11 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              videocam_off
            </span>
          </div>
          <div className="flex flex-col gap-gutter-xs max-w-[240px]">
            <p className="font-label text-label-md text-light-on-surface">
              {compact ? 'Camera Unavailable' : 'Live Camera Feed Unavailable'}
            </p>
            {!compact && (
              <p className="font-body text-[12px] leading-relaxed text-light-on-surface-variant">
                {errorMessage}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRetryCount((c) => c + 1);
            }}
            className="inline-flex items-center gap-gutter-xs rounded-full bg-light-primary text-light-on-primary px-gutter-md py-gutter-xs font-label text-label-md hover:opacity-90 transition-opacity min-h-[36px]"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              refresh
            </span>
            <span>Retry Camera</span>
          </button>
        </div>
      )}
    </div>
  );
};
