// # 浏览器-storage封装
function getStorage(key) {
  let result = localStorage.getItem(key)
  try {
    return JSON.parse(result)
  } catch {
    return result
  }
}
function setStorage(key, val) {
  if (!val && val !== 0 && val !== false) return localStorage.removeItem(key)
  localStorage.setItem(key, JSON.stringify(val))
}
function delStorage(key) {
  localStorage.removeItem(key)
}

function playAudio(type) {
  return new Audio(`./audio/${type}.mp3`).play()
}

function myAlert(msg, timeout) {
  if (!timeout) return alert(msg)
  setTimeout(() => alert(msg), timeout)
}

function loadScripts() {
  const script = document.createElement('script')
  script.src = 'js/lib/dataWriter.js'
  document.body.appendChild(script)
}

let _currentTtsAudio = null

function getSelectedVoiceKey() {
  return getStorage('hz_voice') || 'xiaoxiao'
}

function setSelectedVoiceKey(key) {
  setStorage('hz_voice', key)
}

function pickBestBrowserZhVoice() {
  if (!window.speechSynthesis) return null
  const voices = window.speechSynthesis.getVoices() || []
  const zhVoices = voices.filter((v) => /zh|cmn|chinese/i.test(v.lang || v.name))
  if (!zhVoices.length) return null
  const preferred = [
    /xiaoxiao/i,
    /xiaoyi/i,
    /yunxi/i,
    /google.*普通话|google.*zh/i,
    /siri/i,
    /enhanced|premium|neural/i,
    /meijia|sinji|tingting/i,
  ]
  for (const re of preferred) {
    const match = zhVoices.find((v) => re.test(v.name || ''))
    if (match) return match
  }
  return zhVoices[0]
}

function speakWithBrowserFallback(fullText, rate, pitch) {
  if (!window.speechSynthesis) return
  try {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(fullText)
    utterance.lang = 'zh-CN'
    utterance.rate = rate || 0.94
    utterance.pitch = pitch || 1.04
    const best = pickBestBrowserZhVoice()
    if (best) utterance.voice = best
    window.speechSynthesis.speak(utterance)
  } catch {
    // Ignore speech synthesis errors
  }
}

function speakText(text, times, rate, pitch) {
  if (!text) return
  times = times || 1
  const fullText = new Array(times).fill(String(text).trim()).join('，')
  const voiceKey = getSelectedVoiceKey()

  // Stop any previously playing TTS immediately so clicks never overlap
  if (_currentTtsAudio) {
    _currentTtsAudio.pause()
    _currentTtsAudio = null
  }
  if (window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel()
    } catch {}
  }

  const isLocalHost =
    location.hostname === 'localhost' || location.hostname === '127.0.0.1'

  if (voiceKey === 'browser' || !isLocalHost) {
    speakWithBrowserFallback(fullText, rate || 0.94, pitch || 1.04)
    return
  }

  // Prefer Microsoft Neural Voice via local /api/tts (with automatic disk caching)
  const url = `/api/tts?voice=${encodeURIComponent(voiceKey)}&text=${encodeURIComponent(fullText)}`
  const audio = new Audio(url)
  _currentTtsAudio = audio
  audio.onerror = () => {
    if (_currentTtsAudio === audio) {
      speakWithBrowserFallback(fullText, rate || 0.94, pitch || 1.04)
    }
  }
  audio.play().catch(() => {
    if (_currentTtsAudio === audio) {
      speakWithBrowserFallback(fullText, rate || 0.94, pitch || 1.04)
    }
  })
}

function listHanzi(target, val, size) {
  console.log('listHanzi..', target, val, size);
  target.innerHTML = ''
  size = size || 75
  val && val.trim() && myCharDataLoader(val, (data) => {
    for (var i = 0; i < data.strokes.length; i++) {
      var strokesPortion = data.strokes.slice(0, i + 1);
      renderFanningStrokes(target, strokesPortion, size);
    }
  })
}

function renderFanningStrokes(target, strokes, size) {
  var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.style = `width: ${size}px; height: ${size}px; border: 1px solid #EEE; margin-right: 3px`
  target.appendChild(svg);
  var group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  var transformData = HanziWriter.getScalingTransform(size, size);
  group.setAttributeNS(null, 'transform', transformData.transform);
  svg.appendChild(group);

  strokes.forEach(function (strokePath, ind) {
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttributeNS(null, 'd', strokePath);
    path.style.fill = '#555';
    if (ind === strokes.length - 1) path.style.fill = '#ff6347'; // 最后一个笔画不填充颜色（即不闭合路径
    group.appendChild(path);
  });
}

function aniHanzi(target, val, size) {
  if (!target || !val) return
  target.innerHTML = ''
  size = size || 150
  let writer = HanziWriter.create(target, val, {
    charDataLoader: myCharDataLoader,
    width: size,
    height: size,
    showCharacter: false,
    padding: 5,
    strokeAnimationSpeed: 1, // 动画速度
    delayBetweenStrokes: 500, // 每个笔画之间的间隔时间 ms
  });
  writer.loopCharacterAnimation();
}

function writeHanzi(target, val, size, callback) {
  if (!target || !val) return
  target.innerHTML = ''
  size = size || 150
  let writer = HanziWriter.create(target, val, {
    charDataLoader: myCharDataLoader,
    width: size,
    height: size,
    showCharacter: false,
    showHintAfterMisses: 2,
    padding: 5,
  });
  writer.quiz({
    onCorrectStroke: function(strokeData) {
      callback && callback(strokeData, strokeData.strokeNum + 1, strokeData.strokeNum + 1 + strokeData.strokesRemaining);
    },
  });
}

function myCharDataLoader(char, onComplete, onError) {
  if (typeof window.writerData === 'undefined') window.writerData = {}
  if (window.writerData[char]) {
    onComplete(window.writerData[char])
    return
  }
  const cdnUrl = `https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/${encodeURIComponent(char)}.json`
  fetch(cdnUrl)
    .then((res) => {
      if (!res.ok) throw new Error('HTTP ' + res.status)
      return res.json()
    })
    .then((data) => {
      if (!data) throw new Error('Empty stroke data')
      window.writerData[char] = data
      onComplete(data)
    })
    .catch((err) => {
      if (typeof HanziWriter !== 'undefined' && HanziWriter.loadCharacterData) {
        HanziWriter.loadCharacterData(char)
          .then((data) => {
            if (!data) return onError && onError(err)
            window.writerData[char] = data
            onComplete(data)
          })
          .catch((e) => onError && onError(e))
      } else if (onError) {
        onError(err)
      }
    })
}

window.dnotifyTimer = null
function dnotify(txt, time) {
  clearTimeout(dnotifyTimer)
  if (document.getElementById('dnotify')) {
    document.getElementById('dnotify').innerHTML = txt
    document.getElementById('dnotify').style.display = 'block';
  } else {
    var notEle = document.createElement('div');
    notEle.id = 'dnotify'
    notEle.innerHTML = txt;
    notEle.style = `display: flex; min-width: 330px;max-width: 40%; padding: 6px 12px 6px 12px; color:#333; box-sizing: border-box; border: 1px solid #ebeef5; 
    position: fixed; background-color: #fff; top:10px;right:10px;z-index: 9999999; box-shadow: 0 2px 12px 0 rgba(0,0,0,.1); text-align: center;justify-content: center;
    transition: opacity .3s,transform .3s,left .3s,right .3s,top .4s,bottom .3s;  overflow: hidden;font-size: 14px;line-height: 1.4; border-radius: 8px; `
    document.body.append(notEle)
  } 
  dnotifyTimer = setTimeout(function(){ document.getElementById('dnotify').style.display = 'none'; }, time ? time : 3000)
}

function getRandomColor(maxRGBValue = 180) {
    // 确保 maxRGBValue 在合理范围内
    maxRGBValue = Math.min(255, Math.max(0, maxRGBValue));

    // 生成红、绿、蓝分量，每个分量都在 0 到 maxRGBValue 之间
    const r = Math.floor(Math.random() * (maxRGBValue + 1));
    const g = Math.floor(Math.random() * (maxRGBValue + 1));
    const b = Math.floor(Math.random() * (maxRGBValue + 1));

    // 将RGB值转换为十六进制字符串，并确保是两位数
    const toHex = (c) => {
        const hex = c.toString(16);
        return hex.length === 1 ? '0' + hex : hex;
    };

    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// var writer = HanziWriter.create('docs-target-7', '测', {
//   width: 150,
//   height: 150,
//   showCharacter: false,
//   showHintAfterMisses: 3,
//   padding: 5,
//   strokeAnimationSpeed: 1, // 动画速度
//   delayBetweenStrokes: 500, // 每个笔画之间的间隔时间 ms
// });
// writer.quiz();
// document.getElementById('docs-target-7-button').addEventListener('click', function () {
//   writer.quiz();
// });
// document.getElementById('animate-button').addEventListener('click', function() {
//   writer.animateCharacter();
// });