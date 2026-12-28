"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeDigits } from "@/lib/bn";

// The browser's built-in barcode reader (Chrome on Android and most new phones). Not in the TS DOM types yet.
interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type DetectorCtor = {
  new (opts?: { formats?: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
};

const WANTED = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "codabar", "qr_code"];

/**
 * Full-screen camera scanner. Always has a box to type the number by hand,
 * because some phones/browsers cannot scan, and some products have a worn-out barcode.
 */
export function BarcodeScanner({ onDetected, onClose }: { onDetected: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<"starting" | "scanning" | "unsupported" | "denied">("starting");
  const [manual, setManual] = useState("");
  const done = useRef(false);
  // keep the newest callback without restarting the camera on every render
  const cb = useRef(onDetected);
  useEffect(() => {
    cb.current = onDetected;
  });

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;

    (async () => {
      const Ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
      if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
        setStatus("unsupported");
        return;
      }
      try {
        const supported = (await Ctor.getSupportedFormats?.()) ?? WANTED;
        const detector = new Ctor({ formats: WANTED.filter((f) => supported.includes(f)) });
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const v = video.current;
        if (!v) return;
        v.srcObject = stream;
        await v.play();
        setStatus("scanning");
        timer = setInterval(async () => {
          if (done.current || v.readyState < 2) return;
          try {
            const found = await detector.detect(v);
            const code = found[0]?.rawValue?.trim();
            if (code && !done.current) {
              done.current = true;
              navigator.vibrate?.(60);
              cb.current(normalizeDigits(code));
            }
          } catch {
            /* a frame that cannot be read is simply skipped */
          }
        }, 250);
      } catch {
        if (!cancelled) setStatus("denied");
      }
    })();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function submitManual() {
    const code = normalizeDigits(manual.trim());
    if (!code || done.current) return;
    done.current = true;
    cb.current(code);
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="বারকোড স্ক্যান" className="fixed inset-0 z-50 flex flex-col bg-black/90">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <h2 className="text-xl font-bold">বারকোড স্ক্যান</h2>
        <button onClick={onClose} className="h-11 rounded-xl bg-white/15 px-4 font-bold">
          ✕ বন্ধ
        </button>
      </div>

      <div className="relative mx-auto w-full max-w-2xl flex-1 overflow-hidden">
        <video ref={video} playsInline muted className="h-full w-full object-cover" />
        {status === "scanning" && (
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-32 -translate-y-1/2 rounded-2xl border-4 border-emerald-400/90" />
        )}
        {status !== "scanning" && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-lg text-white">
            {status === "starting" && "ক্যামেরা চালু হচ্ছে..."}
            {status === "denied" &&
              "ক্যামেরা চালু হয়নি। ব্রাউজারে ক্যামেরার অনুমতি দিন। (শুধু https সাইটে ক্যামেরা চলে, নিজের কম্পিউটারের http লিংকে নয়।) চাইলে নিচে নম্বর লিখুন।"}
            {status === "unsupported" && "এই ফোনের ব্রাউজারে স্ক্যান চলে না। Chrome ব্যবহার করুন, বা নিচে বারকোডের নম্বর লিখুন।"}
          </div>
        )}
      </div>

      <div className="mx-auto w-full max-w-2xl space-y-2 bg-white p-4">
        {status === "scanning" && <p className="text-center text-gray-600">বারকোডটা সবুজ ঘরের ভেতরে ধরুন</p>}
        <div className="flex gap-2">
          <input
            inputMode="numeric"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitManual()}
            placeholder="বা বারকোডের নম্বর লিখুন"
            className="min-w-0 flex-1 rounded-xl border-2 border-blue-200 px-3 py-3 text-xl"
          />
          <button onClick={submitManual} className="h-14 rounded-xl bg-blue-600 px-5 text-lg font-bold text-white">
            খুঁজুন
          </button>
        </div>
      </div>
    </div>
  );
}
