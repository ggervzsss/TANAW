import os
import subprocess
import sys
import unittest
from pathlib import Path

from app.runtime.thread_runtime import configure_thread_runtime

SERVICE_ROOT = Path(__file__).resolve().parents[1]


class ThreadRuntimeTest(unittest.TestCase):
    def test_idle_openmp_workers_sleep_at_once(self) -> None:
        environment: dict[str, str] = {}

        configure_thread_runtime(environment)

        self.assertEqual(environment["KMP_BLOCKTIME"], "0")

    def test_an_operator_setting_is_kept(self) -> None:
        environment = {"KMP_BLOCKTIME": "20"}

        configure_thread_runtime(environment)

        self.assertEqual(environment["KMP_BLOCKTIME"], "20")

    def test_importing_the_service_applies_it_before_pytorch_starts(self) -> None:
        environment = {key: value for key, value in os.environ.items() if key != "KMP_BLOCKTIME"}
        script = (
            "import os, sys\n"
            "import app\n"
            "assert 'torch' not in sys.modules\n"
            "print(os.environ['KMP_BLOCKTIME'])\n"
        )

        result = subprocess.run(
            [sys.executable, "-c", script],
            cwd=SERVICE_ROOT,
            env=environment,
            capture_output=True,
            text=True,
            check=True,
        )

        self.assertEqual(result.stdout.strip(), "0")


if __name__ == "__main__":
    unittest.main()
