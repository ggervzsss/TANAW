# Shared by mockdata-on and mockdata-off: make sure nothing on this computer still holds the
# desktop app's local data before a script replaces or deletes it. Source it after setting
# DESKTOP_ROOT and ML_PORT, then call: refuse_if_desktop_running "removing desktop data"
#
# A TANAW ML service that no running app owns (its desktop app crashed, was killed by a test run,
# or lost its terminal to Ctrl+C) is stopped here instead of blocking the script. A running TANAW
# app, or a service someone started by hand in a terminal, is left alone and named in the error.

ml_listener_pid() {
  if command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$ML_PORT" -sTCP:LISTEN -t 2>/dev/null | head -n 1 || true
  elif command -v ss >/dev/null 2>&1; then
    if [ -n "$(ss -Hltn "sport = :$ML_PORT" 2>/dev/null || true)" ]; then
      echo "unknown"
    fi
  fi
}

# An orphan is reparented to init (PID 1) or to a session's subreaper (systemd --user, launchd).
is_reaper() {
  local pid="$1"
  [ "$pid" = "1" ] && return 0
  case "$(ps -p "$pid" -o comm= 2>/dev/null || true)" in
    *systemd | *launchd | init) return 0 ;;
  esac
  return 1
}

refuse_if_desktop_running() {
  local action="$1"
  if pgrep -af "electron.*$DESKTOP_ROOT" >/dev/null 2>&1; then
    echo "TANAW is still running. Use the tray menu to Quit TANAW and stop npm run dev with Ctrl+C, then run this again." >&2
    exit 1
  fi
  local listener_pid
  listener_pid="$(ml_listener_pid)"
  if [ -z "$listener_pid" ]; then
    return 0
  fi
  if [ "$listener_pid" = "unknown" ]; then
    echo "Port $ML_PORT is in use. Stop that process, or quit TANAW, before $action." >&2
    exit 1
  fi

  # Follow the listener up through the processes that make up the service (python, and uv when it
  # started it) to the process that launched them.
  local current="$listener_pid" top="" from_workspace=false owner="" depth command
  for depth in 1 2 3 4 5 6; do
    command="$(ps -p "$current" -o command= 2>/dev/null || true)"
    if [ -z "$command" ]; then
      owner=""
      break
    fi
    if [[ "$command" == *"$DESKTOP_ROOT/ml-service"* ]]; then
      from_workspace=true
    else
      case "$(basename "${command%% *}" | tr '[:upper:]' '[:lower:]')" in
        python* | uv) ;;
        *)
          owner="$current"
          break
          ;;
      esac
    fi
    top="$current"
    current="$(ps -p "$current" -o ppid= 2>/dev/null | tr -d ' ' || true)"
    if [ -z "$current" ] || is_reaper "$current"; then
      owner=""
      break
    fi
    owner="$current"
  done

  if [ "$from_workspace" != true ]; then
    echo "Port $ML_PORT is in use (PID $listener_pid). Stop that process, or quit TANAW, before $action." >&2
    exit 1
  fi
  if [ -n "$owner" ]; then
    echo "The TANAW ML service is running on port $ML_PORT (PID $listener_pid), started by $(ps -p "$owner" -o comm= 2>/dev/null || echo "another process") (PID $owner). Stop it there with Ctrl+C, then run this again." >&2
    exit 1
  fi

  echo "Stopping a leftover TANAW ML service (PID $top on port $ML_PORT) whose desktop app has already closed..."
  pkill -TERM -P "$top" 2>/dev/null || true
  kill -TERM "$top" 2>/dev/null || true
  local waited
  for waited in $(seq 1 40); do
    [ -z "$(ml_listener_pid)" ] && return 0
    sleep 0.25
  done
  pkill -KILL -P "$top" 2>/dev/null || true
  kill -KILL "$top" 2>/dev/null || true
  sleep 0.5
  if [ -n "$(ml_listener_pid)" ]; then
    echo "A leftover TANAW ML service (PID $top) could not be stopped. End it with: kill $top" >&2
    exit 1
  fi
}
