// 合并原版 1249 字与扩充字库，总计 2300+ 去重常用汉字（全部带精准拼音、词语、例句）
const _mergedMap = new Map()
;(window.dataList || []).forEach((item) => {
  if (item && item.w && !_mergedMap.has(item.w)) _mergedMap.set(item.w, item)
})
;(window.expandedDataList || []).forEach((item) => {
  if (item && item.w && !_mergedMap.has(item.w)) _mergedMap.set(item.w, item)
})
window.dataList = Array.from(_mergedMap.values())

let listTemp = window.dataList.map((item, ind) => ({ ...item, _idx: ind }))

// 从小学 1-6 年级必背古诗中自动提取汉字并建立「汉字 -> 关联古诗」倒排索引
function buildPoemCharIndex() {
  const rawGrades = Array.isArray(window.poemData) ? window.poemData : []
  const charMap = new Map()
  let poemCount = 0

  rawGrades.forEach((gradePoems, gradeIdx) => {
    if (!Array.isArray(gradePoems)) return
    gradePoems.forEach((poem) => {
      if (!poem || !Array.isArray(poem.lines)) return
      poemCount += 1
      const poemMeta = { ...poem, grade: gradeIdx }
      const seenInPoem = new Set()

      poem.lines.forEach((line, lIdx) => {
        const pyTokens =
          poem.pinyins && poem.pinyins[lIdx]
            ? poem.pinyins[lIdx].trim().split(/\s+/)
            : []
        let hanIdx = 0
        for (const ch of Array.from(line)) {
          if (!/[\u4e00-\u9fa5]/.test(ch)) continue
          const py = pyTokens[hanIdx] || ''
          hanIdx += 1
          if (!charMap.has(ch)) {
            const dictEntry = window.dataList.find((x) => x.w === ch)
            charMap.set(ch, {
              ch,
              pinyin: py || (dictEntry ? dictEntry.y : ''),
              grades: new Set(),
              poems: [],
            })
          }
          const rec = charMap.get(ch)
          rec.grades.add(gradeIdx)
          if (!seenInPoem.has(ch)) {
            seenInPoem.add(ch)
            rec.poems.push(poemMeta)
          }
        }
      })
    })
  })

  const entries = Array.from(charMap.values()).map((r) => ({
    ch: r.ch,
    pinyin: r.pinyin,
    grades: Array.from(r.grades),
    poems: r.poems,
  }))
  return { entries, poemCount }
}

const POEM_INDEX = buildPoemCharIndex()

Vue.createApp({
  data() {
    return {
      flag: 1,
      bgPlay: false,
      notStart: true,
      freeExplore: true, // 默认为 7 岁孩子开启自由探索，1300+ 汉字全部可点可搜
      searchQuery: '',
      list: listTemp,
      lockInd: 0,
      stars: 0,
      streak: 0,
      learnedChars: [],
      knownChars: [], // 已认识的汉字
      unknownChars: [], // 还不认识的生字（按 10 个一组自动分组）
      listFilter: 'all', // all | unmarked | unknown | known
      listViewMode: 'family', // family(按关联家族顺序) | flat(全部1300字)
      quickMarkMode: 'triage', // triage(左键认识/右键不认识) | learn(左键进学习卡)
      evolutionMap: window.hanziEvolution || {},
      hanziFamilies: [...(window.hanziFamilies || []), ...(window.expandedFamilies || [])],
      evoStages: [
        { id: 'pic', era: '远古', name: '象形画' },
        { id: 'oracle', era: '商代', name: '甲骨文' },
        { id: 'seal', era: '秦代', name: '小篆' },
        { id: 'modern', era: '今天', name: '楷书' },
      ],
      evoStep: 0,
      evoPlaying: false,
      evoTimers: [],
      groupShow: false,
      poemCharShow: false,
      poemGrade: 0, // 默认一年级，可切换全部/1-6年级
      poemOnlyUnlearned: false,
      poemSearch: '',
      gradeLabels: ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级'],
      poemCharsAll: POEM_INDEX.entries,
      totalPoemCount: POEM_INDEX.poemCount,
      selectedPoemChar: POEM_INDEX.entries[0] ? POEM_INDEX.entries[0].ch : '',
      poemAudioEl: null,
      activeGroupIdx: 0,
      quizPromptGroupIdx: null, // 凑满 10 个生字时弹窗提醒测验的组索引
      quizFromGroup: false,
      clickTimer: null,
      currItem: null,
      currInd: 0,
      randomList: [],
      hanziShow: true,
      radicalShow: false,
      cardShow: false,
      gameShow: false,
      gameStep: [],
      gameType: 'listen',
      gameStatus: null,
      strokeStatus: null,
      inlineStrokeStatus: null,
      drawStatus: 0,
      drawImg: './img/draw/draw1.webp',
      audioBg: null,
      theme: 'truck', // truck | default | green
      voiceKey: 'xiaoxiao', // xiaoxiao | xiaoyi | yunxi | browser
      isClickRead: false,
      currTest: false,
      drawType: 'slide-up',
      drawTypeList: ['slide-up', 'slide-down', 'slide-left', 'slide-right', 'fade', 'scale', 'circle'],
      drawColor: '#C46B1E',
      // 偏旁积木拼字状态
      radicalList: window.radicalPuzzles || [],
      radicalIdx: 0,
      radicalOptions: [],
      radicalStatus: null,
      radicalAnimPhase: 0, // 0=待选, 1=左右滑行靠拢, 2=中央碰撞闪光, 3=新字诞生
      radicalTimers: [],
      radicalSolved: 0,
    }
  },
  computed: {
    themeLabel() {
      if (this.theme === 'truck') return '工程车工地'
      if (this.theme === 'green') return '护眼森林'
      return '哪吒热血'
    },
    voiceLabel() {
      if (this.voiceKey === 'xiaoxiao') return '晓晓姐姐（真人）'
      if (this.voiceKey === 'xiaoyi') return '晓伊姐姐（活泼）'
      if (this.voiceKey === 'yunxi') return '云希哥哥（阳光）'
      return '浏览器语音'
    },
    filteredList() {
      let base = this.list
      if (this.listFilter === 'known') {
        base = base.filter((item) => !item.isTest && this.knownChars.includes(item.w))
      } else if (this.listFilter === 'unknown') {
        base = base.filter((item) => !item.isTest && this.unknownChars.includes(item.w))
      } else if (this.listFilter === 'unmarked') {
        base = base.filter(
          (item) =>
            !item.isTest && !this.knownChars.includes(item.w) && !this.unknownChars.includes(item.w),
        )
      }
      if (!this.searchQuery) return base
      const q = this.searchQuery
      return base.filter(
        (item) =>
          !item.isTest &&
          ((item.w && item.w.includes(q)) ||
            (item.p && item.p.includes(q)) ||
            (item.y && item.y.includes(q))),
      )
    },
    unknownGroups() {
      const groups = []
      for (let i = 0; i < this.unknownChars.length; i += 10) {
        groups.push(this.unknownChars.slice(i, i + 10))
      }
      return groups
    },
    currentGroupItems() {
      const chars = this.unknownGroups[this.activeGroupIdx] || []
      return chars.map((ch) => {
        const found = window.dataList.find((x) => x.w === ch)
        return found || { w: ch, y: '', p: '生字', s: ch }
      })
    },
    filteredPoemChars() {
      return this.poemCharsAll.filter((entry) => {
        if (this.poemGrade !== -1 && !entry.grades.includes(this.poemGrade)) return false
        if (this.poemOnlyUnlearned && this.knownChars.includes(entry.ch)) return false
        if (this.poemSearch) {
          const q = this.poemSearch
          const hitChar = entry.ch.includes(q)
          const hitPoem = entry.poems.some(
            (p) => p.title.includes(q) || p.author.includes(q),
          )
          if (!hitChar && !hitPoem) return false
        }
        return true
      })
    },
    selectedPoemEntry() {
      if (!this.selectedPoemChar) return this.filteredPoemChars[0] || null
      return (
        this.poemCharsAll.find((e) => e.ch === this.selectedPoemChar) ||
        this.filteredPoemChars[0] ||
        null
      )
    },
    currRadical() {
      return this.radicalList[this.radicalIdx] || this.radicalList[0]
    },
    currEvolution() {
      if (!this.currItem) return null
      return this.evolutionMap[this.currItem.w] || null
    },
    currAnalysis() {
      if (!this.currItem) return null
      const ch = this.currItem.w
      const evo = this.evolutionMap[ch]
      const rad = this.radicalList.find((r) => r.result === ch)
      const fam = this.hanziFamilies.find((f) => f.chars.includes(ch))

      // 收集最多 5 个不重复常用词语（过滤古诗书名/注释/家族名等非词语污染）
      const isCleanWord = (str) => {
        if (!str) return false
        const s = String(str).trim()
        if (s.length < 2 || s.length > 6) return false
        if (/[《》]|译文|注释|家族|生字|·/.test(s)) return false
        return true
      }
      const wordSet = new Set()
      if (isCleanWord(this.currItem.p)) wordSet.add(this.currItem.p.trim())
      if (rad && isCleanWord(rad.word)) wordSet.add(rad.word.trim())
      for (const entry of window.dataList) {
        if (wordSet.size >= 5) break
        if (isCleanWord(entry.p) && entry.p.includes(ch)) wordSet.add(entry.p.trim())
      }
      if (wordSet.size === 0) {
        wordSet.add(`「${ch}」字`)
      }
      const words = Array.from(wordSet)

      // 匹配最多 2 句包含该汉字的小学必背古诗句
      const poemEntry = this.poemCharsAll.find((e) => e.ch === ch)
      const poemLines = []
      if (poemEntry) {
        for (const p of poemEntry.poems) {
          if (poemLines.length >= 2) break
          const hitLine = (p.lines || []).find((l) => l.includes(ch))
          if (hitLine) poemLines.push({ title: p.title, line: hitLine })
        }
      }

      // 组合生动好懂的字理小故事
      let story = ''
      if (evo && evo.desc) {
        story = evo.desc
      } else if (rad && rad.story) {
        story = rad.story
      } else if (fam) {
        story = `「${ch}」属于「${fam.name.replace(/^\d+\s*·\s*/, '')}」（${fam.hint}）。记住词语「${words.slice(0, 2).join('、')}」，再读一遍句子「${this.currItem.s}」，就能牢牢记住它！`
      } else {
        story = `记住「${ch}」的小窍门：先把词语「${words.slice(0, 2).join('、')}」大声读两遍，再跟着右边田字格一笔一画描红写出来，就能稳稳记住！`
      }

      return {
        story,
        words,
        poemLines,
        familyName: fam ? fam.name.replace(/^\d+\s*·\s*/, '') : '',
        radicalHint: rad ? `偏旁拆解：${rad.left} + ${rad.right} = ${rad.result}` : '',
      }
    },
    filteredFamilies() {
      const matchFilter = (w) => {
        if (this.listFilter === 'known') return this.knownChars.includes(w)
        if (this.listFilter === 'unknown') return this.unknownChars.includes(w)
        if (this.listFilter === 'unmarked') {
          return !this.knownChars.includes(w) && !this.unknownChars.includes(w)
        }
        return true
      }
      const lookup = (ch, fallbackName) => {
        const found = this.list.find((x) => x.w === ch)
        if (found) return found
        const extra = window.extraHanziDict && window.extraHanziDict[ch]
        if (extra) return { w: ch, y: extra.y, p: extra.p, s: extra.s, _idx: 0 }
        const expPy = window.expandedPinyinMap && window.expandedPinyinMap[ch]
        if (expPy) return { w: ch, y: expPy, p: fallbackName, s: ch, _idx: 0 }
        const poemRec = this.poemCharsAll.find((e) => e.ch === ch)
        if (poemRec) {
          return {
            w: ch,
            y: poemRec.pinyin || '',
            p: poemRec.poems[0] ? `《${poemRec.poems[0].title}》` : fallbackName,
            s: poemRec.poems[0] ? poemRec.poems[0].lines.join('，') : ch,
            _idx: 0,
          }
        }
        return { w: ch, y: '', p: fallbackName, s: ch, _idx: 0 }
      }

      return this.hanziFamilies
        .map((fam) => {
          const rawBranches =
            Array.isArray(fam.branches) && fam.branches.length > 0
              ? fam.branches
              : [{ label: fam.name, chars: fam.chars }]
          const branches = rawBranches
            .map((br) => ({
              label: br.label,
              items: br.chars.filter(matchFilter).map((ch) => lookup(ch, fam.name)),
            }))
            .filter((br) => br.items.length > 0)
          const totalCount = fam.chars.length
          const knownCount = fam.chars.filter((c) => this.knownChars.includes(c)).length
          return {
            ...fam,
            root: fam.root || fam.chars[0] || '字',
            branches,
            totalCount,
            knownCount,
          }
        })
        .filter((f) => f.branches.length > 0)
    },
    gameTitle() {
      if (this.gameType === 'stroke') return `书写笔画：${this.currItem ? this.currItem.w : ''}`
      if (this.gameType === 'listen') return '听音辨字大挑战'
      return '神秘刮卡揭秘（答对 4 次解锁大图）'
    },
  },
  created() {
    this.lockInd = getStorage('lockInd') || 0
    this.bgPlay = getStorage('bgPlay') === true
    this.theme = getStorage('theme') || 'truck'
    this.voiceKey = getSelectedVoiceKey()
    this.stars = getStorage('hz_stars') || 0
    this.learnedChars = getStorage('hz_learned') || []
    this.knownChars = getStorage('hz_known') || []
    this.unknownChars = getStorage('hz_unknown') || []
    this.radicalSolved = getStorage('hz_rad_solved') || 0
    const savedFree = getStorage('hz_free')
    this.freeExplore = savedFree === null ? true : savedFree
    this.prepareRadicalOptions()
  },
  mounted() {
    this.audioBg = document.getElementById('audioBg')
    if (this.audioBg) this.audioBg.volume = 0.25
    loadScripts()
    // Preload extended stroke writer data so 7yo kids can trace any of the 1300+ characters immediately
    const extScript = document.createElement('script')
    extScript.src = './js/lib/dataWriter1.js'
    document.body.appendChild(extScript)
  },
  methods: {
    speakText: speakText,
    scrollTop() {
      window.scrollTo({ top: 0, behavior: 'instant' })
    },
    changeTheme() {
      const order = ['truck', 'green', 'default']
      const next = order[(order.indexOf(this.theme) + 1) % order.length]
      this.theme = next
      setStorage('theme', next)
    },
    cycleVoice() {
      const order = ['xiaoxiao', 'xiaoyi', 'yunxi', 'browser']
      const next = order[(order.indexOf(this.voiceKey) + 1) % order.length]
      this.voiceKey = next
      setSelectedVoiceKey(next)
      const greetings = {
        xiaoxiao: '你好呀，我是晓晓姐姐，我们一起开心地学汉字吧！',
        xiaoyi: '哈喽小朋友，我是晓伊姐姐，今天想认识哪些新字呀？',
        yunxi: '嗨，我是云希哥哥，准备好出发认汉字了吗？',
        browser: '已切换为浏览器内置语音。',
      }
      speakText(greetings[next])
    },
    toggleFreeExplore() {
      this.freeExplore = !this.freeExplore
      setStorage('hz_free', this.freeExplore)
    },
    toggleBg() {
      this.bgPlay = !this.bgPlay
      setStorage('bgPlay', this.bgPlay)
      if (this.bgPlay) {
        this.playBg(true)
      } else {
        this.playBg(false)
      }
    },
    toggleCr() {
      this.isClickRead = !this.isClickRead
      dnotify(`已切换为${this.isClickRead ? '点读模式（点字即读）' : '学习模式'}`)
    },
    playBg(isPlay) {
      if (!this.audioBg) return
      if (isPlay === true) {
        this.audioBg.play().catch(() => {})
      } else {
        this.audioBg.pause()
      }
    },
    startApp() {
      this.notStart = false
      this.hanziShow = true
      this.groupShow = false
      this.poemCharShow = false
      this.radicalShow = false
      this.cardShow = false
      this.gameShow = false
      this.scrollTop()
      if (this.bgPlay) this.playBg(true)
    },
    goHome() {
      this.clearEvoTimers()
      this.clearRadicalTimers()
      this.playBg(false)
      this.notStart = true
      this.cardShow = false
      this.gameShow = false
      this.groupShow = false
      this.poemCharShow = false
      this.radicalShow = false
      this.hanziShow = true
      this.scrollTop()
    },
    openRadicalFromHome() {
      this.notStart = false
      this.openRadicalGame()
    },
    switchToList() {
      this.hanziShow = true
      this.groupShow = false
      this.poemCharShow = false
      this.radicalShow = false
      this.cardShow = false
      this.gameShow = false
      this.scrollTop()
    },
    openGroupView() {
      this.hanziShow = false
      this.poemCharShow = false
      this.radicalShow = false
      this.cardShow = false
      this.gameShow = false
      this.groupShow = true
      this.quizFromGroup = false
      if (this.activeGroupIdx >= this.unknownGroups.length) {
        this.activeGroupIdx = Math.max(0, this.unknownGroups.length - 1)
      }
      this.scrollTop()
    },
    openPoemCharView() {
      this.hanziShow = false
      this.groupShow = false
      this.radicalShow = false
      this.cardShow = false
      this.gameShow = false
      this.poemCharShow = true
      if (this.filteredPoemChars.length > 0 && !this.selectedPoemChar) {
        this.selectedPoemChar = this.filteredPoemChars[0].ch
      }
      this.scrollTop()
    },
    selectPoemChar(entry) {
      this.selectedPoemChar = entry.ch
      speakText(entry.ch, 1)
    },
    playPoemAudio(poem) {
      if (this.poemAudioEl) {
        this.poemAudioEl.pause()
        this.poemAudioEl = null
      }
      speakText(`${poem.title}，${poem.author}。${poem.lines.join('，')}`)
    },
    tracePoemChar(entry) {
      const found = this.list.find((x) => x.w === entry.ch)
      const firstPoem = entry.poems[0]
      this.currItem = found || {
        w: entry.ch,
        y: entry.pinyin,
        p: firstPoem ? `《${firstPoem.title}》` : '古诗生字',
        s: firstPoem ? firstPoem.lines.join('，') : entry.ch,
      }
      this.currInd = found ? found._idx : 0
      this.quizFromGroup = false
      this.poemCharShow = false
      this.cardShow = false
      this.goGame('stroke')
    },
    startQuickTriage() {
      this.switchToList()
      this.quickMarkMode = 'triage'
      dnotify('快筛已就绪：左键点字 = 已认识，右键点字 = 还不认识（满10字提醒测验）')
    },
    dismissQuizPrompt() {
      this.quizPromptGroupIdx = null
    },
    acceptGroupQuizPrompt() {
      const targetIdx = this.quizPromptGroupIdx
      this.quizPromptGroupIdx = null
      if (targetIdx !== null && this.unknownGroups[targetIdx]) {
        this.activeGroupIdx = targetIdx
        this.startGroupQuiz()
      }
    },
    getGroupNumber(ch) {
      const idx = this.unknownChars.indexOf(ch)
      return idx >= 0 ? Math.floor(idx / 10) + 1 : this.unknownGroups.length + 1
    },
    markAsKnown(ch, autoAdvance) {
      if (!ch) return
      if (!this.knownChars.includes(ch)) {
        this.knownChars.push(ch)
        setStorage('hz_known', this.knownChars)
      }
      const uIdx = this.unknownChars.indexOf(ch)
      if (uIdx >= 0) {
        this.unknownChars.splice(uIdx, 1)
        setStorage('hz_unknown', this.unknownChars)
      }
      if (this.activeGroupIdx >= this.unknownGroups.length) {
        this.activeGroupIdx = Math.max(0, this.unknownGroups.length - 1)
      }
      this.addReward(ch)
      playAudio('correct')
      dnotify(`「${ch}」已标记：认识了 ✓`)
      if (autoAdvance && this.cardShow) {
        setTimeout(() => this.goNextChar(), 360)
      }
    },
    markAsUnknown(ch) {
      if (!ch) return
      const kIdx = this.knownChars.indexOf(ch)
      if (kIdx >= 0) {
        this.knownChars.splice(kIdx, 1)
        setStorage('hz_known', this.knownChars)
      }
      const wasNew = !this.unknownChars.includes(ch)
      if (wasNew) {
        this.unknownChars.push(ch)
        setStorage('hz_unknown', this.unknownChars)
      }
      const gNum = this.getGroupNumber(ch)
      const gCount = this.unknownGroups[gNum - 1] ? this.unknownGroups[gNum - 1].length : 1
      playAudio('click')
      dnotify(`「${ch}」已移入第 ${gNum} 组（当前 ${gCount} / 10 字）`)
      // 每凑满 10 个还不认识的生字，自动弹窗提醒测验！
      if (wasNew && this.unknownChars.length > 0 && this.unknownChars.length % 10 === 0) {
        this.quizPromptGroupIdx = gNum - 1
        playAudio('correct')
        speakText(`第 ${gNum} 组已经凑满 10 个生字啦，要不要现在开始测验？`)
      }
    },
    openCharFromGroup(item) {
      const found = this.list.find((x) => !x.isTest && x.w === item.w)
      this.groupShow = false
      if (found) {
        this.openCharDetail(found, found._idx)
      }
    },
    startGroupQuiz() {
      if (this.currentGroupItems.length === 0) return
      const pool = this.currentGroupItems
      const picked = pool[Math.floor(Math.random() * pool.length)]
      let distractors = pool.filter((x) => x.w !== picked.w)
      if (distractors.length < 3) {
        const extra = window.dataList
          .filter((x) => x.w !== picked.w && !distractors.some((d) => d.w === x.w))
          .sort(() => Math.random() - 0.5)
          .slice(0, 3 - distractors.length)
        distractors = [...distractors, ...extra]
      }
      const opts = [picked, ...distractors.sort(() => Math.random() - 0.5).slice(0, 3)]
        .sort(() => Math.random() - 0.5)
        .map((x) => ({ ...x, status: '' }))
      this.currItem = picked
      this.randomList = opts
      this.currTest = false
      this.quizFromGroup = true
      this.hanziShow = false
      this.groupShow = false
      this.poemCharShow = false
      this.radicalShow = false
      this.cardShow = false
      this.goGame('listen')
    },
    openRadicalGame() {
      this.hanziShow = false
      this.groupShow = false
      this.poemCharShow = false
      this.cardShow = false
      this.gameShow = false
      this.radicalShow = true
      this.prepareRadicalOptions()
      this.scrollTop()
      setTimeout(() => {
        if (this.currRadical) speakText(this.currRadical.story)
      }, 200)
    },
    clearRadicalTimers() {
      this.radicalTimers.forEach((id) => clearTimeout(id))
      this.radicalTimers = []
    },
    clearEvoTimers() {
      this.evoTimers.forEach((id) => clearTimeout(id))
      this.evoTimers = []
      this.evoPlaying = false
    },
    playEvolutionAnim() {
      if (!this.currItem) return
      this.clearEvoTimers()
      this.evoPlaying = true
      this.evoStep = 0
      playAudio('click')
      const desc = this.currEvolution
        ? this.currEvolution.desc
        : `${this.currItem.w}，${this.currItem.p}的${this.currItem.w}。`
      speakText(desc)

      const t1 = setTimeout(() => {
        this.evoStep = 1
        playAudio('click')
      }, 950)
      const t2 = setTimeout(() => {
        this.evoStep = 2
        playAudio('click')
      }, 1900)
      const t3 = setTimeout(() => {
        this.evoStep = 3
        this.evoPlaying = false
        playAudio('correct')
      }, 2850)
      this.evoTimers = [t1, t2, t3]
    },
    prepareRadicalOptions() {
      if (!this.radicalList.length) return
      this.clearRadicalTimers()
      const target = this.radicalList[this.radicalIdx]
      const pool = this.radicalList
        .map((x) => x.right)
        .filter((r) => r !== target.right)
      const uniqueDistractors = Array.from(new Set(pool))
        .sort(() => Math.random() - 0.5)
        .slice(0, 3)
      const opts = [target.right, ...uniqueDistractors]
        .sort(() => Math.random() - 0.5)
        .map((text) => ({ text, status: '' }))
      this.radicalOptions = opts
      this.radicalStatus = null
      this.radicalAnimPhase = 0
    },
    runRadicalMergeAnim() {
      this.clearRadicalTimers()
      this.radicalAnimPhase = 1
      playAudio('click')
      const t1 = setTimeout(() => {
        this.radicalAnimPhase = 2
        playAudio('correct')
      }, 520)
      const t2 = setTimeout(() => {
        this.radicalAnimPhase = 3
        speakText(
          `合体成功！${this.currRadical.left} 加 ${this.currRadical.right} 变成 ${this.currRadical.result}，${this.currRadical.word}的${this.currRadical.result}！`,
        )
      }, 980)
      this.radicalTimers = [t1, t2]
    },
    replayRadicalMerge() {
      if (this.radicalStatus !== 'correct') return
      this.runRadicalMergeAnim()
    },
    pickRadicalOption(opt) {
      if (this.radicalStatus === 'correct') return
      this.radicalOptions.forEach((o) => {
        o.status = ''
      })
      if (opt.text === this.currRadical.right) {
        opt.status = 'correct'
        this.radicalStatus = 'correct'
        this.addReward(this.currRadical.result)
        this.radicalSolved = Math.min(this.radicalList.length, this.radicalSolved + 1)
        setStorage('hz_rad_solved', this.radicalSolved)
        this.runRadicalMergeAnim()
      } else {
        opt.status = 'wrong'
        this.radicalStatus = 'wrong'
        this.streak = 0
        playAudio('wrong')
        speakText('再试一块积木看看！')
      }
    },
    nextRadicalPuzzle() {
      this.radicalIdx = (this.radicalIdx + 1) % this.radicalList.length
      this.prepareRadicalOptions()
      setTimeout(() => {
        if (this.currRadical) speakText(this.currRadical.story)
      }, 180)
    },
    learnMergedChar() {
      const targetChar = this.currRadical.result
      const found = this.list.find((x) => !x.isTest && x.w === targetChar)
      const item = found || {
        w: this.currRadical.result,
        y: this.currRadical.pinyin,
        p: this.currRadical.word,
        s: this.currRadical.story,
        _idx: 0,
      }
      this.currItem = item
      this.currInd = found ? found._idx : 0
      this.currTest = false
      this.quizFromGroup = false
      const base = found ? found._idx : 0
      let temp = window.dataList
        .filter((x, i) => i >= base - 20 && i <= base + 20 && x.w != item.w)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3)
      temp.splice(Math.floor(Math.random() * (temp.length + 1)), 0, item)
      this.randomList = temp.map((x) => ({ ...x, status: '' }))
      this.hanziShow = false
      this.groupShow = false
      this.poemCharShow = false
      this.radicalShow = false
      this.cardShow = false
      this.goGame('stroke')
    },
    addReward(charStr) {
      this.stars += 1
      this.streak += 1
      setStorage('hz_stars', this.stars)
      if (charStr && !this.learnedChars.includes(charStr)) {
        this.learnedChars.push(charStr)
        setStorage('hz_learned', this.learnedChars)
      }
    },
    goBack(step) {
      playAudio('click')
      this.hanziShow = this.currTest || step == 1
      this.cardShow = !this.currTest && step == 2
      this.gameShow = false
      this.groupShow = false
      this.poemCharShow = false
      this.radicalShow = false
      this.quizFromGroup = false
      this.gameStatus = null
      this.strokeStatus = null
      this.scrollTop()
      if (step == 1 && this.bgPlay) this.playBg(true)
    },
    goNextChar() {
      let nextIdx = this.currInd + 1
      if (nextIdx >= this.list.length) nextIdx = 0
      this.gameShow = false
      this.openCharDetail(this.list[nextIdx], nextIdx)
    },
    hanziClick(item, ind) {
      if (this.isClickRead) return speakText(item.w, 1, 0.6, 1.5)
      if (this.quickMarkMode === 'triage') {
        clearTimeout(this.clickTimer)
        this.clickTimer = setTimeout(() => {
          this.clickTimer = null
          this.markAsKnown(item.w, false)
        }, 230)
        return
      }
      this.openCharDetail(item, ind)
    },
    hanziRightClick(item) {
      clearTimeout(this.clickTimer)
      this.clickTimer = null
      this.markAsUnknown(item.w)
    },
    initInlineTrace(ch) {
      this.inlineStrokeStatus = null
      const aniEl = document.getElementById('inline-stroke-ani')
      const writeEl = document.getElementById('inline-stroke-write')
      if (!aniEl || !writeEl || !ch) return
      aniHanzi(aniEl, ch, 128)
      writeHanzi(writeEl, ch, 128, (_, finish, total) => {
        this.inlineStrokeStatus = [finish, total]
        if (finish === total) {
          playAudio('correct')
          this.addReward(ch)
          if (!this.gameStep.includes(1)) this.gameStep.push(1)
          speakText(`太棒了！「${ch}」全部笔画写完啦！`)
        }
      })
    },
    replayInlineStroke() {
      if (!this.currItem) return
      const aniEl = document.getElementById('inline-stroke-ani')
      if (aniEl) aniHanzi(aniEl, this.currItem.w, 128)
    },
    resetInlineTrace() {
      if (!this.currItem) return
      this.initInlineTrace(this.currItem.w)
    },
    openCharDetail(item, ind) {
      clearTimeout(this.clickTimer)
      this.clickTimer = null
      if (!this.freeExplore && this.lockInd < ind) {
        playAudio('lock')
        myAlert('顺序闯关模式下，请先完成前面的字；或点顶部「自由探索」解锁全部汉字！', 10)
        return
      }
      this.playBg(false)
      this.currInd = ind
      this.currTest = false
      this.quizFromGroup = false
      this.currItem = item
      const dataIdx = window.dataList.findIndex((x) => x.w === item.w)
      const base = dataIdx >= 0 ? dataIdx : 0
      let temp = window.dataList
        .filter((x, i) => i >= base - 20 && i <= base + 20 && x.w != item.w)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3)
      temp.splice(Math.floor(Math.random() * (temp.length + 1)), 0, item)
      this.randomList = temp.map((x) => ({ ...x, status: '' }))
      this.gameStep = []
      this.hanziShow = false
      this.groupShow = false
      this.poemCharShow = false
      this.radicalShow = false
      this.cardShow = true
      this.scrollTop()
      this.$nextTick(() => {
        this.initInlineTrace(item.w)
        this.playEvolutionAnim()
      })
    },
    readItem(item, onlyOne) {
      item = item || this.currItem
      if (!item) return
      speakText(onlyOne ? item.w : item.w + '，' + item.p + '的' + item.w)
    },
    replayStroke() {
      if (!this.currItem) return
      aniHanzi(document.getElementById('stroke-ani'), this.currItem.w, 160)
    },
    goGame(type) {
      // 取消无声强制锁，3个小游戏随时可玩，零困惑
      this.hanziShow = false
      this.groupShow = false
      this.poemCharShow = false
      this.radicalShow = false
      this.cardShow = false
      this.gameType = type
      this.gameShow = true
      this.gameStatus = null
      this.strokeStatus = null
      this.scrollTop()
      this.randomList.forEach((x) => {
        x.status = ''
      })
      if (type === 'draw') {
        this.drawStatus = 0
        this.drawImg = `./img/draw/draw${Math.floor(Math.random() * 66 + 1)}.webp`
        this.drawType = this.drawTypeList[Math.floor(Math.random() * this.drawTypeList.length)]
        this.drawColor = getRandomColor()
      }
      setTimeout(() => {
        if (type === 'stroke') {
          listHanzi(document.getElementById('stroke-list'), this.currItem.w, 46)
          aniHanzi(document.getElementById('stroke-ani'), this.currItem.w, 160)
          writeHanzi(document.getElementById('stroke-write'), this.currItem.w, 180, (_, finish, total) => {
            this.strokeStatus = [finish, total]
            if (finish === total) {
              playAudio('correct')
              this.addReward(this.currItem.w)
              if (!this.gameStep.includes(1)) this.gameStep.push(1)
              if (this.currInd == this.lockInd) this.addLockInd()
            }
          })
        }
        if (type === 'listen') {
          speakText(this.currItem.w, 2)
        }
        if (type === 'draw') {
          speakText(`找出汉字：${this.currItem.w}`, 1)
        }
      }, 260)
    },
    listenClick(item) {
      this.randomList.forEach((x) => {
        x.status = ''
      })
      if (this.gameStatus == 'correct') return
      if (item.w == this.currItem.w) {
        playAudio('correct')
        item.status = 'correct'
        this.gameStatus = 'correct'
        this.addReward(this.currItem.w)
        if (!this.gameStep.includes(2)) this.gameStep.push(2)
        if (this.currInd == this.lockInd) this.addLockInd()
      } else {
        playAudio('wrong')
        item.status = 'wrong'
        this.gameStatus = 'wrong'
        this.streak = 0
      }
    },
    drawClick(item) {
      this.randomList.forEach((x) => {
        x.status = ''
      })
      if (this.drawStatus >= 100) return
      if (item.w == this.currItem.w) {
        playAudio('correct')
        item.status = 'correct'
        // 改为答对 4 次即可解锁完整神秘大图，节奏轻快不机械
        this.drawStatus = Math.min(100, this.drawStatus + 25)
        if (this.drawStatus === 100) {
          this.gameStatus = 'correct'
          this.addReward(this.currItem.w)
          if (!this.gameStep.includes(3)) this.gameStep.push(3)
          if (this.currInd == this.lockInd) this.addLockInd()
          speakText(`太棒了！${this.currItem.w}，神秘大图全部解锁！`)
        }
      } else {
        playAudio('wrong1')
        item.status = 'wrong'
        this.gameStatus = 'wrong'
        this.streak = 0
      }
    },
    addLockInd() {
      this.lockInd += 1
      setStorage('lockInd', this.lockInd)
    },
    flagClick() {
      this.flag++
      if (this.flag == 10) {
        let ind = window.prompt('请输入解锁关卡')
        if (ind && ind.trim() && !isNaN(ind)) {
          setStorage('lockInd', parseInt(ind))
          location.reload()
        }
      }
    },
    goMath() {
      window.location.href = './math/index.html'
    },
    goPoem() {
      window.location.href = './poem/index.html'
    },
  },
}).mount('body')
