<?php
require_once __DIR__ . '/../../../../core/php/core.inc.php';

/** L'API ne permet plus de travailler : réseau, panne serveur, limite de requêtes ou authentification */
class netatmoconnectUnavailable extends Exception {
  public $rateLimited;

  public function __construct($_message, $_rateLimited = false) {
    parent::__construct($_message);
    $this->rateLimited = $_rateLimited;
  }
}

/** Client HTTP de l'API Netatmo (OAuth2 avec rotation du refresh token). */
class netatmoconnectApi {
  const BASE_URL = 'https://api.netatmo.com/';
  const PLUGIN = 'netatmoconnect';
  const SCOPES = 'read_station read_homecoach read_thermostat write_thermostat read_magellan write_magellan read_bubendorff write_bubendorff read_smarther write_smarther read_clim write_clim';
  // Droits optionnels : à ne demander que si les produits BTicino sont présents
  const SCOPES_BTICINO = 'read_mx write_mx read_mhs1 write_mhs1';
  // Droits optionnels Home + Security : caméras, sonnette, détecteurs de fumée et de CO
  const SCOPES_SECURITY = 'read_camera write_camera access_camera read_presence write_presence access_presence read_doorbell access_doorbell read_smokedetector read_carbonmonoxidedetector read_camerapro write_camerapro access_camerapro';
  const CALLBACK_PATH = 'plugins/netatmoconnect/core/php/callback.php';
  const STATE_KEY = 'netatmoconnect::oauth';
  const STATE_LIFETIME = 600;

  /** Remplace l'envoi HTTP (tests) : function($url, $options) => array(code, corps) */
  public static $transport = null;

  public static function get($_endpoint, $_params = array()) {
    return self::call('GET', $_endpoint, $_params);
  }

  public static function post($_endpoint, $_params = array()) {
    return self::call('POST', $_endpoint, $_params);
  }

  public static function postJson($_endpoint, $_payload) {
    return self::call('JSON', $_endpoint, $_payload);
  }

  private static function call($_method, $_endpoint, $_params) {
    $token = self::getAccessToken();
    for ($attempt = 1; $attempt <= 2; $attempt++) {
      $url = self::BASE_URL . $_endpoint;
      $headers = array('Authorization: Bearer ' . $token, 'Accept: application/json');
      $body = null;
      if ($_method == 'GET') {
        if (count($_params) > 0) {
          $url .= '?' . http_build_query($_params);
        }
      } elseif ($_method == 'JSON') {
        $headers[] = 'Content-Type: application/json';
        $body = json_encode($_params);
      } else {
        $body = http_build_query($_params);
      }
      list($code, $response) = self::send($url, array('headers' => $headers, 'body' => $body));
      $data = json_decode($response, true);
      if ($code >= 200 && $code < 300 && is_array($data)) {
        if (!empty($data['body']['errors']) && $_method != 'GET' && $_endpoint != 'api/homestatus') {
          throw new Exception(__('Commande refusée par Netatmo', __FILE__) . ' : ' . json_encode($data['body']['errors']));
        }
        return $data;
      }
      $errorCode = is_array($data) && isset($data['error']['code']) ? intval($data['error']['code']) : 0;
      // 2 : jeton invalide, 3 : jeton expiré
      if ($attempt == 1 && ($code == 401 || ($code == 403 && in_array($errorCode, array(2, 3))))) {
        $token = self::getAccessToken($token);
        continue;
      }
      if ($code == 429 || $errorCode == 26) {
        throw new netatmoconnectUnavailable(__('Limite de requêtes Netatmo atteinte, réessayez plus tard', __FILE__), true);
      }
      $message = 'Netatmo ' . $_endpoint . ' : HTTP ' . $code . ' ' . self::errorMessage($data);
      // Erreur serveur, jeton toujours refusé ou réponse illisible
      if ($code >= 500 || $code == 401 || in_array($errorCode, array(2, 3)) || ($code >= 200 && $code < 300)) {
        throw new netatmoconnectUnavailable($message);
      }
      throw new Exception($message);
    }
  }

  public static function getScopes() {
    return self::SCOPES
      . (config::byKey('scope_bticino', self::PLUGIN, 0, true) == 1 ? ' ' . self::SCOPES_BTICINO : '')
      . (config::byKey('scope_security', self::PLUGIN, 0, true) == 1 ? ' ' . self::SCOPES_SECURITY : '');
  }

  /** Étape 1 de la connexion : adresse d'autorisation Netatmo */
  public static function getAuthorizationUrl($_redirectUri) {
    $parts = parse_url($_redirectUri);
    if (!isset($parts['scheme'], $parts['host']) || !in_array($parts['scheme'], array('http', 'https')) || substr($_redirectUri, -strlen(self::CALLBACK_PATH)) !== self::CALLBACK_PATH) {
      throw new Exception(__('Adresse de retour invalide', __FILE__));
    }
    list($clientId, ) = self::getCredentials();
    $state = bin2hex(random_bytes(24));
    $scopes = self::getScopes();
    cache::set(self::STATE_KEY, json_encode(array('state' => $state, 'redirect_uri' => $_redirectUri, 'scope' => $scopes, 'expires' => time() + self::STATE_LIFETIME)), self::STATE_LIFETIME);
    return self::BASE_URL . 'oauth2/authorize?' . http_build_query(array(
      'client_id' => $clientId,
      'redirect_uri' => $_redirectUri,
      'scope' => $scopes,
      'state' => $state
    ), '', '&', PHP_QUERY_RFC3986);
  }

  /** Étape 2 : retour de Netatmo. Le "state" est à usage unique. */
  public static function handleCallback($_state, $_code, $_error = '') {
    $cache = cache::byKey(self::STATE_KEY);
    $pending = json_decode((string) $cache->getValue(), true);
    if (!is_array($pending) || $_state == '' || !hash_equals($pending['state'], $_state) || $pending['expires'] < time()) {
      throw new Exception(__('Demande de connexion inconnue ou expirée. Relancez la connexion depuis la configuration du plugin.', __FILE__));
    }
    $cache->remove();
    if ($_error != '' || $_code == '') {
      throw new Exception(__('Autorisation non accordée par Netatmo', __FILE__) . ($_error != '' ? ' : ' . $_error : ''));
    }
    self::withLock(function () use ($_code, $pending) {
      list($clientId, $secret) = self::getCredentials();
      self::requestToken(array(
        'grant_type' => 'authorization_code',
        'client_id' => $clientId,
        'client_secret' => $secret,
        'code' => $_code,
        'redirect_uri' => $pending['redirect_uri'],
        'scope' => $pending['scope']
      ), true);
    });
  }

  /**
   * Renvoie un jeton d'accès valide.
   * $_rejected : jeton refusé par l'API, à renouveler même s'il n'est pas expiré.
   */
  public static function getAccessToken($_rejected = null) {
    return self::withLock(function () use ($_rejected) {
      $access = config::byKey('access_token', self::PLUGIN, '', true);
      $expires = intval(config::byKey('expires_at', self::PLUGIN, 0, true));
      if ($access != '' && $access !== $_rejected && $expires > time() + 60) {
        return $access;
      }
      list($clientId, $secret) = self::getCredentials();
      $refresh = trim(config::byKey('refresh_token', self::PLUGIN, '', true));
      if ($refresh == '') {
        throw new netatmoconnectUnavailable(__('Connectez le plugin à Netatmo depuis sa configuration', __FILE__));
      }
      return self::requestToken(array(
        'grant_type' => 'refresh_token',
        'refresh_token' => $refresh,
        'client_id' => $clientId,
        'client_secret' => $secret
      ));
    });
  }

  private static function getCredentials() {
    $clientId = trim(config::byKey('client_id', self::PLUGIN, '', true));
    $secret = trim(config::byKey('client_secret', self::PLUGIN, '', true));
    if ($clientId == '' || $secret == '') {
      throw new Exception(__('Renseignez et sauvegardez le client ID et le client secret', __FILE__));
    }
    return array($clientId, $secret);
  }

  /** Verrou : un jeton ne doit pas être modifié par deux processus à la fois */
  private static function withLock($_function) {
    $lock = fopen(jeedom::getTmpFolder(self::PLUGIN) . '/token.lock', 'c');
    if ($lock === false || !flock($lock, LOCK_EX)) {
      throw new Exception(__('Impossible de verrouiller le jeton', __FILE__));
    }
    try {
      return $_function();
    } finally {
      flock($lock, LOCK_UN);
      fclose($lock);
    }
  }

  private static function requestToken($_params, $_needRefresh = false) {
    list($code, $response) = self::send(self::BASE_URL . 'oauth2/token', array(
      'headers' => array('Content-Type: application/x-www-form-urlencoded;charset=UTF-8'),
      'body' => http_build_query($_params)
    ));
    $data = json_decode($response, true);
    if ($code != 200 || empty($data['access_token']) || ($_needRefresh && empty($data['refresh_token']))) {
      throw new netatmoconnectUnavailable(__('Authentification Netatmo refusée', __FILE__) . ' : HTTP ' . $code . ' ' . self::errorMessage($data), $code == 429);
    }
    // Netatmo peut renvoyer un nouveau refresh token : l'enregistrer en premier
    if (!empty($data['refresh_token'])) {
      config::save('refresh_token', $data['refresh_token'], self::PLUGIN);
    }
    config::save('access_token', $data['access_token'], self::PLUGIN);
    config::save('expires_at', time() + intval(isset($data['expires_in']) ? $data['expires_in'] : 10800), self::PLUGIN);
    return $data['access_token'];
  }

  private static function errorMessage($_data) {
    if (!is_array($_data) || !isset($_data['error'])) {
      return '';
    }
    if (is_array($_data['error'])) {
      return (isset($_data['error']['message']) ? $_data['error']['message'] : '') . ' (code ' . (isset($_data['error']['code']) ? $_data['error']['code'] : '?') . ')';
    }
    return $_data['error'];
  }

  private static function send($_url, $_options) {
    if (self::$transport !== null) {
      return call_user_func(self::$transport, $_url, $_options);
    }
    $ch = curl_init($_url);
    curl_setopt_array($ch, array(
      CURLOPT_RETURNTRANSFER => true,
      // Même raison que dans stream.php : éviter 5 s d'attente DNS par appel
      CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
      CURLOPT_CONNECTTIMEOUT => 10,
      CURLOPT_TIMEOUT => 20,
      CURLOPT_HTTPHEADER => $_options['headers']
    ));
    if ($_options['body'] !== null) {
      curl_setopt($ch, CURLOPT_POST, true);
      curl_setopt($ch, CURLOPT_POSTFIELDS, $_options['body']);
    }
    $response = curl_exec($ch);
    if ($response === false) {
      $error = curl_error($ch);
      curl_close($ch);
      throw new netatmoconnectUnavailable(__('Netatmo injoignable', __FILE__) . ' : ' . $error);
    }
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return array($code, $response);
  }
}
