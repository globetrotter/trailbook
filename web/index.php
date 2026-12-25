<?php
// Entry page on a PHP web space. It only adds headers that a plain HTML file cannot set there.
header("Content-Type: text/html; charset=utf-8");
header("Cache-Control: no-cache");
header("X-Content-Type-Options: nosniff");
header("Referrer-Policy: strict-origin-when-cross-origin");
header("Strict-Transport-Security: max-age=31536000");
header("Permissions-Policy: camera=(), microphone=(), geolocation=()");
header_remove("X-Powered-By");
header("Content-Security-Policy: @CSP@");
readfile(__DIR__ . "/app.html");
