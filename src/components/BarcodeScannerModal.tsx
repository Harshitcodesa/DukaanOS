import { useEffect, useRef, useState, useCallback } from 'react';
import { BrowserMultiFormatReader, BrowserCodeReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  Camera,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Plus,
  ScanLine,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import { Modal, Badge } from './ui';
import type { Product } from '../types';

export interface ScanMatchResult {
  matched: boolean;
  product?: Product;
  code: string;
  outOfStock?: boolean;
}

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  mode?: 'lookup' | 'capture';
  onScanCode?: (code: string) => ScanMatchResult | Promise<ScanMatchResult>;
  onAddProductWithBarcode?: (barcode: string) => void;
  onCapture?: (code: string) => void;
  matchActionLabel?: string;
  showContinuousToggle?: boolean;
  autoOpenAddOnUnknown?: boolean;
  zIndexClass?: string;
  title?: string;
  tipText?: string;
}

const SUPPORTED_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.QR_CODE,
];

const DUPLICATE_COOLDOWN_MS = 1800;

export default function BarcodeScannerModal({
  open,
  onClose,
  mode = 'lookup',
  onScanCode,
  onAddProductWithBarcode,
  onCapture,
  matchActionLabel = 'Added to cart',
  showContinuousToggle = true,
  autoOpenAddOnUnknown = false,
  zIndexClass = 'z-50',
  title = 'Scan Product Barcode',
  tipText = 'Tip: USB and Bluetooth barcode scanners also work directly without opening the camera.',
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastScanRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });
  const mountedRef = useRef(true);

  const [status, setStatus] = useState<'idle' | 'loading' | 'scanning' | 'denied' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceIndex, setActiveDeviceIndex] = useState<number>(-1);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [continuousMode, setContinuousMode] = useState(false);

  const [lastMatch, setLastMatch] = useState<{ name: string; code: string } | null>(null);
  const [unknownCode, setUnknownCode] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const continuousRef = useRef(continuousMode);
  continuousRef.current = continuousMode;

  const onScanCodeRef = useRef(onScanCode);
  onScanCodeRef.current = onScanCode;

  const onCaptureRef = useRef(onCapture);
  onCaptureRef.current = onCapture;

  const modeRef = useRef(mode);
  modeRef.current = mode;

  const autoOpenAddRef = useRef(autoOpenAddOnUnknown);
  autoOpenAddRef.current = autoOpenAddOnUnknown;

  const onAddProductRef = useRef(onAddProductWithBarcode);
  onAddProductRef.current = onAddProductWithBarcode;

  const stopCameraStream = useCallback(() => {
    try {
      controlsRef.current?.stop();
    } catch {
      // Ignore stop errors if already stopped
    }
    controlsRef.current = null;

    const video = videoRef.current;
    if (video && video.srcObject) {
      const stream = video.srcObject as MediaStream;
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track cleanup error
        }
      });
      video.srcObject = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    stopCameraStream();
    setUnknownCode(null);
    setLastMatch(null);
    setStatus('idle');
    onClose();
  }, [onClose, stopCameraStream]);

  // Start / restart scanner whenever modal opens, camera changes, or retry is clicked
  useEffect(() => {
    mountedRef.current = true;

    if (!open) {
      stopCameraStream();
      return;
    }

    let cancelled = false;

    const startScanner = async () => {
      stopCameraStream();
      setStatus('loading');
      setErrorMessage('');
      setUnknownCode(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStatus('error');
        setErrorMessage(
          'Camera access is not supported in this browser or requires a secure HTTPS connection.'
        );
        return;
      }

      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_FORMATS);
      hints.set(DecodeHintType.TRY_HARDER, true);

      const reader = new BrowserMultiFormatReader(hints, {
        delayBetweenScanAttempts: 180,
        delayBetweenScanSuccess: 500,
      });

      const handleDecodedText = async (rawText: string) => {
        const code = rawText.trim();
        if (!code || cancelled || !mountedRef.current) return;

        const now = Date.now();
        if (
          lastScanRef.current.code === code &&
          now - lastScanRef.current.ts < DUPLICATE_COOLDOWN_MS
        ) {
          return;
        }
        lastScanRef.current = { code, ts: now };

        if (modeRef.current === 'capture') {
          stopCameraStream();
          onCaptureRef.current?.(code);
          onClose();
          return;
        }

        if (!onScanCodeRef.current) return;
        const result = await onScanCodeRef.current(code);
        if (cancelled || !mountedRef.current) return;

        if (result.matched && result.product) {
          setUnknownCode(null);
          setLastMatch({ name: result.product.name, code });
          if (!continuousRef.current) {
            stopCameraStream();
            setTimeout(() => {
              if (mountedRef.current) onClose();
            }, 220);
          }
        } else {
          setLastMatch(null);
          if (autoOpenAddRef.current && onAddProductRef.current) {
            stopCameraStream();
            setUnknownCode(null);
            onClose();
            onAddProductRef.current(code);
          } else {
            setUnknownCode(code);
          }
        }
      };

      try {
        // Choose explicit deviceId if user switched among enumerated cameras, otherwise use facingMode
        const selectedDevice =
          activeDeviceIndex >= 0 && devices[activeDeviceIndex]
            ? devices[activeDeviceIndex]
            : null;

        const videoEl = videoRef.current;
        if (!videoEl || cancelled) return;

        let controls: IScannerControls;
        if (selectedDevice?.deviceId) {
          controls = await reader.decodeFromVideoDevice(
            selectedDevice.deviceId,
            videoEl,
            (result) => {
              if (result) handleDecodedText(result.getText());
            }
          );
        } else {
          controls = await reader.decodeFromConstraints(
            {
              video: {
                facingMode: { ideal: facingMode },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            },
            videoEl,
            (result) => {
              if (result) handleDecodedText(result.getText());
            }
          );
        }

        if (cancelled || !mountedRef.current) {
          controls.stop();
          stopCameraStream();
          return;
        }

        controlsRef.current = controls;
        setStatus('scanning');

        // Enumerate cameras now that permission is granted so switching works smoothly
        try {
          const list = await BrowserCodeReader.listVideoInputDevices();
          if (!cancelled && mountedRef.current && list.length > 0) {
            setDevices(list);
          }
        } catch {
          // Device enumeration is best-effort
        }
      } catch (err: any) {
        if (cancelled || !mountedRef.current) return;
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setStatus('denied');
          setErrorMessage('Camera permission was blocked.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setStatus('error');
          setErrorMessage('No camera device was detected on this device.');
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          setStatus('error');
          setErrorMessage('Camera is currently in use by another application.');
        } else {
          setStatus('error');
          setErrorMessage(err?.message || 'Unable to start camera preview.');
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      stopCameraStream();
    };
  }, [open, facingMode, activeDeviceIndex, retryTick, stopCameraStream, onClose]);

  const handleSwitchCamera = () => {
    setUnknownCode(null);
    if (devices.length > 1) {
      setActiveDeviceIndex((prev) => {
        if (prev < 0) {
          // Move away from current stream device if possible
          const currentTrackLabel =
            (videoRef.current?.srcObject as MediaStream | null)?.getVideoTracks()?.[0]?.label || '';
          const currentIdx = devices.findIndex((d) => d.label === currentTrackLabel);
          return currentIdx >= 0 ? (currentIdx + 1) % devices.length : 1;
        }
        return (prev + 1) % devices.length;
      });
    } else {
      setActiveDeviceIndex(-1);
      setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
    }
  };

  const handleOpenAddProduct = () => {
    if (!unknownCode || !onAddProductWithBarcode) return;
    const codeToAdd = unknownCode;
    stopCameraStream();
    setUnknownCode(null);
    onClose();
    onAddProductWithBarcode(codeToAdd);
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={title}
      subtitle="Supports EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39 & QR"
      maxWidth="max-w-lg"
      zIndexClass={zIndexClass}
    >
      <div className="space-y-4">
        {/* Live Camera Viewport */}
        <div className="relative w-full aspect-[4/3] sm:aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-200 flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover ${status === 'scanning' ? 'opacity-100' : 'opacity-0'}`}
          />

          {/* Scanning Frame Overlay + Laser Line */}
          {status === 'scanning' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="relative w-full max-w-[290px] h-40 sm:h-44 rounded-lg border border-white/25 shadow-[0_0_0_9999px_rgba(15,23,42,0.42)] overflow-hidden">
                {/* Corner brackets */}
                <span className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-indigo-400 rounded-tl-md" />
                <span className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-indigo-400 rounded-tr-md" />
                <span className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-indigo-400 rounded-bl-md" />
                <span className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-indigo-400 rounded-br-md" />
                {/* Animated Scan Laser */}
                <div className="barcode-scan-line absolute inset-x-3 h-0.5 bg-indigo-400 shadow-[0_0_10px_rgba(129,140,248,0.95)]" />
              </div>
              <span className="absolute bottom-2.5 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-medium backdrop-blur-xs whitespace-nowrap">
                Hold barcode steady inside frame
              </span>
            </div>
          )}

          {/* Loading State */}
          {status === 'loading' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-slate-200 px-6 text-center">
              <Loader2 className="w-7 h-7 text-indigo-400 animate-spin" />
              <p className="text-sm font-medium">Starting camera…</p>
              <p className="text-xs text-slate-400">
                Please allow camera access if prompted by your browser.
              </p>
            </div>
          )}

          {/* Permission Denied Guidance */}
          {status === 'denied' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center bg-slate-950 text-white">
              <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold">Camera Permission Required</p>
                <p className="text-xs text-slate-300 mt-1 max-w-xs leading-relaxed">
                  Click the camera / lock icon in your browser&apos;s address bar, set Camera to{' '}
                  <strong className="text-white">Allow</strong>, then click Retry below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRetryTick((t) => t + 1)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry Camera
              </button>
            </div>
          )}

          {/* Generic Error State */}
          {status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center bg-slate-950 text-white">
              <div className="w-11 h-11 rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold">Camera Unavailable</p>
                <p className="text-xs text-slate-300 mt-1 max-w-xs">{errorMessage}</p>
              </div>
              <button
                type="button"
                onClick={() => setRetryTick((t) => t + 1)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Try Again
              </button>
            </div>
          )}
        </div>

        {/* Last Successful Match Feedback (for continuous scanning mode) */}
        {lastMatch && (
          <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="truncate">
                <strong>{lastMatch.name}</strong> — {matchActionLabel}
              </span>
            </div>
            <Badge variant="emerald">{lastMatch.code}</Badge>
          </div>
        )}

        {/* Unknown Barcode Prompt */}
        {unknownCode && mode === 'lookup' && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-semibold">Product not found</p>
                <p className="text-amber-800 mt-0.5">
                  No inventory item matches barcode{' '}
                  <span className="font-mono font-semibold bg-white px-1.5 py-0.5 rounded border border-amber-200">
                    {unknownCode}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-6">
              {onAddProductWithBarcode && (
                <button
                  type="button"
                  onClick={handleOpenAddProduct}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Product with Barcode
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setUnknownCode(null);
                  lastScanRef.current = { code: '', ts: 0 };
                }}
                className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 hover:bg-amber-100/60 text-xs font-medium"
              >
                Scan Again
              </button>
            </div>
          </div>
        )}

        {/* Controls Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {mode === 'lookup' && showContinuousToggle ? (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={continuousMode}
                onChange={(e) => setContinuousMode(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Keep open for continuous scanning</span>
            </label>
          ) : (
            <span className="text-xs text-slate-500">
              {mode === 'capture' ? 'Detected barcode will fill the form field.' : 'Closes automatically on match.'}
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSwitchCamera}
              disabled={status === 'loading'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>
                {devices.length > 1
                  ? 'Switch Camera'
                  : facingMode === 'environment'
                  ? 'Front Camera'
                  : 'Rear Camera'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-100">
          <ScanLine className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>{tipText}</span>
        </div>
      </div>
    </Modal>
  );
}
