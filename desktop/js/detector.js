/* Widget détecteur Netatmo (fumée ou monoxyde de carbone) : alarme, communication, événements */
if (typeof window.netatmoDetector !== 'object') {
  window.netatmoDetector = (function () {
    var OK = '#27AE60'
    var ALARM = '#E74C3C'
    var UNKNOWN = '#7F8C8D'
    var KINDS = {
      smoke: { key: 'smoke', name: 'Fumée', alarm: 'Fumée détectée !', icon: 'fas fa-fire' },
      co: { key: 'co_alarm', name: 'Monoxyde de carbone', alarm: 'Monoxyde de carbone !', icon: 'fas fa-exclamation-triangle' }
    }
    var STYLE = [
      // Version mobile : le thème jQuery Mobile ne doit pas restyler les boutons
      '.nd button{text-transform:none;text-shadow:none;box-shadow:none;margin:0;min-height:0;font-family:inherit;letter-spacing:normal}',
      '.nd{width:100%;padding:4px 8px 8px;box-sizing:border-box;text-align:center}',
      '.nd-status{width:112px;height:112px;margin:4px auto 6px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;box-shadow:inset 0 -8px 16px rgba(0,0,0,.18)}',
      '.nd-status i{font-size:2.4em;margin-bottom:4px}',
      '.nd-status small{font-size:.75em;line-height:1.2;max-width:84px}',
      '.nd-alarm{animation:ndPulse 1s ease-in-out infinite}',
      '@keyframes ndPulse{0%,100%{box-shadow:0 0 0 0 rgba(231,76,60,.7)}50%{box-shadow:0 0 0 14px rgba(231,76,60,0)}}',
      '.nd-label{font-weight:600;margin-bottom:6px}',
      '.nd-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:4px}',
      '.nd-chip{font-size:.78em;padding:1px 7px;border-radius:10px;background:rgba(128,128,128,.18);white-space:nowrap}',
      '.nd-event{font-size:.8em;opacity:.85;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.nd .nd-btn{width:100%;margin-top:6px;border:0;border-radius:8px;padding:5px;cursor:pointer;font-size:.8em;color:inherit;background:rgba(128,128,128,.18)}',
      '.nd-btn:hover{background:rgba(128,128,128,.32)}',
      '.nd-btn.active{background:#34495E;color:#fff}'
    ].join('')
    var widgets = {}
    var index = {}

    function css() {
      if (document.getElementById('netatmoDetectorStyle')) return
      var style = document.createElement('style')
      style.id = 'netatmoDetectorStyle'
      style.textContent = STYLE
      document.head.appendChild(style)
    }

    function info(w, key) {
      var cmd = w.data.info[key]
      return (cmd && cmd.value !== null && cmd.value !== '') ? cmd.value : null
    }

    function hist(w, key, html) {
      var cmd = w.data.info[key]
      if (!cmd || !cmd.history) return html
      return '<div class="history cursor' + (w.data.mobile ? ' cmd' : '') + '" style="display:contents" data-type="info" data-cmd_id="' + cmd.id + '" title="Historique">' + html + '</div>'
    }

    function escape(text) {
      var div = document.createElement('div')
      div.textContent = text == null ? '' : String(text)
      return div.innerHTML
    }

    function ago(date) {
      var time = date ? new Date(String(date).replace(' ', 'T')).getTime() : NaN
      if (isNaN(time)) return ''
      var minutes = Math.round((Date.now() - time) / 60000)
      if (minutes < 60) return 'il y a ' + Math.max(1, minutes) + ' min'
      if (minutes < 1440) return 'il y a ' + Math.round(minutes / 60) + ' h'
      return 'il y a ' + Math.round(minutes / 1440) + ' j'
    }

    function wifi(value) {
      var n = parseInt(value)
      if (isNaN(n)) return null
      if (n < 56) return { label: 'Wi-Fi bon', icon: 'fas fa-wifi' }
      if (n < 71) return { label: 'Wi-Fi moyen', icon: 'fas fa-wifi' }
      return { label: 'Wi-Fi faible', icon: 'fas fa-exclamation' }
    }

    function render(w) {
      var kind = KINDS[w.data.kind] || KINDS.smoke
      var alarm = parseInt(info(w, kind.key)) === 1
      // Gris tant qu'aucun événement réel n'est arrivé : rien ne prouve que les alarmes remontent
      var confirmed = info(w, 'last_event') !== null
      var color = alarm ? ALARM : (confirmed ? OK : UNKNOWN)
      var html = hist(w, kind.key, '<div class="nd-status' + (alarm ? ' nd-alarm' : '') + '" style="background:' + color + '">'
        + '<i class="' + (alarm ? kind.icon : (confirmed ? 'fas fa-check' : 'fas fa-question')) + '"></i><small>' + (alarm ? 'ALARME' : 'Aucune alarme reçue') + '</small></div>')
      html += '<div class="nd-label"' + (alarm ? ' style="color:' + ALARM + '"' : '') + '>' + (alarm ? kind.alarm : kind.name) + '</div>'
      var chips = ''
      var seen = info(w, 'last_seen')
      if (seen) chips += '<span class="nd-chip" title="Dernière communication avec Netatmo"><i class="far fa-clock"></i> ' + ago(seen) + '</span>'
      var signal = wifi(info(w, 'wifi_strength'))
      if (signal) chips += '<span class="nd-chip"><i class="' + signal.icon + '"></i> ' + signal.label + '</span>'
      if (chips) html += '<div class="nd-chips">' + chips + '</div>'
      var event = info(w, 'last_event')
      if (event) html += '<div class="nd-event" title="' + escape(event) + '"><i class="fas fa-bell"></i> ' + escape(event) + ' · ' + ago(info(w, 'last_event_date')) + '</div>'
      html += '<button data-role="none" class="nd-btn" data-nd="events"><i class="fas fa-history"></i> Événements</button>'
      w.main.innerHTML = html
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
      root.innerHTML = '<div class="nd-main"></div>'
      var w = { id: _id, root: root, data: _data, main: root.querySelector('.nd-main') }
      widgets[_id] = w
      root.addEventListener('click', function (event) {
        if (!event.target.closest('[data-nd="events"]')) return
        event.stopPropagation()
        netatmoEvents.popup(w.data.eqId, w.data.name)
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
