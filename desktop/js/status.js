/* Widget État Netatmo : disponibilité de l'API, dernière actualisation, échecs */
if (typeof window.netatmoStatus !== 'object') {
  window.netatmoStatus = (function () {
    var OK = '#27AE60'
    var WARN = '#E8822A'
    var DOWN = '#E74C3C'
    var UNKNOWN = '#7F8C8D'
    /* Cycle de 5 minutes : au-delà de 20 minutes, les valeurs sont considérées anciennes */
    var STALE = 20
    var TIMEOUT = 30000
    var STYLE = [
      // Version mobile : le thème jQuery Mobile ne doit pas restyler les boutons
      '.ns button{text-transform:none;text-shadow:none;box-shadow:none;margin:0;min-height:0;font-family:inherit;letter-spacing:normal}',
      '.ns{width:100%;padding:4px 8px 8px;box-sizing:border-box}',
      '.ns-row{display:flex;align-items:center;gap:10px}',
      '.ns-icon{flex:none;width:52px;height:52px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-size:1.5em}',
      '.ns-info{flex:1;min-width:0;text-align:left}',
      '.ns-title{font-size:1.15em;font-weight:600;line-height:1.25}',
      '.ns-sub{font-size:.82em;opacity:.85}',
      '.ns-error{margin-top:8px;padding:5px 8px;border-radius:6px;background:rgba(231,76,60,.16);font-size:.8em;text-align:left;overflow-wrap:anywhere}',
      '.ns .ns-btn{width:100%;margin-top:8px;border:0;border-radius:8px;padding:7px 4px;cursor:pointer;font-size:.85em;color:inherit;background:rgba(128,128,128,.18)}',
      '.ns .ns-btn:hover{background:rgba(128,128,128,.32)}',
      '.ns .ns-btn[disabled]{opacity:.6;cursor:default}'
    ].join('')
    var widgets = {}
    var index = {}

    function css() {
      if (document.getElementById('netatmoStatusStyle')) return
      var style = document.createElement('style')
      style.id = 'netatmoStatusStyle'
      style.textContent = STYLE
      document.head.appendChild(style)
    }

    function info(w, key) {
      var cmd = w.data.info[key]
      return (cmd && cmd.value !== null && cmd.value !== '') ? cmd.value : null
    }

    function escape(text) {
      var div = document.createElement('div')
      div.textContent = text == null ? '' : String(text)
      return div.innerHTML
    }

    /* Valeur historisée cliquable : graphique sur PC, menu Historique sur mobile */
    function hist(w, key, html) {
      var cmd = w.data.info[key]
      if (!cmd || !cmd.history) return html
      return '<span class="history cursor' + (w.data.mobile ? ' cmd' : '') + '" data-type="info" data-cmd_id="' + cmd.id + '" title="Historique">' + html + '</span>'
    }

    function minutesSince(date) {
      var time = date ? new Date(String(date).replace(' ', 'T')).getTime() : NaN
      return isNaN(time) ? null : Math.max(0, Math.round((Date.now() - time) / 60000))
    }

    function ago(minutes) {
      if (minutes < 1) return 'à l\'instant'
      if (minutes < 60) return 'il y a ' + minutes + ' min'
      if (minutes < 1440) return 'il y a ' + Math.round(minutes / 60) + ' h'
      return 'il y a ' + Math.round(minutes / 1440) + ' j'
    }

    function state(w) {
      var available = info(w, 'api_available')
      var failures = parseInt(info(w, 'failures')) || 0
      var minutes = minutesSince(info(w, 'last_success'))
      if (available !== null && parseInt(available) === 0) return { color: DOWN, icon: 'fas fa-times', title: 'Netatmo indisponible' }
      if (available === null && minutes === null) return { color: UNKNOWN, icon: 'fas fa-question', title: 'État inconnu' }
      if (failures > 0) return { color: WARN, icon: 'fas fa-exclamation', title: 'Perturbations' }
      if (minutes === null || minutes > STALE) return { color: WARN, icon: 'fas fa-clock', title: 'Données anciennes' }
      return { color: OK, icon: 'fas fa-check', title: 'Netatmo connecté' }
    }

    function render(w) {
      var s = state(w)
      var failures = parseInt(info(w, 'failures')) || 0
      var minutes = minutesSince(info(w, 'last_success'))
      var error = info(w, 'last_error')
      var html = '<div class="ns-row"><div class="ns-icon" style="background:' + s.color + '"><i class="' + s.icon + '"></i></div><div class="ns-info">'
        + '<div class="ns-title">' + hist(w, 'api_available', s.title) + '</div>'
        + '<div class="ns-sub" title="' + escape(info(w, 'last_success')) + '">' + (minutes === null ? 'Jamais actualisé' : 'Actualisé ' + ago(minutes)) + '</div>'
      if (failures > 0) html += '<div class="ns-sub">' + hist(w, 'failures', failures + (failures > 1 ? ' échecs consécutifs' : ' échec')) + '</div>'
      html += '</div></div>'
      if (error) html += '<div class="ns-error"><i class="fas fa-exclamation-triangle"></i> ' + escape(error) + '</div>'
      if (w.data.action.refresh) {
        html += '<button data-role="none" class="ns-btn"' + (w.busy ? ' disabled' : '') + ' data-ns="refresh"><i class="fas fa-sync' + (w.busy ? ' fa-spin' : '') + '"></i> ' + (w.busy ? 'Actualisation…' : 'Actualiser maintenant') + '</button>'
      }
      w.root.innerHTML = html
    }

    function idle(w) {
      clearTimeout(w.timer)
      w.busy = false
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
      var w = { id: _id, root: root, data: _data, busy: false, timer: null }
      widgets[_id] = w
      root.addEventListener('click', function (event) {
        if (!event.target.closest('[data-ns="refresh"]') || w.busy) return
        event.stopPropagation()
        w.busy = true
        w.timer = setTimeout(function () { idle(w) }, TIMEOUT)
        render(w)
        jeedom.cmd.execute({
          id: w.data.action.refresh,
          success: function () { idle(w) },
          error: function (error) {
            idle(w)
            if (window.jeedomUtils && jeedomUtils.showAlert) jeedomUtils.showAlert({ message: error.message, level: 'danger' })
          }
        })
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
