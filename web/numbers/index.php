<?php
// Shows the anonymous totals that api/index.php counts. It holds nothing about single visitors or albums.
// To keep the totals to yourself, protect this folder with a password in the hosting's settings.
declare(strict_types=1);
header("Content-Type: text/html; charset=utf-8");
header("Cache-Control: no-store");
header("X-Content-Type-Options: nosniff");
header("X-Robots-Tag: noindex");
header("Referrer-Policy: no-referrer");
header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
header_remove("X-Powered-By");

const FORMATS = ["html" => "HTML album", "pdf" => "Photo book (PDF)", "mp4" => "Video", "jpg" => "Picture", "trailbook" => "Trailbook file", "gpx" => "GPX route", "kml" => "KML route"];

$file = __DIR__ . "/../api/counts/counts.json";
$months = is_file($file) ? json_decode((string) file_get_contents($file), true) : [];
$broken = !is_array($months);
if ($broken) $months = [];
krsort($months);

$total = [];
foreach ($months as $m) foreach ($m as $k => $n) $total[$k] = ($total[$k] ?? 0) + $n;

// How the names of the totals start for each of the three.
const PEOPLE = "";
const AGENTS = "agent_";
const SCRIPT = "script_";
const WHO = [PEOPLE, AGENTS, SCRIPT];

function created(array $m, string $who): int
{
    return $who === SCRIPT ? $m["script"] ?? 0 : $m["{$who}created"] ?? 0;
}
function exports(array $m, string $who): int
{
    return array_sum(array_map(fn($f) => $m["$who$f"] ?? 0, array_keys(FORMATS)));
}
/** Albums exported in a later visit can't be matched to the visit they were made in, so this can be a range. */
function unfinished(array $m, string $who): string
{
    // The script only reports albums that it has written.
    if ($who === SCRIPT) return "–";
    $most = max(0, created($m, $who) - ($m["{$who}finished"] ?? 0));
    $least = max(0, $most - ($m["{$who}later"] ?? 0));
    return $least === $most ? (string) $most : "$least to $most";
}
/** One line of a table, with the same figure for each of the three. */
function row(string $name, callable $figure): string
{
    return "<tr><th scope=\"row\">" . htmlspecialchars($name) . "</th>" . implode("", array_map(fn($who) => "<td>" . $figure($who) . "</td>", WHO)) . "</tr>\n";
}
const HEAD = '<th scope="col">People</th><th scope="col">Agents</th><th scope="col">Script</th></tr></thead>';
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Numbers – Trailbook</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<style>
* { box-sizing: border-box; }
body { margin: 0; background: #fff1d6; color: #2f0d36; font: 1.0625rem/1.6 "Nunito Sans", system-ui, sans-serif; }
header { background: #2f0d36; color: #fff; padding: 14px 20px; }
header a { color: inherit; font: 1.5rem/1 "Yeseva One", Georgia, serif; text-decoration: none; }
main { max-width: 50rem; padding: 32px 20px 56px; }
h1, h2 { font-family: "Yeseva One", Georgia, serif; font-weight: 400; line-height: 1.15; }
h1 { font-size: 2.25rem; margin: 0 0 20px; }
h2 { font-size: 1.5rem; margin: 40px 0 8px; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { padding: 6px 14px 6px 0; border-bottom: 1px solid #2f0d3633; text-align: right; }
tbody th { padding-right: 24px; }
th:first-child { text-align: left; font-weight: 400; }
th:first-child { white-space: nowrap; }
thead th { font-weight: 700; vertical-align: bottom; }
:focus-visible { outline: 3px solid currentColor; outline-offset: 3px; }
@media (min-width: 900px) { header, main { padding-inline: 48px; } }
</style>
</head>
<body>
<header><a href="/">Trailbook</a></header>
<main>
<h1>Numbers</h1>
<?php if ($broken): ?>
<p>The counts can't be read. Look at api/counts/counts.json on the web space.</p>
<?php elseif (!$months): ?>
<p>Nothing has been counted yet.</p>
<?php else: ?>
<div class="scroll"><table>
<thead><tr><td></td><?= HEAD ?>

<tbody>
<?= row("Albums created", fn($who) => created($total, $who)) ?>
<?= row("Not exported", fn($who) => unfinished($total, $who)) ?>
<?= row("Files exported", fn($who) => exports($total, $who)) ?>
</tbody>
</table></div>
<h2>Albums created by month</h2>
<div class="scroll"><table>
<thead><tr><th scope="col">Month</th><?= HEAD ?>

<tbody>
<?php foreach ($months as $month => $m) echo row((string) $month, fn($who) => created($m, $who)); ?>
</tbody>
</table></div>
<h2>Files by format</h2>
<div class="scroll"><table>
<thead><tr><th scope="col">Format</th><?= HEAD ?>

<tbody>
<?php foreach (FORMATS as $id => $name) echo row($name, fn($who) => $total["$who$id"] ?? 0); ?>
</tbody>
</table></div>
<?php endif ?>
<h2>How it counts</h2>
<p>An album counts as created when its first photos are in, and as exported when a file is finished. The demo trip isn't counted.</p>
<p>Trailbook doesn't recognise albums between visits. When an album is exported in a later visit, it may or may not be one that was still open, so “Not exported” can be a range.</p>
<p>“Agents” are AI agents working on this site. They are recognised when they use the functions made for them. One that only clicks through the page counts as a person.</p>
<p>“Script” is the command-line script that agents are told to use on their owner's computer. Every run that writes an album counts as one, so an album made again after a change counts twice. The script can also be run by hand, and counting can be switched off there.</p>
</main>
</body>
</html>
