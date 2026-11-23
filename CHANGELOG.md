# HearthJS

### 4.7.2
- Fix the duration of the request log line (`Request … ended in Xms`) : it only kept the nanoseconds part of `process.hrtime()` and dropped the seconds, so a request lasting 12.2 s was logged as `211ms` and a request lasting exactly 1 s as `0ms`. Slow requests were invisible in the logs. The duration now counts the seconds, rounded to the microsecond (`12211ms`), the format of the line is unchanged

### 4.7.1
- **Security fix (denial of service)** : the `mail` type validation used a regular expression with nested quantifiers (`^\w+([\+\.-]?\w+)*@...`). A crafted address of ~50 characters made it backtrack for minutes, blocking the whole Node process (every route of the server) : one unauthenticated request on any route validating a `mail` was enough. The new expression has no nested quantifier and runs in linear time, a hostile address is rejected in well under a millisecond
- The `mail` type now accepts extensions longer than 3 letters (`.info`, `.paris`, `.store`) and limits an address to 254 characters (RFC 5321)

### 4.7.0
- Speed up `datasets.clean()` : the tables are now emptied with one `DELETE` per table, in a single transaction run with `session_replication_role = replica` (foreign key triggers disabled, so the order of the tables does not matter), instead of a `TRUNCATE ... CASCADE`. `TRUNCATE` recreates the files of every table, index and TOAST relation, even empty ones : on a 176 tables schema a clean went from ~350ms to ~50ms, and it is called after almost every test. The tables are still discovered from the database at each call, nothing to configure
- Fall back on `TRUNCATE` automatically (with one warning) when the database role is not allowed to set `session_replication_role` (not a superuser)
- Add `datasets.cleanStrategy` (`'delete'` by default, or `'truncate'`) and the `HEARTH_DATASETS_CLEAN` environment variable to force the previous behaviour
- User triggers are not fired by the `DELETE` strategy while cleaning
- Add a statistics mode to `./hearthjs test` : with the `HEARTH_TEST_STATS=1` environment variable, a report is printed at the end of the run with the time spent in `datasets.clean()`, in each inserted dataset, in SQL queries, SQL file reads, template rendering and test HTTP client requests, plus the mocha hooks, the slowest files and the slowest tests. Nothing is measured when the variable is not set

### 4.6.0
- Raise the default timeout of a test or a hook from mocha's `2000`ms to **`4000`**ms : the hooks that reload the SQL datasets fit in 2s on an idle machine but exceed it as soon as the machine is loaded, so a *different* module failed on each run of a big suite. Combined with the default `bail`, one slow hook aborted the whole run
- Add `-t, --timeout <ms>` to `./hearthjs test` to override that value

### 4.5.0
- Add `-f, --file <file>` to `./hearthjs test` : run only the test files whose path (relative to `server/`) contains the given value, so `./hearthjs test -s -f blog` runs `test.blog.js` instead of the whole suite. The option can be repeated
- Add `-g, --grep <pattern>` to run only the tests whose title matches the pattern, and `-l, --list` to print the collected test files without running them
- Add `--no-bail` to run every test even if one fails (the run still stops at the first failure by default)
- Exit with the code `1` and print the available test files when `--file` matches nothing
- Fix the test files collection : the recursive directory walk called back before the sub directories were read, so the file list was only complete because the test server took time to boot. It is now built synchronously before the server starts
- Skip the file watchers when `-s, --stop` is given : a one shot run does not need to watch the server files

### 4.4.0
- Apply `statement_timeout` to EVERY pool connection through the `options` startup parameter (it was previously set by a plain `SET` query, so only one connection of the pool had a timeout and a hung query could hold its slot forever)
- Add a client-side `query_timeout` (default `timeout + 5000`ms, configurable with `queryTimeout`) so a query on a half-dead connection errors and releases its slot even when the server never answers
- Make the pool size configurable with `APP_DATABASE_POOL_MAX` (config file or env), default still 10, and the client-side query timeout with `APP_DATABASE_QUERY_TIMEOUT`
- Add `db.recycle(callback)` : rebuild a fresh pool with the original configuration and abandon the broken one (leaked or hung slots after a network cut) without restarting the process

### 4.3.0
- Fix database silent crash

### 4.2.2
- Try fix to avoid database crash

### 4.2.1
- Handle all phone numbers for validation

### 4.2.0
- Fix bug with pool connection crash when the database is behind a proxy server

### 4.1.7
- Add elastic APM to debug application

### 4.1.5
- Upgrade pg version to get better error handling

### 4.1.4
- Catch pg client error thrown #2

### 4.1.3
- Catch pg client error thrown

### v4.1.2
- Can migrate using config in environment variables

### v4.1.1
- Add an option to always log in the terminal
```bash
./hearthjs start prod --console_log
```

### v4.1.0
- Stop creating conf file if it does not exists on startup, use process.env instead (see doc)

### v4.0.1
- Fix bug in SQL to JSON converter when using JSON object in database
- Fix bug with test file refresh

### v4.0.0
- 🔥 Improve performance of `sqlToJson` function. On big queries, the function could be really slow. Performance has been imrpoved up to 80% on tested queries (parsing going from 1.34s to 248ms)
- Add a new constant that can be used in SQL file (`PRINT_READY` which print the SQL request already filled with data)
### v3.0.0
- Can start a socket server to send event to client
### v2.9.1
- Remove semi colon
- Fix authorization issue (https://github.com/Dobby85/hearthjs/pull/7)
### v2.9.0
- Dot not parse upload directory when launching test. When the upload directory is big, it tooks too much time to launch tests.
- Fix SQL request parameters bugs when including a SQL request in another SQL file.
- Expose validation file in index.js
- Stringify SQL parameters when printing request.
- Add `CASCADE` to clean `TRUNCATE` request (https://github.com/Dobby85/hearthjs/pull/6)
- `request` and `debug` are moved to dependencies instead of dev dependencies (https://github.com/Dobby85/hearthjs/pull/8 & https://github.com/Dobby85/hearthjs/pull/9)
- Init command create all directories with .gitkeep files (https://github.com/Dobby85/hearthjs/pull/10)
### v2.8.3
- Add `(` et `)` in translation regex
### v2.8.2
- Fix translate command to also fin tr tag
- Ignore the following directories while finding translations ('/uploads', '/migration', '/sql', '/config', '/datasets', '/logs')
- Return a 400 code when an error is returned
### v2.8.1
- Can return a specific status code in addon
### v2.8.0
- Can send index in include parameters for templating
- Can set default value for array and object

### v2.7.0
- Upgrade commander and pg package to be comaptible with node 14.15

### v2.6.5
- Can update status code in before/after callback

### v2.6.4
- Add auth token in cookie and in Authorization header

### v2.6.3
- Remove https server for prod environment

### v2.6.2
- Can set a lang key for all translations used in schema

### v2.6.1
- Can update listening port for HTTPS

### v2.6.0
- Run a HTTPS server when using `prod` environment.

### v2.5.1
- Add assertTableOfObject in helper

### v2.5.0
- Remove JSON parse middleware from hearthjs, now you have to set it in your **init function**.

### v2.4.3
- Add object type in converter to avoid duplicating object

### v2.4.2
- Fix bug in mustache when a loop was too big and results in a `maximum call stacks size exceeded`

### v2.4.1
- Don't display migration diff if file is too big

### v2.4.0
- Correct bugs
- Can add force and yes option to migrate command
- Improve converter

### v2.3.0
- Update returned result of database `exec` and `query` promise function, return an array now
- Can pass parameter to SQL includes

### v2.2.1
- Add a helper to handle async/await error

### v2.2.0
- Correct bugs with log file deletion
- Can call `exec` and `query` function of the database with promise
- Can access the env (test, dev or prod) with `hearthjs.env`
- Correct bugs

### v2.1.0
- Add the possibility to include SQL file in another SQL file
- Add genericQueue in helpers
- Log errors which are generated by the query key (SQL filename) of a schema
- Send `req` instead of `req.body` to SQL files
- Correct the `put` request in testClient

### v2.0.1
- Can access express from hearthjs module

### v2.0.0
- Add dynamic command

### v1.3.0
- Update commander version from 3.0.1 to 4.0.1
- Execute addons before middleware
- Rework CLI
- Fix bug when converting the result of a SQL request to a JSON object with date type
- Fix migration name which gave a bad order
- Add the possibility to update the header in client test request
- Fix bug which throws an error when a test failed usint client test request

### v1.2.0
- Watch following files when launching `./hearthjs test` command.
  - `/api/**/test/test.*.js`
  - `/api/**/api.*.js`
  - `/api/**/sql/*.sql`
  - `/test/test.*.js`
- Correct errors in documentation
- Data validation: Correct date type validation. Accet any valid date.
- `./hearthjs test` crash on first failed test
- translations: Check value is not empty. If the value is empty, the key is returned.
- Add http client for tests. It is possible to create instance of login user to execute authenticated request.

### v1.1.0
- Add init function (beforeInit, init and after init)
- Correct translations regex. Now it match space, `.`, `,`, `/`, `\`, `|`, `?`, `!`, `:`, `+`, `-`, `*`, `=`
- Improve test documentation
- Add documentation on server
- Data validation: type date accepts date object

### v1.0.1
- Update main in package.json

### v1.0.0
- Add first version of hearthjs
- Add Logger
- Add API declaration
- Add Database management
- Add Cron
- Add Translations
- Add Data mapping
- Add Data validation
- Add Documentation
- Add Addons
- Add Extern API declaration
