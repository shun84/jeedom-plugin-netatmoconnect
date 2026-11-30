/* Widget caméra Netatmo : image et direct (camera.js), surveillance, éclairage, dernier événement */
if (typeof window.netatmoCameraWidget !== 'object') {
  window.netatmoCameraWidget = (function () {
    var ON = '#27AE60'
    var WARM = '#E8822A'
    var STYLE = [
      // Version mobile : le thème jQuery Mobile ne doit pas restyler les boutons
      '.nc button{text-transform:none;text-shadow:none;box-shadow:none;margin:0;min-height:0;font-family:inherit;letter-spacing:normal}',
      '.nc{width:100%;padding:2px 6px 8px;box-sizing:border-box}',
      '.nc-view{position:relative;width:100%;aspect-ratio:16/9;border-radius:8px;overflow:hidden;background:#111}',
      '.nc-view .netatmoCamera{position:absolute;inset:0;margin:0!important}',
      '.nc-view .netatmoSnapshot,.nc-view .netatmoLive{width:100%;height:100%;object-fit:cover}',
      '.nc-view .netatmoMessage{position:absolute;top:50%;left:0;right:0;transform:translateY(-50%);color:#ddd;text-align:center}',
      '.nc-overlay{position:absolute;inset:0;pointer-events:none;color:#fff;font-size:.8em}',
      '.nc-overlay>*{pointer-events:auto}',
      '.nc-badge{position:absolute;top:6px;left:6px;padding:2px 8px;border-radius:10px;background:rgba(0,0,0,.55)}',
      '.nc-badge i{font-size:.75em;margin-right:4px}',
      '.nc-live{position:absolute;top:6px;right:6px;padding:2px 9px;border-radius:10px;border:0;cursor:pointer;font:inherit;color:#fff;background:rgba(0,0,0,.55)}',
      '.nc-live i{font-size:.8em;margin-right:3px}',
      '.nc-live:hover{background:#E74C3C}',
      '.nc-live.on{background:#E74C3C}',
      '.nc-overlay>.nc-event{pointer-events:none}',
      '.nc-event{position:absolute;left:0;right:0;bottom:0;padding:16px 8px 5px;text-align:left;background:linear-gradient(transparent,rgba(0,0,0,.75));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.nc-event span{opacity:.75;margin-left:4px}',
      '.nc-offline{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);font-size:1.1em}',
      '.nc-actions{display:flex;gap:4px;margin-top:6px;flex-wrap:wrap}',
      '.nc-btn{flex:1 1 0;min-width:60px;border:0;border-radius:8px;padding:5px 2px;cursor:pointer;font-size:.8em;color:inherit;background:rgba(128,128,128,.18)}',
      '.nc-btn i{display:block;font-size:1.25em;margin-bottom:2px}',
      '.nc-btn:hover{background:rgba(128,128,128,.32)}',
      '.nc-btn.active{color:#fff}',
      '.nc-group{flex:2 1 0;display:flex;gap:2px;min-width:150px}',
      '.nc-group .nc-btn{min-width:0}'
    ].join('')
    var widgets = {}
    var index = {}

    function css() {
      if (document.getElementById('netatmoCameraStyle')) return
      var style = document.createElement('style')
      style.id = 'netatmoCameraStyle'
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

    function ago(date) {
      var time = date ? new Date(String(date).replace(' ', 'T')).getTime() : NaN
      if (isNaN(time)) return ''
      var minutes = Math.round((Date.now() - time) / 60000)
      if (minutes < 1) return 'à l\'instant'
      if (minutes < 60) return 'il y a ' + minutes + ' min'
      if (minutes < 1440) return 'il y a ' + Math.round(minutes / 60) + ' h'
      return 'il y a ' + Math.round(minutes / 1440) + ' j'
    }

    function live(w) {
      var video = w.root.querySelector('.netatmoLive')
      return video && video.style.display != 'none'
    }

    function overlay(w) {
      var html = ''
      var monitoring = info(w, 'monitoring')
      if (monitoring !== null) {
        var on = parseInt(monitoring) === 1
        html += '<span class="nc-badge"><i class="fas fa-circle" style="color:' + (on ? ON : '#95A5A6') + '"></i>' + (on ? 'Surveillance' : 'Surveillance coupée') + '</span>'
      }
      if (w.data.live && info(w, 'snapshot_url') !== null) {
        html += '<button data-role="none" class="nc-live' + (live(w) ? ' on' : '') + '" data-nc="live"><i class="fas fa-' + (live(w) ? 'stop' : 'play') + '"></i> ' + (live(w) ? 'Arrêter' : 'Direct') + '</button>'
      }
      var event = info(w, 'last_event')
      // Pendant le direct, le bas de l'image est réservé aux contrôles de la vidéo
      if (event !== null && !live(w)) {
        html += '<div class="nc-event" title="' + escape(event) + '"><i class="fas fa-bell"></i> ' + escape(event) + '<span>' + ago(info(w, 'last_event_date')) + '</span></div>'
      }
      if (info(w, 'reachable') !== null && parseInt(info(w, 'reachable')) === 0) {
        html += '<div class="nc-offline"><i class="fas fa-unlink"></i>&nbsp;Injoignable</div>'
      }
      return html
    }

    function button(w, action, label, icon, active, color) {
      if (!w.data.action[action]) return ''
      return '<button data-role="none" class="nc-btn' + (active ? ' active' : '') + '"' + (active ? ' style="background:' + color + '"' : '') + ' data-nc-action="' + action + '"><i class="' + icon + '"></i>' + label + '</button>'
    }

    function actions(w) {
      var html = ''
      var monitoring = info(w, 'monitoring')
      if (monitoring !== null) {
        var on = parseInt(monitoring) === 1
        html += on
          ? button(w, 'monitoring_off', 'Surveillance', 'fas fa-video', true, ON)
          : button(w, 'monitoring_on', 'Surveillance', 'fas fa-video-slash', false)
      }
      var light = info(w, 'floodlight')
      if (light !== null) {
        html += '<div class="nc-group">'
        html += button(w, 'floodlight_auto', 'Auto', 'fas fa-magic', light == 'auto', WARM)
        html += button(w, 'floodlight_on', 'Allumé', 'fas fa-lightbulb', light == 'on', WARM)
        html += button(w, 'floodlight_off', 'Éteint', 'far fa-lightbulb', light == 'off', '#7F8C8D')
        html += '</div>'
      }
      html += '<button data-role="none" class="nc-btn" data-nc="events"><i class="fas fa-history"></i>Événements</button>'
      return html
    }

    function render(w) {
      w.overlay.innerHTML = overlay(w)
      w.actions.innerHTML = actions(w)
      w.actions.style.display = w.actions.innerHTML == '' ? 'none' : ''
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
      root.innerHTML = '<div class="nc-view"><div class="netatmoCamera" id="' + _id + 'v">'
        + '<img class="netatmoSnapshot cursor" alt="" title="Cliquer pour le direct" style="display:none;">'
        + '<video class="netatmoLive" muted autoplay playsinline controls style="display:none;"></video>'
        + '<div class="netatmoMessage"></div></div><div class="nc-overlay"></div></div><div class="nc-actions"></div>'
      var w = { id: _id, root: root, data: _data, overlay: root.querySelector('.nc-overlay'), actions: root.querySelector('.nc-actions') }
      widgets[_id] = w
      var snapshot = _data.info.snapshot_url
      if (snapshot && window.netatmoCamera) {
        netatmoCamera(_id + 'v', _data.eqId, snapshot.id, snapshot.value || '', _data.text)
      }
      // Pas de direct pour cette caméra : le clic sur l'image ne le lance pas
      if (!_data.live) root.querySelector('.netatmoSnapshot').style.pointerEvents = 'none'
      // Le bouton Direct suit l'état du lecteur
      var video = root.querySelector('.netatmoLive')
      ;['play', 'pause', 'emptied'].forEach(function (name) {
        video.addEventListener(name, function () { render(w) })
      })
      root.addEventListener('click', function (event) {
        var target = event.target.closest('[data-nc],[data-nc-action]')
        if (!target) return
        event.stopPropagation()
        if (target.getAttribute('data-nc') == 'events') return netatmoEvents.popup(w.data.eqId, w.data.name)
        if (target.getAttribute('data-nc') == 'live') {
          if (live(w)) {
            video.pause()
          } else {
            root.querySelector('.netatmoSnapshot').click()
          }
          return render(w)
        }
        jeedom.cmd.execute({ id: w.data.action[target.getAttribute('data-nc-action')] })
      })
      Object.keys(_data.info).forEach(function (key) {
        var cmdId = _data.info[key].id
        index[cmdId] = (index[cmdId] || []).filter(function (ref) { return widgets[ref[0]] })
        index[cmdId].push([_id, key])
        if (window.jeedom && jeedom.cmd && jeedom.cmd.addUpdateFunction) jeedom.cmd.addUpdateFunction(cmdId, onUpdate)
      })
      render(w)
      // Rafraîchit le « il y a X min » du dernier événement
      var timer = setInterval(function () {
        if (!document.body.contains(root)) return clearInterval(timer)
        render(w)
      }, 60000)
    }

    return { init: init }
  })()
}
