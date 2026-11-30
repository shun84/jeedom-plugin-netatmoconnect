<?php
/*
 * Relais des caméras Netatmo : image, direct (HLS), images des événements et photos des personnes.
 * Les adresses Netatmo donnent accès à la caméra : elles restent sur le serveur.
 * Le relais répond aussi à la politique de sécurité (CSP) de Jeedom, qui bloque les flux externes.
 * Seuls les fichiers de l'équipement demandé sont relayés.
 */
require_once __DIR__ . '/../../../../core/php/core.inc.php';
include_file('core', 'authentification', 'php');
require_once __DIR__ . '/../class/netatmoconnect.class.php';

function netatmoconnectStreamFail($_code) {
  http_response_code($_code);
  die();
}

function netatmoconnectStreamFetch($_url) {
  $ch = curl_init($_url);
  curl_setopt_array($ch, array(
    CURLOPT_RETURNTRANSFER => true,
    // Certaines box perdent une des deux questions DNS (IPv4 et IPv6) : 5 s d'attente à chaque connexion
    CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => 15
  ));
  $body = curl_exec($ch);
  $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  if ($body === false || $code != 200) {
    netatmoconnectStreamFail(502);
  }
  return $body;
}

function netatmoconnectStreamSend($_type, $_body, $_cache) {
  header('Cache-Control: ' . $_cache);
  header('Content-Type: ' . $_type);
  header('X-Content-Type-Options: nosniff');
  header('Content-Length: ' . strlen($_body));
  echo $_body;
  die();
}

if (!isConnect()) {
  netatmoconnectStreamFail(401);
}
// Libère la session : le navigateur demande plusieurs fichiers en parallèle
session_write_close();

$eqLogic = eqLogic::byId(init('eq'));
if (!is_object($eqLogic) || $eqLogic->getEqType_name() != 'netatmoconnect' || !$eqLogic->hasRight('r')) {
  netatmoconnectStreamFail(404);
}

// Image d'un événement, retrouvée par son identifiant dans la liste gardée par le plugin
if (init('event') != '') {
  $url = $eqLogic->getEventImageUrl(init('event'), init('img'));
  if ($url == '') {
    netatmoconnectStreamFail(404);
  }
  netatmoconnectStreamSend('image/jpeg', netatmoconnectStreamFetch($url), 'private, max-age=3600');
}

// Photo d'une personne reconnue
if (init('person') != '') {
  $url = $eqLogic->getFaceUrl(init('person'));
  if ($url == '') {
    netatmoconnectStreamFail(404);
  }
  netatmoconnectStreamSend('image/jpeg', netatmoconnectStreamFetch($url), 'private, max-age=3600');
}

$file = init('file', 'live/index.m3u8');
// live/snapshot_720.jpg, live/index.m3u8, live/files/<qualité>/index.m3u8 ou live/files/<qualité>/liveNNN.ts
$isImage = ($file === 'live/snapshot_720.jpg');
if (!$isImage && !preg_match('#^live/(files/[A-Za-z0-9_-]+/)?[A-Za-z0-9_-]+\.(m3u8|ts)$#D', $file, $match)) {
  netatmoconnectStreamFail(400);
}
$base = $eqLogic->getCameraUrl();
if ($base == '') {
  netatmoconnectStreamFail(404);
}
$body = netatmoconnectStreamFetch($base . '/' . $file);
if ($isImage) {
  netatmoconnectStreamSend('image/jpeg', $body, 'no-store');
}
if ($match[2] == 'ts') {
  netatmoconnectStreamSend('video/mp2t', $body, 'no-cache');
}

// Liste de lecture : chaque fichier relatif passe aussi par ce relais
$directory = dirname($file);
$lines = array();
foreach (preg_split('/\r?\n/', $body) as $line) {
  $entry = trim($line);
  if ($entry != '' && $entry[0] != '#' && strpos($entry, '://') === false) {
    $line = 'stream.php?eq=' . $eqLogic->getId() . '&file=' . rawurlencode($directory . '/' . $entry);
  }
  $lines[] = $line;
}
netatmoconnectStreamSend('application/vnd.apple.mpegurl', implode("\n", $lines), 'no-cache');
