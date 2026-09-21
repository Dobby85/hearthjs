const database = require('./database')
const helper = require('./helper')
const logger = require('./logger')
const testStats = require('./testStats')

const datasets = {
  _isDatabaseInitialized: false,

  /**
   * Insert a set of data in database
   * @param {Array} datasetsName Datasets name to insert in database
   * @param {Function} callback
   */
  insert: function (datasetsName, callback) {
    callback = testStats.time('datasets', 'insert() total', callback)

    // Check if database has been initialized
    if (this._isDatabaseInitialized === false) {
      return helper.loadConfForDatabase('test', (err, databaseConf) => {
        if (err) {
          return callback(err)
        }

        // Initialize the database for datasets
        database.init(databaseConf, (err) => {
          if (err) {
            return callback(err)
          }

          this._isDatabaseInitialized = true
          this._insertDatasets(datasetsName, 0, callback)
        })
      })
    }
    this._insertDatasets(datasetsName, 0, callback)
  },

  /**
   * Insert a list of datasets
   * @param {Array} datasetsName List of datasets to insert
   * @param {Integer} index Inder of datasetsName
   * @param {Function} callback
   */
  _insertDatasets: function (datasetsName, index, callback) {
    if (datasetsName[index] === undefined) {
      return callback(null)
    }

    // Insert dataset
    database.exec(datasetsName[index], testStats.time('datasets', `insert ${datasetsName[index]}`, (err) => {
      if (err) {
        return callback(err)
      }

      this._insertDatasets(datasetsName, index + 1, callback)
    }))
  },

  /**
   * Strategy used by clean() : 'delete' (default) or 'truncate'
   * Can be forced with the HEARTH_DATASETS_CLEAN environment variable
   *
   * 'delete' runs one DELETE per table in a single transaction, with the foreign key triggers
   * disabled (session_replication_role = replica) so the order of the tables does not matter.
   * On small test fixtures it is far cheaper than TRUNCATE, which recreates the files of every
   * table, index and TOAST relation even when they are empty.
   * It needs a superuser : if the role is not allowed, clean() falls back on 'truncate'.
   */
  cleanStrategy: 'delete',

  // True once the delete strategy has been refused by the database (not a superuser)
  _isDeleteRefused: false,

  /**
   * Clean all tables of the public schema
   * @param {Function} callback
   */
  clean: function (callback) {
    callback = testStats.time('datasets', `clean() [${this._getCleanStrategy()}]`, callback)

    this._getCleanQueries((err, queries) => {
      if (err) {
        return callback(err)
      }

      // No table to clean
      if (queries === null) {
        return callback(null)
      }

      if (this._getCleanStrategy() === 'truncate' || this._isDeleteRefused === true) {
        return this._cleanWithTruncate(queries, callback)
      }

      this._cleanWithDelete(queries, (err) => {
        // insufficient_privilege: the role cannot set session_replication_role
        if (err && err.code === '42501') {
          this._isDeleteRefused = true
          logger.log('Datasets clean: the database role is not a superuser, falling back on TRUNCATE', 'warn', { logDate: false })
          return this._cleanWithTruncate(queries, callback)
        }

        return callback(err)
      })
    })
  },

  /**
   * Return the strategy to use, the environment variable wins over the property
   * @return {String} 'delete' or 'truncate'
   */
  _getCleanStrategy: function () {
    const _strategy = process.env.HEARTH_DATASETS_CLEAN || this.cleanStrategy

    return _strategy === 'truncate' ? 'truncate' : 'delete'
  },

  /**
   * Build the queries which clean every table of the public schema.
   * The list of tables is read from the database at each call (about 1ms) : nothing is known
   * in advance, and a dataset is allowed to create a table between two clean().
   * @param {Function} callback callback(err, queries) queries is null when there is no table
   */
  _getCleanQueries: function (callback) {
    database.exec('getTableList', (err, res, rows) => {
      if (err) {
        return callback(err)
      }

      if (rows.length === 0) {
        return callback(null, null)
      }

      const _tables = rows.map(elem => `"${elem.table_name.replace(/"/g, '""')}"`)

      return callback(null, {
        truncate: `TRUNCATE TABLE ${_tables.join(', ')} CASCADE;`,
        delete: `BEGIN; SET LOCAL session_replication_role = replica; ${_tables.map(table => `DELETE FROM ${table};`).join(' ')} COMMIT;`
      })
    })
  },

  /**
   * Clean all tables with a TRUNCATE
   * @param {Object} queries Queries built by _getCleanQueries
   * @param {Function} callback
   */
  _cleanWithTruncate: function (queries, callback) {
    database.query(queries.truncate, (err) => {
      return callback(err || null)
    })
  },

  /**
   * Clean all tables with DELETE, in one transaction, on one dedicated connection
   * @param {Object} queries Queries built by _getCleanQueries
   * @param {Function} callback
   */
  _cleanWithDelete: function (queries, callback) {
    if (database._pool === null) {
      return callback(new Error('Pool is not connected'))
    }

    database._pool.connect((err, client, done) => {
      if (err) {
        return callback(err)
      }

      client.query(queries.delete, (err) => {
        if (!err) {
          done()
          return callback(null)
        }

        // The connection is left inside an aborted transaction: close it before giving it back
        client.query('ROLLBACK', (rollbackErr) => {
          // If even the rollback fails, the connection is destroyed instead of reused
          done(rollbackErr || undefined)
          return callback(err)
        })
      })
    })
  }
}

module.exports = datasets
