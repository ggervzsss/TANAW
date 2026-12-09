import { useCallback, useEffect, useRef, useState } from "react";
import { signatureProblem, type SignatureProblem } from "../model/signature-extraction";
import { uploadFileIssue, type ProcessedSignature, type SignatureUploadStage } from "../model/signature-upload";
import { processSignatureImage } from "../services/signature-processing";

/**
 * One uploaded signature, from choosing the file to confirming the cleaned result:
 *
 * - empty: nothing chosen yet;
 * - processing: the image is being checked and cleaned, stage by stage;
 * - review: the cleaned signature is ready, and waits for the person to confirm it;
 * - confirmed: the person chose "Use this signature"; only now does it count as signed;
 * - error: the image could not be used, and why.
 *
 * Nothing is reused from an earlier dialog or upload: each one starts empty, and a cleaned
 * signature is used only after the person confirms it. The images shown (the photo while it is
 * read, then the matching part of it for comparison) live only as object URLs, revoked when they
 * are replaced, removed or the dialog closes.
 */
export type SignatureUploadState =
  | { status: "empty" }
  | { status: "processing"; fileName: string; stage: SignatureUploadStage; preview: string }
  | { status: "review" | "confirmed"; fileName: string; processed: ProcessedSignature; original: string }
  | { status: "error"; fileName: string | null; problem: SignatureProblem };

export type SignatureUploadControls = {
  state: SignatureUploadState;
  choose: (file: File | undefined) => void;
  confirm: () => void;
  /** Clears the upload and lets go of its images. */
  remove: () => void;
  cancel: () => void;
};

export function useSignatureUpload(process = processSignatureImage): SignatureUploadControls {
  const [state, setState] = useState<SignatureUploadState>({ status: "empty" });
  const urls = useRef<string[]>([]);
  const running = useRef<AbortController | null>(null);

  const forget = useCallback(() => {
    running.current?.abort();
    running.current = null;
    for (const url of urls.current) URL.revokeObjectURL(url);
    urls.current = [];
  }, []);
  // Whatever closes the dialog, stop any work and let go of every image.
  useEffect(() => forget, [forget]);

  const choose = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      forget();
      const fileIssue = uploadFileIssue(file);
      if (fileIssue) {
        setState({ status: "error", fileName: file.name, problem: signatureProblem(fileIssue) });
        return;
      }
      const controller = new AbortController();
      running.current = controller;
      const preview = URL.createObjectURL(file);
      urls.current.push(preview);
      setState({ status: "processing", fileName: file.name, stage: "reading", preview });
      process(file, {
        signal: controller.signal,
        onStage: (stage) => setState((current) => (current.status === "processing" && running.current === controller ? { ...current, stage } : current)),
      })
        .then((result) => {
          if (running.current !== controller) return;
          running.current = null;
          // The photo itself is no longer needed once it has been read.
          URL.revokeObjectURL(preview);
          urls.current = urls.current.filter((url) => url !== preview);
          if (!result.ok) {
            setState({ status: "error", fileName: file.name, problem: result.problem });
            return;
          }
          const original = URL.createObjectURL(result.processed.original);
          urls.current.push(original);
          setState({ status: "review", fileName: file.name, processed: result.processed, original });
        })
        .catch((error: unknown) => {
          if (running.current !== controller || (error instanceof DOMException && error.name === "AbortError")) return;
          running.current = null;
          setState({ status: "error", fileName: file.name, problem: signatureProblem("unreadable") });
        });
    },
    [forget, process],
  );

  const confirm = useCallback(() => setState((current) => (current.status === "review" ? { ...current, status: "confirmed" } : current)), []);
  const remove = useCallback(() => {
    forget();
    setState({ status: "empty" });
  }, [forget]);
  return { state, choose, confirm, remove, cancel: remove };
}
