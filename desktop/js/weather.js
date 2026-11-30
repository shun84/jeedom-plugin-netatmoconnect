/* Widgets météo Netatmo : extérieur, intérieur (station, modules, qualité de l'air), vent, pluie */
if (typeof window.netatmoWeather !== 'object') {
  window.netatmoWeather = (function () {
    var COLD = '#5DADE2'
    var WARM = '#E8822A'
    var STYLE = [
      '.nw{width:100%;padding:4px 8px 8px;box-sizing:border-box;text-align:center}',
      '.nw-big{font-size:2.6em;font-weight:300;line-height:1.1}',
      '.nw-big sup{font-size:.45em;top:-1em}',
      '.nw-big small{font-size:.4em;margin-left:2px}',
      '.nw-trend{font-size:.35em;vertical-align:middle;margin-left:4px;opacity:.75}',
      '.nw-sub{font-size:.85em;opacity:.8}',
      '.nw-range{position:relative;height:6px;border-radius:3px;margin:8px 4px 2px;background:linear-gradient(90deg,' + COLD + ',' + WARM + ')}',
      '.nw-range i{position:absolute;top:50%;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;background:#fff;border:2px solid #34495E;box-sizing:border-box}',
      '.nw-minmax{display:flex;justify-content:space-between;font-size:.78em;opacity:.8;padding:0 2px}',
      '.nw-gauges{display:flex;justify-content:space-around;margin-top:8px}',
      '.nw-gauge{width:31%;position:relative}',
      '.nw-gauge svg{width:100%;display:block}',
      '.nw-gauge b{position:absolute;top:0;left:0;right:0;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:.85em;font-weight:600;line-height:1.1}',
      '.nw-gauge b span{font-size:.75em;font-weight:400;opacity:.75}',
      '.nw-gauge div{font-size:.72em;opacity:.8;margin-top:1px}',
      '.nw-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:4px;margin-top:8px}',
      '.nw-chip{font-size:.78em;padding:1px 7px;border-radius:10px;background:rgba(128,128,128,.18);white-space:nowrap}',
      '.nw-chip.alert{background:#E74C3C;color:#fff}',
      '.nw-compass{width:100%;max-width:150px;margin:0 auto;position:relative}',
      '.nw-compass svg{width:100%;display:block}',
      '.nw-compass .nw-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}',
      '.nw-compass .nw-center b{font-size:1.6em;font-weight:400;line-height:1}',
      '.nw-compass .nw-center span{font-size:.75em;opacity:.75}',
      '.nw-drop{width:70px;margin:0 auto}',
      '.nw-date{font-size:.72em;opacity:.6;margin-top:6px}',
      '.nw-empty{padding:18px 0;opacity:.7}'
    ].join('')
    var widgets = {}
    var index = {}

    function css() {
      if (document.getElementById('netatmoWeatherStyle')) return
      var style = document.createElement('style')
      style.id = 'netatmoWeatherStyle'
      style.textContent = STYLE
      document.head.appendChild(style)
    }

    function val(w, key) {
      var cmd = w.data.info[key]
      if (!cmd || cmd.value === null || cmd.value === '') return null
      var n = parseFloat(cmd.value)
      return isNaN(n) ? cmd.value : n
    }

    /* Valeur historisée cliquable : graphique sur PC, menu Historique sur mobile (comme les widgets du core) */
    function hist(w, key, html) {
      var cmd = w.data.info[key]
      if (!cmd || !cmd.history) return html
      // Contenu en blocs (jauge, boussole) : enveloppe sans effet sur la mise en page
      var tag = /<(div|svg)/.test(html) ? 'div' : 'span'
      return '<' + tag + ' class="history cursor' + (w.data.mobile ? ' cmd' : '') + '"' + (tag == 'div' ? ' style="display:contents"' : '') + ' data-type="info" data-cmd_id="' + cmd.id + '" title="Historique">' + html + '</' + tag + '>'
    }

    function fmt(n, digits) {
      if (n === null || typeof n !== 'number') return '--'
      var f = Math.pow(10, digits === undefined ? 1 : digits)
      return (Math.round(n * f) / f).toString().replace('.', ',')
    }

    function trend(value) {
      if (value == 'up') return '<i class="nw-trend fas fa-arrow-up" title="En hausse"></i>'
      if (value == 'down') return '<i class="nw-trend fas fa-arrow-down" title="En baisse"></i>'
      if (value == 'stable') return '<i class="nw-trend fas fa-arrow-right" title="Stable"></i>'
      return ''
    }

    function ago(date) {
      if (!date) return ''
      var time = new Date(date.replace(' ', 'T')).getTime()
      if (isNaN(time)) return ''
      var minutes = Math.round((Date.now() - time) / 60000)
      if (minutes < 1) return 'à l\'instant'
      if (minutes < 60) return 'il y a ' + minutes + ' min'
      if (minutes < 1440) return 'il y a ' + Math.round(minutes / 60) + ' h'
      return 'il y a ' + Math.round(minutes / 1440) + ' j'
    }

    function lastDate(w) {
      var latest = ''
      Object.keys(w.data.info).forEach(function (key) {
        if (key != 'reachable' && w.data.info[key].date > latest) latest = w.data.info[key].date
      })
      return latest
    }

    function footer(w) {
      var html = ''
      if (val(w, 'reachable') === 0) html += '<div class="nw-chips"><span class="nw-chip alert"><i class="fas fa-unlink"></i> Injoignable</span></div>'
      var date = lastDate(w)
      if (date) html += '<div class="nw-date"><i class="far fa-clock"></i> ' + ago(date) + '</div>'
      return html
    }

    function temperature(w) {
      var t = val(w, 'Temperature')
      if (t === null) return ''
      var html = '<div class="nw-big">' + hist(w, 'Temperature', fmt(t) + '<sup>°</sup>') + trend(val(w, 'temp_trend')) + '</div>'
      var min = val(w, 'min_temp')
      var max = val(w, 'max_temp')
      if (typeof min == 'number' && typeof max == 'number' && max > min) {
        var ratio = Math.max(0, Math.min(1, (t - min) / (max - min)))
        html += '<div class="nw-range"><i style="left:' + (ratio * 100).toFixed(1) + '%"></i></div>'
        html += '<div class="nw-minmax"><span><i class="fas fa-long-arrow-alt-down"></i> ' + fmt(min) + '°</span><span><i class="fas fa-long-arrow-alt-up"></i> ' + fmt(max) + '°</span></div>'
      }
      return html
    }

    /* Jauge circulaire : valeur, plage, couleur, libellé */
    function gauge(w, key, value, min, max, color, unit, label) {
      return hist(w, key, gaugeHtml(value, min, max, color, unit, label))
    }

    function gaugeHtml(value, min, max, color, unit, label) {
      var ratio = typeof value == 'number' ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0
      var length = 2 * Math.PI * 40
      var svg = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="none" stroke="rgba(128,128,128,.22)" stroke-width="9"/>'
      svg += '<circle cx="50" cy="50" r="40" fill="none" stroke="' + color + '" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + (length * ratio).toFixed(1) + ' ' + length.toFixed(1) + '" transform="rotate(-90 50 50)"/></svg>'
      return '<div class="nw-gauge">' + svg + '<b>' + (typeof value == 'number' ? fmt(value, 0) : '--') + '<span>' + unit + '</span></b><div>' + label + '</div></div>'
    }

    function co2Color(value) {
      if (value < 800) return '#27AE60'
      if (value < 1000) return '#9ACD32'
      if (value < 1500) return '#F39C12'
      return '#E74C3C'
    }

    function outdoor(w) {
      var html = temperature(w)
      var humidity = val(w, 'Humidity')
      if (humidity !== null) html += '<div class="nw-chips">' + hist(w, 'Humidity', '<span class="nw-chip"><i class="fas fa-tint"></i> ' + fmt(humidity, 0) + ' %</span>') + '</div>'
      return html
    }

    function indoor(w) {
      var html = temperature(w)
      var gauges = ''
      var humidity = val(w, 'Humidity')
      if (humidity !== null) gauges += gauge(w, 'Humidity', humidity, 0, 100, (humidity < 30 || humidity > 70) ? '#F39C12' : COLD, '%', 'Humidité')
      var co2 = val(w, 'CO2')
      if (co2 !== null) gauges += gauge(w, 'CO2', co2, 400, 2000, co2Color(co2), 'ppm', 'CO2')
      var noise = val(w, 'Noise')
      if (noise !== null) gauges += gauge(w, 'Noise', noise, 30, 90, noise > 65 ? '#F39C12' : '#8E44AD', 'dB', 'Bruit')
      if (gauges) html += '<div class="nw-gauges">' + gauges + '</div>'
      var chips = ''
      var pressure = val(w, 'Pressure')
      if (pressure !== null) chips += hist(w, 'Pressure', '<span class="nw-chip"><i class="fas fa-tachometer-alt"></i> ' + fmt(pressure, 0) + ' mbar' + trend(val(w, 'pressure_trend')).replace('nw-trend', 'nw-trend-s') + '</span>')
      var health = val(w, 'health_idx')
      if (health !== null) {
        var labels = ['Sain', 'Correct', 'Moyen', 'Mauvais', 'Malsain']
        var colors = ['#27AE60', '#9ACD32', '#F39C12', '#E67E22', '#E74C3C']
        chips += hist(w, 'health_idx', '<span class="nw-chip" style="background:' + (colors[health] || '#7F8C8D') + ';color:#fff"><i class="fas fa-heartbeat"></i> ' + (labels[health] || health) + '</span>')
      }
      if (chips) html += '<div class="nw-chips">' + chips + '</div>'
      return html
    }

    function cardinal(angle) {
      var names = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']
      return names[Math.round(((angle % 360) + 360) % 360 / 45) % 8]
    }

    function wind(w) {
      var speed = val(w, 'WindStrength')
      var angle = val(w, 'WindAngle')
      if (speed === null && angle === null) return '<div class="nw-empty"><i class="fas fa-wind fa-2x"></i><br>Aucune mesure</div>'
      var svg = '<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="78" fill="none" stroke="rgba(128,128,128,.3)" stroke-width="2"/>'
      for (var a = 0; a < 360; a += 15) {
        var major = a % 90 === 0
        var r1 = major ? 66 : 71
        var rad = (a - 90) * Math.PI / 180
        svg += '<line x1="' + (100 + r1 * Math.cos(rad)).toFixed(1) + '" y1="' + (100 + r1 * Math.sin(rad)).toFixed(1) + '" x2="' + (100 + 78 * Math.cos(rad)).toFixed(1) + '" y2="' + (100 + 78 * Math.sin(rad)).toFixed(1) + '" stroke="currentColor" stroke-opacity="' + (major ? '.8' : '.35') + '" stroke-width="' + (major ? 3 : 2) + '"/>'
      }
      ;[['N', 100, 15], ['E', 191, 106], ['S', 100, 197], ['O', 9, 106]].forEach(function (p) {
        svg += '<text x="' + p[1] + '" y="' + p[2] + '" text-anchor="middle" font-size="17" font-weight="bold" fill="currentColor" fill-opacity=".85">' + p[0] + '</text>'
      })
      if (typeof angle == 'number') {
        // Flèche qui part de la direction d'où vient le vent et pointe vers le centre
        svg += '<g transform="rotate(' + angle + ' 100 100)"><line x1="100" y1="26" x2="100" y2="44" stroke="' + WARM + '" stroke-width="5" stroke-linecap="round"/><path d="M100 62 L88 40 L100 46 L112 40 Z" fill="' + WARM + '"/></g>'
      }
      svg += '</svg>'
      var html = hist(w, 'WindStrength', '<div class="nw-compass">' + svg + '<div class="nw-center"><b>' + fmt(speed, 0) + '</b><span>km/h</span></div></div>')
      var chips = ''
      if (typeof angle == 'number') chips += hist(w, 'WindAngle', '<span class="nw-chip"><i class="fas fa-location-arrow"></i> Vent du ' + cardinal(angle) + '</span>')
      var gust = val(w, 'GustStrength')
      if (gust !== null) chips += hist(w, 'GustStrength', '<span class="nw-chip"><i class="fas fa-wind"></i> Rafales ' + fmt(gust, 0) + ' km/h</span>')
      return html + (chips ? '<div class="nw-chips">' + chips + '</div>' : '')
    }

    function rain(w) {
      var day = val(w, 'sum_rain_24')
      var hour = val(w, 'sum_rain_1')
      var now = val(w, 'Rain')
      if (day === null && hour === null && now === null) return '<div class="nw-empty"><i class="fas fa-cloud-rain fa-2x"></i><br>Aucune mesure</div>'
      // Goutte remplie selon le cumul du jour (pleine à 20 mm)
      var level = typeof day == 'number' ? Math.max(0, Math.min(1, day / 20)) : 0
      var y = (100 - 82 * level).toFixed(1)
      var id = w.id + 'drop'
      var drop = '<svg class="nw-drop" viewBox="0 0 80 104"><defs><clipPath id="' + id + '"><path d="M40 4 C40 4 8 44 8 66 A32 32 0 0 0 72 66 C72 44 40 4 40 4 Z"/></clipPath></defs>'
      drop += '<path d="M40 4 C40 4 8 44 8 66 A32 32 0 0 0 72 66 C72 44 40 4 40 4 Z" fill="rgba(128,128,128,.18)"/>'
      drop += '<rect x="0" y="' + y + '" width="80" height="104" fill="' + COLD + '" clip-path="url(#' + id + ')"/>'
      drop += '<path d="M40 4 C40 4 8 44 8 66 A32 32 0 0 0 72 66 C72 44 40 4 40 4 Z" fill="none" stroke="' + COLD + '" stroke-width="3"/></svg>'
      var html = hist(w, 'sum_rain_24', drop + '<div class="nw-big">' + fmt(day) + '<small>mm</small></div>') + '<div class="nw-sub">aujourd\'hui</div>'
      html += '<div class="nw-chips">' + hist(w, 'sum_rain_1', '<span class="nw-chip"><i class="fas fa-clock"></i> 1 h : ' + fmt(hour) + ' mm</span>')
      if (typeof now == 'number') html += hist(w, 'Rain', now > 0
        ? '<span class="nw-chip" style="background:' + COLD + ';color:#fff"><i class="fas fa-cloud-showers-heavy"></i> Il pleut : ' + fmt(now) + ' mm</span>'
        : '<span class="nw-chip"><i class="fas fa-cloud"></i> Pas de pluie</span>')
      return html + '</div>'
    }

    function render(w) {
      var kinds = { outdoor: outdoor, indoor: indoor, wind: wind, rain: rain }
      w.root.innerHTML = (kinds[w.data.kind] || indoor)(w) + footer(w)
    }

    function onUpdate(_options) {
      (index[_options.cmd_id] || []).forEach(function (ref) {
        var w = widgets[ref[0]]
        if (!w || !document.body.contains(w.root)) {
          delete widgets[ref[0]]
          return
        }
        w.data.info[ref[1]].value = _options.value
        if (_options.collectDate || _options.valueDate) w.data.info[ref[1]].date = _options.collectDate || _options.valueDate
        render(w)
      })
    }

    function init(_id, _data) {
      css()
      var root = document.getElementById(_id)
      if (!root) return
      var w = { id: _id, root: root, data: _data }
      widgets[_id] = w
      Object.keys(_data.info).forEach(function (key) {
        var cmdId = _data.info[key].id
        index[cmdId] = (index[cmdId] || []).filter(function (ref) { return widgets[ref[0]] })
        index[cmdId].push([_id, key])
        if (window.jeedom && jeedom.cmd && jeedom.cmd.addUpdateFunction) jeedom.cmd.addUpdateFunction(cmdId, onUpdate)
      })
      render(w)
      // Rafraîchit le « il y a X min »
      var timer = setInterval(function () {
        if (!document.body.contains(root)) return clearInterval(timer)
        render(w)
      }, 60000)
    }

    return { init: init }
  })()
}
