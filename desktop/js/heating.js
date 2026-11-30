/* Widgets chauffage Netatmo : thermostat (pièce), climatisation, fil pilote et maison */
if (typeof window.netatmoHeating !== 'object') {
  window.netatmoHeating = (function () {
    var HEAT = '#E8822A'
    var COOL = '#3498DB'
    var STEP = 0.5
    var DELAY = 1500
    var MODES = { schedule: 'Planning', home: 'Planning', manual: 'Manuel', max: 'Max', off: 'Arrêt', hg: 'Hors-gel', away: 'Absent' }
    var FP = [
      { action: 'fp_comfort', label: 'Confort', icon: 'fas fa-sun', color: HEAT },
      { action: 'fp_away', label: 'Eco', icon: 'fas fa-leaf', color: '#27AE60' },
      { action: 'fp_frost_guard', label: 'Hors-gel', icon: 'far fa-snowflake', color: '#5DADE2' },
      { action: 'fp_stand_by', label: 'Arrêt', icon: 'fas fa-power-off', color: '#95A5A6' }
    ]
    var HOME = [
      { action: 'home_schedule', mode: 'schedule', label: 'Planning', icon: 'far fa-calendar-alt' },
      { action: 'home_away', mode: 'away', label: 'Absent', icon: 'fas fa-walking' },
      { action: 'home_hg', mode: 'hg', label: 'Hors-gel', icon: 'far fa-snowflake' }
    ]
    var STYLE = [
      // Version mobile : le thème jQuery Mobile ne doit pas restyler les boutons
      '.nh button,.nh select{text-transform:none;text-shadow:none;box-shadow:none;margin:0;min-height:0;font-family:inherit;letter-spacing:normal}',
      '.nh{width:100%;padding:4px 6px 8px;box-sizing:border-box;text-align:center;user-select:none}',
      '.nh-stat{position:relative;width:100%;max-width:190px;margin:0 auto}',
      '.nh-stat svg{width:100%;display:block}',
      '.nh-face{transition:fill .4s}',
      '.nh-tick{stroke:rgba(255,255,255,.28);stroke-width:2;stroke-linecap:round}',
      '.nh-tick.on{stroke:#fff;stroke-width:3}',
      '.nh-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;pointer-events:none}',
      '.nh-center .history{pointer-events:auto}',
      '.nh-label{font-size:.72em;opacity:.8;text-transform:uppercase;letter-spacing:.06em}',
      '.nh-target{font-size:2.9em;font-weight:300;line-height:1}',
      '.nh-target sup{font-size:.4em;top:-1.1em}',
      '.nh-current{font-size:.85em;opacity:.9;margin-top:2px}',
      '.nh-pending .nh-target{opacity:.65}',
      '.nh-btn{position:absolute;bottom:9%;width:17%;aspect-ratio:1;border-radius:50%;border:0;cursor:pointer;font-size:1.3em;padding:0;color:#fff;background:rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center}',
      '.nh-btn:hover{background:rgba(255,255,255,.36)}',
      '.nh-minus{left:27%}.nh-plus{right:27%}',
      '.nh-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:4px;margin:6px 0 4px}',
      '.nh-chip{font-size:.78em;padding:1px 7px;border-radius:10px;background:rgba(128,128,128,.18);white-space:nowrap}',
      '.nh-chip.alert{background:#E74C3C;color:#fff}',
      '.nh-chip.hot{background:' + HEAT + ';color:#fff}',
      '.nh-actions{display:flex;gap:4px;justify-content:center;flex-wrap:wrap;margin-top:4px}',
      '.nh-action{flex:1 1 0;min-width:54px;border:0;border-radius:8px;padding:5px 2px;cursor:pointer;font-size:.8em;color:inherit;background:rgba(128,128,128,.18)}',
      '.nh-action i{display:block;font-size:1.3em;margin-bottom:2px}',
      '.nh-action:hover{background:rgba(128,128,128,.32)}',
      '.nh-action.active{color:#fff}',
      '.nh-fp{width:120px;height:120px;margin:4px auto;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;transition:background .4s;box-shadow:inset 0 -8px 16px rgba(0,0,0,.18)}',
      '.nh-fp i{font-size:2.2em;margin-bottom:4px}',
      '.nh-fp span{font-size:1.15em}',
      '.nh .nh-select{width:100%;margin-top:6px;padding:3px;border-radius:6px;font-size:.85em}',
      '.nh-mobile .nh-stat{max-width:230px}'
    ].join('')

    var widgets = {}
    var index = {}

    function css() {
      if (document.getElementById('netatmoHeatingStyle')) return
      var style = document.createElement('style')
      style.id = 'netatmoHeatingStyle'
      style.textContent = STYLE
      document.head.appendChild(style)
    }

    function info(w, key) {
      return w.data.info[key] ? w.data.info[key].value : null
    }

    function number(value) {
      var n = parseFloat(value)
      return isNaN(n) ? null : n
    }

    /* Valeur historisée cliquable : graphique sur PC, menu Historique sur mobile (comme les widgets du core) */
    function hist(w, key, html) {
      var cmd = w.data.info[key]
      if (!cmd || !cmd.history) return html
      return '<span class="history cursor' + (w.data.mobile ? ' cmd' : '') + '" data-type="info" data-cmd_id="' + cmd.id + '" title="Historique">' + html + '</span>'
    }

    function fmt(n) {
      return (Math.round(n * 10) / 10).toString().replace('.', ',')
    }

    function escape(text) {
      var div = document.createElement('div')
      div.textContent = text == null ? '' : String(text)
      return div.innerHTML
    }

    function execute(id, value) {
      if (!id) return
      jeedom.cmd.execute({ id: id, value: value || {} })
    }

    /* Point d'un cercle : angle en degrés, 0 en haut, sens horaire */
    function polar(r, deg) {
      var rad = (deg - 90) * Math.PI / 180
      return [100 + r * Math.cos(rad), 100 + r * Math.sin(rad)]
    }

    function angle(w, value) {
      var ratio = (value - w.data.min) / (w.data.max - w.data.min)
      return -135 + 270 * Math.max(0, Math.min(1, ratio))
    }

    /* ---- Thermostat et climatisation ---- */

    function cooling(w) {
      return w.data.kind == 'clim' && info(w, 'control_mode') == 'Climatisation'
    }

    function target(w) {
      if (w.pending !== null) return w.pending
      var mode = info(w, 'setpoint_mode')
      if (mode == 'off') return null
      // Climatisation arrêtée par le planning : la dernière consigne n'est plus active
      if (number(info(w, 'setpoint_active')) === 0) return null
      var value = number(info(w, 'setpoint'))
      // Consigne absente (climatisation arrêtée par le planning) ou hors plage : pas de consigne
      if (value === null || value < w.data.min - 5) return null
      return value
    }

    function active(w) {
      var t = target(w)
      var current = number(info(w, 'temperature'))
      var power = number(info(w, 'heating_power_request'))
      if (t === null || current === null) return false
      if (power !== null && w.data.kind == 'thermostat') return power > 0
      return cooling(w) ? current > t + 0.2 : current < t - 0.2
    }

    function dial(w) {
      var t = target(w)
      var current = number(info(w, 'temperature'))
      var on = active(w)
      var face = on ? (cooling(w) ? COOL : HEAT) : '#2C3E50'
      var svg = '<svg viewBox="0 0 200 200">'
      svg += '<defs><radialGradient id="' + w.id + 'g" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></radialGradient></defs>'
      svg += '<circle class="nh-face" cx="100" cy="100" r="96" fill="' + face + '"/>'
      svg += '<circle cx="100" cy="100" r="96" fill="url(#' + w.id + 'g)"/>'
      // Graduations : allumées entre la température actuelle et la consigne
      var from = null
      var to = null
      if (t !== null && current !== null) {
        from = Math.min(angle(w, t), angle(w, current))
        to = Math.max(angle(w, t), angle(w, current))
      }
      for (var a = -135; a <= 135; a += 4.5) {
        var lit = from !== null && a >= from - 0.1 && a <= to + 0.1
        var p1 = polar(lit ? 74 : 78, a)
        var p2 = polar(88, a)
        svg += '<line class="nh-tick' + (lit ? ' on' : '') + '" x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) + '"/>'
      }
      if (current !== null) {
        var c = polar(81, angle(w, current))
        svg += '<circle cx="' + c[0].toFixed(1) + '" cy="' + c[1].toFixed(1) + '" r="4.5" fill="#fff"/>'
      }
      if (t !== null) {
        var s1 = polar(70, angle(w, t))
        var s2 = polar(92, angle(w, t))
        svg += '<line x1="' + s1[0].toFixed(1) + '" y1="' + s1[1].toFixed(1) + '" x2="' + s2[0].toFixed(1) + '" y2="' + s2[1].toFixed(1) + '" stroke="#fff" stroke-width="5" stroke-linecap="round"/>'
      }
      svg += '</svg>'

      var mode = info(w, 'setpoint_mode')
      var label = t === null ? 'Arrêt' : (cooling(w) ? 'Climatisation' : (on ? 'Chauffe' : 'Consigne'))
      if (w.pending !== null) label = 'Nouvelle consigne'
      var center = '<div class="nh-center"><div class="nh-label">' + label + '</div>'
      center += t === null ? '<div class="nh-target">' + hist(w, 'setpoint', '--') + '</div>' :'<div class="nh-target">' + (w.pending === null ? hist(w, 'setpoint', fmt(t) + '<sup>°</sup>') : fmt(t) + '<sup>°</sup>') + '</div>'
      center += '<div class="nh-current">' + (current !== null ? hist(w, 'temperature', '<i class="fas fa-thermometer-half"></i> ' + fmt(current) + '°') : '') + (mode && MODES[mode] && w.pending === null ? ' · ' + MODES[mode] : '') + '</div></div>'
      var buttons = w.data.action.set_setpoint ? '<button data-role="none" class="nh-btn nh-minus" data-nh="minus" title="-' + fmt(STEP) + '°">−</button><button data-role="none" class="nh-btn nh-plus" data-nh="plus" title="+' + fmt(STEP) + '°">+</button>' : ''
      return '<div class="nh-stat' + (w.pending !== null ? ' nh-pending' : '') + '">' + svg + center + buttons + '</div>'
    }

    function chips(w) {
      var list = []
      if (info(w, 'reachable') !== null && number(info(w, 'reachable')) === 0) list.push('<span class="nh-chip alert"><i class="fas fa-unlink"></i> Injoignable</span>')
      if (number(info(w, 'open_window')) === 1) list.push(hist(w, 'open_window', '<span class="nh-chip alert"><i class="far fa-window-maximize"></i> Fenêtre ouverte</span>'))
      var power = number(info(w, 'heating_power_request'))
      if (power !== null) list.push(hist(w, 'heating_power_request', '<span class="nh-chip' + (power > 0 ? ' hot' : '') + '"><i class="fas fa-fire"></i> ' + power + ' %</span>'))
      var boiler = number(info(w, 'boiler_status'))
      if (boiler !== null) list.push(hist(w, 'boiler_status', '<span class="nh-chip' + (boiler === 1 ? ' hot' : '') + '" title="Chaudière ' + (boiler === 1 ? 'en marche' : 'arrêtée') + '"><i class="fas fa-burn"></i> ' + (boiler === 1 ? 'Chaudière' : 'Arrêt') + '</span>'))
      if (info(w, 'humidity') !== null && info(w, 'humidity') !== '') list.push(hist(w, 'humidity', '<span class="nh-chip"><i class="fas fa-tint"></i> ' + escape(info(w, 'humidity')) + ' %</span>'))
      if (info(w, 'fan_speed') !== null && info(w, 'fan_speed') !== '') list.push('<span class="nh-chip"><i class="fas fa-fan"></i> ' + escape(info(w, 'fan_speed')) + '</span>')
      return list.length ? '<div class="nh-chips">' + list.join('') + '</div>' : ''
    }

    function roomActions(w) {
      var mode = info(w, 'setpoint_mode')
      var color = cooling(w) ? COOL : HEAT
      var defs = [
        { action: 'room_home', label: 'Planning', icon: 'far fa-calendar-alt', on: mode == 'home' || mode == 'schedule' },
        { action: 'room_max', label: 'Max', icon: 'fas fa-fire', on: mode == 'max' },
        { action: 'room_off', label: 'Arrêt', icon: 'fas fa-power-off', on: mode == 'off' }
      ]
      var html = ''
      defs.forEach(function (d) {
        if (!w.data.action[d.action]) return
        html += '<button data-role="none" class="nh-action' + (d.on ? ' active' : '') + '"' + (d.on ? ' style="background:' + color + '"' : '') + ' data-nh-action="' + d.action + '"><i class="' + d.icon + '"></i>' + d.label + '</button>'
      })
      return html ? '<div class="nh-actions">' + html + '</div>' : ''
    }

    /* ---- Fil pilote ---- */

    function filPilote(w) {
      var current = info(w, 'fp_mode')
      var def = FP.filter(function (d) { return d.label == current })[0] || { icon: 'fas fa-question', color: '#7F8C8D', label: current || '?' }
      var mode = info(w, 'setpoint_mode')
      var html = '<div class="nh-fp" style="background:' + def.color + '"><i class="' + def.icon + '"></i><span>' + escape(def.label) + '</span></div>'
      html += '<div class="nh-chips"><span class="nh-chip"><i class="far fa-clock"></i> ' + escape(MODES[mode] || mode || '') + '</span></div>'
      html += '<div class="nh-actions">'
      FP.forEach(function (d) {
        if (!w.data.action[d.action]) return
        var on = d.label == current
        html += '<button data-role="none" class="nh-action' + (on ? ' active' : '') + '"' + (on ? ' style="background:' + d.color + '"' : '') + ' data-nh-action="' + d.action + '"><i class="' + d.icon + '"></i>' + d.label + '</button>'
      })
      html += '</div>'
      if (w.data.action.room_home) {
        var planning = mode == 'home' || mode == 'schedule'
        html += '<div class="nh-actions"><button data-role="none" class="nh-action' + (planning ? ' active' : '') + '"' + (planning ? ' style="background:' + HEAT + '"' : '') + ' data-nh-action="room_home"><i class="far fa-calendar-alt"></i>Suivre le planning</button></div>'
      }
      return html
    }

    /* ---- Maison ---- */

    function home(w) {
      var mode = info(w, 'therm_mode')
      var html = '<div class="nh-actions">'
      HOME.forEach(function (d) {
        if (!w.data.action[d.action]) return
        var on = d.mode == mode
        html += '<button data-role="none" class="nh-action' + (on ? ' active' : '') + '"' + (on ? ' style="background:' + HEAT + '"' : '') + ' data-nh-action="' + d.action + '"><i class="' + d.icon + '"></i>' + d.label + '</button>'
      })
      html += '</div>'
      var control = info(w, 'control_mode')
      if (control) html += '<div class="nh-chips"><span class="nh-chip' + (control == 'Climatisation' ? '" style="background:' + COOL + ';color:#fff' : ' hot') + '"><i class="fas fa-' + (control == 'Climatisation' ? 'snowflake' : 'fire') + '"></i> ' + escape(control) + '</span></div>'
      if (w.data.action.set_schedule && w.data.schedules.length) {
        var selected = info(w, 'schedule')
        html += '<select data-role="none" class="nh-select form-control input-sm" data-nh="schedule">'
        w.data.schedules.forEach(function (s) {
          html += '<option value="' + escape(s.id) + '"' + (s.label == selected ? ' selected' : '') + '>' + escape(s.label) + '</option>'
        })
        html += '</select>'
      }
      return html
    }

    /* ---- Rendu et événements ---- */

    function render(w) {
      var html = ''
      if (w.data.kind == 'home') html = home(w)
      else if (w.data.kind == 'filpilote') html = filPilote(w)
      else html = dial(w) + chips(w) + roomActions(w)
      w.root.innerHTML = html
    }

    function adjust(w, delta) {
      var base = target(w)
      if (base === null) base = number(info(w, 'temperature')) || w.data.min
      base = Math.round(base / STEP) * STEP
      w.pending = Math.max(w.data.min, Math.min(w.data.max, base + delta))
      render(w)
      clearTimeout(w.timer)
      // Une seule commande après la dernière pression
      w.timer = setTimeout(function () {
        var value = w.pending
        execute(w.data.action.set_setpoint, { slider: value })
        w.data.info.setpoint && (w.data.info.setpoint.value = value)
        w.data.info.setpoint_mode && (w.data.info.setpoint_mode.value = 'manual')
        w.data.info.setpoint_active && (w.data.info.setpoint_active.value = 1)
        w.pending = null
        render(w)
      }, DELAY)
    }

    function bind(w) {
      w.root.addEventListener('click', function (event) {
        var button = event.target.closest('[data-nh],[data-nh-action]')
        if (!button || button.tagName == 'SELECT') return
        event.stopPropagation()
        if (button.getAttribute('data-nh') == 'minus') return adjust(w, -STEP)
        if (button.getAttribute('data-nh') == 'plus') return adjust(w, STEP)
        execute(w.data.action[button.getAttribute('data-nh-action')])
      })
      w.root.addEventListener('change', function (event) {
        if (event.target.getAttribute('data-nh') == 'schedule') {
          execute(w.data.action.set_schedule, { select: event.target.value })
        }
      })
    }

    /* Une seule fonction pour toutes les commandes : Jeedom dédoublonne par son code source */
    function onUpdate(_options) {
      (index[_options.cmd_id] || []).forEach(function (ref) {
        var w = widgets[ref[0]]
        if (!w || !document.body.contains(w.root)) {
          delete widgets[ref[0]]
          return
        }
        w.data.info[ref[1]].value = _options.value
        if (w.pending === null) render(w)
      })
    }

    function init(_id, _data) {
      css()
      var root = document.getElementById(_id)
      if (!root) return
      var w = { id: _id, root: root, data: _data, pending: null, timer: null }
      widgets[_id] = w
      if (_data.mobile) root.classList.add('nh-mobile')
      Object.keys(_data.info).forEach(function (key) {
        var cmdId = _data.info[key].id
        index[cmdId] = (index[cmdId] || []).filter(function (ref) { return widgets[ref[0]] })
        index[cmdId].push([_id, key])
        if (window.jeedom && jeedom.cmd && jeedom.cmd.addUpdateFunction) jeedom.cmd.addUpdateFunction(cmdId, onUpdate)
      })
      bind(w)
      render(w)
    }

    return { init: init }
  })()
}
