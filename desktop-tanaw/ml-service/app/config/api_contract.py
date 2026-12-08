"""The version of the local ML API that the desktop app negotiates on startup.

Raise it when a route or payload the desktop depends on changes incompatibly. The
desktop's ``electron/ml-service-contract.ts`` and the release verification scripts
must accept the same number.
"""

# 3: ledger-scoped backup mutations under /backup/local/ledger/ (restore, pending upload
#    marker, revision ack). The new paths make an older service refuse them (404).
# 4: detection tracks in HTTP and WebSocket runtime state omit person-level sex estimates.
# 5: scoped telemetry snapshots and acknowledgements, plus a scoped pending report outbox.
# 6: versioned doorway checkpoint, backup format 2, and restored-day disclosure.
# 8: Entry/Exit is the only counting method. The Open Space routes, camera modes,
#    zone payloads, area visits and observed-presence occupancy are gone.
API_CONTRACT_VERSION = 8
