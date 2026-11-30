/* Widgets ventilation, capteur d'ouverture et sirène Netatmo / Legrand */
if (typeof window.netatmoDevice !== 'object') {
  window.netatmoDevice = (function () {
    var ON = '#27AE60'
    var OFF = '#7F8C8D'
    var AIR = '#5DADE2'
    var WARN = '#E8822A'
    var ALARM = '#E74C3C'
    var CONFIRM = 4000
    var TIMEOUT = 15000
    /* États de sirène connus ; une autre valeur est affichée telle quelle */
    var SIREN = {
      no_sound: { label: 'Silencieuse', color: ON, icon: 'fas fa-bell' },
      warning: { label: 'Avertissement', color: WARN, icon: 'fas fa-exclamation-triangle' },
      sound: { label: 'Sirène active !', color: ALARM, icon: 'fas fa-bullhorn', alarm: true }
    }
    var STYLE = [
      // Version mobile : le thème jQuery Mobile ne doit pas restyler les boutons
      '.ng button{text-transform:none;text-shadow:none;box-shadow:none;margin:0;min-height:0;font-family:inherit;letter-spacing:normal}',
      '.ng{width:100%;padding:4px 8px 8px;box-sizing:border-box}',
      '.ng-row{display:flex;align-items:center;gap:10px}',
      '.ng-icon{flex:none;width:52px;height:52px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-size:1.5em;transition:background .3s}',
      '.ng-icon.alarm{animation:ngPulse 1s ease-in-out infinite}',
      '@keyframes ngPulse{0%,100%{box-shadow:0 0 0 0 rgba(231,76,60,.7)}50%{box-shadow:0 0 0 12px rgba(231,76,60,0)}}',
      '.ng-info{flex:1;min-width:0;text-align:left}',
      '.ng-title{font-size:1.25em;line-height:1.2}',
      '.ng-sub{font-size:.82em;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.ng-actions{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}',
      '.ng .ng-btn{flex:1 1 0;border:0;border-radius:8px;padding:7px 4px;cursor:pointer;font-size:.85em;color:inherit;background:rgba(128,128,128,.18)}',
      '.ng .ng-btn:hover{background:rgba(128,128,128,.32)}',
      '.ng .ng-btn.active{color:#fff;background:' + AIR + '}',
      '.ng .ng-btn.confirm{color:#fff;background:' + ALARM + '}',
      '.ng .ng-btn[disabled]{opacity:.6;cursor:default}',
      '.ng-alert{display:inline-block;margin-top:6px;font-size:.78em;padding:1px 7px;border-radius:10px;background:' + ALARM + ';color:#fff}'
    ].join('')
    var widgets = {}
    var index = {}

    function css() {
      if (document.getElementById('netatmoDeviceStyle')) return
      var style = document.createElement('style')
      style.id = 'netatmoDeviceStyle'
      style.textContent = STYLE
      document.head.appendChild(style)
    }

    function info(w, key) {
      var cmd = w.data.info[key]
      return (cmd && cmd.value !== null && cmd.value !== '') ? cmd.value : null
    }

    function num(w, key) {
      var n = parseFloat(info(w, key))
      return isNaN(n) ? null : n
    }

    function escape(text) {
      var div = document.createElement('div')
      div.textContent = text == null ? '' : String(text)
      return div.innerHTML.replace(/"/g, '&quot;')
    }

    /* Valeur historisée cliquable : graphique sur PC, menu Historique sur mobile */
    function hist(w, key, html) {
      var cmd = w.data.info[key]
      if (!cmd || !cmd.history) return html
      return '<span class="history cursor' + (w.data.mobile ? ' cmd' : '') + '" data-type="info" data-cmd_id="' + cmd.id + '" title="Historique">' + html + '</span>'
    }

    function ago(date) {
      var time = date ? new Date(String(date).replace(' ', 'T')).getTime() : NaN
      if (isNaN(time)) return ''
      var minutes = Math.max(0, Math.round((Date.now() - time) / 60000))
      if (minutes < 1) return ' · à l\'instant'
      if (minutes < 60) return ' · il y a ' + minutes + ' min'
      if (minutes < 1440) return ' · il y a ' + Math.round(minutes / 60) + ' h'
      return ' · il y a ' + Math.round(minutes / 1440) + ' j'
    }

    function head(icon, color, title, sub, alarm) {
      return '<div class="ng-row"><div class="ng-icon' + (alarm ? ' alarm' : '') + '" style="background:' + color + '"><i class="' + icon + '"></i></div><div class="ng-info"><div class="ng-title">' + title + '</div>' + sub + '</div></div>'
    }

    function lastEvent(w) {
      var event = info(w, 'last_event')
      return event === null ? '' : '<div class="ng-sub" title="' + escape(event) + '"><i class="fas fa-bell"></i> ' + escape(event) + ago(info(w, 'last_event_date')) + '</div>'
    }

    function button(w, action, icon, label, extra) {
      if (!w.data.action[action]) return ''
      return '<button data-role="none" class="ng-btn ' + (extra || '') + '"' + (w.busy ? ' disabled' : '') + ' data-ng="' + action + '"><i class="' + (w.busy == action ? 'fas fa-spinner fa-spin' : icon) + '"></i> ' + label + '</button>'
    }

    function events() {
      return '<button data-role="none" class="ng-btn" data-ng-events="1"><i class="fas fa-history"></i> Événements</button>'
    }

    function fan(w) {
      var speed = num(w, 'fan_speed')
      var watts = num(w, 'power')
      var running = speed !== null && speed > 0
      var sub = watts === null ? '' : '<div class="ng-sub">' + hist(w, 'power', '<i class="fas fa-bolt"></i> ' + Math.round(watts) + ' W') + '</div>'
      return head('fas fa-fan', running ? AIR : OFF, hist(w, 'fan_speed', speed === null ? 'Vitesse inconnue' : (running ? 'Vitesse ' + speed : 'Arrêtée')), sub)
        + '<div class="ng-actions">' + button(w, 'fan_1', 'fas fa-fan', 'Vitesse 1', speed === 1 ? 'active' : '') + button(w, 'fan_2', 'fas fa-fan', 'Vitesse 2', speed === 2 ? 'active' : '') + '</div>'
    }

    function door(w) {
      var open = num(w, 'open')
      var def = open === null ? ['fas fa-question', OFF, 'État inconnu'] : (open === 1 ? ['fas fa-door-open', WARN, 'Ouvert'] : ['fas fa-door-closed', ON, 'Fermé'])
      return head(def[0], def[1], hist(w, 'open', def[2]), lastEvent(w)) + '<div class="ng-actions">' + events() + '</div>'
    }

    function siren(w) {
      var status = info(w, 'siren_status')
      var def = status === null ? { label: 'État inconnu', color: OFF, icon: 'fas fa-question' } : (SIREN[status] || { label: status, color: OFF, icon: 'fas fa-bell' })
      var monitoring = num(w, 'monitoring')
      var sub = monitoring === null ? '' : '<div class="ng-sub">' + hist(w, 'monitoring', monitoring === 1 ? 'Surveillance active' : 'Surveillance coupée') + '</div>'
      var html = head(def.icon, def.color, escape(def.label), sub + lastEvent(w), def.alarm) + '<div class="ng-actions">'
      if (monitoring === 0) html += button(w, 'monitoring_on', 'fas fa-shield-alt', 'Activer')
      if (monitoring === 1) html += button(w, 'monitoring_off', 'fas fa-shield-alt', w.confirm ? 'Confirmer ?' : 'Désactiver', w.confirm ? 'confirm' : '')
      return html + events() + '</div>'
    }

    function render(w) {
      var kinds = { fan: fan, door: door, siren: siren }
      var html = kinds[w.data.kind](w)
      if (num(w, 'reachable') === 0) html += '<span class="ng-alert"><i class="fas fa-unlink"></i> Injoignable</span>'
      w.root.innerHTML = html
    }

    function send(w, action) {
      w.confirm = false
      w.busy = action
      render(w)
      function done() {
        clearTimeout(w.timer)
        w.busy = false
        render(w)
      }
      clearTimeout(w.timer)
      w.timer = setTimeout(done, TIMEOUT)
      jeedom.cmd.execute({
        id: w.data.action[action],
        success: done,
        error: function (error) {
          done()
          if (window.jeedomUtils && jeedomUtils.showAlert) jeedomUtils.showAlert({ message: error.message, level: 'danger' })
        }
      })
    }

    function onClick(w, action) {
      // Couper une surveillance demande un second appui
      if (action != 'monitoring_off' || w.confirm) return send(w, action)
      w.confirm = true
      clearTimeout(w.timer)
      w.timer = setTimeout(function () {
        w.confirm = false
        render(w)
      }, CONFIRM)
      render(w)
    }

    function onUpdate(_options) {
      (index[_options.cmd_id] || []).forEach(function (ref) {
        var w = widgets[ref[0]]
        if (!w || !document.body.contains(w.root)) {
          delete widgets[ref[0]]
          return
        }
        w.data.info[ref[1]].value = _options.value
        render(w)
      })
    }

    function init(_id, _data) {
      css()
      var root = document.getElementById(_id)
      if (!root) return
      var w = { id: _id, root: root, data: _data, busy: false, confirm: false, timer: null }
      widgets[_id] = w
      root.addEventListener('click', function (event) {
        var target = event.target.closest('[data-ng],[data-ng-events]')
        if (!target) return
        event.stopPropagation()
        if (target.getAttribute('data-ng-events')) return netatmoEvents.popup(w.data.eqId, w.data.name)
        if (!w.busy) onClick(w, target.getAttribute('data-ng'))
      })
      Object.keys(_data.info).forEach(function (key) {
        var cmdId = _data.info[key].id
        index[cmdId] = (index[cmdId] || []).filter(function (ref) { return widgets[ref[0]] })
        index[cmdId].push([_id, key])
        if (window.jeedom && jeedom.cmd && jeedom.cmd.addUpdateFunction) jeedom.cmd.addUpdateFunction(cmdId, onUpdate)
      })
      render(w)
      var timer = setInterval(function () {
        if (!document.body.contains(root)) return clearInterval(timer)
        render(w)
      }, 60000)
    }

    return { init: init }
  })()
}
