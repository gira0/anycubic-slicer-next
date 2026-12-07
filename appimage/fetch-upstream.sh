# Helpers for Anycubic's APT repository, sourced by check-latest.sh and
# build-latest.sh. TLS verification stays on. When the server certificate fails
# verification, or the server refuses a request with HTTP 403, report it as an
# upstream problem rather than a broken build. Set UPSTREAM_ANNOTATION to
# "warning" to report it as a warning instead of an error.

fetch_upstream() {
    local url="${*: -1}"
    local status=0
    curl -fsSL "$@" || status=$?
    if (( status == 60 )); then
        report_certificate_problem "$url"
    fi
    return "$status"
}

# Print the HTTP status code for a URL. Used after curl -f exits 22, which does
# not say which HTTP error it was. Prints nothing if the request fails outright.
http_status() {
    curl -s -o /dev/null -w '%{http_code}' "$1" 2>/dev/null || true
}

report_certificate_problem() {
    local url="$1"
    local host="${url#*://}"
    host="${host%%/*}"

    local details
    details=$(openssl s_client -connect "$host:443" -servername "$host" </dev/null 2>/dev/null \
        | openssl x509 -noout -subject -issuer -enddate 2>/dev/null) || true

    local message="$host presented a certificate that failed verification (curl exit 60). This is a problem on Anycubic's server, not in this repository; builds resume once they fix it."
    if [[ -n "$details" ]]; then
        message="$message Certificate: $(tr '\n' ';' <<< "$details")"
    fi
    report_upstream_problem "Upstream certificate problem" "$message"
}

# The server refused the request with HTTP 403. The Anycubic CDN has returned
# this on every path since early December 2026.
report_refusal() {
    local url="$1"
    local host="${url#*://}"
    host="${host%%/*}"

    report_upstream_problem "Upstream refused the request" "$host refused the request with HTTP 403 (curl exit 22). This is a problem on Anycubic's server, not in this repository; builds resume once they fix it."
}

report_upstream_problem() {
    local title="$1"
    local message="$2"
    local level="${UPSTREAM_ANNOTATION:-error}"

    if [[ -n "${GITHUB_ACTIONS:-}" ]]; then
        printf '::%s title=%s::%s\n' "$level" "$title" "$message" >&2
    else
        printf '%s\n' "$message" >&2
    fi
}

# Print one field of the anycubicslicernext stanza from a Packages index on stdin.
package_field() {
    awk -v field="$1:" '
        /^Package: anycubicslicernext$/ { in_package=1; next }
        in_package && $1 == field { print $2; exit }
        in_package && /^$/ { in_package=0 }
    '
}

# Print a Debian version without its epoch ("1:2.0.0.6" -> "2.0.0.6"). Anycubic
# added epoch 1 when it renumbered 2.0.06 as 2.0.0.6; the epoch only orders
# packages for apt, and ":" is not allowed in a Git tag.
strip_epoch() {
    if [[ "$1" =~ ^[0-9]+:(.*)$ ]]; then
        printf '%s\n' "${BASH_REMATCH[1]}"
    else
        printf '%s\n' "$1"
    fi
}

# The version becomes a release tag, a file name and a workflow output, so
# reject anything that is not a plain version string or not a valid Git tag
# (Git refuses "~", "..", and a trailing "." or ".lock").
validate_version() {
    if [[ ! "$1" =~ ^[0-9][0-9A-Za-z.+-]*$ || "$1" == *..* || "$1" == *. || "$1" == *.lock ]]; then
        echo "Refusing unexpected upstream version string: $1" >&2
        exit 1
    fi
}

# Print the packaging revision from appimage/PACKAGE_REVISION. Release tags are
# "<version>-<revision>", so bumping it ships packaging changes for an upstream
# version that is already released.
package_revision() {
    local revision
    # Only the trailing newline goes (command substitution drops it), so a
    # malformed value such as "1 2" fails the check instead of becoming 12.
    revision=$(< "$1/PACKAGE_REVISION")
    if [[ ! "$revision" =~ ^[1-9][0-9]*$ ]]; then
        echo "PACKAGE_REVISION must be a positive integer, got: '$revision'" >&2
        exit 1
    fi
    printf '%s\n' "$revision"
}
