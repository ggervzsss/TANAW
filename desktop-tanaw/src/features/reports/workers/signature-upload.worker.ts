import { prepareSignatureUpload, type SignatureUploadResult, type SignatureUploadStage } from "../model/signature-upload";
import { signatureProblem } from "../model/signature-extraction";

/**
 * Prepares an uploaded signature away from the page, so the dialog stays responsive while the
 * image is analysed. It receives the chosen file, reports each stage, and answers once with the
 * result. The page ends the worker after that, which frees every buffer it used.
 */
export type SignatureWorkerRequest = { file: File };
export type SignatureWorkerMessage = { type: "stage"; stage: SignatureUploadStage } | { type: "result"; result: SignatureUploadResult };

const scope = self as unknown as { onmessage: ((event: MessageEvent<SignatureWorkerRequest>) => void) | null; postMessage: (message: SignatureWorkerMessage) => void };

scope.onmessage = (event) => {
  void prepareSignatureUpload(event.data.file, (stage) => scope.postMessage({ type: "stage", stage }))
    .catch((): SignatureUploadResult => ({ ok: false, problem: signatureProblem("unreadable") }))
    .then((result) => scope.postMessage({ type: "result", result }));
};
