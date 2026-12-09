import { signatureProblem } from "../model/signature-extraction";
import { prepareSignatureUpload, type SignatureUploadResult, type SignatureUploadStage } from "../model/signature-upload";
import type { SignatureWorkerMessage } from "../workers/signature-upload.worker";

/** Preparing a signature should take a second or two; past this something is wrong, and the worker is stopped. */
export const SIGNATURE_PROCESSING_TIMEOUT_MS = 30_000;

/**
 * Prepares an uploaded signature in a background worker, one worker per image, ended as soon as it
 * answers, times out or is cancelled, so nothing from the image is kept running or in memory.
 * Without worker support (an old test environment) it runs on the page instead.
 */
export function processSignatureImage(file: File, { onStage, signal }: { onStage?: (stage: SignatureUploadStage) => void; signal?: AbortSignal } = {}): Promise<SignatureUploadResult> {
  if (typeof Worker === "undefined") return prepareSignatureUpload(file, onStage);
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../workers/signature-upload.worker.ts", import.meta.url), { type: "module", name: "signature-upload" });
    const finish = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      worker.terminate();
    };
    const abort = () => {
      finish();
      reject(new DOMException("The signature upload was cancelled.", "AbortError"));
    };
    const timer = window.setTimeout(() => {
      finish();
      resolve({ ok: false, problem: signatureProblem("timeout") });
    }, SIGNATURE_PROCESSING_TIMEOUT_MS);
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    worker.onmessage = (event: MessageEvent<SignatureWorkerMessage>) => {
      if (event.data.type === "stage") {
        onStage?.(event.data.stage);
        return;
      }
      finish();
      resolve(event.data.result);
    };
    worker.onerror = () => {
      finish();
      resolve({ ok: false, problem: signatureProblem("unreadable") });
    };
    worker.postMessage({ file });
  });
}
