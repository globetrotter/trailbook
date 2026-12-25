#!/usr/bin/env bash
# Uploads dist/web to the web space over encrypted FTP.
# Needs lftp, and FTP_SERVER, FTP_USERNAME, FTP_PASSWORD and SITE_URL in the environment.
# Unless SITE_PUBLIC is "true", it uploads only while the site asks for a password.
# A public site must have its legal pages, which scripts/personalize.mjs writes when OPERATOR is set.
set -euo pipefail

stop() { echo "::error::$1"; exit 1; }
site="${SITE_URL%/}"
[[ "$site" == https://* ]] || stop "SITE_URL must start with https://"

expect_locked() {
  [[ "${SITE_PUBLIC:-}" == "true" ]] && return 0
  local code
  code=$(curl -s -o /dev/null -m 30 -w '%{http_code}' "$site$1") || true
  case "$code" in
    401) ;;
    000) stop "The site does not answer over https. $2 Check that the subdomain and its SSL certificate are ready." ;;
    *) stop "The site does not ask for a password (status $code instead of 401). $2 Turn on the directory protection and wait 15 minutes." ;;
  esac
}

ftp() {
  # The password travels through the environment, so it never shows up in a process list.
  # Quoting: lftp reads "..." with backslash escapes.
  local user=${FTP_USERNAME//\\/\\\\}
  LFTP_PASSWORD="$FTP_PASSWORD" lftp -c "
    set cmd:fail-exit true;
    set ftp:ssl-force true; set ftp:ssl-protect-data true; set ssl:verify-certificate true;
    set net:max-retries 3; set net:timeout 30; set net:reconnect-interval-base 5;
    open --env-password -u \"${user//\"/\\\"}\" \"ftp://$FTP_SERVER\";
    $1"
}

if [[ "${SITE_PUBLIC:-}" == "true" ]]; then
  for page in impressum datenschutz; do
    [[ -s "dist/web/$page.html" ]] || stop "A public site needs its legal pages. Nothing was uploaded. Add the secret OPERATOR."
  done
fi
expect_locked / "Nothing was uploaded."

listing=$(ftp "cls -1 -a --quiet .") || stop "The FTP login did not work. Nothing was uploaded."
others=$(sed 's#/$##; s#^\./##' <<<"$listing" | grep -vxE '\.|\.\.|\.htaccess|\.htpasswd|\.well-known|' || true)
# The first upload must land in an empty folder, so that a wrong FTP user can't touch another website.
if [[ -n "$others" ]] && ! grep -qx '.trailbook' <<<"$others"; then
  stop "The FTP folder already holds something else. Nothing was uploaded. Use an FTP user whose folder is the subdomain's own empty folder."
fi

# The entry page goes last, so visitors never get a page whose files are still missing.
# A .htaccess in the main or numbers folder belongs to the hosting's password protection and is never touched.
# The totals in api/counts exist only on the web space, so nothing here may delete them.
ftp "
  put -O . dist/web/.trailbook;
  mirror -R --parallel=4 --no-perms --exclude-glob .htaccess --exclude-glob index.php --exclude-glob app.html --exclude api/ --exclude numbers/ dist/web .;
  mirror -R --no-perms --exclude cache/ --exclude counts/ --exclude config.php dist/web/api api;
  mirror -R --no-perms --exclude-glob .htaccess dist/web/numbers numbers;
  put -O . dist/web/app.html;
  put -O . dist/web/index.php;
  mirror -R --delete --no-perms dist/web/assets assets;
" >/dev/null || stop "The upload stopped halfway. Run it again."

for path in / /app.html "/api/search?q=Rome&lang=en"; do expect_locked "$path" "The files are uploaded, so act now."; done
if [[ "${SITE_PUBLIC:-}" == "true" ]]; then
  # 401 is fine too: the password may be taken off after this upload.
  for path in / /impressum.html /datenschutz.html; do
    code=$(curl -s -o /dev/null -m 30 -w '%{http_code}' "$site$path") || true
    [[ "$code" == 200 || "$code" == 401 ]] || stop "The files are uploaded, but $path answers with status $code."
  done
fi
echo "Uploaded."
