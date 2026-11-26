"""The version of the local HTTP API that the desktop app negotiates on startup.

Raise it when a route or payload the desktop depends on changes incompatibly. The
desktop's ``electron/ml-service-contract.ts`` and the release verification scripts
must accept the same number.
"""

# 3: ledger-scoped backup mutations under /backup/local/ledger/ (restore, pending upload
#    marker, revision ack). The new paths make an older service refuse them (404).
API_CONTRACT_VERSION = 3
