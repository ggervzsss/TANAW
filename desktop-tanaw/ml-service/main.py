import multiprocessing
import os
import sys
import threading

import uvicorn

from app.config.service_settings import ServiceSettings
from app.main import app, create_app
from app.runtime.parent_watchdog import parent_pid_from_environment, watch_parent

__all__ = ["app", "main"]

# How long a graceful shutdown may take after the desktop app is gone before the process ends anyway.
ORPHAN_SHUTDOWN_GRACE_SECONDS = 10.0


def main() -> None:
    settings = ServiceSettings.from_environment()
    port = int(os.environ.get("TANAW_ML_SERVICE_PORT", "8765"))
    application = create_app(settings=settings)
    server = uvicorn.Server(
        uvicorn.Config(
            application, host=settings.bind_host, port=port, reload=False, access_log=False
        )
    )
    parent_pid = parent_pid_from_environment()
    if parent_pid is not None:
        watch_parent(parent_pid, lambda: stop_orphaned_server(server))
    server.run()


def stop_orphaned_server(server: uvicorn.Server) -> None:
    """Shut down as Ctrl+C would, closing cameras and the database, then end the process if that stalls."""
    server.should_exit = True
    deadline = threading.Timer(ORPHAN_SHUTDOWN_GRACE_SECONDS, os._exit, args=(0,))
    deadline.daemon = True
    deadline.start()


if __name__ == "__main__":
    multiprocessing.freeze_support()
    if sys.argv[1:] == ["--verify-models"]:
        from app.runtime.verify_models import verify_models

        verify_models()
    else:
        main()
