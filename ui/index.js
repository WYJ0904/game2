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
  links.append(button('slots', '读档'), button('album', '结局相册'), button('settings', '设置'))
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
  links.append(button('album', '结局相册'), button('title', '返回标题'))
  paper.append(el('p', 'chapter', route(v.scene.id, v.original)), el('h1', '', v.scene.title),
    el('p', 'signature', '下课见　·　完'), links)
  main.append(paper)
}

function toolbar(main, v, state) {
  const header = el('header')
  const heading = el('h2', 'chapter', chapter(v.scene.id))
  heading.append(el('span', '', v.scene.title))
  header.append(heading, button('title', v.replay ? '结束回放' : '返回标题'))
  const nav = el('nav', 'tools')
  const fast = toggle('fast', '已读快进', state.mode === 'fast')
  fast.disabled = !v.read || state.blocked
  const auto = toggle('auto', '自动', state.mode === 'auto')
  auto.disabled = state.blocked
  nav.append(button('history', '回看'), auto, fast, button('slots', v.replay ? '读档' : '存读档'), button('settings', '设置'))
  main.append(header, nav)
}

function stage(main, v, state) {
  const { line, choices } = v
  const prompt = !!line.warning && line.warning !== state.accepted
  state.blocked = !!(prompt || line.seat || choices.length)
  if (state.blocked || (state.mode === 'fast' && !v.read)) state.mode = ''
  toolbar(main, v, state)
  const wrap = el('section', 'dialogue')
  if (prompt) {
    wrap.classList.add('warning')
    const nav = el('nav', 'links')
    nav.append(button('next', '阅读本段'), button('skipWarning', '跳过本段'))
    wrap.append(el('p', 'speaker', '内容提醒'), el('p', '', line.warning), nav)
  } else {
    if (line.warning) wrap.append(button('skipWarning', '跳过本段', null, 'skip'))
    if (line.who) wrap.append(el('p', 'speaker', line.who))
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
  main.append(wrap)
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
  const sound = el('div', 'setting')
  const slider = el('input')
  slider.type = 'range'
  slider.min = 0
  slider.max = 100
  slider.value = Math.round(s.volume * 100)
  slider.setAttribute('aria-label', '音量')
  const level = el('output', '', slider.value + '%')
  slider.oninput = () => { level.textContent = slider.value + '%' }
  sound.append(el('span', '', '音量'), slider, level, toggle('muted', '静音', s.muted))
  const speed = el('div', 'setting')
  speed.append(el('span', '', '文字速度'))
  for (const [value, label] of [[0.5, '慢'], [1, '中'], [2, '快'], [0, '瞬显']]) {
    speed.append(toggle('speed', label, s.speed === value, value))
  }
  const hints = el('div', 'setting')
  hints.append(el('span', '', '沿记忆走'), toggle('hints', s.hints ? '已开启' : '已关闭', s.hints))
  body.append(sound, speed, hints, el('p', 'hint', '开启后会标出记忆中的选项，仍可自由选择。'),
    el('p', 'hint keys', '空格或回车推进，数字键选择，Esc 打开或关闭设置。'))
}

const headings = { history: '回看', slots: '存读档', album: '结局相册', settings: '设置' }

function panel(dialog, v, state) {
  const { menu, pending } = state
  dialog.replaceChildren()
  const top = el('div', 'panel-head')
  const close = button('close', pending ? '取消' : '关闭')
  top.append(el('h2', '', headings[menu]), close)
  const body = el('section', 'sheet ' + menu)
  if (pending) {
    body.append(el('p', '', pending.action === 'back'
      ? '回到这句话？之后的选择会从当前进度中移除。'
      : '覆盖第 ' + pending.value + ' 个手动档？'), button('confirm', '确认', null, 'primary'))
  } else if (menu === 'slots') slotList(body, v)
  else if (menu === 'album') album(body, v)
  else if (menu === 'history') historyList(body, v)
  else if (menu === 'settings') settings(body, v.settings)
  dialog.append(top, body)
  dialog.setAttribute('aria-label', headings[menu])
  if (!dialog.open) dialog.showModal()
  close.focus({ preventScroll: true })
  if (menu === 'history' && !pending) body.scrollTop = body.scrollHeight
}

function timing(main, v, state, act) {
  if (state.blocked || state.menu || document.hidden || v.screen !== 'play') return
  const text = main.querySelector('.line')
  const chars = Array.from(v.line.text || " ")
  const fast = state.mode === 'fast'
  const finish = () => {
    text.textContent = v.line.text
    text.removeAttribute('aria-busy')
    main.classList.remove('typing')
    state.shown = true
    state.finish = null
    if (state.mode) {
      state.timer = setTimeout(() => act('next'), fast ? 150 : 1400 + chars.length * 88)
    }
  }
  if (fast || state.shown || !v.settings.speed || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finish()
    return
  }
  main.classList.add('typing')
  text.setAttribute('aria-busy', 'true')
  let count = 0
  const write = () => {
    text.textContent = chars.slice(0, ++count).join('')
    if (count >= chars.length) finish()
    else state.timer = setTimeout(write, 38 / v.settings.speed)
  }
  state.finish = () => { clearTimeout(state.timer); finish() }
  write()
}

function init(root) {
  const photo = el('img', 'backdrop')
  photo.alt = ''
  photo.draggable = false
  const main = el('div')
  const dialog = el('dialog', 'notebook')
  const notice = el('div', 'notice')
  notice.setAttribute('role', 'status')
  root.classList.add('truth')
  root.replaceChildren(photo, main, dialog, notice)
  const state = { photo, main, dialog, notice, mode: '', menu: '', accepted: '' }
  instances.set(root, state)
  return state
}

export function render(root, v, act) {
  const state = instances.get(root) || init(root)
  const { photo, main, dialog, notice } = state
  state.events?.abort()
  clearTimeout(state.timer)
  state.finish = null
  state.events = new AbortController()
  const { signal } = state.events
  const lineKey = JSON.stringify([v.screen, v.scene.id, v.history.length, v.line.text, v.replay])
  if (lineKey !== state.lineKey) state.shown = false
  state.lineKey = lineKey
  if (!v.line.warning || v.line.warning !== state.accepted) state.accepted = ''
  if (v.screen !== 'play') state.mode = ''
  if (v.screen !== 'play' && state.menu === 'history') state.menu = ''
  if (photo.getAttribute('src') !== v.bg) {
    photo.src = v.bg
    photo.animate?.([{ opacity: 0.65 }, { opacity: 1 }], {
      duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 360,
    })
  }
  main.replaceChildren()
  main.className = 'screen ' + v.screen
  main.dataset.scene = v.scene.id || ''
  if (v.screen === 'title') cover(main, v)
  if (v.screen === 'play') stage(main, v, state)
  if (v.screen === 'credits') credits(main, v)
  if (state.menu) panel(dialog, v, state)
  else if (dialog.open) {
    dialog.close()
    dialog.replaceChildren()
  }
  notice.replaceChildren()
  notice.hidden = !v.notice
  if (v.notice) notice.append(el('span', '', v.notice), button('dismiss', '知道了'))
  if (state.menu) dialog.append(notice)
  else root.append(notice)
  const redraw = () => render(root, v, act)

  function dispatch(action, value) {
    if (action === 'close') {
      if (!state.pending) state.menu = ''
      state.pending = null
      redraw()
    } else if (Object.hasOwn(headings, action)) {
      state.menu = action
      redraw()
    } else if (action === 'auto' || action === 'fast') {
      state.mode = state.mode === action ? '' : action
      state.shown = true
      redraw()
    } else if (action === 'next' && v.line.warning && !state.accepted) {
      state.accepted = v.line.warning
      redraw()
    } else if (action === 'next' && state.finish) {
      state.finish()
    } else if (action === 'back' || (action === 'save' && v.slots[value])) {
      state.pending = { action, value: Number(value) }
      redraw()
    } else if (action === 'speed' || action === 'muted' || action === 'hints') {
      act('settings', { [action]: action === 'speed' ? Number(value) : !v.settings[action] })
      dialog.querySelector('[data-action="' + action + '"]' + (action === 'speed' ? '[data-value="' + value + '"]' : ''))?.focus()
    } else if (action === 'dismiss') act('dismiss')
    else {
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
    act('settings', { volume: Number(e.target.value) / 100 })
    dialog.querySelector('input')?.focus()
  }, { signal })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) state.mode = ''
    redraw()
  }, { signal })
  document.addEventListener('keydown', e => {
    if (state.menu || e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return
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
      main.querySelectorAll('[data-action="choose"]')[Number(e.key) - 1]?.click()
    }
  }, { signal })
  timing(main, v, state, act)
}