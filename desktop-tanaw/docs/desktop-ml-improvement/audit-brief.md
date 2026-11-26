# Independent Audit Brief (shared by both agents)

Both independent auditors (Claude Opus 5.5 and GPT-6.2 Sol) receive this
same brief. It is extracted verbatim from the workflow prompt: objectives
(section 5), hardware constraints (section 6), scope (section 7), standards
(section 8), and the audit sections 9 to 15.

Baseline: branch `ml-service-improvements`, worktree
`/home/ggervzsss/Projects/TANAW-ml-service-improvements`, commit
`ff2ef017c1e8235fb2dc54e5b326935706d5c3a2` (= `origin/new-ui`).

Rules for this phase: read-only. Do not modify application source code. Use
non-destructive inspection and tests only. Do not read the other agent's
audit report. Do not reset or delete local databases.

Measured host: Intel Core i7-7600U (2 cores / 4 threads), 15 GiB RAM,
Intel HD Graphics 620, no NVIDIA GPU (no `nvidia-smi`), Linux. CUDA,
TensorRT and NVIDIA benchmarks cannot be run on this host.

## 5. Primary Engineering Objectives

### Priority 1 — ML Accuracy and Correctness

Improve and validate:

- Person detection
- Person tracking
- Entry and exit counting
- Occupancy calculations
- Unique visitor estimation
- Cross-camera visitor deduplication
- Occlusion handling
- Detection confidence handling
- False positive reduction
- False negative reduction
- Duplicate counting prevention
- Camera mode correctness
- Statistical reliability of existing report estimates

### Priority 2 — ML Performance and Resource Efficiency

Improve and validate:

- Inference latency
- Frame processing throughput
- CPU utilization
- GPU utilization
- RAM consumption
- VRAM consumption
- Multi-camera scalability
- Stream decoding efficiency
- Inference scheduling
- Background processing
- Long-running service stability

### Priority 3 — Desktop Reliability

Improve and validate:

- Application responsiveness
- ML service lifecycle management
- Camera management
- Local database reliability
- Offline behavior
- Synchronization reliability
- Error handling
- Startup and shutdown
- Crash recovery
- Unattended operation

### Priority 4 — Architecture and Code Quality

Improve and validate:

- Separation of responsibilities
- Maintainability
- Modularity
- Reusability
- Strong typing
- Dependency management
- Code duplication
- Verified dead code
- Appropriate abstraction boundaries
- Automated testing
- Observability

### Priority 5 — Desktop User Experience

Improve and validate:

- Camera configuration simplicity
- Monitoring workflows
- Dashboard clarity
- Reporting usability
- Understandable system statuses
- Error recovery
- Accessibility
- Desktop window responsiveness
- Light and dark mode consistency
- Ease of use for non-technical enterprise operators

## 6. Hardware and Operational Constraints

Optimize for realistic enterprise deployment environments, especially computers with modest hardware specifications.

Initial target environment:

- Approximately 8 GB RAM
- Dedicated NVIDIA GPU where available
- Integrated GPU and CPU-only fallback environments
- Two to four simultaneous CCTV streams
- Continuously running desktop application
- Long-running unattended monitoring
- Windows and Linux environments where supported by the repository

Inspect actual hardware capabilities before making optimization decisions.

Do not assume that the existence of an NVIDIA GPU guarantees CUDA compatibility, sufficient VRAM, or adequate inference performance.

Prioritize accuracy, reliability, responsiveness, and predictable resource utilization rather than maximizing FPS alone.

Do not run competing resource-intensive benchmarks simultaneously because they can invalidate measurements.

Do not sacrifice essential functionality merely to produce better performance numbers.

## 7. Repository Scope

Primary implementation scope:

- `desktop-tanaw/`
- `desktop-tanaw/ml-service/`

Supporting scope, only when justified:

- Desktop-related backend integrations
- Shared API contracts
- Realtime contracts
- Monitoring telemetry
- Reporting integrations
- Synchronization integrations
- Desktop-related GitHub Actions workflows
- Build and packaging scripts
- Technical documentation

Treat the Admin, Staff, and IT Personnel web portals as integration dependencies.

Preserve the newer interfaces and functionality introduced in `new-ui`.

Do not redesign or unnecessarily refactor the web portals.

Backend or web portal changes must be directly justified by a verified desktop integration requirement.

Document and test every cross-component modification.

## 8. Existing Repository Standards

Before making changes, inspect and follow:

- Root `AGENTS.md`
- Root `DESIGN.md`
- Root `README.md`
- Root `SETUP.md`
- Desktop README
- Desktop documentation
- Relevant nested agent instructions
- Existing architecture documentation
- Existing testing policies
- Dependency manifests and lockfiles
- Existing design system
- Existing CI/CD configuration

Use the latest repository contents as the source of truth.

Follow repository-specific rules when they differ from generic recommendations in this prompt.

Preserve the established TANAW architecture and design identity unless a verified problem justifies an approved change.

# PART II — PHASE 0: ENVIRONMENT ASSESSMENT AND BASELINE

## 9. Environment Discovery

Inspect and document the existing system, including:

- Repository structure
- Current development branch and baseline commit
- Desktop architecture
- ML service architecture
- Electron main, preload, and renderer processes
- Python runtime
- Node.js runtime
- Camera acquisition pipeline
- Model assets
- Inference backends
- Tracking and identity systems
- Counting algorithms
- Hardware capabilities
- Local database
- Backend integration
- Existing test suites
- Existing evaluation datasets
- Existing benchmarking scripts
- Packaging configuration
- Supported operating systems
- Documented limitations

Inspect the currently supported performance profiles, including:

- Auto
- Emergency / Low Power
- Compatibility
- Balanced
- High Accuracy

Verify the actual behavior of each profile and whether automatic profile selection is appropriate for detected hardware.

## 10. Baseline Measurements

Before modifying application source code, establish a reproducible baseline.

Prefer existing evaluation tools, recorded clips, fixtures, test infrastructure, and benchmark scripts.

Measure the following wherever technically possible:

### ML Performance

- Model loading time
- Model warmup time
- Inference latency
- End-to-end processing latency
- Per-camera FPS
- Aggregate processing throughput
- Frame freshness
- Dropped or skipped frames
- Queue depth
- CPU utilization
- GPU utilization
- RAM usage
- VRAM usage

### ML Accuracy

- Detection precision and recall, where ground truth exists
- Tracking identity switches
- Track fragmentation
- Entry counting error
- Exit counting error
- Occupancy counting error
- Unique visitor counting error
- Duplicate visitor estimates
- False identity merges
- Occlusion recovery

### Reliability

- Camera connection time
- Camera reconnection time
- Camera restart behavior
- Service crash recovery
- Database operation latency
- Synchronization reliability
- Long-running memory growth

### Desktop Performance

- Application startup time
- Renderer memory usage
- Main process memory usage
- UI responsiveness
- Background processing overhead
- Camera preview performance
- Network and IPC overhead

Record the hardware, operating system, dependency versions, model weights, configuration, camera resolution, camera count, benchmark duration, and workload conditions.

Use median and tail latency measurements such as p95 where relevant.

Test one, two, and four simultaneous camera workloads when possible.

Distinguish between:

- Static analysis
- Unit test results
- Synthetic workload results
- Recorded-video evaluations
- Actual CCTV measurements
- Actual deployment hardware validation

Never fabricate measurements.

If hardware, ground truth, footage, camera access, or dependencies are unavailable, mark the affected metrics as unverified and document reproducible validation procedures.

# PART III — PHASE 1: INDEPENDENT CROSS-MODEL AUDITS

## 11. Independent Audit Procedure

Claude and GPT-6.2 must independently audit the same source-code baseline.

Both agents must receive equivalent instructions, scope, objectives, and evaluation criteria.

Neither agent should see the other's initial findings before completing its own independent assessment.

During this phase:

- Do not modify application source code.
- Use read-only inspection and non-destructive testing.
- Avoid influencing the other agent's conclusions.
- Trace actual execution paths.
- Inspect implementation details rather than relying solely on documentation.
- Identify confirmed defects separately from potential improvements.
- Support every significant finding with evidence.

Create separate audit reports for Claude and GPT-6.2.

## 12. ML Service Comprehensive Audit

Perform an in-depth audit of `desktop-tanaw/ml-service/`.

### 12.1 Computer Vision Pipeline

Investigate the complete processing pipeline:

Camera acquisition → Frame decoding → Preprocessing → Detection → Tracking → ReID → Counting → Persistence → Telemetry.

Identify:

- Redundant processing
- Unnecessary frame copies
- Repeated image conversions
- Unnecessary allocations
- Blocking operations
- Synchronization bottlenecks
- Excessive model invocation
- Inefficient processing order
- Incorrect assumptions about frame timing
- Unnecessary work when cameras are idle

### 12.2 Detection Models and Inference Runtime

Evaluate the existing YOLO11 implementation and supported detector variants.

Investigate:

- Model loading and lifecycle
- Model warmup
- PyTorch
- ONNX Runtime
- OpenVINO
- CUDA
- TensorRT feasibility
- FP16 feasibility
- Quantization feasibility
- Batch inference
- Model sharing
- CPU thread configuration
- Hardware acceleration detection
- Runtime fallback
- Performance profile selection

Inspect the existing platform-specific PyTorch dependency configuration, including Windows CUDA builds and non-Windows CPU builds.

Determine whether this configuration correctly supports the intended Windows and Linux deployment environments.

Do not automatically replace YOLO11 or introduce a new inference runtime.

Require evidence that proposed changes improve performance or correctness without unacceptable accuracy, compatibility, packaging, or maintenance tradeoffs.

### 12.3 Tracking and Re-Identification

Audit the existing ByteTrack, BoT-SORT, and appearance-matching implementations where present.

Investigate:

- Tracking ID stability
- Track fragmentation
- Identity switches
- Lost-track recovery
- Occlusion handling
- Reappearance handling
- Duplicate identities
- False identity merges
- Appearance embedding quality
- Embedding sampling frequency
- Identity matching thresholds
- Cross-camera matching
- Visitor gallery lifecycle
- Daily identity boundaries
- Identity expiration
- Memory growth

Evaluate the existing fast and quality ReID model configurations.

Preserve compatibility with existing dependent model assets.

Do not introduce facial recognition or unnecessary biometric identification.

### 12.4 Entry and Exit Counting

Investigate:

- Counting line geometry
- Crossing direction detection
- Crossing state machines
- Hysteresis
- Repeated crossings
- People standing near boundaries
- Simultaneous crossings
- Crowded entrances
- Partial occlusion
- Track loss near boundaries
- Duplicate counting
- Multi-door balancing
- Daily resets
- Negative or inconsistent occupancy
- Counting event persistence

Use representative ground truth and regression tests to validate improvements.

### 12.5 Open Space Monitoring

Investigate:

- Region-of-interest geometry
- Polygon boundaries
- Person inclusion and exclusion
- Boundary stability
- Temporary detection loss
- Occupancy estimation
- Unique visitor estimation
- Cross-camera duplication
- Overlapping monitored areas
- Interaction with Entry / Exit cameras

Preserve the distinction between arrivals, departures, current occupancy, presence, and estimated unique visitors.

Do not treat these metrics as interchangeable.

### 12.6 Existing Demographic Estimation and Reporting

Audit the existing demographic estimation pipeline for:

- Statistical validity
- Model compatibility
- Aggregation correctness
- Confidence and uncertainty handling
- Reporting integrity
- Missing evidence
- Degraded estimates
- Potential aggregate bias
- Model asset integrity
- Privacy
- Clear communication of limitations

Inspect existing model cards and dependencies between ReID assets and demographic estimation models.

Do not present appearance-based estimates as verified biological sex or gender identity.

Do not introduce new individual demographic profiling, facial recognition, or persistent person-level demographic records.

Changes to official reporting categories or reporting semantics require explicit user approval.

### 12.7 Multi-Camera Processing and Concurrency

Investigate:

- Threading
- Multiprocessing
- Async execution
- Shared inference resources
- GPU contention
- CPU thread oversubscription
- Bounded queues
- Frame scheduling
- Backpressure
- Stale frame processing
- Camera starvation
- Fair resource allocation
- Race conditions
- Deadlocks
- Lock contention
- Task cancellation
- Worker lifecycle

Determine whether two to four simultaneous CCTV streams can operate reliably without making the desktop application unresponsive.

Prefer bounded resource usage and predictable performance.

### 12.8 Stream Reliability

Investigate:

- RTSP connection establishment
- Stream discovery
- Camera-specific configuration
- Authentication failures
- Connection timeouts
- Network instability
- Dropped connections
- Corrupted frames
- Reconnection strategies
- Retry backoff
- Camera start and stop behavior
- Recovery after sleep
- Recovery after unexpected termination

Verify that a single failing camera does not unnecessarily interrupt other cameras.

Verify that manually stopped cameras remain stopped.

### 12.9 Memory and Resource Management

Investigate:

- Memory leaks
- Unbounded collections
- Frame buffers
- Image buffers
- GPU tensor lifetime
- Model lifetime
- Visitor gallery growth
- Video capture release
- Thread cleanup
- Worker shutdown
- Database connections
- WebSocket connections
- Temporary files
- Logging growth
- Repeated camera restarts

Identify unnecessary model duplication and resources retained after cameras stop.

### 12.10 Local Data and Persistence

Audit:

- SQLite access patterns
- Schema correctness
- Transactions
- Concurrent writes
- Database indexes
- Event persistence
- Daily aggregation
- Report generation
- Idempotency
- Duplicate prevention
- Backup and restoration
- Recovery after interruption
- Data retention
- Establishment isolation

Follow the repository's existing database migration policy.

Do not introduce unnecessary incremental migrations while the documented pre-production policy remains active.

Do not reset or delete actual local databases without explicit authorization.

## 13. Desktop Application Comprehensive Audit

Perform an independent audit of the entire Electron desktop application.

### 13.1 Electron Architecture

Inspect:

- Main process responsibilities
- Renderer responsibilities
- Preload boundaries
- IPC contracts
- IPC validation
- Context isolation
- Sandbox configuration
- Node integration
- Process lifecycle
- Window lifecycle
- Tray behavior
- Power management
- Protected credential storage
- Child process supervision
- Local ML service communication

Identify unsafe configurations, unnecessary privileged operations, excessive IPC calls, and lifecycle defects.

### 13.2 Desktop Performance

Investigate:

- Startup time
- Renderer memory usage
- Main process memory usage
- JavaScript bundle size
- Excessive component rendering
- Unnecessary state updates
- Camera preview rendering
- Image transfer overhead
- High-frequency event updates
- Dashboard refresh behavior
- Chart rendering
- Background tasks
- Polling
- WebSocket subscription management
- Cache invalidation
- Large dataset rendering

Evaluate lazy loading, batching, memoization, and virtualization only when evidence supports their use.

Avoid indiscriminate optimization.

### 13.3 Architecture and Code Quality

Review:

- Feature-based folder structure
- Shared UI kit
- Service boundaries
- State management
- API clients
- Custom hooks
- Business logic separation
- Generated API contracts
- Type safety
- Error boundaries
- Dependency direction
- Circular dependencies
- Duplicate logic
- Verified dead code
- Excessive component complexity
- Configuration management
- Naming consistency

Improve architecture incrementally.

Do not rewrite functional modules merely to satisfy subjective coding preferences.

### 13.4 Desktop UI and UX

Evaluate the application from the perspective of non-technical enterprise operators and security personnel.

Review:

- Authentication and activation
- Dashboard
- Camera setup
- Camera monitoring
- Camera settings
- Camera calibration
- Entry / Exit configuration
- Open Space configuration
- Reports
- Synchronization
- Notifications
- Tickets and support
- Profile
- General settings
- Developer Settings
- Help Center
- Error recovery

Investigate:

- Unnecessary steps
- Confusing terminology
- Redundant actions
- Excessively technical language
- Poor information hierarchy
- Missing loading states
- Missing empty states
- Unclear error messages
- Missing recovery actions
- Inconsistent status indicators
- Accessibility issues
- Keyboard interaction
- Window resizing behavior
- Light and dark theme inconsistencies

Use Impeccable and UI/UX Pro Max where appropriate.

Use Frontend Design only for genuinely necessary new interfaces.

Read `DESIGN.md` before changing any UI.

Preserve TANAW's established brand identity, typography, design tokens, and existing desktop component system.

Do not redesign the Admin, Staff, or IT Personnel web portals.

### 13.5 Offline Operation and Synchronization

Audit:

- Local-first behavior
- Pending uploads
- Submission retry behavior
- Synchronization states
- Network interruption handling
- Realtime reconnection
- Duplicate submission prevention
- Idempotency keys
- Backup and restoration
- Conflicting updates
- Local and server timestamps
- Authentication expiration
- Token refresh
- Recovery after application restart

Verify that temporary network failures do not discard locally saved records.

Preserve existing reporting and backup semantics unless an approved change is required to resolve a verified defect.

### 13.6 Security and Privacy

Investigate:

- Electron IPC security
- Local service authentication
- Local service binding
- Camera credentials
- RTSP credential exposure
- Protected OS storage
- Authentication tokens
- Authorization boundaries
- Establishment isolation
- Sensitive logging
- Local database access
- Dependency vulnerabilities
- Installer security
- Update mechanisms
- Secrets management

Preserve local video processing.

Do not upload private CCTV footage, credentials, tokens, or sensitive records to external providers.

Use sanitized or explicitly authorized test data.

### 13.7 Packaging and Deployment

Inspect:

- Electron Builder configuration
- PyInstaller configuration
- ML runtime bundling
- Model asset verification
- Native dependency compatibility
- Windows packaging
- Linux packaging
- Installation behavior
- Update behavior
- Application data paths
- Runtime discovery
- Model discovery
- Installer size
- Release verification scripts
- Diagnostic logging

Distinguish development-environment success from packaged-application success.

Do not claim successful operating system or release validation unless actually tested.

## 14. Cross-System Integration Audit

Trace the complete information flow:

CCTV → ML Service → SQLite → Desktop UI → Synchronization → Backend → LGU Web Portal.

Verify:

- API request and response contracts
- Generated TypeScript contracts
- Event schemas
- Realtime messages
- Monitoring telemetry
- Entry and exit semantics
- Occupancy semantics
- Unique visitor semantics
- Reporting contracts
- Date and timezone handling
- Establishment identifiers
- Synchronization behavior
- Error and retry behavior

Ensure that improvements remain compatible with the newer `new-ui` implementation.

Regenerate shared contracts using repository-supported tooling when necessary.

Do not manually introduce incompatible definitions into generated contract files.

## 15. Audit Finding Format

Every significant finding must include:

- Unique finding ID
- Reporting agent
- Affected component
- Severity: Critical, High, Medium, Low, or Informational
- Finding title
- File and line references
- Description
- Root cause
- Supporting evidence
- Reproduction steps, where applicable
- User and operational impact
- Performance impact, where applicable
- Proposed solution
- Risks and tradeoffs
- Estimated implementation complexity
- Verification method
- Confidence level

Classify findings as:

- Confirmed defect
- Confirmed security or reliability issue
- Measured performance bottleneck
- Optimization hypothesis
- Maintainability improvement
- Optional enhancement

Do not present speculative concerns as confirmed defects.
