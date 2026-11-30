"""Deterministic random sources and integer splitting shared by the generators."""

import hashlib
import random
import uuid
from collections.abc import Sequence


def seeded_random(*parts: object) -> random.Random:
    """A generator seeded by sha256 of the parts joined with ":".

    Called as ``seeded_random(enterprise_key, iso_date, purpose)`` it reproduces the seed
    ``sha256(f"{enterprise_key}:{iso_date}:{purpose}")``.
    """
    digest = hashlib.sha256(":".join(str(part) for part in parts).encode()).digest()
    return random.Random(int.from_bytes(digest, "big"))


def seeded_uuid(rng: random.Random) -> uuid.UUID:
    return uuid.UUID(int=rng.getrandbits(128), version=4)


def split_total(total: int, weights: Sequence[float]) -> list[int]:
    """Split ``total`` into whole parts proportional to ``weights`` (largest remainder).

    The parts always add up to ``total``. Zero weights get nothing unless every weight is zero,
    in which case the total is spread evenly.
    """
    if total < 0:
        raise ValueError("Only a non-negative total can be split.")
    if not weights:
        if total:
            raise ValueError("A positive total needs at least one share.")
        return []
    weight_sum = float(sum(weights))
    if weight_sum <= 0:
        weights = [1.0] * len(weights)
        weight_sum = float(len(weights))
    exact = [total * weight / weight_sum for weight in weights]
    parts = [int(value) for value in exact]
    remaining = total - sum(parts)
    order = sorted(range(len(exact)), key=lambda index: (parts[index] - exact[index], index))
    for index in order[:remaining]:
        parts[index] += 1
    return parts
