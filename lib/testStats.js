const fs = require('fs')

/**
 * Timing statistics of a test run, enabled with the HEARTH_TEST_STATS=1 environment variable.
 * When it is disabled, every helper calls straight through: no measure, no overhead.
 */
const testStats = {
  _timers: {}, // { group: { name: { count, total, max } } }
  _tests: [],
  _files: {},
  _hooks: {},
  _startedAt: null,

  /**
   * @return {Boolean} true when statistics must be collected
   */
  isEnabled: function () {
    return process.env.HEARTH_TEST_STATS !== undefined && process.env.HEARTH_TEST_STATS !== '' && process.env.HEARTH_TEST_STATS !== '0'
  },

  /**
   * Forget everything measured so far
   */
  reset: function () {
    this._timers = {}
    this._tests = []
    this._files = {}
    this._hooks = {}
    this._startedAt = Date.now()
  },

  /**
   * Add a duration to a timer
   * @param {String} group Group of the timer (hearthjs, datasets...)
   * @param {String} name Name of the timer
   * @param {Number} duration Duration in milliseconds
   */
  add: function (group, name, duration) {
    if (this._timers[group] === undefined) {
      this._timers[group] = {}
    }

    if (this._timers[group][name] === undefined) {
      this._timers[group][name] = { count: 0, total: 0, max: 0 }
    }

    const _timer = this._timers[group][name]
    _timer.count++
    _timer.total += duration
    _timer.max = Math.max(_timer.max, duration)
  },

  /**
   * Wrap a callback to measure the time elapsed until it is called
   * @param {String} group Group of the timer
   * @param {String} name Name of the timer
   * @param {Function} fn Callback to wrap
   * @return {Function} The callback to give to the measured function
   */
  time: function (group, name, fn) {
    if (this.isEnabled() === false) {
      return fn
    }

    const _start = process.hrtime.bigint()

    return (...args) => {
      this.add(group, name, Number(process.hrtime.bigint() - _start) / 1e6)
      return fn(...args)
    }
  },

  /**
   * fs.readFile, measured
   */
  readFile: function (path, encoding, callback) {
    return fs.readFile(path, encoding, this.time('hearthjs', 'SQL file read (disk)', callback))
  },

  /**
   * Listen to a mocha runner to collect the duration of tests, hooks and files
   * @param {Object} runner Mocha runner
   */
  watchRunner: function (runner) {
    if (this.isEnabled() === false) {
      return
    }

    this.reset()

    const _addToFile = (runnable) => {
      const _file = runnable.file || 'unknown'
      this._files[_file] = (this._files[_file] || 0) + (runnable.duration || 0)
    }

    runner.on('test end', (test) => {
      if (test.duration === undefined) {
        return
      }

      this._tests.push({ title: test.fullTitle(), duration: test.duration })
      this.add('mocha', 'tests (it)', test.duration)
      _addToFile(test)
    })

    runner.on('hook end', (hook) => {
      if (hook.duration === undefined) {
        return
      }

      // '"before each" hook for "my test"' => 'before each'
      const _match = /^"([a-z ]+)" hook/.exec(hook.title)
      this.add('mocha', `hooks: ${_match !== null ? _match[1] : hook.title}`, hook.duration)
      _addToFile(hook)
    })
  },

  /**
   * Print the report
   * @param {String} basePath Path removed from the file names
   */
  print: function (basePath = '') {
    if (this.isEnabled() === false) {
      return
    }

    const _pad = (value, length) => String(value).padStart(length)
    const _seconds = (ms) => (ms / 1000).toFixed(1) + 's'
    const _lines = []

    _lines.push('', '==================== hearthjs test stats ====================')
    _lines.push(`Wall time of the mocha run: ${_seconds(Date.now() - this._startedAt)}`)
    _lines.push('Timers overlap (a clean contains queries, a test contains HTTP requests...): do not add them up.')

    Object.keys(this._timers).forEach((group) => {
      _lines.push('', `[${group}]`.padEnd(38) + _pad('count', 8) + _pad('total', 10) + _pad('avg ms', 9) + _pad('max ms', 9))

      Object.keys(this._timers[group])
        .sort((a, b) => this._timers[group][b].total - this._timers[group][a].total)
        .slice(0, 25)
        .forEach((name) => {
          const _timer = this._timers[group][name]
          _lines.push(`  ${name.slice(0, 35).padEnd(36)}` + _pad(_timer.count, 8) + _pad(_seconds(_timer.total), 10) + _pad((_timer.total / _timer.count).toFixed(1), 9) + _pad(_timer.max.toFixed(0), 9))
        })
    })

    _lines.push('', '[slowest files] (tests + hooks)')
    Object.keys(this._files)
      .sort((a, b) => this._files[b] - this._files[a])
      .slice(0, 15)
      .forEach((file) => _lines.push(`  ${_pad(_seconds(this._files[file]), 8)}  ${file.replace(basePath, '')}`))

    _lines.push('', '[slowest tests] (hooks excluded)')
    this._tests
      .sort((a, b) => b.duration - a.duration)
      .slice(0, 15)
      .forEach((test) => _lines.push(`  ${_pad(test.duration + 'ms', 8)}  ${test.title.slice(0, 110)}`))

    _lines.push('=============================================================', '')
    console.log(_lines.join('\n'))
  }
}

module.exports = testStats
