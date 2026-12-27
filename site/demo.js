const fields = [...document.querySelectorAll('[data-fill]')]
const fill = document.querySelector('#fill')
const statusText = document.querySelector('[role=status]')
let timer

function update() {
  const count = fields.filter(field => field.value.trim()).length
  fill.querySelector('span').textContent = count === fields.length ? 'Review' : 'Autofill'
  fill.querySelectorAll('kbd').forEach(key => key.hidden = count === fields.length)
  statusText.textContent = count === fields.length
    ? '4 of 4 filled · Review answers'
    : `${count} of 4 fields filled`
}

function autofill() {
  clearTimeout(timer)
  const remaining = fields.filter(field => !field.value.trim())
  if (!remaining.length) return fields[0].focus()
  function next() {
    const field = remaining.shift()
    if (!field) return
    if (!field.value.trim()) {
      field.value = field.dataset.fill
      field.classList.add('filled')
      update()
    }
    timer = setTimeout(next, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170)
  }
  next()
}

fields.forEach(field => field.addEventListener('input', () => {
  field.classList.remove('filled')
  update()
}))
fill.addEventListener('click', autofill)
document.querySelector('#reset').addEventListener('click', () => {
  clearTimeout(timer)
  fields.forEach(field => {
    field.value = ''
    field.classList.remove('filled')
  })
  update()
})
document.querySelector('#try').addEventListener('click', event => {
  event.preventDefault()
  document.querySelector('#demo').scrollIntoView({block:'center'})
  fill.focus({preventScroll:true})
  autofill()
})
document.addEventListener('keydown', event => {
  if (event.altKey && event.shiftKey && event.code === 'KeyF' && !event.ctrlKey && !event.metaKey) {
    event.preventDefault()
    document.querySelector('#demo').scrollIntoView({block:'center'})
    autofill()
  }
})
