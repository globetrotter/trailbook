<?php
// The same three lookups as server/api.ts, for web hosting that runs PHP.
// test/php.test.ts runs both against the same questions and compares the answers.
declare(strict_types=1);

/** Who runs this copy, sent to the lookup services. The build fills in the site's address. */
const CONTACT = "";
const LANGS = ["en", "de", "hu"];
const KEEP_SECONDS = 2592000;
const GAP_SECONDS = 1.1;
const MAX_WAIT_SECONDS = 20;

class Bad extends Exception {}
class Busy extends Exception {}

function setting(string $name, string $default = ""): string
{
    static $file = null;
    $file ??= is_file(__DIR__ . "/config.php") ? (array) require __DIR__ . "/config.php" : [];
    $value = $file[$name] ?? getenv($name);
    return is_string($value) && $value !== "" ? $value : $default;
}

function reply(int $status, mixed $body, array $headers = []): never
{
    http_response_code($status);
    header("Content-Type: application/json; charset=utf-8");
    header("X-Content-Type-Options: nosniff");
    header("Cache-Control: no-store");
    foreach ($headers as $h) header($h);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

/** A folder the web server never serves; its files are named by hash, so they don't reveal positions. */
function store(): string
{
    $dir = __DIR__ . "/cache";
    if (!is_dir($dir)) @mkdir($dir, 0700);
    // Some hosts run PHP as a user that may not write here.
    if (!is_writable($dir)) {
        $dir = sys_get_temp_dir() . "/trailbook-" . substr(hash("sha256", __DIR__), 0, 16);
        if (!is_dir($dir)) @mkdir($dir, 0700);
    }
    if (!is_file("$dir/.htaccess")) @file_put_contents("$dir/.htaccess", "Require all denied\n");
    return $dir;
}

/** Nominatim allows one request per second for the whole app, however many people use it. */
function takeTurn(): void
{
    $f = fopen(store() . "/turn", "c+");
    if (!$f) throw new Exception("no turn file");
    $until = microtime(true) + MAX_WAIT_SECONDS;
    while (!flock($f, LOCK_EX | LOCK_NB)) {
        if (microtime(true) > $until) throw new Busy();
        usleep(100000);
    }
    $wait = (float) stream_get_contents($f) + GAP_SECONDS - microtime(true);
    if ($wait > 0) usleep((int) (min($wait, GAP_SECONDS) * 1e6));
    ftruncate($f, 0);
    rewind($f);
    fwrite($f, sprintf("%.3f", microtime(true)));
    fflush($f);
    flock($f, LOCK_UN);
    fclose($f);
}

function fetchJson(string $base, array $query, string $lang): array
{
    $contact = setting("CONTACT", CONTACT);
    $c = curl_init($base . "?" . http_build_query($query, "", "&", PHP_QUERY_RFC3986));
    curl_setopt_array($c, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_TIMEOUT => 15,
        CURLOPT_USERAGENT => "Trailbook/1.0 (photo album" . ($contact !== "" ? "; $contact" : "") . ")",
        CURLOPT_HTTPHEADER => ["Accept: application/json", "Accept-Language: $lang"],
        CURLOPT_ENCODING => "",
    ]);
    $body = curl_exec($c);
    $status = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    if ($status === 429) throw new Busy();
    $data = $status === 200 && is_string($body) ? json_decode($body, true) : null;
    if (!is_array($data)) throw new Exception("status $status");
    return $data;
}

function nominatim(string $path, array $query, string $lang): array
{
    takeTurn();
    return fetchJson(setting("NOMINATIM_URL", "https://nominatim.openstreetmap.org") . $path, ["format" => "jsonv2"] + $query + ["accept-language" => $lang], $lang);
}

function placeName(array $a, string $fallback): array
{
    $country = $a["country"] ?? "";
    if (isset($a["city"])) {
        foreach (["quarter", "suburb", "neighbourhood"] as $k) {
            $part = $a[$k] ?? "";
            if ($part === "" || preg_match('/\d|\bmunicip/i', $part)) continue;
            return ["name" => $part === $a["city"] ? $part : "$part, {$a["city"]}", "country" => $country];
        }
        return ["name" => $a["city"], "country" => $country];
    }
    return ["name" => $a["town"] ?? $a["village"] ?? $a["municipality"] ?? $a["county"] ?? $a["state"] ?? $fallback, "country" => $country];
}

function reverse(float $lat, float $lon, string $lang): array
{
    $ask = fn(string $zoom) => nominatim("/reverse", ["lat" => (string) $lat, "lon" => (string) $lon, "zoom" => $zoom, "addressdetails" => "1"], $lang);
    $near = $ask("16");
    if (isset($near["error"])) return ["name" => "", "country" => ""];
    if (isset($near["address"]["city"])) return placeName($near["address"], "");
    $wide = $ask("10");
    $best = isset($wide["error"]) ? $near : $wide;
    return placeName($best["address"] ?? [], (string) ($best["name"] ?? ""));
}

function search(string $q, string $lang): array
{
    return array_map(
        fn($r) => ["label" => (string) $r["display_name"], "lat" => (float) $r["lat"], "lon" => (float) $r["lon"]],
        array_values(nominatim("/search", ["q" => $q, "limit" => "6"], $lang)),
    );
}

function wiki(string $site, array $query): array
{
    $base = str_replace("{lang}", $site, setting("WIKIPEDIA_URL", "https://{lang}.wikipedia.org"));
    $d = fetchJson("$base/w/api.php", ["action" => "query", "format" => "json", "formatversion" => "2", "redirects" => "1"] + $query, $site);
    return $d["query"]["pages"] ?? [];
}

function rank(array $pages): array
{
    $score = fn($x) => log10(array_sum(array_map("intval", $x["pageviews"] ?? [])) + 10) - ($x["coordinates"][0]["dist"] ?? 1000) / 2000;
    $pages = array_filter($pages, fn($x) => empty($x["missing"]) && preg_match('/^.{41}/us', $x["extract"] ?? ""));
    usort($pages, fn($a, $b) => $score($b) <=> $score($a));
    return array_map(fn($x) => ["title" => (string) $x["title"], "text" => trim($x["extract"]), "url" => (string) ($x["fullurl"] ?? "")], $pages);
}

function highlights(float $lat, float $lon, string $lang): array
{
    $extract = ["exintro" => "1", "explaintext" => "1", "exsentences" => "2", "exlimit" => "20", "inprop" => "url", "pvipdays" => "30"];
    $near = ["generator" => "geosearch", "ggscoord" => "$lat|$lon", "ggsradius" => "3000", "ggslimit" => "20"];
    $found = rank(wiki($lang, $near + ["prop" => "extracts|info|pageviews|coordinates", "colimit" => "20", "codistancefrompoint" => "$lat|$lon"] + $extract));
    if (count($found) < 2 && $lang !== "en") {
        // Many German and Hungarian articles carry no coordinates. English ones usually do and link to them.
        try {
            $titles = [];
            foreach (wiki("en", $near + ["prop" => "langlinks", "lllang" => $lang, "lllimit" => "20"]) as $x)
                foreach ($x["langlinks"] ?? [] as $l) $titles[] = $l["title"];
            if ($titles) {
                $seen = array_column($found, "title");
                foreach (rank(wiki($lang, ["titles" => implode("|", array_slice($titles, 0, 20)), "prop" => "extracts|info|pageviews"] + $extract)) as $h)
                    if (!in_array($h["title"], $seen, true)) $found[] = $h;
            }
        } catch (Exception $e) {
            if (!$found) throw $e;
        }
    }
    return array_slice($found, 0, 2);
}

function coords(): array
{
    $out = [];
    foreach (["lat" => 90, "lon" => 180] as $k => $max) {
        $v = $_POST[$k] ?? "";
        if (!is_string($v) || !preg_match('/^-?\d{1,3}(\.\d{1,12})?$/', $v) || abs((float) $v) > $max) throw new Bad();
        $out[] = (float) $v;
    }
    return $out;
}

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") reply(405, ["error" => "method"]);
// Other sites must not use this server as their free geocoder.
if (!in_array($_SERVER["HTTP_SEC_FETCH_SITE"] ?? "none", ["same-origin", "none"], true)) reply(403, ["error" => "forbidden"]);
if (setting("LOOKUPS") === "off") reply(503, ["error" => "off"]);

try {
    $what = basename((string) parse_url($_SERVER["REQUEST_URI"] ?? "", PHP_URL_PATH));
    $lang = $_POST["lang"] ?? "";
    if (!in_array($lang, LANGS, true)) throw new Bad();
    if ($what === "search") {
        $q = is_string($_POST["q"] ?? null) ? trim($_POST["q"]) : "";
        if ($q === "" || strlen($q) > 400) throw new Bad();
        $args = [$q];
    } elseif ($what === "reverse" || $what === "highlights") $args = coords();
    else reply(404, ["error" => "not found"]);

    $file = store() . "/" . hash("sha256", json_encode([$what, $args, $lang])) . ".json";
    if (is_file($file) && filemtime($file) > time() - KEEP_SECONDS) $body = json_decode((string) file_get_contents($file), true);
    else {
        $body = $what(...$args, ...[$lang]);
        @file_put_contents($file, json_encode($body, JSON_INVALID_UTF8_SUBSTITUTE), LOCK_EX);
        // Now and then, clear out what is too old to use.
        if (random_int(1, 100) === 1)
            foreach (glob(store() . "/*.json") ?: [] as $f) if (filemtime($f) < time() - KEEP_SECONDS) @unlink($f);
    }
    reply(200, $body);
} catch (Bad) {
    reply(400, ["error" => "bad request"]);
} catch (Busy) {
    reply(429, ["error" => "busy"], ["Retry-After: 10"]);
} catch (Throwable) {
    reply(502, ["error" => "lookup failed"]);
}
