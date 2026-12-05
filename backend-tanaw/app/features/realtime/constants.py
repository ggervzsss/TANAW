REALTIME_HEARTBEAT_SECONDS = 30
# The outbox worker is woken right after this process commits a write, so these
# delays bound only how late it notices rows written elsewhere (for example by a
# maintenance script). While idle the delay doubles from the first value to the cap.
REALTIME_OUTBOX_POLL_SECONDS = 0.5
REALTIME_OUTBOX_IDLE_POLL_MAX_SECONDS = 10.0
REALTIME_OUTBOX_BATCH_SIZE = 100
REALTIME_BROKER_RECONNECT_SECONDS = 1.0
# Published events are only kept for diagnosis: clients that reconnect resynchronize instead of
# replaying the outbox. Each check-in adds a row, so old published rows are deleted hourly.
REALTIME_OUTBOX_RETENTION_SECONDS = 24 * 60 * 60
REALTIME_OUTBOX_PRUNE_INTERVAL_SECONDS = 60 * 60
REALTIME_OUTBOX_PRUNE_FIRST_DELAY_SECONDS = 60
REALTIME_OUTBOX_PRUNE_BATCH_SIZE = 5000
REALTIME_OUTBOX_PRUNE_MAX_BATCHES = 20
