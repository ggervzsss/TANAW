from __future__ import annotations

import os
from collections.abc import Callable
from dataclasses import dataclass
from functools import lru_cache
from hashlib import file_digest
from pathlib import Path
from threading import Lock
from time import monotonic
from typing import Any
from weakref import WeakValueDictionary

import cv2
import numpy as np

from app.reid.model_registry import ReIdModelProfile
from app.runtime.assets import model_directory

# A failed model load or inference is retried after this backoff, doubling up to the maximum,
# so one transient error never disables visitor identification for the rest of the day.
RETRY_INITIAL_SECONDS = 1.0
RETRY_MAX_SECONDS = 60.0


@dataclass(frozen=True)
class EmbeddingResult:
    embedding: np.ndarray
    inference_ms: float


class PersonReIdentifier:
    def __init__(
        self,
        model_path: str = "person_reid_cpu.onnx",
        input_size: tuple[int, int] = (128, 256),
        model_name: str = "torchreid_osnet_x0_25_msmt17_onnx",
        mask_head_region: bool = False,
    ) -> None:
        self.model_path = model_path
        self.input_size = input_size
        self.model_name = model_name
        self.mask_head_region = mask_head_region
        self._session: Any | None = None
        # Keeps the shared session alive while this identifier uses it.
        self._shared: _SharedSession | None = None
        self._input_name: str | None = None
        self._output_name: str | None = None
        self._providers: list[str] = []
        self._resolved_model_path: str | None = None
        self._artifact_digest: str | None = None
        self._status = "not_loaded"
        self._error: str | None = None
        self._loading = False
        self._ready = False
        self._total_inference_ms = 0.0
        self._inference_count = 0
        self._failures = 0
        self._retry_at: float | None = None
        self._lock = Lock()

    @classmethod
    def from_profile(cls, profile: ReIdModelProfile) -> PersonReIdentifier:
        return cls(
            model_path=profile.filename,
            input_size=profile.input_size,
            model_name=profile.model_name,
        )

    @property
    def embedding_space(self) -> str:
        """Only equal loaded weights and preprocessing share an identity gallery."""
        version = self._artifact_digest or "unloaded"
        return f"{self.model_name}@{version}:{self.input_size[0]}x{self.input_size[1]}:head_mask={int(self.mask_head_region)}"

    def status(self) -> dict[str, bool | int | float | str | list[str] | None]:
        if not self._lock.acquire(blocking=False):
            return {
                "reid_model_loaded": self._session is not None,
                "reid_model_ready": self._ready,
                "reid_model_loading": True,
                "reid_status": "loading",
                "reid_model_path": self._resolved_model_path,
                "reid_error": self._error,
                "reid_average_inference_ms": self._average_inference_ms(),
                "reid_providers": list(self._providers),
            }

        try:
            return {
                "reid_model_loaded": self._session is not None,
                "reid_model_ready": self._ready,
                "reid_model_loading": self._loading,
                "reid_status": self._status,
                "reid_model_path": self._resolved_model_path,
                "reid_error": self._error,
                "reid_average_inference_ms": self._average_inference_ms(),
                "reid_providers": list(self._providers),
            }
        finally:
            self._lock.release()

    def warmup(self) -> None:
        session = self._load_session(force_retry=True)
        if session is None:
            return

        blank = np.zeros((self.input_size[1], self.input_size[0], 3), dtype=np.uint8)
        if self.embed_crop(blank) is None:
            return
        with self._lock:
            self._ready = True
            self._status = "ready"

    def embed_crop(self, crop: np.ndarray) -> EmbeddingResult | None:
        session = self._load_session()
        if session is None or self._input_name is None or self._output_name is None:
            return None

        tensor = self._preprocess(crop)
        started_at = monotonic()
        try:
            outputs = session.run([self._output_name], {self._input_name: tensor})
        except Exception as exc:
            with self._lock:
                self._mark_failed_locked(str(exc))
            return None
        inference_ms = (monotonic() - started_at) * 1000.0
        embedding = np.asarray(outputs[0]).reshape(-1).astype(np.float32)
        norm = float(np.linalg.norm(embedding))
        if not np.all(np.isfinite(embedding)) or not np.isfinite(norm) or norm <= 1e-9:
            with self._lock:
                self._mark_failed_locked(
                    "The visitor identification model returned an invalid embedding."
                )
            return None

        embedding = embedding / norm
        with self._lock:
            self._ready = True
            self._status = "ready"
            self._error = None
            self._failures = 0
            self._retry_at = None
            self._total_inference_ms += inference_ms
            self._inference_count += 1

        return EmbeddingResult(embedding=embedding, inference_ms=inference_ms)

    def _mark_failed_locked(self, error: str) -> None:
        self._ready = False
        self._status = "degraded"
        self._error = error
        self._failures += 1
        delay = min(RETRY_MAX_SECONDS, RETRY_INITIAL_SECONDS * 2 ** (self._failures - 1))
        self._retry_at = monotonic() + delay

    def _waiting_to_retry_locked(self, force_retry: bool) -> bool:
        return (
            not force_retry
            and self._status == "degraded"
            and self._retry_at is not None
            and monotonic() < self._retry_at
        )

    def _load_session(self, *, force_retry: bool = False) -> Any | None:
        with self._lock:
            if self._waiting_to_retry_locked(force_retry):
                return None
            if self._session is not None:
                return self._session

            self._loading = True

        try:
            import onnxruntime as ort

            model_source = self._resolve_model_path()
            artifact_digest = model_artifact_digest(Path(model_source))
            available_providers = ort.get_available_providers()
            preferred_providers = [
                provider
                for provider in (
                    "CUDAExecutionProvider",
                    "OpenVINOExecutionProvider",
                    "CPUExecutionProvider",
                )
                if provider in available_providers
            ]
            intra_op_threads = 1 if preferred_providers == ["CPUExecutionProvider"] else 0
            # The canonical path: a symlink and its target share one session.
            key = (
                os.path.realpath(model_source),
                artifact_digest,
                tuple(preferred_providers),
                intra_op_threads,
            )
            shared = _shared_session(
                key,
                lambda: _create_session(ort, model_source, preferred_providers, intra_op_threads),
            )
        except Exception as exc:
            with self._lock:
                self._session = None
                self._loading = False
                self._mark_failed_locked(str(exc))
            return None

        with self._lock:
            self._shared = shared
            self._session = shared.session
            self._input_name = shared.input_name
            self._output_name = shared.output_name
            self._providers = list(shared.providers)
            self._resolved_model_path = model_source
            self._artifact_digest = artifact_digest
            self._status = "loaded"
            self._error = None
            self._loading = False
            return self._session

    def _resolve_model_path(self) -> str:
        requested_path = Path(self.model_path)
        if requested_path.is_absolute():
            if requested_path.exists():
                return str(requested_path)
            raise FileNotFoundError(f"ReID model file was not found at {requested_path}.")

        bundled_path = model_directory() / requested_path.name
        if bundled_path.exists():
            return str(bundled_path)

        raise FileNotFoundError(
            f"ReID model file was not found at {bundled_path}. "
            "Unique visitor counting will run in degraded mode until a bundled ONNX model is available."
        )

    def _preprocess(self, crop: np.ndarray) -> np.ndarray:
        image = crop.copy()
        if self.mask_head_region:
            head_height = max(1, int(image.shape[0] * 0.18))
            image[:head_height, :] = 0

        image = cv2.resize(image, self.input_size, interpolation=cv2.INTER_AREA)
        image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        image = (image - np.array([0.485, 0.456, 0.406], dtype=np.float32)) / np.array(
            [0.229, 0.224, 0.225], dtype=np.float32
        )
        return np.transpose(image, (2, 0, 1))[None, :, :, :].astype(np.float32)

    def _average_inference_ms(self) -> float | None:
        if self._inference_count <= 0:
            return None
        return self._total_inference_ms / self._inference_count


def model_artifact_digest(path: Path) -> str:
    info = path.stat()
    return _cached_artifact_digest(
        str(path.resolve()), info.st_size, info.st_mtime_ns, info.st_ctime_ns
    )


@lru_cache(maxsize=16)
def _cached_artifact_digest(path: str, size: int, modified_ns: int, changed_ns: int) -> str:
    # Metadata invalidates the cache when a model is replaced under the same filename.
    with Path(path).open("rb") as source:
        return file_digest(source, "sha256").hexdigest()


@dataclass(frozen=True, eq=False)
class _SharedSession:
    """One loaded ONNX Runtime session and its immutable metadata, shared across cameras.

    ``InferenceSession.run`` is safe to call from several threads. Readiness, errors, retry
    backoff, and timing stay on each ``PersonReIdentifier``, so one camera's failure never
    changes another camera's status.
    """

    session: Any
    input_name: str
    output_name: str
    providers: tuple[str, ...]


# Sessions live while any identifier holds them; nothing is ever closed explicitly, so one
# camera shutting down can never dispose of a session another camera is still running.
_SHARED_SESSIONS: WeakValueDictionary[tuple[Any, ...], _SharedSession] = WeakValueDictionary()
_SHARED_SESSIONS_LOCK = Lock()


def _shared_session(key: tuple[Any, ...], create: Callable[[], _SharedSession]) -> _SharedSession:
    with _SHARED_SESSIONS_LOCK:
        shared = _SHARED_SESSIONS.get(key)
        if shared is None:
            # Created under the lock: cameras starting together load a model once.
            shared = create()
            _SHARED_SESSIONS[key] = shared
        return shared


def _create_session(
    ort: Any, model_source: str, providers: list[str], intra_op_threads: int
) -> _SharedSession:
    session_options = ort.SessionOptions()
    session_options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    session_options.intra_op_num_threads = intra_op_threads
    session_options.inter_op_num_threads = 1
    session = ort.InferenceSession(model_source, sess_options=session_options, providers=providers)
    return _SharedSession(
        session=session,
        input_name=session.get_inputs()[0].name,
        output_name=session.get_outputs()[0].name,
        providers=tuple(session.get_providers()),
    )
