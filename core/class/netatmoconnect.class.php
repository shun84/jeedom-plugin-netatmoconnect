<?php
require_once __DIR__ . '/../../../../core/php/core.inc.php';
require_once __DIR__ . '/netatmoconnectApi.class.php';

class netatmoconnect extends eqLogic {
  public static $_encryptConfigKey = array('client_secret', 'refresh_token', 'refresh_token_input', 'access_token');

  const HEATING_TYPES = array('NATherm1', 'NRV', 'OTM', 'BNS');
  /* Smart AC Controller : la climatisation se règle par pièce, en chauffage ou en rafraîchissement */
  const CLIM_TYPES = array('NAC');
  const CONTROL_MODES = array('heating' => 'Chauffage', 'cooling' => 'Climatisation', 'auto' => 'Automatique');
  /* Types affichés avec les widgets "lumière" ; les autres interrupteurs sont des prises */
  const LIGHT_TYPES = array('NLF', 'NLFN', 'NLFE', 'NLM', 'NLL', 'NLIS', 'NLUF', 'NLUO', 'Z3L', 'BNIL', 'BNLD', 'BNSL');
  /* Champs de /homestatus qui font d'un module un appareil Home + Control */
  const CONTROL_KEYS = array('on', 'brightness', 'target_position', 'current_position', 'power', 'fan_speed');
  /* Home + Security : caméras intérieure et extérieure, sonnette, fumée, CO, capteur d'ouverture, sirène */
  const SECURITY_TYPES = array('NACamera', 'NPC', 'NOC', 'NDB', 'NSD', 'NCO', 'NACamDoorTag', 'NIS');
  const EVENTS_KEY = 'netatmoconnect::lastEvent::';
  /* Derniers événements gardés par module (caméras et détecteurs), pour la liste des widgets */
  const RECENT_EVENTS_KEY = 'netatmoconnect::recentEvents::';
  const RECENT_EVENTS_MAX = 15;
  /* Types dont la liste est complétée à part : la liste de la maison est vite remplie par une seule caméra */
  const HISTORY_TYPES = array('NACamera', 'NPC', 'NOC', 'NDB', 'NSD', 'NCO');
  const HISTORY_KEY = 'netatmoconnect::eventsHistory::';
  const HISTORY_INTERVAL = 1800;
  /* Adresse de chaque caméra : donne accès au flux, donc jamais envoyée au navigateur */
  const CAMERA_URL_KEY = 'netatmoconnect::cameraUrl::';
  /* Photos des personnes reconnues (id => adresse), réservées au relais */
  const FACES_KEY = 'netatmoconnect::faces::';
  const RELAY = 'plugins/netatmoconnect/core/php/stream.php?eq=';
  const HEALTH_KEY = 'netatmoconnect::health';
  const ALERT_THRESHOLD = 3;
  const ALERT_ID = 'netatmoconnect_outage';
  /* Erreurs partielles de la dernière synchronisation (une maison sur plusieurs) */
  private static $_warnings = array();
  const BATTERY_STATES = array('max' => 100, 'full' => 90, 'high' => 75, 'medium' => 50, 'low' => 25, 'very_low' => 10);

  /* clé API => [nom, sous-type, unité, type générique, historisé] */
  const MEASURES = array(
    'Temperature' => array('Température', 'numeric', '°C', 'TEMPERATURE', 1),
    'Humidity' => array('Humidité', 'numeric', '%', 'HUMIDITY', 1),
    'CO2' => array('CO2', 'numeric', 'ppm', 'CO2', 1),
    'Noise' => array('Bruit', 'numeric', 'dB', 'NOISE', 1),
    'Pressure' => array('Pression', 'numeric', 'mbar', 'PRESSURE', 1),
    'AbsolutePressure' => array('Pression absolue', 'numeric', 'mbar', '', 0),
    'min_temp' => array('Température minimale', 'numeric', '°C', '', 0),
    'max_temp' => array('Température maximale', 'numeric', '°C', '', 0),
    'temp_trend' => array('Tendance température', 'string', '', '', 0),
    'pressure_trend' => array('Tendance pression', 'string', '', '', 0),
    'Rain' => array('Pluie', 'numeric', 'mm', '', 1),
    'sum_rain_1' => array('Pluie sur 1 heure', 'numeric', 'mm', '', 1),
    'sum_rain_24' => array('Pluie du jour', 'numeric', 'mm', '', 1),
    'WindStrength' => array('Vitesse du vent', 'numeric', 'km/h', 'WIND_SPEED', 1),
    'WindAngle' => array('Direction du vent', 'numeric', '°', 'WIND_DIRECTION', 1),
    'GustStrength' => array('Vitesse des rafales', 'numeric', 'km/h', '', 1),
    'GustAngle' => array('Direction des rafales', 'numeric', '°', '', 0),
    'health_idx' => array('Indice de santé', 'numeric', '', '', 1)
  );

  /*     * ***********************Configuration*************************** */

  public static function postConfig_refresh_token_input($_value) {
    $token = trim(config::byKey('refresh_token_input', 'netatmoconnect', '', true));
    if ($token == '') {
      return;
    }
    config::save('refresh_token', $token, 'netatmoconnect');
    config::remove('access_token', 'netatmoconnect');
    config::remove('expires_at', 'netatmoconnect');
    config::remove('refresh_token_input', 'netatmoconnect');
  }

  /*     * ***************************Tâches******************************* */

  public static function cron5() {
    self::runCycle(false);
  }

  /**
   * Actualise les familles dues. Un cycle sans aucune réussite compte pour un seul échec.
   * $_manual : ignore l'attente et les échéances, sans compter les échecs.
   */
  public static function runCycle($_manual = false) {
    $health = self::getHealth();
    if (!$_manual && time() < $health['next_try']) {
      return;
    }
    // méthode => [familles d'équipements, intervalle en secondes]
    $tasks = array(
      'syncHomes' => array(array('home', 'room', 'module', 'security', 'persons'), 300),
      'syncWeather' => array(array('weather'), 600),
      'syncHomeCoach' => array(array('homecoach'), 600)
    );
    $succeeded = array();
    $outage = null;
    foreach ($tasks as $method => $task) {
      list($families, $interval) = $task;
      $last = isset($health['last_run'][$method]) ? $health['last_run'][$method] : 0;
      // 30 s de tolérance sur l'heure de passage du cron
      if (!self::hasEnabled($families) || (!$_manual && time() - $last < $interval - 30)) {
        continue;
      }
      try {
        self::$method(false);
        $succeeded[] = $method;
      } catch (netatmoconnectUnavailable $e) {
        log::add('netatmoconnect', 'warning', $e->getMessage());
        $outage = $e;
        // Inutile d'insister si la limite de requêtes est atteinte
        if ($e->rateLimited) {
          break;
        }
      } catch (Exception $e) {
        log::add('netatmoconnect', 'error', $e->getMessage());
      }
    }
    if (count($succeeded) > 0) {
      self::recordSuccess($succeeded);
      // Équipements créés depuis le dernier passage
      self::applyCategories();
    } elseif ($outage !== null) {
      if ($_manual) {
        throw $outage;
      }
      self::recordFailure($outage);
    }
  }

  private static function hasEnabled($_families) {
    foreach (eqLogic::byType('netatmoconnect', true) as $eqLogic) {
      if (in_array($eqLogic->getConfiguration('family'), $_families)) {
        return true;
      }
    }
    return false;
  }

  /*     * *************************État de l'API************************** */

  private static function getHealth() {
    $health = json_decode((string) cache::byKey(self::HEALTH_KEY)->getValue(), true);
    $default = array('failures' => 0, 'next_try' => 0, 'alerted' => false, 'last_run' => array());
    return is_array($health) ? array_merge($default, $health) : $default;
  }

  private static function saveHealth($_health) {
    cache::set(self::HEALTH_KEY, json_encode($_health), 0);
  }

  private static function recordSuccess($_methods = array()) {
    $health = self::getHealth();
    if ($health['alerted']) {
      message::removeAll('netatmoconnect', self::ALERT_ID);
      message::add('netatmoconnect', __('La connexion à Netatmo est rétablie', __FILE__), '', 'netatmoconnect_recovery');
      log::add('netatmoconnect', 'info', __('La connexion à Netatmo est rétablie', __FILE__));
    }
    $health['failures'] = 0;
    $health['next_try'] = 0;
    $health['alerted'] = false;
    foreach ($_methods as $method) {
      $health['last_run'][$method] = time();
    }
    self::saveHealth($health);
    self::updateStatus(array('api_available' => 1, 'failures' => 0, 'last_success' => date('Y-m-d H:i:s'), 'last_error' => ''));
  }

  private static function recordFailure($_exception) {
    $health = self::getHealth();
    $health['failures']++;
    // Dès le 3e échec : 10, 20 puis 30 minutes. Limite de requêtes : au moins 15 minutes.
    $minutes = 0;
    if ($health['failures'] >= self::ALERT_THRESHOLD) {
      $minutes = min(30, 10 * ($health['failures'] - self::ALERT_THRESHOLD + 1));
    }
    if ($_exception->rateLimited) {
      $minutes = max(15, $minutes);
    }
    $health['next_try'] = ($minutes > 0) ? time() + $minutes * 60 - 30 : 0;

    $values = array('failures' => $health['failures'], 'last_error' => $_exception->getMessage());
    if ($health['failures'] >= self::ALERT_THRESHOLD) {
      $values['api_available'] = 0;
      if (!$health['alerted']) {
        $health['alerted'] = true;
        message::removeAll('netatmoconnect', 'netatmoconnect_recovery');
        message::add('netatmoconnect', __('Netatmo indisponible, les valeurs ne sont plus actualisées', __FILE__) . ' : ' . $_exception->getMessage(), '', self::ALERT_ID);
      }
    }
    self::saveHealth($health);
    self::updateStatus($values);
  }

  private static function updateStatus($_values) {
    $eqLogic = self::findOrCreate('status', 'État Netatmo', array('family' => 'status'), true);
    if (!$eqLogic->getIsEnable()) {
      return;
    }
    $eqLogic->addInfo('api_available', 'API disponible', 'binary', '', '', 1);
    $eqLogic->addInfo('last_success', 'Dernière actualisation réussie', 'string');
    $eqLogic->addInfo('failures', 'Échecs consécutifs', 'numeric');
    $eqLogic->addInfo('last_error', 'Dernière erreur', 'string');
    $eqLogic->addAction('refresh', 'Rafraîchir');
    foreach ($_values as $logicalId => $value) {
      $eqLogic->checkAndUpdateCmd($logicalId, $value);
    }
  }

  /*     * ************************Synchronisation************************* */

  /** Découverte complète. Une famille en échec (droit manquant) ne bloque pas les autres. */
  public static function sync() {
    // Une erreur d'authentification doit remonter telle quelle
    netatmoconnectApi::getAccessToken();
    $errors = array();
    $succeeded = array();
    self::$_warnings = array();
    $families = array('Météo' => 'syncWeather', "Qualité de l'air" => 'syncHomeCoach', 'Maison (chauffage, Home + Control et Home + Security)' => 'syncHomes');
    foreach ($families as $label => $method) {
      try {
        self::$method(true);
        $succeeded[] = $method;
      } catch (Exception $e) {
        log::add('netatmoconnect', 'warning', $label . ' : ' . $e->getMessage());
        $errors[] = $label . ' : ' . $e->getMessage();
      }
    }
    if (count($succeeded) > 0) {
      self::recordSuccess($succeeded);
    }
    self::applyCategories();
    $count = 0;
    foreach (eqLogic::byType('netatmoconnect') as $eqLogic) {
      if ($eqLogic->getConfiguration('family') != 'status') {
        $count++;
      }
    }
    return array('count' => $count, 'errors' => array_merge($errors, self::$_warnings));
  }

  public static function syncWeather($_create = false) {
    $data = netatmoconnectApi::get('api/getstationsdata', array('get_favorites' => 'false'));
    $devices = isset($data['body']['devices']) ? $data['body']['devices'] : array();
    foreach ($devices as $station) {
      $stationName = self::firstOf($station, array('station_name', 'home_name', '_id'));
      $modules = array_merge(array($station), isset($station['modules']) ? $station['modules'] : array());
      foreach ($modules as $module) {
        $name = $stationName . ' - ' . self::firstOf($module, array('module_name', '_id'));
        self::updateMeasures($module, $name, 'weather', $_create);
      }
    }
  }

  public static function syncHomeCoach($_create = false) {
    $data = netatmoconnectApi::get('api/gethomecoachsdata');
    $devices = isset($data['body']['devices']) ? $data['body']['devices'] : array();
    foreach ($devices as $device) {
      self::updateMeasures($device, self::firstOf($device, array('station_name', 'module_name', '_id')), 'homecoach', $_create);
    }
  }

  private static function updateMeasures($_module, $_name, $_family, $_create) {
    $eqLogic = self::findOrCreate($_module['_id'], $_name, array('family' => $_family, 'type' => $_module['type']), $_create);
    if (!is_object($eqLogic) || !$eqLogic->getIsEnable()) {
      return;
    }
    $eqLogic->addInfo('reachable', 'Joignable', 'binary');
    $eqLogic->addAction('refresh', 'Rafraîchir');
    if (isset($_module['reachable'])) {
      $eqLogic->checkAndUpdateCmd('reachable', $_module['reachable'] ? 1 : 0);
    }
    if (isset($_module['battery_percent'])) {
      $eqLogic->batteryStatus($_module['battery_percent']);
    }
    // Un module injoignable n'a pas de dashboard_data : on garde les dernières valeurs
    if (!isset($_module['dashboard_data'])) {
      return;
    }
    $values = $_module['dashboard_data'];
    $date = isset($values['time_utc']) ? date('Y-m-d H:i:s', $values['time_utc']) : null;
    foreach (self::MEASURES as $key => $def) {
      if (!isset($values[$key])) {
        continue;
      }
      $eqLogic->addInfo($key, $def[0], $def[1], $def[2], $def[3], $def[4]);
      $eqLogic->checkAndUpdateCmd($key, $values[$key], $date);
    }
  }

  /** Chauffage et Home + Control. $_onlyHome : limite le rafraîchissement à une maison */
  public static function syncHomes($_create = false, $_onlyHome = null) {
    $params = ($_onlyHome === null) ? array() : array('home_id' => $_onlyHome);
    $topology = netatmoconnectApi::get('api/homesdata', $params);
    $homes = isset($topology['body']['homes']) ? $topology['body']['homes'] : array();
    $successes = 0;
    $failure = null;
    foreach ($homes as $home) {
      if (($_onlyHome !== null && $home['id'] != $_onlyHome) || empty($home['modules'])) {
        continue;
      }
      $types = array();
      foreach ($home['modules'] as $module) {
        $types[$module['id']] = $module['type'];
      }
      // L'échec d'une maison n'empêche pas d'actualiser les suivantes
      try {
        $status = netatmoconnectApi::get('api/homestatus', array('home_id' => $home['id']));
        $statusHome = isset($status['body']['home']) ? $status['body']['home'] : array();
        $filPilote = false;
        foreach (isset($statusHome['rooms']) ? $statusHome['rooms'] : array() as $roomState) {
          $filPilote = $filPilote || isset($roomState['therm_setpoint_fp']);
        }
        if ($filPilote || count(array_intersect($types, array_merge(self::HEATING_TYPES, self::CLIM_TYPES))) > 0) {
          self::updateHome($home, $_create);
          self::updateRooms($home, $statusHome, $types, $_create);
        }
        $errors = isset($status['body']['errors']) ? $status['body']['errors'] : array();
        self::updateModules($home, $statusHome, $errors, $_create);
        if (self::securityEnabled()) {
          self::updatePersons($home, $statusHome, $_create);
          if (count(array_intersect($types, self::SECURITY_TYPES)) > 0) {
            self::updateEvents($home);
            self::updateEventsHistory($home, $types);
          }
        }
        $successes++;
      } catch (Exception $e) {
        $message = self::firstOf($home, array('name', 'id')) . ' : ' . $e->getMessage();
        log::add('netatmoconnect', 'warning', $message);
        self::$_warnings[] = $message;
        $failure = $e;
        if ($e instanceof netatmoconnectUnavailable && $e->rateLimited) {
          break;
        }
      }
    }
    // Aucune maison actualisée : c'est un échec complet
    if ($successes == 0 && $failure !== null) {
      throw $failure;
    }
  }

  /** Prises, éclairages, variateurs, volets, ventilation et compteurs */
  private static function updateModules($_home, $_status, $_errors, $_create) {
    $moduleStatus = array();
    foreach (isset($_status['modules']) ? $_status['modules'] : array() as $module) {
      $moduleStatus[$module['id']] = $module;
    }
    $unreachable = array();
    foreach ($_errors as $error) {
      if (isset($error['id'])) {
        $unreachable[] = $error['id'];
      }
    }
    $rooms = array();
    foreach (isset($_home['rooms']) ? $_home['rooms'] : array() as $room) {
      $rooms[$room['id']] = self::firstOf($room, array('name', 'id'));
    }
    $withSecurity = self::securityEnabled();
    foreach ($_home['modules'] as $module) {
      $logicalId = 'module_' . $module['id'];
      $state = isset($moduleStatus[$module['id']]) ? $moduleStatus[$module['id']] : array();
      // Les climatisations sont gérées par pièce (updateClim), pas comme une ventilation
      if (in_array($module['type'], self::CLIM_TYPES)) {
        continue;
      }
      $security = $withSecurity && in_array($module['type'], self::SECURITY_TYPES);
      if (!$security && count(array_intersect(array_keys($state), self::CONTROL_KEYS)) == 0) {
        if (in_array($module['id'], $unreachable)) {
          $eqLogic = eqLogic::byLogicalId($logicalId, 'netatmoconnect');
          if (is_object($eqLogic) && $eqLogic->getIsEnable()) {
            $eqLogic->checkAndUpdateCmd('reachable', 0);
          }
        }
        continue;
      }
      $name = self::firstOf($_home, array('name', 'id')) . ' - ';
      if (isset($module['room_id']) && isset($rooms[$module['room_id']])) {
        $name .= $rooms[$module['room_id']] . ' - ';
      }
      $name .= self::firstOf($module, array('name', 'type'));
      $eqLogic = self::findOrCreate($logicalId, $name, array(
        'family' => $security ? 'security' : 'module',
        'type' => $module['type'],
        'home_id' => $_home['id'],
        'module_id' => $module['id']
      ), $_create);
      if (!is_object($eqLogic) || !$eqLogic->getIsEnable()) {
        continue;
      }
      $bridge = isset($state['bridge']) ? $state['bridge'] : (isset($module['bridge']) ? $module['bridge'] : '');
      // Appareil branché déclaré dans l'application (radiateur, chauffe-eau...) : sert à la catégorie
      $appliance = isset($module['appliance_type']) ? $module['appliance_type'] : '';
      if ($eqLogic->getConfiguration('bridge') != $bridge || $eqLogic->getConfiguration('appliance_type') != $appliance) {
        $eqLogic->setConfiguration('bridge', $bridge);
        $eqLogic->setConfiguration('appliance_type', $appliance);
        $eqLogic->save();
      }
      if ($security) {
        $eqLogic->updateSecurity($module['type'], $state);
        // Ces modules n'ont pas de champ reachable : Netatmo signale les absents dans les erreurs
        if (in_array($module['id'], $unreachable)) {
          $eqLogic->checkAndUpdateCmd('reachable', 0);
        } elseif (count($state) > 0 && !isset($state['reachable'])) {
          $eqLogic->checkAndUpdateCmd('reachable', 1);
        }
      } else {
        $eqLogic->updateControls($module['type'], $state);
      }
    }
  }

  private static function securityEnabled() {
    return config::byKey('scope_security', 'netatmoconnect', 0) == 1;
  }

  /** Home + Security : état fourni par /homestatus */
  public function updateSecurity($_type, $_state) {
    $this->addInfo('reachable', 'Joignable', 'binary');
    $this->addAction('refresh', 'Rafraîchir');
    $this->addInfo('last_event', 'Dernier événement', 'string');
    $this->addInfo('last_event_date', 'Date du dernier événement', 'string');
    if (isset($_state['reachable'])) {
      $this->checkAndUpdateCmd('reachable', $_state['reachable'] ? 1 : 0);
    }
    // Détecteurs : ils ne se connectent que de temps en temps
    if (isset($_state['last_seen'])) {
      $this->addInfo('last_seen', 'Dernière communication', 'string');
      $this->checkAndUpdateCmd('last_seen', date('Y-m-d H:i:s', $_state['last_seen']));
    }
    // Plus la valeur est basse, meilleur est le signal (Netatmo : bon < 56, moyen < 71, faible au-delà)
    if (isset($_state['wifi_strength'])) {
      $this->addInfo('wifi_strength', 'Signal Wi-Fi', 'numeric');
      $this->checkAndUpdateCmd('wifi_strength', $_state['wifi_strength']);
    }
    if (isset($_state['monitoring'])) {
      $info = $this->addInfo('monitoring', 'Surveillance', 'binary', '', '', 1);
      $this->linkAction($info, 'monitoring_on', 'Activer la surveillance', 'other', '');
      $this->linkAction($info, 'monitoring_off', 'Désactiver la surveillance', 'other', '');
      $this->checkAndUpdateCmd('monitoring', $_state['monitoring'] == 'on' ? 1 : 0);
    }
    // Caméra extérieure : éclairage on, off ou auto
    if (isset($_state['floodlight'])) {
      $this->addInfo('floodlight', 'Éclairage', 'string');
      $this->addAction('floodlight_on', 'Éclairage allumé');
      $this->addAction('floodlight_off', 'Éclairage éteint');
      $this->addAction('floodlight_auto', 'Éclairage automatique');
      $this->checkAndUpdateCmd('floodlight', $_state['floodlight']);
    }
    // L'adresse de la caméra change à son redémarrage ; la commande ne contient que celle du relais
    if (!empty($_state['vpn_url'])) {
      $cmd = $this->addInfo('snapshot_url', 'Adresse de la capture', 'string', '', 'CAMERA_URL');
      // L'image remplace le lien dans le widget : on masque la commande une seule fois
      if ($cmd->getConfiguration('netatmoHidden', 0) == 0) {
        $cmd->setIsVisible(0);
        $cmd->setConfiguration('netatmoHidden', 1);
        $cmd->save();
      }
      cache::set(self::CAMERA_URL_KEY . $this->getId(), $_state['vpn_url'], 0);
      $this->checkAndUpdateCmd('snapshot_url', self::RELAY . $this->getId() . '&file=live%2Fsnapshot_720.jpg');
    }
    if ($_type == 'NACamDoorTag') {
      $this->addInfo('open', 'Ouvert', 'binary', '', '', 1);
      if (isset($_state['status']) && in_array($_state['status'], array('open', 'closed'))) {
        $this->checkAndUpdateCmd('open', $_state['status'] == 'open' ? 1 : 0);
      }
    }
    if ($_type == 'NIS' && isset($_state['status'])) {
      $this->addInfo('siren_status', 'État de la sirène', 'string');
      $this->checkAndUpdateCmd('siren_status', $_state['status']);
    }
    if ($_type == 'NDB') {
      $this->addInfo('last_call', 'Dernier appel', 'string');
      $this->addInfo('last_call_date', 'Date du dernier appel', 'string');
    }
    // Les alarmes des détecteurs arrivent par les événements
    if ($_type == 'NSD') {
      $this->addInfo('smoke', 'Fumée détectée', 'binary', '', 'SMOKE', 1);
    }
    if ($_type == 'NCO') {
      $this->addInfo('co_alarm', 'Monoxyde de carbone détecté', 'binary', '', '', 1);
    }
    if (isset($_state['battery_state']) && array_key_exists($_state['battery_state'], self::BATTERY_STATES)) {
      $this->batteryStatus(self::BATTERY_STATES[$_state['battery_state']]);
    }
  }

  /* Icône par type de module (core/img/<nom>.svg) */
  const TYPE_IMAGES = array(
    'NAMain' => 'station', 'NAModule1' => 'outdoor', 'NAModule2' => 'wind', 'NAModule3' => 'rain', 'NAModule4' => 'indoor',
    'NHC' => 'homecoach',
    'NLPO' => 'contactor', 'NLC' => 'cable', 'NLPC' => 'meter', 'NLPS' => 'meter',
    'NACamera' => 'camera', 'NPC' => 'camera', 'NOC' => 'camera_outdoor', 'NDB' => 'doorbell', 'NSD' => 'smoke', 'NCO' => 'co',
    'NACamDoorTag' => 'door', 'NIS' => 'siren'
  );
  /* Icône par défaut de chaque famille */
  const FAMILY_IMAGES = array(
    'weather' => 'station', 'homecoach' => 'homecoach', 'home' => 'heating', 'room' => 'room',
    'persons' => 'persons', 'status' => 'status', 'security' => 'camera'
  );

  /** Catégories Jeedom par défaut, selon la famille et l'appareil */
  private function defaultCategories() {
    switch ($this->getConfiguration('family')) {
      case 'home':
      case 'room':
        return array('heating');
      case 'security':
      case 'persons':
        return array('security');
      case 'module':
        $image = $this->getImageName();
        $categories = array(($image == 'light') ? 'light' : (($image == 'shutter') ? 'opening' : (($image == 'fan') ? 'automatism' : 'energy')));
        if (in_array($this->getConfiguration('appliance_type'), array('radiator', 'water_heater'))) {
          $categories[] = 'heating';
        }
        return $categories;
      default:
        // Météo, qualité de l'air, état du plugin : Jeedom n'a pas de catégorie météo
        return array('default');
    }
  }

  /** Attribue les catégories une seule fois : un choix fait ensuite dans Jeedom est conservé */
  public static function applyCategories() {
    foreach (eqLogic::byType('netatmoconnect') as $eqLogic) {
      if ($eqLogic->getConfiguration('categorized') == 1 || $eqLogic->getConfiguration('family') == '') {
        continue;
      }
      $hasCategory = false;
      foreach ((array) $eqLogic->getCategory() as $value) {
        $hasCategory = $hasCategory || $value == 1;
      }
      if (!$hasCategory) {
        foreach ($eqLogic->defaultCategories() as $category) {
          $eqLogic->setCategory($category, 1);
        }
      }
      $eqLogic->setConfiguration('categorized', 1);
      $eqLogic->save(true);
    }
  }

  /** Icône de l'équipement : image personnalisée, sinon selon le type d'appareil */
  public function getImage() {
    if ($this->getCustomImage() !== null) {
      return parent::getImage();
    }
    $path = 'plugins/netatmoconnect/core/img/' . $this->getImageName() . '.svg';
    return file_exists(__DIR__ . '/../../../../' . $path) ? $path : parent::getImage();
  }

  private function getImageName() {
    $type = $this->getConfiguration('type');
    if (isset(self::TYPE_IMAGES[$type])) {
      return self::TYPE_IMAGES[$type];
    }
    $family = $this->getConfiguration('family');
    if ($family == 'room' && $this->getConfiguration('clim') == 1) {
      return 'clim';
    }
    if ($family != 'module') {
      return isset(self::FAMILY_IMAGES[$family]) ? self::FAMILY_IMAGES[$family] : '';
    }
    // Home + Control : selon les commandes créées par la synchronisation
    if (is_object($this->getCmd('info', 'position'))) {
      return 'shutter';
    }
    if (is_object($this->getCmd('info', 'fan_speed'))) {
      return 'fan';
    }
    if (in_array($type, self::LIGHT_TYPES) || is_object($this->getCmd('info', 'brightness'))) {
      return 'light';
    }
    return is_object($this->getCmd('info', 'state')) ? 'plug' : 'meter';
  }

  /** Widget : thermostat pour le chauffage, image pour les caméras */
  public function toHtml($_version = 'dashboard') {
    if (in_array($this->getConfiguration('family'), array('room', 'home'))) {
      return $this->heatingHtml($_version);
    }
    if (in_array($this->getConfiguration('family'), array('weather', 'homecoach'))) {
      return $this->weatherHtml($_version);
    }
    if ($this->getConfiguration('type') == 'NDB') {
      return $this->doorbellHtml($_version);
    }
    if (is_object($this->getCmd('info', 'snapshot_url'))) {
      return $this->cameraHtml($_version);
    }
    if ($this->getConfiguration('family') == 'persons') {
      return $this->personsHtml($_version);
    }
    if ($this->getConfiguration('family') == 'status') {
      return $this->statusHtml($_version);
    }
    $kind = $this->deviceKind();
    if ($kind != '') {
      return $this->deviceHtml($_version, $kind);
    }
    // Éclairages et volets, puis prises, contacteurs, sorties de câble et compteurs
    if ($this->getConfiguration('family') == 'module' && in_array($this->getImageName(), array('light', 'shutter'))) {
      return $this->lightShutterHtml($_version);
    }
    if ($this->getConfiguration('family') == 'module' && in_array($this->getImageName(), array('plug', 'contactor', 'cable', 'meter'))) {
      return $this->plugHtml($_version);
    }
    if (in_array($this->getConfiguration('type'), array('NSD', 'NCO'))) {
      return $this->detectorHtml($_version);
    }
    return parent::toHtml($_version);
  }

  /** Widget État Netatmo : disponibilité de l'API et dernière actualisation */
  private function statusHtml($_version) {
    $replace = $this->preToHtml($_version);
    if (!is_array($replace)) {
      return $replace;
    }
    return $this->widgetHtml($_version, $replace, 'status', 'netatmoStatus', $this->widgetData($_version));
  }

  /** Widget éclairage ou volet */
  private function lightShutterHtml($_version) {
    $replace = $this->preToHtml($_version);
    if (!is_array($replace)) {
      return $replace;
    }
    $data = $this->widgetData($_version);
    $data['kind'] = $this->getImageName();
    return $this->widgetHtml($_version, $replace, 'lightShutter', 'netatmoLightShutter', $data);
  }

  /** Ventilation, capteur d'ouverture ou sirène ; vide pour les autres équipements */
  private function deviceKind() {
    if ($this->getConfiguration('family') == 'module') {
      return ($this->getImageName() == 'fan') ? 'fan' : '';
    }
    $kinds = array('NACamDoorTag' => 'door', 'NIS' => 'siren');
    $type = $this->getConfiguration('type');
    return isset($kinds[$type]) ? $kinds[$type] : '';
  }

  /** Widget ventilation, capteur d'ouverture ou sirène */
  private function deviceHtml($_version, $_kind) {
    $replace = $this->preToHtml($_version);
    if (!is_array($replace)) {
      return $replace;
    }
    $data = array_merge($this->widgetData($_version), array(
      'eqId' => intval($this->getId()),
      'name' => $this->getName(),
      'kind' => $_kind
    ));
    return $this->widgetHtml($_version, $replace, array('eventsList', 'device'), 'netatmoDevice', $data);
  }

  /** Widget sonnette : image sans direct (WebRTC), dernier appel, événements */
  private function doorbellHtml($_version) {
    $replace = $this->preToHtml($_version);
    if (!is_array($replace)) {
      return $replace;
    }
    if ($this->getDisplay('width', 'auto') == 'auto') {
      $replace['#width#'] = '280px';
    }
    $data = array_merge($this->widgetData($_version), array('eqId' => intval($this->getId()), 'name' => $this->getName()));
    return $this->widgetHtml($_version, $replace, array('eventsList', 'doorbell'), 'netatmoDoorbell', $data);
  }

  /** Widget prise : état, puissance, marche/arrêt */
  private function plugHtml($_version) {
    $replace = $this->preToHtml($_version);
    if (!is_array($replace)) {
      return $replace;
    }
    $data = $this->widgetData($_version);
    $data['appliance'] = $this->getConfiguration('appliance_type');
    return $this->widgetHtml($_version, $replace, 'plug', 'netatmoPlug', $data);
  }

  /** Widget Personnes : photo, présence et dernier passage de chaque personne */
  private function personsHtml($_version) {
    $replace = $this->preToHtml($_version);
    if (!is_array($replace)) {
      return $replace;
    }
    $data = $this->widgetData($_version);
    $data['persons'] = array();
    foreach ($this->getCmd('info') as $cmd) {
      if (strpos($cmd->getLogicalId(), 'person_') !== 0) {
        continue;
      }
      $id = substr($cmd->getLogicalId(), 7);
      $data['persons'][] = array(
        'name' => $cmd->getName(),
        'key' => 'person_' . $id,
        'seen' => 'seen_' . $id,
        'image' => ($this->getFaceUrl($id) == '') ? '' : self::RELAY . $this->getId() . '&person=' . rawurlencode($id)
      );
    }
    return $this->widgetHtml($_version, $replace, 'persons', 'netatmoPersons', $data);
  }

  /** Widget détecteur de fumée ou de CO : état d'alarme, communication, événements */
  private function detectorHtml($_version) {
    $replace = $this->preToHtml($_version);
    if (!is_array($replace)) {
      return $replace;
    }
    $data = array_merge($this->widgetData($_version), array(
      'eqId' => intval($this->getId()),
      'name' => $this->getName(),
      'kind' => ($this->getConfiguration('type') == 'NCO') ? 'co' : 'smoke'
    ));
    return $this->widgetHtml($_version, $replace, array('eventsList', 'detector'), 'netatmoDetector', $data);
  }

  /** Widget caméra : image et direct, surveillance, éclairage, dernier événement */
  private function cameraHtml($_version) {
    $replace = $this->preToHtml($_version);
    if (!is_array($replace)) {
      return $replace;
    }
    // Largeur par défaut plus grande qu'un widget standard, tant qu'elle n'a pas été réglée
    if ($this->getDisplay('width', 'auto') == 'auto') {
      $replace['#width#'] = '320px';
    }
    $data = array_merge($this->widgetData($_version), array(
      'eqId' => intval($this->getId()),
      'name' => $this->getName(),
      // Indoor Camera Advance (NPC) : direct WebRTC, non ouvert aux applications tierces
      'live' => $this->getConfiguration('type') != 'NPC',
      'text' => array('unavailable' => __('Image indisponible', __FILE__), 'noLive' => __('Direct indisponible, retour aux images', __FILE__))
    ));
    return $this->widgetHtml($_version, $replace, array('camera', 'eventsList', 'cameraWidget'), 'netatmoCameraWidget', $data);
  }

  /** Commandes de l'équipement pour les widgets : infos (id, valeur, date) et actions (id) */
  private function widgetData($_version) {
    $data = array('info' => array(), 'action' => array(), 'mobile' => jeedom::versionAlias($_version) == 'mobile');
    foreach ($this->getCmd() as $cmd) {
      if ($cmd->getType() == 'info') {
        $data['info'][$cmd->getLogicalId()] = array('id' => intval($cmd->getId()), 'value' => $cmd->execCmd(), 'date' => $cmd->getCollectDate(), 'history' => $cmd->getIsHistorized() == 1);
      } else {
        $data['action'][$cmd->getLogicalId()] = intval($cmd->getId());
      }
    }
    return $data;
  }

  /** Widget JavaScript (desktop/js/<fichier>.js) dans le cadre standard de Jeedom, bureau et mobile */
  private function widgetHtml($_version, $_replace, $_scripts, $_object, $_data) {
    $version = jeedom::versionAlias($_version);
    $id = 'netatmoW' . $this->getId() . '_' . mt_rand();
    $classes = array('heating' => 'nh', 'weather' => 'nw', 'cameraWidget' => 'nc', 'detector' => 'nd', 'persons' => 'np', 'plug' => 'np2', 'status' => 'ns', 'lightShutter' => 'nl', 'device' => 'ng', 'doorbell' => 'nb');
    $scripts = (array) $_scripts;
    $code = '';
    foreach ($scripts as $script) {
      $code .= file_get_contents(__DIR__ . '/../../desktop/js/' . $script . '.js') . "\n";
    }
    $main = end($scripts);
    $_replace['#cmd#'] = '<div class="' . (isset($classes[$main]) ? $classes[$main] : '') . '" id="' . $id . '"></div><script>' . $code
      . $_object . '.init(' . json_encode($id) . ', ' . json_encode($_data, JSON_HEX_TAG | JSON_HEX_AMP) . ')</script>';
    $_replace['#eqLogic_class#'] = 'eqLogic_layout_default';
    return $this->postToHtml($_version, template_replace($_replace, getTemplate('core', $version, 'eqLogic')));
  }

  /** Widget météo : extérieur, intérieur, vent ou pluie selon le module */
  private function weatherHtml($_version) {
    $replace = $this->preToHtml($_version);
    if (!is_array($replace)) {
      return $replace;
    }
    $data = $this->widgetData($_version);
    $kinds = array('NAModule1' => 'outdoor', 'NAModule2' => 'wind', 'NAModule3' => 'rain');
    $type = $this->getConfiguration('type');
    $data['kind'] = isset($kinds[$type]) ? $kinds[$type] : 'indoor';
    return $this->widgetHtml($_version, $replace, 'weather', 'netatmoWeather', $data);
  }

  /** Widget chauffage : thermostat, climatisation, fil pilote ou maison */
  private function heatingHtml($_version) {
    $replace = $this->preToHtml($_version);
    if (!is_array($replace)) {
      return $replace;
    }
    $data = array_merge($this->widgetData($_version), array('min' => 7, 'max' => 30, 'schedules' => array()));
    if ($this->getConfiguration('family') == 'home') {
      $data['kind'] = 'home';
      $cmd = $this->getCmd('action', 'set_schedule');
      if (is_object($cmd)) {
        foreach (explode(';', (string) $cmd->getConfiguration('listValue')) as $item) {
          $parts = explode('|', $item, 2);
          if (count($parts) == 2) {
            $data['schedules'][] = array('id' => $parts[0], 'label' => $parts[1]);
          }
        }
      }
    } elseif (isset($data['info']['fp_mode']) && !isset($data['info']['temperature'])) {
      $data['kind'] = 'filpilote';
    } else {
      $data['kind'] = ($this->getConfiguration('clim') == 1) ? 'clim' : 'thermostat';
      $slider = $this->getCmd('action', 'set_setpoint');
      if (is_object($slider)) {
        $data['min'] = floatval($slider->getConfiguration('minValue', 7));
        $data['max'] = floatval($slider->getConfiguration('maxValue', 30));
      }
    }
    return $this->widgetHtml($_version, $replace, 'heating', 'netatmoHeating', $data);
  }

  /** Présence des personnes reconnues par les caméras : un équipement par maison */
  private static function updatePersons($_home, $_status, $_create) {
    $known = array();
    $faces = array();
    foreach (isset($_home['persons']) ? $_home['persons'] : array() as $person) {
      // Les visages non nommés n'ont pas de pseudo
      if (!empty($person['pseudo'])) {
        $known[$person['id']] = $person['pseudo'];
        if (!empty($person['url'])) {
          $faces[$person['id']] = $person['url'];
        }
      }
    }
    if (count($known) == 0) {
      return;
    }
    $eqLogic = self::findOrCreate('persons_' . $_home['id'], self::firstOf($_home, array('name', 'id')) . ' - Personnes', array(
      'family' => 'persons',
      'home_id' => $_home['id']
    ), $_create);
    if (!is_object($eqLogic) || !$eqLogic->getIsEnable()) {
      return;
    }
    $eqLogic->addAction('refresh', 'Rafraîchir');
    cache::set(self::FACES_KEY . $eqLogic->getId(), json_encode($faces), 0);
    $states = array();
    foreach (isset($_status['persons']) ? $_status['persons'] : array() as $person) {
      $states[$person['id']] = $person;
    }
    foreach ($known as $id => $pseudo) {
      try {
        $eqLogic->addInfo('person_' . $id, $pseudo, 'binary', '', 'PRESENCE', 1);
      } catch (Exception $e) {
        // Deux personnes du même nom : le nom de commande doit être unique
        $eqLogic->addInfo('person_' . $id, $pseudo . ' ' . substr($id, -4), 'binary', '', 'PRESENCE', 1);
      }
      if (isset($states[$id]['out_of_sight'])) {
        $eqLogic->checkAndUpdateCmd('person_' . $id, $states[$id]['out_of_sight'] ? 0 : 1);
      }
      if (!empty($states[$id]['last_seen'])) {
        try {
          $eqLogic->addInfo('seen_' . $id, $pseudo . ' dernier passage', 'string');
        } catch (Exception $e) {
          $eqLogic->addInfo('seen_' . $id, $pseudo . ' ' . substr($id, -4) . ' dernier passage', 'string');
        }
        $eqLogic->checkAndUpdateCmd('seen_' . $id, date('Y-m-d H:i:s', $states[$id]['last_seen']));
      }
    }
  }

  /** Derniers événements de la maison (mouvement, personne, fumée, CO, ouverture...) */
  private static function updateEvents($_home) {
    try {
      $data = netatmoconnectApi::get('api/getevents', array('home_id' => $_home['id'], 'size' => 30));
    } catch (Exception $e) {
      // Sans les événements, l'état des modules reste valable
      $message = self::firstOf($_home, array('name', 'id')) . ' (événements) : ' . $e->getMessage();
      log::add('netatmoconnect', 'warning', $message);
      self::$_warnings[] = $message;
      return;
    }
    $events = isset($data['body']['home']['events']) ? $data['body']['home']['events'] : array();
    self::storeRecentEvents($events);
    $cache = cache::byKey(self::EVENTS_KEY . $_home['id']);
    $last = intval($cache->getValue(0));
    $newest = $last;
    // Du plus ancien au plus récent, pour finir sur l'état actuel
    foreach (array_reverse($events) as $event) {
      if (empty($event['module_id']) || !isset($event['time']) || $event['time'] <= $last) {
        continue;
      }
      $newest = max($newest, $event['time']);
      $eqLogic = eqLogic::byLogicalId('module_' . $event['module_id'], 'netatmoconnect');
      if (is_object($eqLogic) && $eqLogic->getIsEnable() && $eqLogic->getConfiguration('family') == 'security') {
        $eqLogic->applyEvent($event);
      }
    }
    cache::set(self::EVENTS_KEY . $_home['id'], $newest, 0);
  }

  /** Complète la liste des widgets, type par type. Les alarmes passées ne sont pas rejouées : aucune commande n'est modifiée. */
  private static function updateEventsHistory($_home, $_types) {
    foreach (array_intersect(self::HISTORY_TYPES, $_types) as $type) {
      $key = self::HISTORY_KEY . $_home['id'] . '::' . $type;
      // 30 s de tolérance sur l'heure de passage du cron
      if (time() - intval(cache::byKey($key)->getValue(0)) < self::HISTORY_INTERVAL - 30) {
        continue;
      }
      try {
        $data = netatmoconnectApi::get('api/getevents', array('home_id' => $_home['id'], 'device_types' => $type, 'size' => 30));
        self::storeRecentEvents(isset($data['body']['home']['events']) ? $data['body']['home']['events'] : array());
        cache::set($key, time(), 0);
      } catch (Exception $e) {
        // Erreurs 503 passagères fréquentes : nouvel essai au prochain cycle
        log::add('netatmoconnect', 'info', $type . ' (historique des événements) : ' . $e->getMessage());
        if ($e instanceof netatmoconnectUnavailable && $e->rateLimited) {
          return;
        }
      }
    }
  }

  /** Garde les derniers événements de chaque module, fusionnés avec ceux déjà connus */
  private static function storeRecentEvents($_events) {
    $byModule = array();
    foreach ($_events as $event) {
      if (empty($event['module_id']) || !isset($event['time'])) {
        continue;
      }
      // Caméra extérieure : vignette et image sont dans le premier sous-événement
      $sub = !empty($event['subevents'][0]) ? $event['subevents'][0] : array();
      $media = isset($event['snapshot']) ? $event : $sub;
      $message = !empty($event['message']) ? $event['message'] : (!empty($sub['message']) ? $sub['message'] : $event['type']);
      $byModule[$event['module_id']][] = array(
        'id' => isset($event['id']) ? $event['id'] : (string) $event['time'],
        'time' => intval($event['time']),
        'type' => $event['type'],
        'message' => trim(strip_tags($message)),
        'vignette' => isset($media['vignette']['url']) ? $media['vignette']['url'] : '',
        'snapshot' => isset($media['snapshot']['url']) ? $media['snapshot']['url'] : '',
        'expires' => isset($media['snapshot']['expires_at']) ? intval($media['snapshot']['expires_at']) : 0
      );
    }
    foreach ($byModule as $moduleId => $list) {
      $eqLogic = eqLogic::byLogicalId('module_' . $moduleId, 'netatmoconnect');
      if (!is_object($eqLogic)) {
        continue;
      }
      $merged = array();
      foreach (array_merge($list, $eqLogic->getRecentEvents(false)) as $event) {
        if (!isset($merged[$event['id']])) {
          $merged[$event['id']] = $event;
        }
      }
      usort($merged, function ($a, $b) {
        return $b['time'] - $a['time'];
      });
      cache::set(self::RECENT_EVENTS_KEY . $eqLogic->getId(), json_encode(array_slice($merged, 0, self::RECENT_EVENTS_MAX)), 0);
    }
  }

  /** Adresse Netatmo de la caméra, réservée au relais (core/php/stream.php) */
  public function getCameraUrl() {
    return (string) cache::byKey(self::CAMERA_URL_KEY . $this->getId())->getValue('');
  }

  /** Adresse Netatmo de l'image d'un événement ('vignette' ou 'snapshot'), vide si absente, expirée ou hors Netatmo */
  public function getEventImageUrl($_eventId, $_image) {
    foreach ($this->getRecentEvents(false) as $event) {
      if ($event['id'] === $_eventId) {
        return self::eventImage($event, $_image);
      }
    }
    return '';
  }

  private static function eventImage($_event, $_image) {
    if (!in_array($_image, array('vignette', 'snapshot')) || ($_event['expires'] > 0 && $_event['expires'] < time())) {
      return '';
    }
    return self::trustedUrl($_event[$_image]);
  }

  /** Adresse d'image si elle est bien chez Netatmo ; une caméra déconnectée renvoie un hôte fictif */
  private static function trustedUrl($_url) {
    $host = (string) parse_url($_url, PHP_URL_HOST);
    $trusted = preg_match('/\.netatmo\.(net|com)$/D', $host) || $host == 'netatmocameraimage.blob.core.windows.net';
    return ($trusted && parse_url($_url, PHP_URL_SCHEME) == 'https') ? $_url : '';
  }

  /** Photo d'une personne reconnue, réservée au relais ; vide si absente */
  public function getFaceUrl($_personId) {
    $faces = json_decode((string) cache::byKey(self::FACES_KEY . $this->getId())->getValue('[]'), true);
    return (is_array($faces) && isset($faces[$_personId])) ? self::trustedUrl($faces[$_personId]) : '';
  }

  /** Derniers événements du module ; $_forDisplay : images remplacées par leur adresse dans le relais, sans les expirées (24 h) */
  public function getRecentEvents($_forDisplay = true) {
    $list = json_decode((string) cache::byKey(self::RECENT_EVENTS_KEY . $this->getId())->getValue('[]'), true);
    if (!is_array($list)) {
      return array();
    }
    if ($_forDisplay) {
      foreach ($list as &$event) {
        foreach (array('vignette', 'snapshot') as $image) {
          $event[$image] = (self::eventImage($event, $image) == '') ? '' : self::RELAY . $this->getId() . '&event=' . rawurlencode($event['id']) . '&img=' . $image;
        }
      }
    }
    return $list;
  }

  public function applyEvent($_event) {
    $date = date('Y-m-d H:i:s', $_event['time']);
    $message = isset($_event['message']) ? $_event['message'] : '';
    // Caméra extérieure : le détail (humain, animal, véhicule) est dans les sous-événements
    if ($message == '' && !empty($_event['subevents'][0]['message'])) {
      $message = $_event['subevents'][0]['message'];
    }
    $message = trim(strip_tags($message));
    $this->checkAndUpdateCmd('last_event', ($message != '') ? $message : $_event['type'], $date);
    $this->checkAndUpdateCmd('last_event_date', $date, $date);
    // Sonnette : appel reçu, manqué ou accepté
    $calls = array('incoming_call' => 'Appel reçu', 'missed_call' => 'Appel manqué', 'accepted_call' => 'Appel accepté');
    if (isset($calls[$_event['type']])) {
      $this->checkAndUpdateCmd('last_call', $calls[$_event['type']], $date);
      $this->checkAndUpdateCmd('last_call_date', $date, $date);
    }
    if (!isset($_event['sub_type'])) {
      return;
    }
    // Fumée : 1 détectée, 0 dissipée. CO : 0 normal, au-delà pré-alarme ou alarme.
    if ($_event['type'] == 'smoke') {
      $this->checkAndUpdateCmd('smoke', intval($_event['sub_type']) == 1 ? 1 : 0, $date);
    }
    if ($_event['type'] == 'co_detected') {
      $this->checkAndUpdateCmd('co_alarm', intval($_event['sub_type']) > 0 ? 1 : 0, $date);
    }
  }

  public function updateControls($_type, $_state) {
    $this->addInfo('reachable', 'Joignable', 'binary');
    $this->addAction('refresh', 'Rafraîchir');
    if (isset($_state['reachable'])) {
      $this->checkAndUpdateCmd('reachable', $_state['reachable'] ? 1 : 0);
    }
    $kind = in_array($_type, self::LIGHT_TYPES) ? 'LIGHT' : 'ENERGY';

    if (isset($_state['on'])) {
      $info = $this->addInfo('state', 'Etat', 'binary', '', $kind . '_STATE');
      $this->linkAction($info, 'on', 'Allumer', 'other', $kind . '_ON');
      $this->linkAction($info, 'off', 'Eteindre', 'other', $kind . '_OFF');
      $this->checkAndUpdateCmd('state', $_state['on'] ? 1 : 0);
    }
    if (isset($_state['brightness'])) {
      $info = $this->addInfo('brightness', 'Luminosité', 'numeric', '%', 'LIGHT_BRIGHTNESS');
      $this->linkAction($info, 'set_brightness', 'Régler la luminosité', 'slider', 'LIGHT_SLIDER');
      $this->checkAndUpdateCmd('brightness', $_state['brightness']);
    }
    if (isset($_state['target_position']) || isset($_state['current_position'])) {
      $info = $this->addInfo('position', 'Position', 'numeric', '%', 'FLAP_STATE');
      $this->addAction('shutter_up', 'Ouvrir', 'other', 'FLAP_UP');
      $this->addAction('shutter_down', 'Fermer', 'other', 'FLAP_DOWN');
      $this->addAction('shutter_stop', 'Stop', 'other', 'FLAP_STOP');
      // Un pas de 100 signale un volet sans positionnement intermédiaire
      $step = isset($_state['target_position:step']) ? $_state['target_position:step'] : (isset($_state['target_position_step']) ? $_state['target_position_step'] : 1);
      if ($step < 100) {
        $this->linkAction($info, 'set_position', 'Régler la position', 'slider', 'FLAP_SLIDER');
      }
      // Hors de 0-100 : position inconnue
      if (isset($_state['current_position']) && $_state['current_position'] >= 0 && $_state['current_position'] <= 100) {
        $this->checkAndUpdateCmd('position', $_state['current_position']);
      }
    }
    if (isset($_state['fan_speed'])) {
      $this->addInfo('fan_speed', 'Vitesse de ventilation', 'numeric');
      $this->addAction('fan_1', 'Ventilation vitesse 1');
      $this->addAction('fan_2', 'Ventilation vitesse 2');
      $this->checkAndUpdateCmd('fan_speed', $_state['fan_speed']);
    }
    if (isset($_state['power'])) {
      $this->addInfo('power', 'Puissance', 'numeric', 'W', 'POWER', 1);
      $this->checkAndUpdateCmd('power', $_state['power']);
    }
    if (isset($_state['battery_state']) && array_key_exists($_state['battery_state'], self::BATTERY_STATES)) {
      $this->batteryStatus(self::BATTERY_STATES[$_state['battery_state']]);
    }
  }

  /** Action liée à une commande info (état affiché par le widget) */
  private function linkAction($_info, $_logicalId, $_name, $_subType, $_generic) {
    $cmd = $this->addAction($_logicalId, $_name, $_subType, $_generic);
    if ($cmd->getValue() != $_info->getId()) {
      $cmd->setValue($_info->getId());
      if ($_subType == 'slider') {
        $cmd->setConfiguration('minValue', 0);
        $cmd->setConfiguration('maxValue', 100);
      }
      $cmd->save();
    }
  }

  public function setModuleState($_values) {
    $module = array_merge(array('id' => $this->getConfiguration('module_id')), $_values);
    if ($this->getConfiguration('bridge') != '') {
      $module['bridge'] = $this->getConfiguration('bridge');
    }
    netatmoconnectApi::postJson('api/setstate', array('home' => array('id' => $this->getConfiguration('home_id'), 'modules' => array($module))));
  }

  private static function updateHome($_home, $_create) {
    $homeName = self::firstOf($_home, array('name', 'id'));
    $eqLogic = self::findOrCreate('home_' . $_home['id'], $homeName . ' - Chauffage', array('family' => 'home', 'home_id' => $_home['id']), $_create);
    if (!is_object($eqLogic) || !$eqLogic->getIsEnable()) {
      return;
    }
    $eqLogic->addInfo('therm_mode', 'Mode', 'string');
    $eqLogic->addInfo('schedule', 'Planning actif', 'string');
    // Maisons avec climatisation : chauffage, climatisation ou automatique
    if (isset($_home['temperature_control_mode'])) {
      $mode = $_home['temperature_control_mode'];
      $eqLogic->addInfo('control_mode', 'Mode chauffage / climatisation', 'string');
      $eqLogic->checkAndUpdateCmd('control_mode', isset(self::CONTROL_MODES[$mode]) ? self::CONTROL_MODES[$mode] : $mode);
    }
    $eqLogic->addAction('home_schedule', 'Mode planning');
    $eqLogic->addAction('home_away', 'Mode absent');
    $eqLogic->addAction('home_hg', 'Mode hors-gel');
    $eqLogic->addAction('refresh', 'Rafraîchir');

    $list = array();
    $selected = '';
    foreach (isset($_home['schedules']) ? $_home['schedules'] : array() as $schedule) {
      if (isset($schedule['type']) && $schedule['type'] != 'therm') {
        continue;
      }
      $label = str_replace(array('|', ';'), ' ', self::firstOf($schedule, array('name', 'id')));
      $list[] = $schedule['id'] . '|' . $label;
      if (!empty($schedule['selected'])) {
        $selected = $label;
      }
    }
    $cmd = $eqLogic->addAction('set_schedule', 'Choisir le planning', 'select');
    if ($cmd->getConfiguration('listValue') != implode(';', $list)) {
      $cmd->setConfiguration('listValue', implode(';', $list));
      $cmd->save();
    }
    if (isset($_home['therm_mode'])) {
      $eqLogic->checkAndUpdateCmd('therm_mode', $_home['therm_mode']);
    }
    $eqLogic->checkAndUpdateCmd('schedule', $selected);
  }

  /** Mode fil pilote de la pièce : valeur Netatmo => [action, libellé] */
  const FIL_PILOTE_MODES = array(
    'comfort' => array('fp_comfort', 'Confort'),
    'away' => array('fp_away', 'Eco'),
    'frost_guard' => array('fp_frost_guard', 'Hors-gel'),
    'stand_by' => array('fp_stand_by', 'Arrêt')
  );

  public function updateFilPilote($_state) {
    $this->addInfo('fp_mode', 'Mode fil pilote', 'string', '', 'THERMOSTAT_MODE');
    $this->addInfo('setpoint_mode', 'Mode de consigne', 'string');
    foreach (self::FIL_PILOTE_MODES as $mode) {
      $this->addAction($mode[0], $mode[1]);
    }
    $this->addAction('room_home', 'Suivre le planning');
    $this->addAction('refresh', 'Rafraîchir');
    $value = $_state['therm_setpoint_fp'];
    $this->checkAndUpdateCmd('fp_mode', isset(self::FIL_PILOTE_MODES[$value]) ? self::FIL_PILOTE_MODES[$value][1] : $value);
    if (isset($_state['therm_setpoint_mode'])) {
      $this->checkAndUpdateCmd('setpoint_mode', $_state['therm_setpoint_mode']);
    }
  }

  /** Netatmo n'accepte le mode fil pilote que comme consigne manuelle, avec une fin */
  public function setFilPilote($_mode) {
    $room = array('id' => $this->getConfiguration('room_id'));
    if ($_mode == 'stand_by') {
      // Comme l'application Netatmo : l'arrêt est un mode de la pièce, sans durée
      $room['therm_setpoint_mode'] = 'off';
    } else {
      $minutes = intval(config::byKey('manual_duration', 'netatmoconnect', 180));
      $room['therm_setpoint_mode'] = 'manual';
      $room['therm_setpoint_fp'] = $_mode;
      $room['therm_setpoint_end_time'] = time() + max(5, $minutes ?: 180) * 60;
    }
    netatmoconnectApi::postJson('api/setstate', array('home' => array('id' => $this->getConfiguration('home_id'), 'rooms' => array($room))));
  }

  /** Pièce climatisée : les champs de consigne dépendent du mode de la maison (therm_ ou cooling_) */
  public function updateClim($_state, $_fans, $_controlMode) {
    if ($this->getConfiguration('clim') != 1 || $this->getConfiguration('control_mode') != $_controlMode) {
      $this->setConfiguration('clim', 1);
      $this->setConfiguration('control_mode', $_controlMode);
      $this->save();
    }
    $prefix = ($_controlMode == 'cooling') ? 'cooling' : 'therm';
    $this->addInfo('reachable', 'Joignable', 'binary');
    $this->addInfo('temperature', 'Température', 'numeric', '°C', 'THERMOSTAT_TEMPERATURE', 1);
    $this->addInfo('humidity', 'Humidité', 'numeric', '%', 'HUMIDITY', 1);
    $setpoint = $this->addInfo('setpoint', 'Consigne', 'numeric', '°C', 'THERMOSTAT_SETPOINT', 1);
    $this->addInfo('setpoint_mode', 'Mode de consigne', 'string', '', 'THERMOSTAT_MODE');
    $this->addInfo('control_mode', 'Fonctionnement', 'string');
    $slider = $this->addAction('set_setpoint', 'Régler la consigne', 'slider', 'THERMOSTAT_SET_SETPOINT');
    if ($slider->getValue() != $setpoint->getId()) {
      $slider->setValue($setpoint->getId());
      $slider->setUnite('°C');
      $slider->setConfiguration('minValue', 16);
      $slider->setConfiguration('maxValue', 30);
      $slider->save();
    }
    $this->addAction('room_home', 'Suivre le planning');
    $this->addAction('room_off', 'Éteindre');
    $this->addAction('refresh', 'Rafraîchir');

    $this->checkAndUpdateCmd('control_mode', isset(self::CONTROL_MODES[$_controlMode]) ? self::CONTROL_MODES[$_controlMode] : $_controlMode);
    if (isset($_state['reachable'])) {
      $this->checkAndUpdateCmd('reachable', $_state['reachable'] ? 1 : 0);
    }
    if (isset($_state['therm_measured_temperature'])) {
      $this->checkAndUpdateCmd('temperature', $_state['therm_measured_temperature']);
    }
    if (isset($_state['humidity'])) {
      $this->checkAndUpdateCmd('humidity', $_state['humidity']);
    }
    // Consigne vide quand le planning arrête la climatisation : on garde la dernière valeur (historique), marquée inactive
    $this->addInfo('setpoint_active', 'Consigne active', 'binary');
    $this->checkAndUpdateCmd('setpoint_active', isset($_state[$prefix . '_setpoint_temperature']) ? 1 : 0);
    if (isset($_state[$prefix . '_setpoint_temperature'])) {
      $this->checkAndUpdateCmd('setpoint', $_state[$prefix . '_setpoint_temperature']);
    }
    if (isset($_state[$prefix . '_setpoint_mode'])) {
      $this->checkAndUpdateCmd('setpoint_mode', $_state[$prefix . '_setpoint_mode']);
    }
    foreach ($_fans as $fan) {
      if (isset($fan['fan_speed'])) {
        $this->addInfo('fan_speed', 'Vitesse de ventilation', 'numeric');
        $this->checkAndUpdateCmd('fan_speed', $fan['fan_speed']);
      }
      if (isset($fan['fan_mode'])) {
        $this->addInfo('fan_mode', 'Mode de ventilation', 'string');
        $this->checkAndUpdateCmd('fan_mode', $fan['fan_mode']);
      }
    }
  }

  private static function updateRooms($_home, $_status, $_types, $_create) {
    $roomStatus = array();
    foreach (isset($_status['rooms']) ? $_status['rooms'] : array() as $room) {
      $roomStatus[$room['id']] = $room;
    }
    $moduleStatus = array();
    foreach (isset($_status['modules']) ? $_status['modules'] : array() as $module) {
      $moduleStatus[$module['id']] = $module;
    }
    // Les relais OpenTherm et Smarther se pilotent par /setstate
    $needsSetState = count(array_intersect($_types, array('OTM', 'BNS'))) > 0;

    foreach (isset($_home['rooms']) ? $_home['rooms'] : array() as $room) {
      $moduleIds = isset($room['module_ids']) ? $room['module_ids'] : array();
      $roomTypes = array();
      foreach ($moduleIds as $id) {
        if (isset($_types[$id])) {
          $roomTypes[] = $_types[$id];
        }
      }
      $state = isset($roomStatus[$room['id']]) ? $roomStatus[$room['id']] : array();
      $heating = count(array_intersect($roomTypes, self::HEATING_TYPES)) > 0;
      // Radiateurs sur sortie de câble (fil pilote) : un mode par pièce, sans température
      $filPilote = isset($state['therm_setpoint_fp']);
      $clim = count(array_intersect($roomTypes, self::CLIM_TYPES)) > 0;
      if (!$heating && !$filPilote && !$clim) {
        continue;
      }
      $classic = in_array('NATherm1', $roomTypes) || (in_array('NRV', $roomTypes) && !$needsSetState);
      $name = self::firstOf($_home, array('name', 'id')) . ' - ' . self::firstOf($room, array('name', 'id'));
      $eqLogic = self::findOrCreate('room_' . $_home['id'] . '_' . $room['id'], $name, array(
        'family' => 'room',
        'home_id' => $_home['id'],
        'room_id' => $room['id']
      ), $_create);
      if (!is_object($eqLogic) || !$eqLogic->getIsEnable()) {
        continue;
      }
      if ($eqLogic->getConfiguration('api') != ($classic ? 'thermpoint' : 'setstate')) {
        $eqLogic->setConfiguration('api', $classic ? 'thermpoint' : 'setstate');
        $eqLogic->save();
      }
      if ($filPilote) {
        $eqLogic->updateFilPilote($state);
      }
      if ($clim && !$heating) {
        $fans = array();
        foreach ($moduleIds as $id) {
          if (isset($_types[$id]) && in_array($_types[$id], self::CLIM_TYPES) && isset($moduleStatus[$id])) {
            $fans[] = $moduleStatus[$id];
          }
        }
        $eqLogic->updateClim($state, $fans, isset($_home['temperature_control_mode']) ? $_home['temperature_control_mode'] : 'heating');
        continue;
      }
      if (!$heating) {
        continue;
      }
      $eqLogic->addInfo('reachable', 'Joignable', 'binary');
      $eqLogic->addInfo('temperature', 'Température', 'numeric', '°C', 'THERMOSTAT_TEMPERATURE', 1);
      $setpoint = $eqLogic->addInfo('setpoint', 'Consigne', 'numeric', '°C', 'THERMOSTAT_SETPOINT', 1);
      $eqLogic->addInfo('setpoint_mode', 'Mode de consigne', 'string', '', 'THERMOSTAT_MODE');
      $slider = $eqLogic->addAction('set_setpoint', 'Régler la consigne', 'slider', 'THERMOSTAT_SET_SETPOINT');
      if ($slider->getValue() != $setpoint->getId()) {
        $slider->setValue($setpoint->getId());
        $slider->setUnite('°C');
        $slider->setConfiguration('minValue', 7);
        $slider->setConfiguration('maxValue', 30);
        $slider->save();
      }
      $eqLogic->addAction('room_home', 'Suivre le planning');
      $eqLogic->addAction('room_max', 'Chauffage maximum');
      $eqLogic->addAction('refresh', 'Rafraîchir');

      $map = array(
        'therm_measured_temperature' => 'temperature',
        'therm_setpoint_temperature' => 'setpoint',
        'therm_setpoint_mode' => 'setpoint_mode'
      );
      foreach ($map as $key => $logicalId) {
        if (isset($state[$key])) {
          $eqLogic->checkAndUpdateCmd($logicalId, $state[$key]);
        }
      }
      if (isset($state['reachable'])) {
        $eqLogic->checkAndUpdateCmd('reachable', $state['reachable'] ? 1 : 0);
      }
      if (isset($state['heating_power_request'])) {
        $eqLogic->addInfo('heating_power_request', 'Demande de chauffe', 'numeric', '%', '', 1);
        $eqLogic->checkAndUpdateCmd('heating_power_request', $state['heating_power_request']);
      }
      if (isset($state['open_window'])) {
        $eqLogic->addInfo('open_window', 'Fenêtre ouverte', 'binary');
        $eqLogic->checkAndUpdateCmd('open_window', $state['open_window'] ? 1 : 0);
      }
      $batteries = array();
      foreach ($moduleIds as $id) {
        $module = isset($moduleStatus[$id]) ? $moduleStatus[$id] : array();
        if (isset($module['boiler_status'])) {
          $eqLogic->addInfo('boiler_status', 'Chaudière', 'binary', '', '', 1);
          $eqLogic->checkAndUpdateCmd('boiler_status', $module['boiler_status'] ? 1 : 0);
        }
        if (isset($module['battery_state']) && array_key_exists($module['battery_state'], self::BATTERY_STATES)) {
          $batteries[] = self::BATTERY_STATES[$module['battery_state']];
        }
      }
      if (count($batteries) > 0) {
        $eqLogic->batteryStatus(min($batteries));
      }
    }
  }

  /*     * *****************************Outils***************************** */

  private static function firstOf($_array, $_keys) {
    foreach ($_keys as $key) {
      if (!empty($_array[$key])) {
        return $_array[$key];
      }
    }
    return 'Netatmo';
  }

  private static function findOrCreate($_logicalId, $_name, $_configuration, $_create) {
    $eqLogic = eqLogic::byLogicalId($_logicalId, 'netatmoconnect');
    if (is_object($eqLogic) || !$_create) {
      return $eqLogic;
    }
    $eqLogic = new netatmoconnect();
    $eqLogic->setEqType_name('netatmoconnect');
    $eqLogic->setLogicalId($_logicalId);
    $eqLogic->setName($_name);
    $eqLogic->setIsEnable(1);
    $eqLogic->setIsVisible(1);
    foreach ($_configuration as $key => $value) {
      $eqLogic->setConfiguration($key, $value);
    }
    try {
      $eqLogic->save();
    } catch (Exception $e) {
      // Nom déjà pris : on le rend unique avec la fin de l'identifiant
      $eqLogic->setName($_name . ' ' . substr(str_replace(':', '', $_logicalId), -6));
      $eqLogic->save();
    }
    return $eqLogic;
  }

  /** Crée la commande si elle n'existe pas, sans écraser les réglages de l'utilisateur */
  public function addInfo($_logicalId, $_name, $_subType, $_unit = '', $_generic = '', $_historize = 0) {
    $cmd = $this->getCmd(null, $_logicalId);
    if (is_object($cmd)) {
      return $cmd;
    }
    $cmd = new netatmoconnectCmd();
    $cmd->setEqLogic_id($this->getId());
    $cmd->setLogicalId($_logicalId);
    $cmd->setName($_name);
    $cmd->setType('info');
    $cmd->setSubType($_subType);
    $cmd->setUnite($_unit);
    $cmd->setGeneric_type($_generic);
    $cmd->setIsHistorized($_historize);
    $cmd->save();
    return $cmd;
  }

  public function addAction($_logicalId, $_name, $_subType = 'other', $_generic = '') {
    $cmd = $this->getCmd(null, $_logicalId);
    if (is_object($cmd)) {
      return $cmd;
    }
    $cmd = new netatmoconnectCmd();
    $cmd->setEqLogic_id($this->getId());
    $cmd->setLogicalId($_logicalId);
    $cmd->setName($_name);
    $cmd->setType('action');
    $cmd->setSubType($_subType);
    $cmd->setGeneric_type($_generic);
    $cmd->save();
    return $cmd;
  }

  public function refreshData() {
    switch ($this->getConfiguration('family')) {
      case 'status':
        self::runCycle(true);
        return;
      case 'weather':
        self::syncWeather(false);
        break;
      case 'homecoach':
        self::syncHomeCoach(false);
        break;
      case 'home':
      case 'room':
      case 'module':
      case 'security':
      case 'persons':
        self::syncHomes(false, $this->getConfiguration('home_id'));
        break;
      default:
        return;
    }
    self::recordSuccess();
  }

  public function setRoomMode($_mode, $_temperature = null) {
    $minutes = intval(config::byKey('manual_duration', 'netatmoconnect', 180));
    $endtime = ($_mode == 'home') ? null : time() + max(5, $minutes ?: 180) * 60;
    $homeId = $this->getConfiguration('home_id');
    $roomId = $this->getConfiguration('room_id');

    // Climatisation : champs therm_ en chauffage, cooling_ en climatisation
    if ($this->getConfiguration('clim') == 1) {
      $prefix = ($this->getConfiguration('control_mode') == 'cooling') ? 'cooling' : 'therm';
      $room = array('id' => $roomId, $prefix . '_setpoint_mode' => $_mode);
      if ($_temperature !== null) {
        $room[$prefix . '_setpoint_temperature'] = $_temperature;
      }
      if ($endtime !== null) {
        $room[$prefix . '_setpoint_end_time'] = $endtime;
      }
      netatmoconnectApi::postJson('api/setstate', array('home' => array('id' => $homeId, 'rooms' => array($room))));
      return;
    }

    if ($this->getConfiguration('api') == 'setstate') {
      $room = array('id' => $roomId, 'therm_setpoint_mode' => $_mode);
      if ($_temperature !== null) {
        $room['therm_setpoint_temperature'] = $_temperature;
      }
      if ($endtime !== null) {
        $room['therm_setpoint_end_time'] = $endtime;
      }
      netatmoconnectApi::postJson('api/setstate', array('home' => array('id' => $homeId, 'rooms' => array($room))));
      return;
    }
    $params = array('home_id' => $homeId, 'room_id' => $roomId, 'mode' => $_mode);
    if ($_temperature !== null) {
      $params['temp'] = $_temperature;
    }
    if ($endtime !== null) {
      $params['endtime'] = $endtime;
    }
    netatmoconnectApi::post('api/setroomthermpoint', $params);
  }
}

class netatmoconnectCmd extends cmd {
  private static function percent($_options) {
    if (!isset($_options['slider']) || !is_numeric($_options['slider'])) {
      throw new Exception(__('Valeur manquante ou invalide', __FILE__));
    }
    return max(0, min(100, intval($_options['slider'])));
  }

  public function execute($_options = array()) {
    if ($this->getType() != 'action') {
      return;
    }
    $eqLogic = $this->getEqLogic();
    $homeId = $eqLogic->getConfiguration('home_id');
    switch ($this->getLogicalId()) {
      case 'refresh':
        $eqLogic->refreshData();
        return;
      case 'on':
      case 'off':
        $eqLogic->setModuleState(array('on' => $this->getLogicalId() == 'on'));
        break;
      case 'set_brightness':
        $eqLogic->setModuleState(array('brightness' => self::percent($_options)));
        break;
      case 'shutter_up':
        $eqLogic->setModuleState(array('target_position' => 100));
        break;
      case 'shutter_down':
        $eqLogic->setModuleState(array('target_position' => 0));
        break;
      case 'shutter_stop':
        $eqLogic->setModuleState(array('target_position' => -1));
        break;
      case 'set_position':
        $eqLogic->setModuleState(array('target_position' => self::percent($_options)));
        break;
      case 'fan_1':
      case 'fan_2':
        $eqLogic->setModuleState(array('fan_speed' => intval(substr($this->getLogicalId(), 4))));
        break;
      case 'monitoring_on':
      case 'monitoring_off':
        $eqLogic->setModuleState(array('monitoring' => substr($this->getLogicalId(), 11)));
        break;
      case 'floodlight_on':
      case 'floodlight_off':
      case 'floodlight_auto':
        $eqLogic->setModuleState(array('floodlight' => substr($this->getLogicalId(), 11)));
        break;
      case 'set_setpoint':
        if (!isset($_options['slider']) || !is_numeric($_options['slider'])) {
          throw new Exception(__('Température de consigne manquante ou invalide', __FILE__));
        }
        $eqLogic->setRoomMode('manual', floatval($_options['slider']));
        break;
      case 'room_home':
        $eqLogic->setRoomMode('home');
        break;
      case 'room_max':
        $eqLogic->setRoomMode('max');
        break;
      case 'room_off':
        $eqLogic->setRoomMode('off');
        break;
      case 'fp_comfort':
      case 'fp_away':
      case 'fp_frost_guard':
      case 'fp_stand_by':
        $eqLogic->setFilPilote(substr($this->getLogicalId(), 3));
        break;
      case 'home_schedule':
      case 'home_away':
      case 'home_hg':
        netatmoconnectApi::post('api/setthermmode', array('home_id' => $homeId, 'mode' => substr($this->getLogicalId(), 5)));
        break;
      case 'set_schedule':
        if (empty($_options['select'])) {
          throw new Exception(__('Aucun planning sélectionné', __FILE__));
        }
        netatmoconnectApi::post('api/switchhomeschedule', array('home_id' => $homeId, 'schedule_id' => $_options['select']));
        break;
      default:
        return;
    }
    // Laisse au serveur Netatmo le temps d'appliquer la commande
    sleep(2);
    try {
      $eqLogic->refreshData();
    } catch (Exception $e) {
      log::add('netatmoconnect', 'warning', $e->getMessage());
    }
  }
}
