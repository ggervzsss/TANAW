"""Process-wide settings for the native thread pools that PyTorch and OpenCV start.

PyTorch's Windows build ships Intel's OpenMP runtime. After every parallel region its worker
threads keep spinning for ``KMP_BLOCKTIME`` milliseconds (200 by default) before they sleep.
The camera loop runs short tensor work (letterboxing, non-maximum suppression, tracking) a few
times a second, so with the default the whole pool never sleeps: one camera kept about six
cores busy while analysing at the same frame rate it reaches with the pool asleep between
frames. Sleeping at once costs a few microseconds of wake-up per parallel region and makes
inference faster, because the spinning threads no longer compete with the detector's own.
"""

from __future__ import annotations

import os
from collections.abc import MutableMapping

# Read by the OpenMP runtime when it starts, so this must run before PyTorch does any work.
_THREAD_RUNTIME_DEFAULTS = {
    "KMP_BLOCKTIME": "0",
}


def configure_thread_runtime(environ: MutableMapping[str, str] | None = None) -> None:
    """Let idle native worker threads sleep instead of spinning. An operator's value wins."""
    environment = os.environ if environ is None else environ
    for variable, value in _THREAD_RUNTIME_DEFAULTS.items():
        environment.setdefault(variable, value)
