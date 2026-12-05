"""TANAW local ML camera service."""

from app.runtime.thread_runtime import configure_thread_runtime

# Every entry point (the service, scripts, tests) imports this package before PyTorch starts.
configure_thread_runtime()
