<?php
try {
  require_once dirname(__FILE__) . '/../../../../core/php/core.inc.php';
  include_file('core', 'authentification', 'php');

  if (!isConnect()) {
    throw new Exception(__('401 - Accès non autorisé', __FILE__));
  }
  ajax::init();
  // La classe principale charge aussi netatmoconnectApi
  require_once dirname(__FILE__) . '/../class/netatmoconnect.class.php';

  // Widgets : derniers événements d'une caméra ou d'un détecteur (tout utilisateur ayant accès à l'équipement)
  if (init('action') == 'events') {
    $eqLogic = eqLogic::byId(init('id'));
    if (!is_object($eqLogic) || $eqLogic->getEqType_name() != 'netatmoconnect' || !$eqLogic->hasRight('r')) {
      throw new Exception(__('Équipement introuvable', __FILE__));
    }
    ajax::success($eqLogic->getRecentEvents());
  }

  if (!isConnect('admin')) {
    throw new Exception(__('401 - Accès non autorisé', __FILE__));
  }

  if (init('action') == 'authorizeUrl') {
    ajax::success(netatmoconnectApi::getAuthorizationUrl(init('redirect_uri')));
  }

  if (init('action') == 'sync') {
    ajax::success(netatmoconnect::sync());
  }

  throw new Exception(__('Aucune méthode correspondante à', __FILE__) . ' : ' . init('action'));
} catch (Exception $e) {
  ajax::error(displayException($e), $e->getCode());
}
