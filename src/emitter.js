export class Emitter {
  #listeners = new Map()

  on(name, fn) {
    const list = this.#listeners.get(name) || []
    list.push(fn)
    this.#listeners.set(name, list)
    return this
  }

  addListener(name, fn) {
    return this.on(name, fn)
  }

  once(name, fn) {
    const wrapped = (...args) => {
      this.off(name, wrapped)
      fn(...args)
    }
    return this.on(name, wrapped)
  }

  off(name, fn) {
    const list = this.#listeners.get(name)
    if (!list) return this
    const i = list.indexOf(fn)
    if (i >= 0) list.splice(i, 1)
    if (!list.length) this.#listeners.delete(name)
    return this
  }

  removeListener(name, fn) {
    return this.off(name, fn)
  }

  removeAllListeners(name) {
    if (name === undefined) this.#listeners.clear()
    else this.#listeners.delete(name)
    return this
  }

  listenerCount(name) {
    return (this.#listeners.get(name) || []).length
  }

  emit(name, ...args) {
    const list = this.#listeners.get(name)
    if (!list || !list.length) return false
    for (const fn of [...list]) fn(...args)
    return true
  }
}
