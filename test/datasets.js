/* eslint-env mocha */
const datasets = require('../lib/datasets')
const assert = require('assert')
const app = require('../lib')
const path = require('path')
const database = require('../lib/database')
const fs = require('fs')
const logger = require('../lib/logger')

describe('Datasets', () => {
  before((done) => {
    process.env.HEARTH_SERVER_PATH = path.join(__dirname, 'datasets', 'datasetsApp', 'server')
    app.run('test', process.env.HEARTH_SERVER_PATH, done)
  })

  after((done) => {
    const _logFile = path.join(__dirname, 'datasets', 'datasetsApp', 'server', 'logs', `${logger._getCurrentDateTime(false)}.log`)

    if (fs.existsSync(_logFile)) {
      fs.unlinkSync(_logFile)
    }

    database.query('DROP TABLE "MyTable3", "MyTable2", "MyTable"', () => {
      app.close(done)
    })
  })

  it('should insert dataset1 and clean it after', (done) => {
    datasets.insert(['dataset1'], (err) => {
      assert.strictEqual(err, null)
      database.query('SELECT * FROM "MyTable"', (err, res, rows) => {
        assert.strictEqual(err, null)
        assert.strictEqual(rows.length, 3)
        datasets.clean((err) => {
          assert.strictEqual(err, null)
          database.query('SELECT * FROM "MyTable"', (err, res, rows) => {
            assert.strictEqual(err, null)
            assert.strictEqual(rows.length, 0)
            done()
          })
        })
      })
    })
  })

  it('should insert multiple datasets and clean them after', (done) => {
    datasets.insert(['dataset1', 'dataset2'], (err) => {
      assert.strictEqual(err, null)
      database.query('SELECT * FROM "MyTable"', (err, res, rows) => {
        assert.strictEqual(err, null)
        assert.strictEqual(rows.length, 3)
        database.query('SELECT * FROM "MyTable2"', (err, res, rows) => {
          assert.strictEqual(err, null)
          assert.strictEqual(rows.length, 4)
          database.query('SELECT * FROM "MyTable3"', (err, res, rows) => {
            assert.strictEqual(err, null)
            assert.strictEqual(rows.length, 2)
            datasets.clean((err) => {
              assert.strictEqual(err, null)
              database.query('SELECT * FROM "MyTable2"', (err, res, rows) => {
                assert.strictEqual(err, null)
                assert.strictEqual(rows.length, 0)
                done()
              })
            })
          })
        })
      })
    })
  })

  describe('Clean strategy', () => {
    const _initialStrategy = datasets.cleanStrategy

    afterEach(() => {
      datasets.cleanStrategy = _initialStrategy
      datasets._isDeleteRefused = false
      delete process.env.HEARTH_DATASETS_CLEAN
    })

    /**
     * Run clean() and return every SQL query sent to the pool clients meanwhile
     */
    function cleanAndSpy (callback) {
      const _queries = []
      const _connect = database._pool.connect

      database._pool.connect = function (connectCallback) {
        _connect.call(database._pool, (err, client, done) => {
          if (err) {
            return connectCallback(err)
          }

          const _query = client.query
          client.query = function (sql, ...args) {
            _queries.push(sql)
            return _query.call(client, sql, ...args)
          }

          connectCallback(null, client, (...doneArgs) => {
            client.query = _query
            done(...doneArgs)
          })
        })
      }

      datasets.clean((err) => {
        database._pool.connect = _connect
        callback(err, _queries)
      })
    }

    it('should use DELETE by default, whatever the foreign keys, and not leak the replication role', (done) => {
      datasets.insert(['dataset1', 'dataset2'], (err) => {
        assert.strictEqual(err, null)
        cleanAndSpy((err, queries) => {
          assert.strictEqual(err, null)
          assert.strictEqual(queries.some(sql => /DELETE FROM "MyTable2";/.test(sql)), true)
          assert.strictEqual(queries.some(sql => /TRUNCATE/.test(sql)), false)
          database.query('SELECT (SELECT COUNT(*) FROM "MyTable") + (SELECT COUNT(*) FROM "MyTable2") + (SELECT COUNT(*) FROM "MyTable3") AS total, current_setting(\'session_replication_role\') AS role', (err, res, rows) => {
            assert.strictEqual(err, null)
            assert.strictEqual(parseInt(rows[0].total), 0)
            assert.strictEqual(rows[0].role, 'origin')
            done()
          })
        })
      })
    })

    it('should use TRUNCATE when the strategy is forced by the property', (done) => {
      datasets.cleanStrategy = 'truncate'
      datasets.insert(['dataset1', 'dataset2'], (err) => {
        assert.strictEqual(err, null)
        cleanAndSpy((err, queries) => {
          assert.strictEqual(err, null)
          assert.strictEqual(queries.some(sql => /^TRUNCATE TABLE/.test(sql)), true)
          assert.strictEqual(queries.some(sql => /DELETE FROM/.test(sql)), false)
          database.query('SELECT COUNT(*) AS total FROM "MyTable3"', (err, res, rows) => {
            assert.strictEqual(err, null)
            assert.strictEqual(parseInt(rows[0].total), 0)
            done()
          })
        })
      })
    })

    it('should use TRUNCATE when the strategy is forced by the environment', (done) => {
      process.env.HEARTH_DATASETS_CLEAN = 'truncate'
      cleanAndSpy((err, queries) => {
        assert.strictEqual(err, null)
        assert.strictEqual(queries.some(sql => /^TRUNCATE TABLE/.test(sql)), true)
        done()
      })
    })

    it('should clean a table created after a previous clean', (done) => {
      datasets.clean((err) => {
        assert.strictEqual(err, null)
        database.query('CREATE TABLE "MyLateTable" ("id" SERIAL PRIMARY KEY); INSERT INTO "MyLateTable" DEFAULT VALUES;', (err) => {
          assert.strictEqual(err, null)
          datasets.clean((err) => {
            assert.strictEqual(err, null)
            database.query('SELECT COUNT(*) AS total FROM "MyLateTable"', (err, res, rows) => {
              assert.strictEqual(err, null)
              assert.strictEqual(parseInt(rows[0].total), 0)
              database.query('DROP TABLE "MyLateTable"', done)
            })
          })
        })
      })
    })

    it('should fall back on TRUNCATE, once and for all, when the role is not a superuser', (done) => {
      const _connect = database._pool.connect
      let _nbDeleteTry = 0

      // Simulate a role which is not allowed to set session_replication_role
      database._pool.connect = function (connectCallback) {
        _connect.call(database._pool, (err, client, release) => {
          if (err) {
            return connectCallback(err)
          }

          const _query = client.query
          client.query = function (sql, ...args) {
            if (typeof sql === 'string' && sql.includes('session_replication_role')) {
              _nbDeleteTry++
              const _error = new Error('permission denied to set parameter "session_replication_role"')
              _error.code = '42501'
              return args[args.length - 1](_error)
            }
            return _query.call(client, sql, ...args)
          }

          connectCallback(null, client, (...releaseArgs) => {
            client.query = _query
            release(...releaseArgs)
          })
        })
      }

      datasets.insert(['dataset1', 'dataset2'], (err) => {
        assert.strictEqual(err, null)
        datasets.clean((err) => {
          assert.strictEqual(err, null)
          assert.strictEqual(datasets._isDeleteRefused, true)
          datasets.clean((err) => {
            database._pool.connect = _connect
            assert.strictEqual(err, null)
            assert.strictEqual(_nbDeleteTry, 1)
            database.query('SELECT COUNT(*) AS total FROM "MyTable3"', (err, res, rows) => {
              assert.strictEqual(err, null)
              assert.strictEqual(parseInt(rows[0].total), 0)
              done()
            })
          })
        })
      })
    })

    it('should return the error and leave no connection inside a transaction when DELETE fails', (done) => {
      const _getCleanQueries = datasets._getCleanQueries

      datasets._getCleanQueries = function (callback) {
        callback(null, { truncate: '', delete: 'BEGIN; DELETE FROM "TableWhichDoesNotExist"; COMMIT;' })
      }
      datasets.clean((err) => {
        datasets._getCleanQueries = _getCleanQueries
        assert.notStrictEqual(err, null)
        assert.strictEqual(err.code, '42P01')
        database.query('SELECT COUNT(*) AS total FROM pg_stat_activity WHERE datname = current_database() AND state LIKE \'idle in transaction%\'', (err, res, rows) => {
          assert.strictEqual(err, null)
          assert.strictEqual(parseInt(rows[0].total), 0)
          datasets.clean((err) => {
            assert.strictEqual(err, null)
            done()
          })
        })
      })
    })
  })
})
