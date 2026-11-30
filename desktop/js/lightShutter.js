/* Widgets éclairage (marche/arrêt, variateur) et volet (ouvrir, stop, fermer, position) Netatmo / Legrand */
if (typeof window.netatmoLightShutter !== 'object') {
  window.netatmoLightShutter = (function () {
    var LIGHT = '#F1B434'
    var OFF = '#7F8C8D'
    var OPEN = '#5DADE2'
    var TIMEOUT = 15000
    var STYLE = [
      // Version mobile : le thème jQuery Mobile ne doit pas restyler les boutons
      '.nl button,.nl input{text-transform:none;text-shadow:none;box-shadow:none;margin:0;min-height:0;font-family:inherit;letter-spacing:normal}',
      '.nl{width:100%;padding:4px 8px 8px;box-sizing:border-box}',
      '.nl-row{display:flex;align-items:center;gap:10px}',
      '.nl-icon{flex:none;width:52px;height:52px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-size:1.5em;transition:background .3s}',
      '.nl-window{flex:none;width:58px;height:58px;border:3px solid #7F8C8D;border-radius:5px;box-sizing:border-box;position:relative;overflow:hidden;background:' + OPEN + '}',
      '.nl-window.unknown{background:#7F8C8D}',
      '.nl-slats{position:absolute;left:0;right:0;top:0;background:repeating-linear-gradient(#ECF0F1 0,#ECF0F1 5px,#95A5A6 5px,#95A5A6 7px);transition:height .4s}',
      '.nl-info{flex:1;min-width:0;text-align:left}',
      '.nl-title{font-size:1.3em;line-height:1.2}',
      '.nl-sub{font-size:.82em;opacity:.85}',
      '.nl .nl-range{width:100%;margin-top:10px;display:block;cursor:pointer;accent-color:' + LIGHT + '}',
      '.nl .nl-range.shutter{accent-color:' + OPEN + '}',
      '.nl-actions{display:flex;gap:4px;margin-top:8px}',
      '.nl .nl-btn{flex:1 1 0;border:0;border-radius:8px;padding:7px 4px;cursor:pointer;font-size:.85em;color:inherit;background:rgba(128,128,128,.18)}',
      '.nl .nl-btn:hover{background:rgba(128,128,128,.32)}',
      '.nl .nl-btn[disabled]{opacity:.6;cursor:default}',
      '.nl-alert{display:inline-block;margin-top:6px;font-size:.78em;padding:1px 7px;border-radius:10px;background:#E74C3C;color:#fff}'
    ].join('')
    var widgets = {}
    var index = {}

    function css() {
      if (document.getElementById('netatmoLightShutterStyle')) return
      var style = document.createElement('style')
      style.id = 'netatmoLightShutterStyle'
      style.textContent = STYLE
      document.head.appendChild(style)
    }

    function num(w, key) {
      var cmd = w.data.info[key]
      var n = cmd ? parseFloat(cmd.value) : NaN
      return isNaN(n) ? null : n
    }

    /* Valeur historisée cliquable : graphique sur PC, menu Historique sur mobile */
    function hist(w, key, html) {
      var cmd = w.data.info[key]
      if (!cmd || !cmd.history) return html
      return '<span class="history cursor' + (w.data.mobile ? ' cmd' : '') + '" data-type="info" data-cmd_id="' + cmd.id + '" title="Historique">' + html + '</span>'
    }

    function button(w, action, icon, label, disabled) {
      if (!w.data.action[action]) return ''
      return '<button data-role="none" class="nl-btn"' + (disabled ? ' disabled' : '') + ' data-nl="' + action + '"><i class="' + icon + '"></i> ' + label + '</button>'
    }

    function range(w, action, value, min, kind) {
      if (!w.data.action[action]) return ''
      return '<input data-role="none" type="range" class="nl-range ' + kind + '" min="' + min + '" max="100" step="1" value="' + (value === null ? min : Math.round(value)) + '" data-nl-range="' + action + '">'
    }

    function power(w) {
      var watts = num(w, 'power')
      return watts === null ? '' : '<div class="nl-sub">' + hist(w, 'power', '<i class="fas fa-bolt"></i> ' + Math.round(watts) + ' W') + '</div>'
    }

    function light(w) {
      var on = num(w, 'state')
      var level = w.drag !== null ? w.drag : num(w, 'brightness')
      var lit = on === 1
      var title = on === null ? 'État inconnu' : (lit ? 'Allumé' : 'Éteint')
      var html = '<div class="nl-row"><div class="nl-icon" style="background:' + (lit ? LIGHT : OFF) + '"><i class="' + (lit ? 'fas' : 'far') + ' fa-lightbulb"></i></div><div class="nl-info">'
        + '<div class="nl-title">' + hist(w, 'state', title) + (level !== null ? ' · ' + hist(w, 'brightness', '<span class="nl-level">' + Math.round(level) + '</span> %') : '') + '</div>' + power(w) + '</div></div>'
        + range(w, 'set_brightness', level, 1, 'light')
      html += '<div class="nl-actions">'
      // État inconnu : les deux sens sont proposés
      if (!lit) html += button(w, 'on', w.busy ? 'fas fa-spinner fa-spin' : 'fas fa-power-off', 'Allumer', w.busy)
      if (on !== 0) html += button(w, 'off', w.busy ? 'fas fa-spinner fa-spin' : 'fas fa-power-off', 'Éteindre', w.busy)
      return html + '</div>'
    }

    function positionLabel(value) {
      if (value === null) return 'Position inconnue'
      if (value <= 0) return 'Fermé'
      if (value >= 100) return 'Ouvert'
      return 'Ouvert à <span class="nl-level">' + Math.round(value) + '</span> %'
    }

    function shutter(w) {
      var value = w.drag !== null ? w.drag : num(w, 'position')
      var html = '<div class="nl-row"><div class="nl-window' + (value === null ? ' unknown' : '') + '"><div class="nl-slats" style="height:' + (value === null ? 0 : 100 - Math.max(0, Math.min(100, value))) + '%"></div></div><div class="nl-info">'
        + '<div class="nl-title">' + hist(w, 'position', positionLabel(value)) + '</div>' + (w.busy ? '<div class="nl-sub"><i class="fas fa-spinner fa-spin"></i> Commande envoyée</div>' : '') + power(w) + '</div></div>'
        + range(w, 'set_position', value, 0, 'shutter')
      // Stop reste toujours disponible, même pendant une commande
      return html + '<div class="nl-actions">' + button(w, 'shutter_up', 'fas fa-chevron-up', 'Ouvrir') + button(w, 'shutter_stop', 'fas fa-stop', 'Stop') + button(w, 'shutter_down', 'fas fa-chevron-down', 'Fermer') + '</div>'
    }

    function render(w) {
      // Ne pas remplacer le curseur pendant qu'on le déplace
      if (w.dragging) return
      var html = (w.data.kind == 'shutter') ? shutter(w) : light(w)
      if (num(w, 'reachable') === 0) html += '<span class="nl-alert"><i class="fas fa-unlink"></i> Injoignable</span>'
      w.root.innerHTML = html
    }

    function send(w, action, value) {
      var request = ++w.request
      w.busy = true
      render(w)
      function done() {
        // Une commande plus récente est en cours
        if (request != w.request) return
        clearTimeout(w.timer)
        w.busy = false
        w.drag = null
        render(w)
      }
      clearTimeout(w.timer)
      w.timer = setTimeout(done, TIMEOUT)
      var params = {
        id: w.data.action[action],
        success: done,
        error: function (error) {
          done()
          if (window.jeedomUtils && jeedomUtils.showAlert) jeedomUtils.showAlert({ message: error.message, level: 'danger' })
        }
      }
      if (value !== undefined) params.value = { slider: value }
      jeedom.cmd.execute(params)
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
      var w = { id: _id, root: root, data: _data, busy: false, drag: null, dragging: false, request: 0, timer: null }
      widgets[_id] = w
      root.addEventListener('click', function (event) {
        var target = event.target.closest('[data-nl]')
        if (!target) return
        event.stopPropagation()
        w.drag = null
        send(w, target.getAttribute('data-nl'))
      })
      // Pendant le déplacement : affichage seul. Une seule commande au relâchement.
      root.addEventListener('input', function (event) {
        if (!event.target.getAttribute('data-nl-range')) return
        w.dragging = true
        w.drag = parseInt(event.target.value)
        var level = root.querySelector('.nl-level')
        if (level) level.textContent = w.drag
        var slats = root.querySelector('.nl-slats')
        if (slats) slats.style.height = (100 - w.drag) + '%'
      })
      root.addEventListener('change', function (event) {
        var action = event.target.getAttribute('data-nl-range')
        if (!action) return
        event.stopPropagation()
        w.dragging = false
        w.drag = parseInt(event.target.value)
        send(w, action, w.drag)
      })
      Object.keys(_data.info).forEach(function (key) {
        var cmdId = _data.info[key].id
        index[cmdId] = (index[cmdId] || []).filter(function (ref) { return widgets[ref[0]] })
        index[cmdId].push([_id, key])
        if (window.jeedom && jeedom.cmd && jeedom.cmd.addUpdateFunction) jeedom.cmd.addUpdateFunction(cmdId, onUpdate)
      })
      render(w)
    }

    return { init: init }
  })()
}
