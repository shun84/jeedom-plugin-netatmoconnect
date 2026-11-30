/* Widget prise Netatmo / Legrand (prise, contacteur, sortie de câble, compteur) : état, puissance, marche/arrêt */
if (typeof window.netatmoPlug !== 'object') {
  window.netatmoPlug = (function () {
    var ON = '#27AE60'
    var OFF = '#7F8C8D'
    var WARM = '#E8822A'
    var CONFIRM = 4000
    var TIMEOUT = 15000
    var ICONS = {
      fridge_freezer: 'fas fa-snowflake', dishwasher: 'fas fa-utensils', washing_machine: 'fas fa-tshirt', electric_charger: 'fas fa-charging-station',
      radiator: 'fas fa-fire', water_heater: 'fas fa-hot-tub', light: 'fas fa-lightbulb', multimedia: 'fas fa-tv', oven: 'fas fa-utensils'
    }
    var STYLE = [
      // Version mobile : le thème jQuery Mobile ne doit pas restyler les boutons
      '.np2 button{text-transform:none;text-shadow:none;box-shadow:none;margin:0;min-height:0;font-family:inherit;letter-spacing:normal}',
      '.np2{width:100%;padding:4px 8px 8px;box-sizing:border-box}',
      '.np2-row{display:flex;align-items:center;gap:10px}',
      '.np2-icon{flex:none;width:52px;height:52px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-size:1.5em;transition:background .3s}',
      '.np2-info{flex:1;min-width:0;text-align:left}',
      '.np2-power{font-size:1.7em;font-weight:300;line-height:1.15;white-space:nowrap}',
      '.np2-power small{font-size:.55em;margin-left:3px}',
      '.np2-state{font-size:.82em;opacity:.85}',
      '.np2 .np2-btn{width:100%;margin-top:8px;border:0;border-radius:8px;padding:7px 4px;cursor:pointer;font-size:.85em;color:inherit;background:rgba(128,128,128,.18)}',
      '.np2 .np2-btn:hover{background:rgba(128,128,128,.32)}',
      '.np2 .np2-btn.np2-confirm{background:#E74C3C;color:#fff}',
      '.np2 .np2-btn[disabled]{opacity:.6;cursor:default}',
      '.np2-alert{display:inline-block;margin-top:6px;font-size:.78em;padding:1px 7px;border-radius:10px;background:#E74C3C;color:#fff}'
    ].join('')
    var widgets = {}
    var index = {}

    function css() {
      if (document.getElementById('netatmoPlugStyle')) return
      var style = document.createElement('style')
      style.id = 'netatmoPlugStyle'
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

    function power(value) {
      if (value === null) return '--'
      if (Math.abs(value) >= 1000) return (Math.round(value / 10) / 100).toString().replace('.', ',') + '<small>kW</small>'
      return Math.round(value) + '<small>W</small>'
    }

    function render(w) {
      var on = num(w, 'state')
      var watts = num(w, 'power')
      var meter = !w.data.info.state
      var running = watts !== null && watts > 0
      var color = meter ? (running ? WARM : OFF) : (on === 1 ? (running ? WARM : ON) : OFF)
      var icon = ICONS[w.data.appliance] || (meter ? 'fas fa-tachometer-alt' : 'fas fa-plug')
      var label = meter ? 'Puissance mesurée' : (on === null ? 'État inconnu' : (on === 1 ? (running ? 'Allumé, consomme' : 'Allumé') : 'Éteint'))
      var html = '<div class="np2-row"><div class="np2-icon" style="background:' + color + '"><i class="' + icon + '"></i></div><div class="np2-info">'
        + '<div class="np2-power">' + hist(w, 'power', power(watts)) + '</div><div class="np2-state">' + hist(w, 'state', label) + '</div></div></div>'
      if (num(w, 'reachable') === 0) html += '<span class="np2-alert"><i class="fas fa-unlink"></i> Injoignable</span>'
      if (!meter) {
        // État inconnu : on propose les deux sens plutôt que de deviner
        if (w.pending !== null) {
          html += '<button data-role="none" class="np2-btn" disabled><i class="fas fa-spinner fa-spin"></i> ' + (w.pending ? 'Allumage…' : 'Extinction…') + '</button>'
        } else {
          if (on !== 1 && w.data.action.on) html += '<button data-role="none" class="np2-btn" data-np2="on"><i class="fas fa-power-off"></i> Allumer</button>'
          if (on !== 0 && w.data.action.off) {
            html += '<button data-role="none" class="np2-btn' + (w.confirm ? ' np2-confirm' : '') + '" data-np2="off"><i class="fas fa-power-off"></i> ' + (w.confirm ? 'Appuyer encore pour éteindre' : 'Éteindre') + '</button>'
          }
        }
      }
      w.root.innerHTML = html
    }

    function send(w, value) {
      w.confirm = false
      w.pending = value
      clearTimeout(w.timer)
      // Sans confirmation de Netatmo, le bouton revient à l'état réel connu
      w.timer = setTimeout(function () {
        w.pending = null
        render(w)
      }, TIMEOUT)
      render(w)
      jeedom.cmd.execute({ id: w.data.action[value ? 'on' : 'off'] })
    }

    function onClick(w, action) {
      if (action == 'on') return send(w, true)
      if (w.confirm) return send(w, false)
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
        if (ref[1] == 'state' && w.pending !== null && (num(w, 'state') === 1) === w.pending) {
          clearTimeout(w.timer)
          w.pending = null
        }
        render(w)
      })
    }

    function init(_id, _data) {
      css()
      var root = document.getElementById(_id)
      if (!root) return
      var w = { id: _id, root: root, data: _data, pending: null, confirm: false, timer: null }
      widgets[_id] = w
      root.addEventListener('click', function (event) {
        var button = event.target.closest('[data-np2]')
        if (!button) return
        event.stopPropagation()
        onClick(w, button.getAttribute('data-np2'))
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
