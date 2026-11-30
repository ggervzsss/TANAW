"""Helpers shared by the generated dataset's unit tests."""


def present[T](value: T | None) -> T:
    """The value, failing the test when a step that must have happened has not."""
    assert value is not None
    return value
