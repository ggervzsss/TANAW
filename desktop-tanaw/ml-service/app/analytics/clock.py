"""Policy for analytics that use both capture dates and elapsed time."""

from datetime import datetime

CONTINUITY_LIMIT_SECONDS = 5.0


def clock_discontinuous(
    wall: datetime, monotonic: float, wall_anchor: datetime, monotonic_anchor: float
) -> bool:
    """Distinguish a wall-clock correction from ordinary time passing."""
    wall_elapsed = (wall - wall_anchor).total_seconds()
    return abs(wall_elapsed - (monotonic - monotonic_anchor)) > CONTINUITY_LIMIT_SECONDS
