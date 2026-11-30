<?php
// Retour d'autorisation Netatmo. Accessible sans session : la demande est
// authentifiée par le "state" aléatoire créé par un administrateur.
require_once __DIR__ . '/../../../../core/php/core.inc.php';
require_once __DIR__ . '/../class/netatmoconnectApi.class.php';

// L'adresse contient le code d'autorisation : ne pas la transmettre ni la mettre en cache
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store');
header('Content-Type: text/html; charset=utf-8');

$value = function ($_name) {
  return (isset($_GET[$_name]) && is_string($_GET[$_name])) ? $_GET[$_name] : '';
};

try {
  netatmoconnectApi::handleCallback($value('state'), $value('code'), $value('error'));
  $title = 'Connexion réussie';
  $message = 'Jeedom est connecté à Netatmo. Ouvrez la page du plugin et cliquez sur « Synchroniser ».';
} catch (Exception $e) {
  log::add('netatmoconnect', 'error', $e->getMessage());
  http_response_code(400);
  $title = 'Connexion impossible';
  $message = $e->getMessage();
}
?>
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title><?php echo $title; ?></title>
</head>
<body style="font-family:sans-serif;max-width:32em;margin:3em auto;padding:0 1em;">
  <h1><?php echo $title; ?></h1>
  <p><?php echo htmlspecialchars($message, ENT_QUOTES, 'UTF-8'); ?></p>
  <p><a href="../../../../index.php?v=d&amp;m=netatmoconnect&amp;p=netatmoconnect">Retour au plugin</a></p>
</body>
</html>
