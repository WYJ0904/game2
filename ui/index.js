// Keep the picture mounted between lines. Each render owns one set of keys and timers.
const instances = new WeakMap()
const roman = ['一','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五']

function el(tag, cls, text) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  return node
}

function button(action, label, value, cls) {
  const b = el('button', cls, label)
  b.type = 'button'
  b.dataset.action = action
  if (value != null) b.dataset.value = String(value)
  return b
}

function toggle(action, label, active, value) {
  const b = button(action, label, value)
  b.setAttribute('aria-pressed', String(active))
  return b
}

function chapter(id) {
  if (id === 'P00') return '序幕'
  if (id?.startsWith('C')) return '第' + roman[Number(id.slice(1)) - 1] + '章'
  return '终章'
}

function route(id, original) {
  if (id === 'E7') return '退出模拟'
  return original && id === 'E1' ? '回忆原线' : '另一种可能'
}

function cover(main, v) {
  const page = el('section', 'cover')
  const heading = el('h1', '', '下课见')
  const quote = el('p', 'quote', '那年，我选了真心话，却说了谎。')
  const links = el('nav', 'links')
  links.append(button('slots', '读档'), button('album', '结局相册'), button('settings', '设置'), button('staff', '制作名单'))
  const start = button('start', '开始游戏', null, 'primary')
  page.append(el('p', 'english', 'After the Bell'), heading, quote)
  if (v.slots[0]) {
    page.append(button('load', '继续游戏', 0, 'primary'))
    links.prepend(start)
    start.className = ''
    start.textContent = '重新开始'
  } else page.append(start)
  page.append(links)
  main.append(page)
}

function credits(main, v) {
  const paper = el('section', 'finish')
  const links = el('nav', 'links')
  links.append(button('album', '结局相册'), button('staff', '制作名单'), button('title', '返回标题'))
  paper.append(el('p', 'chapter', route(v.scene.id, v.original)), el('h1', '', v.scene.title),
    el('p', 'signature', '下课见　·　完'), links)
  main.append(paper)
}

function toolbar(main, v, state, prompt) {
  const header = el('header')
  const heading = el('span', 'chapter', chapter(v.scene.id))
  heading.append(el('span', '', v.scene.title))
  const review = button('chapters', '', null, 'review')
  review.append(heading)
  review.setAttribute('aria-label', '章节回顾 · ' + v.scene.title)
  header.append(review)
  const hide = button('hide', '隐藏界面')
  hide.disabled=prompt
  hide.title = '查看完整画面，轻点或按 H 恢复'
  hide.setAttribute('aria-keyshortcuts', 'H')
  header.append(hide)
  header.append(button('title', v.replay ? '结束回放' : '返回标题'))
  const nav = el('nav', 'tools')
  const fast = toggle('fast', '已读快进', state.mode === 'fast')
  fast.disabled = !v.read || state.blocked
  const auto = toggle('auto', '自动', state.mode === 'auto')
  auto.disabled = state.blocked
  if(v.shot?.voice && !prompt){
    const listen=button('voice','重听')
    listen.title='重听 · '+v.voiceName
    listen.setAttribute('aria-label',listen.title)
    listen.disabled=v.settings.muted||!v.settings.volume||!v.settings.voiceVolume
    nav.append(listen)
  }
  nav.append(button('history', '回看'), auto, fast, button('slots', v.replay ? '读档' : '存读档'), button('settings', '设置'))
  main.append(header)
  return nav
}

function stage(main, v, state) {
  const { line, choices } = v
  const prompt = !!line.warning && line.warning !== state.accepted
  state.blocked = !!(prompt || line.seat || choices.length)
  if (state.blocked || (state.mode === 'fast' && !v.read)) state.mode = ''
  const tools = toolbar(main, v, state, prompt)
  const wrap = el('section', 'dialogue')
  if (choices.length) wrap.classList.add('branch')
  if (choices.length === 4) wrap.classList.add('four')
  if (prompt) {
    wrap.classList.add('warning')
    const nav = el('nav', 'links')
    nav.append(button('next', '阅读本段'), button('skipWarning', '跳过本段'))
    wrap.append(el('p', 'speaker', '内容提醒'), el('p', '', line.warning), nav)
  } else {
    if (line.warning) wrap.append(button('skipWarning', '跳过本段', null, 'skip'))
    const chatting = (v.shot ? v.shot.mode === 'chat' : v.bg.endsWith('/messages.svg')) && line.who && !line.warning && !choices.length
    if (chatting) {
      wrap.classList.add('chat')
      const past = v.history.at(-1)
      if (past?.who && past.scene === v.scene.id && (v.shot ? past.mode === 'chat' : !line.bg)) {
        const prev = el('div', 'previous')
        prev.append(el('small', '', past.who), el('p', '', past.text))
        if (past.who === '林远') prev.classList.add('mine')
        wrap.append(prev)
      }
      if (line.who === '林远') wrap.classList.add('outgoing')
    }
    if (line.choice === 'D06' || line.choice === 'D05') {
      wrap.classList.add('truth-game')
      wrap.append(el('p', 'speaker', line.choice === 'D06' ? '真心话' : '真心话大冒险'))
    } else if (line.who) wrap.append(el('p', 'speaker', line.who))
    else if(v.shot?.spoken && v.shot.say===line.text.replace(/[“”]/g,'')){
      wrap.append(el('p','speaker',v.shot.spoken))
    }
    const text = el('p', 'line', line.text)
    text.setAttribute('aria-live', 'polite')
    wrap.append(text)
    if (line.seat) {
      const seat = button('seat', '坐到观察窗前', null, 'seat')
      main.append(seat)
      if (v.canExit) wrap.append(button('exit', '退出登录', null, 'exit'))
    } else if (choices.length) {
      const list = el('div', 'choices')
      for (const c of choices) {
        const answer = button('choose', c.label, c.id)
        answer.setAttribute('aria-keyshortcuts', String(list.childElementCount + 1))
        if (v.settings.hints && c.memory) answer.append(el('small', '', '沿记忆走'))
        list.append(answer)
      }
      wrap.append(list)
    } else {
      const advance = button('next', '', null, 'advance')
      advance.setAttribute('aria-label', '下一句')
      main.append(advance)
      wrap.append(el('span', 'cue', ''))
    }
  }
  const caption = el('div', 'caption')
  caption.append(wrap, tools)
  main.append(caption)
}

function slotList(body, v) {
  const canSave = v.screen === 'play' && !v.replay
  for (let i = 0; i <= 6; i++) {
    const slot = v.slots[i]
    const row = el('div', 'slot')
    const info = el('div')
    const stamp = slot && new Date(slot.time).toLocaleString('zh-CN', {
      month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
    })
    info.append(el('strong', '', slot ? slot.title : '空档位'))
    if (slot) info.append(el('time', '', stamp), el('p', '', slot.preview))
    row.append(el('span', '', i === 0 ? '自动' : '0' + i), info)
    if (canSave && i > 0) row.append(button('save', '保存', i))
    const load = button('load', '读取', i)
    load.disabled = !slot
    row.append(load)
    body.append(row)
  }
}

function album(body, v) {
  for (const entry of v.album) {
    const { id, unlocked, original, title } = entry
    const row = el('div', 'entry')
    row.append(el('span', '', id.slice(1, 2).padStart(2, '0')),
      el('strong', '', unlocked ? title : '尚未抵达'))
    if (unlocked) {
      row.append(el('small', '', route(id, original)), button('replay', '回放', id))
    }
    body.append(row)
  }
}

function historyList(body, v) {
  if (!v.history.length) body.append(el('p', '', '读过的对白会留在这里。'))
  else if (!v.replay) body.append(el('p', 'hint', '选择一句对白，可以回到当时重新选择。'))
  let last
  for (const row of v.history) {
    if (last !== row.scene) body.append(el('h3', '', row.title))
    last = row.scene
    const item = v.replay ? el('p', 'memory') : button('back', '', row.index, 'memory')
    if (row.who) item.append(el('strong', '', row.who))
    item.append(el('span', '', row.text))
    body.append(item)
  }
}

function settings(body, s) {
  for (const [name, label] of [
    ['volume', '总音量'], ['musicVolume', '音乐'], ['voiceVolume', '语音'],
    ['ambientVolume', '环境声'], ['sfxVolume', '音效'],
  ]) {
    const sound = el('div', 'setting audio-level')
    const slider = el('input')
    slider.type = 'range'
    slider.name = name
    slider.min = 0
    slider.max = 100
    slider.value = Math.round((s[name] ?? 1) * 100)
    slider.setAttribute('aria-label', label)
    const level = el('output', '', slider.value + '%')
    slider.oninput = () => { level.textContent = slider.value + '%' }
    sound.append(el('span', '', label), slider, level)
    if (name === 'volume') sound.append(toggle('muted', '静音', s.muted))
    body.append(sound)
  }
  const speed = el('div', 'setting')
  speed.append(el('span', '', '文字速度'))
  for (const [value, label] of [[0.5, '慢'], [1, '中'], [2, '快'], [0, '瞬显']]) {
    speed.append(toggle('speed', label, s.speed === value, value))
  }
  const hints = el('div', 'setting')
  hints.append(el('span', '', '沿记忆走'), toggle('hints', s.hints ? '已开启' : '已关闭', s.hints))
  body.append(speed, hints, el('p', 'hint', '开启后会标出记忆中的选项，仍可自由选择。'),
    el('p', 'hint keys', '空格或回车推进，数字键选择，H 隐藏或恢复界面，Esc 打开或关闭设置。'))
}

function chapters(body, v) {
  let last
  for (const row of [...v.history, { scene: v.scene.id, title: v.scene.title }]) {
    if (row.scene === last) continue
    last = row.scene
    const label = chapter(last) + '　' + row.title
    const link = v.replay || row.index == null
      ? el('p', 'memory', label)
      : button('back', label, row.index, 'memory')
    if (last === v.scene.id) link.append(el('small', '', '阅读中'))
    body.append(link)
  }
}

function staff(body) {
  body.append(el('h3', '', '下课见　After the Bell'))
  for (const [role, name] of [
    ['出品', 'TheWYJ'],
    ['开发与创作', 'Codex'],
    ['总控与引擎', 'A'],
    ['视觉与交互', 'B'],
    ['剧本', 'C · D · E'],
    ['声音与镜头表', 'F'],
    ['中文角色配音', 'Gemini'],
    ['角色与场景', 'ChatGPT Images · Codex'],
    ['美术基准', '《下课见》C08-02'],
    ['测试', 'G'],
  ]) {
    const row = el('p')
    row.append(el('span', '', role), el('strong', '', name))
    body.append(row)
  }
}

const headings = {
  history: '回看', slots: '存读档', album: '结局相册', settings: '设置',
  chapters: '章节回顾', staff: '制作名单',
}

function panel(dialog, v, state) {
  const { menu, pending } = state
  const scroll = dialog.querySelector('.sheet')?.scrollTop
  dialog.replaceChildren()
  const top = el('div', 'panel-head')
  const close = button('close', pending ? '取消' : '关闭')
  top.append(el('h2', '', pending?.action === 'start' ? '重新开始' : headings[menu]), close)
  const body = el('section', 'sheet ' + menu)
  if (pending) {
    body.append(el('p', '', pending.action === 'start'
      ? '重新开始会替换自动档。手动档和已收录的结局会保留。'
      : pending.action === 'back'
      ? '回到这句话？之后的选择会从当前进度中移除。'
      : '覆盖第 ' + pending.value + ' 个手动档？'), button('confirm', '确认', null, 'primary'))
  } else if (menu === 'slots') slotList(body, v)
  else if (menu === 'album') album(body, v)
  else if (menu === 'history') historyList(body, v)
  else if (menu === 'settings') settings(body, v.settings)
  else if (menu === 'chapters') chapters(body, v)
  else if (menu === 'staff') staff(body)
  dialog.append(top, body)
  dialog.setAttribute('aria-label', top.firstChild.textContent)
  if (!dialog.open) dialog.showModal()
  close.focus({ preventScroll: true })
  if (menu === 'history' && !pending) body.scrollTop = body.scrollHeight
  else if (scroll && !pending) body.scrollTop = scroll
}

function timing(main, v, state, act) {
  if (state.hidden || state.menu || document.hidden || v.screen !== 'play') return
  const text = main.querySelector('.line')
  if (!text) return // A content warning must be accepted before speaking.
  const chars = Array.from(v.line.text || ' ')
  const fast = state.mode === 'fast'
  const { signal } = state.events
  if(v.shot?.voice)v.voiceDone.then(()=>{
    if(signal.aborted||document.documentElement.dataset.voice!=='failed')return
    const retry=main.querySelector('[data-action=voice]')
    if(retry){
      retry.textContent='重试'
      retry.title='语音加载失败，重试播放 · '+v.voiceName
      retry.setAttribute('aria-label',retry.title)
    }
  })
  const begin=()=>{
    if(state.ready)return
    state.ready=true
    v.begin?.({fast})
  }
  const finish = () => {
    text.textContent = v.line.text
    text.style.minHeight = ''
    text.removeAttribute('aria-busy')
    main.classList.remove('typing')
    state.finish = null
    state.shown = true
    begin()
    v.showReply?.()
    if (!state.mode || state.blocked) return
    const spoken=v.shot?.voice && !v.settings.muted && v.settings.volume && v.settings.voiceVolume
    const readTime=spoken?Math.max(600,chars.length*61):1400+chars.length*88
    state.timer=setTimeout(async()=>{
      if(!fast) {
        await v.voiceDone
        if(signal.aborted || document.hidden)return
        if(document.documentElement.dataset.voice==='failed'){
          state.mode=''
          main.querySelector('[data-action=auto]')?.setAttribute('aria-pressed','false')
          return
        }
        // A slow download must not make auto mode skip the closing drawing.
        if(state.actionDone){
          await state.actionDone
          if(signal.aborted || document.hidden)return
          await new Promise(resolve=>setTimeout(resolve,460))
        }
      }
      if(signal.aborted || document.hidden)return
      if(!fast&&spoken)state.timer=setTimeout(()=>{if(!signal.aborted&&!document.hidden)act('next')},v.replyGap??180)
      else act('next')
    },fast?150:readTime)
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (fast || state.shown || state.blocked || reduced || v.restored) return finish()
  const pause = v.shot?.pause ?? (v.scene.id === 'C08' && v.scene.lineIndex === 34 ? 540 : 0)
  text.style.minHeight = text.getBoundingClientRect().height + 'px'
  main.classList.add('typing')
  text.setAttribute('aria-busy', 'true')
  // Embedded dialogue starts as the quoted words appear. The mixer has
  // already prefetched the take. Revealing the whole line still starts it once.
  const quote = v.shot?.say ? v.line.text.indexOf(v.shot.say) : 0
  const reply=v.shot?.reply?v.line.text.indexOf(v.shot.reply.say):-1
  let count = state.revealed || 0
  const write = async () => {
    if (!v.settings.speed) return finish()
    if (count === reply) {
      await v.firstDone
      if(signal.aborted || state.shown)return
    }
    text.textContent = chars.slice(0, ++count).join('')
    state.revealed = count
    if (text.textContent.length > quote) begin()
    if (reply>=0 && count>reply)v.showReply()
    if (count >= chars.length) finish()
    else state.timer = setTimeout(write, 38 / v.settings.speed)
  }
  state.finish = () => { clearTimeout(state.timer); finish() }
  if (pause && !count) {
    text.textContent = ''
    state.timer = setTimeout(write, pause)
  } else write()
}

// Original script indices survive conditional branches, rewind and saves.
// A cue on the line can override this staging without changing story state.
function shot(v) {
  const { id, lineIndex: i } = v.scene
  const fx = v.line.fx ?? {}
  const year = id?.startsWith('C') ? Number(id.slice(1)) : 0
  const side = id === 'C07' || id === 'C08'
  const front = id === 'C10'
  const name = v.bg.split('/').pop().split('.')[0]
  const phone = name === 'phone'
  const photo = name === 'photo' || name === 'reality'
  const protect = fx.protect ?? (phone || photo || name === 'steak')
  let expression = ''
  if (phone) {
    if ((side && [26,31,44,46].includes(i)) || (front && i >= 22)) expression = 'smile'
    if (side && (i === 33 || i === 35 || i >= 47 && i <= 51)) expression = 'quiet'
  }
  expression = fx.expression ?? expression
  const portrait = phone && ['quiet','smile'].includes(expression) ? '#' + expression : ''
  const virtual = id === 'P00' || (id === 'E7' && i < 10) || (id === 'E1' && i >= 20 && i < 26)
  const broken = v.line.sfx === 'glasses' || (id === 'C02' && i >= 23 && i <= 26) ||
    (id === 'C09' && i >= 12 && i <= 16)
  const close = side && phone && i >= 33 && i <= 37
  return {
    src: v.art || v.frame?.path || v.bg + portrait, phone, photo,
    protect: protect || !!(v.frame && !v.frame.sprite && !v.frame.path.includes('/campus/')),
    tone: fx.tone ?? (virtual ? 'mono' : year >= 12 ? 'late' : year >= 7 ? 'middle' : year ? 'early' : ''),
    angle: fx.angle ?? (close ? 'close' : front ? 'front' : side ? 'side' : ''),
    blur: fx.blur ?? (!v.shot && broken),
    time: fx.time ?? ((id === 'C02' && i === 34) || (year && i === 0)),
    freeze: fx.freeze ?? (v.shot?.sfx || v.line.sfx) === 'shutter',
    leave: fx.leave ?? ((id === 'E7' && i === 10) || (id === 'E1' && i === 26)),
  }
}

// One image per performer. Keep its DOM identity across adjacent lines so
// listening, changing expression and changing clothes don't cause a re-entry.
function cast(state, v, animate) {
  const { ensemble } = state
  const actors = v.screen === 'play' ? (v.actors || []) : []
  const focus = actors.find(a => a.focus || a.id === v.shot?.focus)?.id
  ensemble.dataset.count = actors.length
  ensemble.classList.toggle('instant', !animate)
  ensemble.classList.toggle('paired', actors.length === 2 && !actors.some(a => a.pos === 'center'))
  ensemble.classList.toggle('viewing', state.hidden)
  const current = new Map([...ensemble.children].map(node => [node.dataset.id, node]))
  for (const actor of actors) {
    let node = current.get(actor.id)
    const entering = !node || node.classList.contains('leaving')
    if (!node) {
      node = el('img', 'actor')
      node.alt = ''
      node.draggable = false
      node.dataset.id = actor.id
      ensemble.append(node)
    }
    current.delete(actor.id)
    node.classList.remove('leaving')
    node.classList.toggle('focused', actor.id === focus)
    node.classList.toggle('listening', !!focus && actor.id !== focus)
    node.dataset.focus = String(actor.id === focus)
    node.dataset.pos = actor.pos
    node.dataset.mood = actor.mood
    node.dataset.outfit = actor.outfit
    if (node.getAttribute('src') !== actor.src) node.src = actor.src
    if (entering) {
      node.getAnimations().forEach(a => a.cancel())
      if (animate) {
        const start = actor.pos === 'left' ? '-7% 0' : actor.pos === 'right' ? '7% 0' : '0 3%'
        node.animate({ opacity: [0, 1], translate: [start, '0 0'] }, { duration: 280, easing: 'ease-out' })
      }
    }
  }
  for (const node of current.values()) {
    if (!animate || !actors.length || actors.some(a => a.pos === node.dataset.pos)) {
      node.remove()
    } else if (!node.classList.contains('leaving')) {
      node.classList.add('leaving')
      const exit = node.animate({ opacity: [1, 0] }, { duration: 170, fill: 'forwards' })
      exit.onfinish = () => { if (node.classList.contains('leaving')) node.remove() }
    }
  }
}

// A reduced-motion cut still needs both drawings to tell the story.
// History and restored games use the closing drawing.
function clearAction(state) {
  clearTimeout(state.actionTimer)
  if(!state.actionImage)return
  state.actionImage.remove()
  state.actionImage=null
  state.endAction()
  state.endAction=state.actionDone=null
  if(state.matte.isConnected)state.matte.src=state.photo.getAttribute('src')
}
function showAction(state,v,changed,reduced) {
  const {cinema}=state
  const locked=v.screen==='play'&&v.line.warning&&v.line.warning!==state.accepted
  const revealing=cinema.classList.contains('withheld')&&!locked
  cinema.classList.toggle('withheld',!!locked)
  const skip=v.screen!=='play'||v.restored||state.hidden||state.mode==='fast'
  if(changed||locked||skip)clearAction(state)
  if(locked||skip||(!changed&&!revealing)||!v.shot?.introPath)return
  const image=el('img','action-frame')
  image.alt=''
  image.draggable=false
  image.fetchPriority='high'
  image.src=v.shot.introPath
  state.actionImage=image
  state.actionDone=new Promise(resolve=>{state.endAction=resolve})
  cinema.append(image)
  state.actionTimer=setTimeout(()=>{if(state.actionImage===image)clearAction(state)},6500)
  const closing=state.photo.decode().catch(()=>{})
  image.decode().then(()=>{
    if(state.actionImage!==image)return
    clearTimeout(state.actionTimer)
    state.actionTimer=setTimeout(async()=>{
      await Promise.race([closing,new Promise(resolve=>setTimeout(resolve,3000))])
      if(state.actionImage!==image)return
      if(reduced)return clearAction(state)
      image.classList.add('closing')
      const fade=image.animate({opacity:[1,0]},{duration:140,fill:'forwards'})
      fade.onfinish=()=>{if(state.actionImage===image)clearAction(state)}
    },v.shot.hold)
  },()=>{if(state.actionImage===image)clearAction(state)})
}
function project(state, v, changed) {
  const { cinema, photo } = state
  const cue = shot(v)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const animate = !reduced && !v.restored && !state.hidden && state.mode !== 'fast'
  const transition = v.shot?.transition
  const mode = v.screen === 'play' ? v.shot?.mode : ''
  cinema.dataset.mode = mode || ''
  state.ensemble.dataset.mode = mode || ''
  cast(state, v, animate && transition !== 'cut')
  if (changed) state.veil.getAnimations().forEach(a => a.cancel())
  if (photo.getAttribute('src') !== cue.src) {
    // Keep one outgoing frame until the next has decoded. A rapid second
    // cut invalidates the pending decode without accumulating layers.
    const next = el('img', 'backdrop')
    next.alt = ''
    next.draggable = false
    next.decoding = 'async'
    next.fetchPriority = 'high'
    next.src = cue.src
    const previous = cinema.querySelector('.outgoing-frame')
    if (previous && !photo.naturalWidth) photo.remove()
    else {
      previous?.remove()
      photo.classList.replace('backdrop', 'outgoing-frame')
    }
    const old = cinema.querySelector('.outgoing-frame')
    state.photo = next
    cinema.prepend(next)
    if (!old?.naturalWidth) old?.remove()
    else next.decode().then(() => {
      if (next !== state.photo || !old.isConnected) return
      if (!animate || state.hidden || transition === 'cut') return old.remove()
      const exit = old.classList.contains('portrait') && !cue.phone
      const fade = old.animate({ opacity: [1, 0], translate: ['0 0', exit ? '2% 0' : '0 0'] },
        { duration: cue.leave ? 760 : cue.freeze ? 130 : transition === 'dissolve' ? 640 : 390, easing: 'ease-out', fill: 'forwards' })
      fade.onfinish = () => old.remove()
    }, () => {
      // Rapid cuts may cancel an in-flight decode. Keep the last good frame on failure.
      if (next === state.photo) {
        next.remove()
        old.classList.replace('outgoing-frame', 'backdrop')
        state.photo = old
      }
    })
  }
  showAction(state,v,changed,reduced)
  const frame = state.photo
  frame.classList.toggle('mirrored',!!v.shot?.mirror)
  frame.dataset.asset = v.frame?.id || ''
  const focus = mode ? null : v.frame?.focus
  frame.classList.toggle('reframed', !!focus)
  if (focus) {
    const [left,right] = focus
    frame.style.setProperty('--cut-height', (56.25 / (right-left))+'vw')
    frame.style.setProperty('--cut-left', (100*left / (1-right+left))+'%')
  }
  cinema.classList.toggle('cel', !!v.frame)
  const sprite = !v.actors && !v.shot && v.screen==='play' && v.frame?.sprite
  if (sprite !== state.spritePath) {
    state.actor?.remove()
    state.spritePath=sprite
    if (sprite) {
      const actor=el('img','actor')
      actor.alt=''
      actor.src=sprite
      cinema.append(actor)
      state.actor=actor
    }
  }
  const protect = mode ? !v.actors?.length && (mode!=='chat'||v.shot.bg.startsWith('event/'))
    : cue.protect && v.screen === 'play'
  if (protect) {
    const src=state.actionImage?.getAttribute('src')||cue.src
    if (state.matte.getAttribute('src') !== src) state.matte.src = src
    if (cinema.firstChild !== state.matte) cinema.prepend(state.matte)
  } else state.matte.remove()
  cinema.classList.toggle('protected', protect)
  cinema.classList.toggle('viewing', !!state.hidden)
  frame.classList.toggle('portrait', cue.phone)
  frame.classList.toggle('print', cue.photo)
  frame.classList.toggle('blurred', !!cue.blur)
  frame.dataset.tone = cue.tone
  frame.dataset.angle = mode ? '' : cue.angle
  if (state.hidden) {
    state.ensemble.getAnimations({ subtree: true }).forEach(a => a.finish())
    cinema.getAnimations({ subtree: true }).forEach(a => a.finish())
    return
  }
  if (!changed || !animate || v.screen !== 'play') return
  if (transition === 'black' || transition === 'fade') {
    state.veil.style.background = transition === 'black' ? '#030509' : '#172437'
    state.veil.animate({opacity: [transition === 'black' ? 1 : .62, 0]}, {duration: 480, easing:'ease-in'})
    return
  }
  if (transition === 'cut') return
  if (cue.phone && !state.wasPhone) {
    frame.animate([{ translate: '3% 0' }, { translate: '0 0' }], { duration: 720, easing: 'ease-out' })
  }
  if (cue.time || cue.freeze || cue.leave) {
    const veil = state.veil
    veil.getAnimations().forEach(a => a.cancel())
    veil.style.background = cue.leave ? '#10161d' : cue.freeze ? 'white' : '#ffe4b2'
    veil.animate([{ opacity: 0 }, { opacity: cue.time ? .32 : .86, offset: .18 }, { opacity: 0 }],
      { duration: cue.leave ? 960 : cue.time ? 1150 : 460, easing: 'ease-out' })
  }
}

function init(root) {
  const cinema = el('div', 'cinema')
  const veil = el('div', 'veil')
  const photo = el('img', 'backdrop')
  const matte = el('img', 'matte')
  matte.alt = ''
  const ensemble = el('div', 'ensemble')
  cinema.append(photo)
  const main = el('div')
  const dialog = el('dialog', 'notebook')
  const notice = el('div', 'notice')
  notice.setAttribute('role', 'status')
  root.classList.add('truth')
  root.replaceChildren(cinema, ensemble, veil, main, dialog, notice)
  const state = { cinema, ensemble, matte, veil, photo, main, dialog, notice, mode: '', menu: '', accepted: '' }
  instances.set(root, state)
  return state
}

export function render(root, v, act) {
  const state = instances.get(root) || init(root)
  const { main, dialog, notice } = state
  const lineKey = JSON.stringify([v.screen, v.scene.id, v.scene.lineIndex, v.frame?.id, v.history.length, v.line.text, v.replay])
  const changed = lineKey !== state.lineKey
  const newCue = v.begin && v.begin!==state.view?.begin
  if(newCue)state.ready=false
  // A late illustration must not restart typing, steal focus or reset the auto timer.
  const artArrived = !changed && !newCue && v.art && v.art !== state.view?.art
  state.view = v
  if (artArrived) {
    project(state, v, false)
    return
  }
  state.events?.abort()
  clearTimeout(state.timer)
  state.finish = null
  state.events = new AbortController()
  const { signal } = state.events
  if (changed) {
    state.ready = false
    state.revealed = 0
    state.shown = false
    state.hidden = false
  }
  state.lineKey = lineKey
  if (!v.line.warning || v.line.warning !== state.accepted) state.accepted = ''
  if (v.screen !== 'play') state.mode = ''
  if (v.screen !== 'play' && state.menu === 'history') state.menu = ''
  project(state, v, changed)
  state.wasPhone = state.photo.classList.contains('portrait')
  main.replaceChildren()
  main.className = 'screen ' + v.screen
  main.dataset.scene = v.scene.id || ''
  if (v.screen === 'title') cover(main, v)
  if (v.screen === 'play') {
    if (state.hidden) {
      const restore = button('restore', '', null, 'restore')
      restore.setAttribute('aria-label', '恢复界面')
      main.append(restore)
      restore.focus({ preventScroll: true })
    } else {
      stage(main, v, state)
      if (changed && !v.restored && state.mode !== 'fast') {
        if (v.line.choice === 'D06') main.classList.add('pause')
        if (v.shot?.mode === 'chat' && v.shot.sfx === 'message') main.classList.add('received')
      }
    }
  }
  if (v.screen === 'credits') credits(main, v)
  if (state.menu) panel(dialog, v, state)
  else if (dialog.open) {
    dialog.close()
    dialog.replaceChildren()
  }
  notice.replaceChildren()
  notice.hidden = !v.notice || state.hidden
  if (v.notice) notice.append(el('span', '', v.notice), button('dismiss', '知道了'))
  if (state.menu) dialog.append(notice)
  else root.append(notice)
  const redraw = () => render(root, state.view, act)

  function dispatch(action, value) {
    if (v.prepare && !['staff','close','dismiss'].includes(action)) return v.prepare(action,value)
    if(action==='hide' && main.querySelector('.dialogue.warning'))return
    if (action === 'hide' || action === 'restore') {
      state.hidden = action === 'hide'
      state.shown = true
      redraw()
      if (!state.hidden) main.querySelector('[data-action=hide]')?.focus({ preventScroll: true })
    } else if (action === 'start' && v.slots[0]) {
      state.menu = 'slots'
      state.pending = { action }
      redraw()
    } else if (action === 'close') {
      const restore = state.pending?.action === 'start' ? 'start' : !state.pending && state.menu
      if (restore) state.menu = ''
      state.pending = null
      redraw()
      if (restore) main.querySelector('[data-action="' + restore + '"]')?.focus({ preventScroll: true })
    } else if (Object.hasOwn(headings, action)) {
      state.menu = action
      redraw()
    } else if (action === 'voice') {
      state.mode=''
      state.shown=true
      act('voice')
    } else if (action === 'auto' || action === 'fast') {
      const wasFast=state.mode==='fast'
      state.mode = state.mode === action ? '' : action
      if (state.mode === 'fast') v.stopVoice?.()
      state.shown = true
      if(wasFast && v.shot?.voice)act('voice')
      else redraw()
    } else if (action === 'next' && v.line.warning && !state.accepted) {
      state.accepted = v.line.warning
      redraw()
    } else if (action === 'next' && state.finish) {
      clearAction(state)
      state.finish()
    } else if (action === 'next' && state.actionImage) {
      clearAction(state)
    } else if (action === 'back' || (action === 'save' && v.slots[value])) {
      state.pending = { action, value: Number(value) }
      redraw()
    } else if (action === 'speed' || action === 'muted' || action === 'hints') {
      act('settings', { [action]: action === 'speed' ? Number(value) : !v.settings[action] })
      dialog.querySelector('[data-action="' + action + '"]' + (action === 'speed' ? '[data-value="' + value + '"]' : ''))?.focus()
    } else if (action === 'dismiss') act('dismiss')
    else {
      if (action === 'skipWarning') v.stopVoice?.()
      if (action === 'confirm') ({ action, value } = state.pending)
      if (action !== 'next') {
        state.mode = ''
        if (action !== 'save') state.accepted = ''
      }
      state.pending = null
      state.menu = ''
      if (action === 'save' || action === 'load') value = Number(value)
      act(action, value)
    }
  }

  root.addEventListener('click', event => {
    const control = event.target.closest('button[data-action]')
    if (control && !control.disabled) dispatch(control.dataset.action, control.dataset.value)
  }, { signal })
  dialog.addEventListener('cancel', e => {
    e.preventDefault()
    dispatch('close')
  }, { signal })
  dialog.addEventListener('change', e => {
    if (e.target.type !== 'range') return
    const key = e.target.name
    act('settings', { [key]: Number(e.target.value) / 100 })
    dialog.querySelector('input[name="' + key + '"]')?.focus({ preventScroll: true })
  }, { signal })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) state.mode = ''
    redraw()
  }, { signal })
  document.addEventListener('keydown', e => {
    if (state.menu || e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return
    if (v.screen === 'play' && (e.key.toLowerCase() === 'h' || (state.hidden && e.key === 'Escape'))) {
      e.preventDefault()
      if (!e.repeat) dispatch(state.hidden ? 'restore' : 'hide')
      return
    }
    if (state.hidden) return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) dispatch('settings')
      return
    }
    if (e.key === 'Enter' || e.key === ' ') {
      if (e.repeat) { e.preventDefault(); return }
      if (e.target.closest('button')) return
      e.preventDefault()
      main.querySelector('.primary, [data-action="next"], .seat, .finish [data-action="title"]')?.click()
    } else if (/^[1-4]$/.test(e.key) && !e.repeat) {
      const option = main.querySelectorAll('[data-action="choose"]')[Number(e.key) - 1]
      if (option?.getClientRects().length && getComputedStyle(option).visibility === 'visible') option.click()
    }
  }, { signal })
  timing(main, v, state, act)
  return dispatch
}
