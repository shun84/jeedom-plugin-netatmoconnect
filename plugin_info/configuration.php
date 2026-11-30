<?php
require_once dirname(__FILE__) . '/../../../core/php/core.inc.php';
include_file('core', 'authentification', 'php');
if (!isConnect('admin')) {
  include_file('desktop', '404', 'php');
  die();
}
?>
<form class="form-horizontal">
  <fieldset>
    <div class="alert alert-info">
      {{1. Créez une application sur dev.netatmo.com et déclarez-y l'adresse de retour ci-dessous. 2. Saisissez le client ID et le client secret, puis sauvegardez. 3. Cliquez sur "Se connecter avec Netatmo".}}
    </div>
    <div class="form-group">
      <label class="col-md-4 control-label">{{Client ID}}</label>
      <div class="col-md-4">
        <input class="configKey form-control" data-l1key="client_id" autocomplete="off">
      </div>
    </div>
    <div class="form-group">
      <label class="col-md-4 control-label">{{Client secret}}</label>
      <div class="col-md-4">
        <input type="text" class="configKey form-control inputPassword" data-l1key="client_secret" autocomplete="off">
      </div>
    </div>
    <div class="form-group">
      <label class="col-md-4 control-label">{{Produits BTicino}}
        <sup><i class="fas fa-question-circle tooltips" title="{{Demande les droits Classe 300 EOS et MyHome Server 1. Sauvegardez avant de vous connecter. Décochez si Netatmo refuse la connexion.}}"></i></sup>
      </label>
      <div class="col-md-4">
        <input type="checkbox" class="configKey" data-l1key="scope_bticino">
      </div>
    </div>
    <div class="form-group">
      <label class="col-md-4 control-label">{{Produits Home + Security}}
        <sup><i class="fas fa-question-circle tooltips" title="{{Caméras, sonnette, détecteurs de fumée et de CO, capteurs d'ouverture, sirène et présence des personnes. Sauvegardez puis relancez la connexion à Netatmo pour accorder les nouveaux droits.}}"></i></sup>
      </label>
      <div class="col-md-4">
        <input type="checkbox" class="configKey" data-l1key="scope_security">
      </div>
    </div>
    <div class="form-group">
      <label class="col-md-4 control-label">{{Adresse de retour}}</label>
      <div class="col-md-6">
        <input class="form-control" id="in_netatmoRedirect" readonly>
      </div>
    </div>
    <div class="form-group">
      <label class="col-md-4 control-label">{{Connexion}}</label>
      <div class="col-md-6">
        <a class="btn btn-success" id="bt_netatmoConnect"><i class="fas fa-link"></i> {{Se connecter avec Netatmo}}</a>
      </div>
    </div>
    <div class="form-group">
      <label class="col-md-4 control-label">{{Nouveau refresh token}}
        <sup><i class="fas fa-question-circle tooltips" title="{{Facultatif : à utiliser seulement si le bouton de connexion ne fonctionne pas. Le champ se vide après sauvegarde.}}"></i></sup>
      </label>
      <div class="col-md-4">
        <input type="text" class="configKey form-control" data-l1key="refresh_token_input" autocomplete="off">
        <span class="help-block">
          <?php echo (config::byKey('refresh_token', 'netatmoconnect') != '') ? '{{Un jeton est enregistré.}}' : '{{Aucun jeton enregistré.}}'; ?>
        </span>
      </div>
    </div>
    <div class="form-group">
      <label class="col-md-4 control-label">{{Durée d'une consigne manuelle (minutes)}}</label>
      <div class="col-md-2">
        <input type="number" min="5" class="configKey form-control" data-l1key="manual_duration" placeholder="180">
      </div>
    </div>
  </fieldset>
</form>
<script>
(function () {
  // Adresse construite à partir de celle utilisée par le navigateur pour joindre Jeedom
  var redirect = window.location.origin + window.location.pathname.replace(/[^\/]*$/, '') + 'plugins/netatmoconnect/core/php/callback.php'
  $('#in_netatmoRedirect').val(redirect)
  $('#bt_netatmoConnect').off('click').on('click', function () {
    $.ajax({
      type: 'POST',
      url: 'plugins/netatmoconnect/core/ajax/netatmoconnect.ajax.php',
      data: { action: 'authorizeUrl', redirect_uri: redirect },
      dataType: 'json',
      error: function (request, status, error) {
        handleAjaxError(request, status, error)
      },
      success: function (data) {
        if (data.state != 'ok') {
          jeedomUtils.showAlert({ message: data.result, level: 'danger' })
          return
        }
        window.location.href = data.result
      }
    })
  })
})()
</script>
