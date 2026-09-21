## Tests

You can easily test your API with hearthjs.

### Run

```bash
./hearthjs test
```

This command will run a server in `test` mode. So, in your tests, you can make API calls without run your server manually.

Many options are available with this command:
- **-p** or **--port** to override `APP_SERVER_PORT`
- **--db_username** to override `APP_DATABASE_USERNAME`
- **--db_host** to override `APP_DATABASE_HOST`
- **--db_name** to override `APP_DATABASE_NAME`
- **--db_password** to override `APP_DATABASE_PASSWORD`
- **--db_port** to override `APP_DATABASE_PORT`
- **-s** or **--stop** to stop the script when all tests have been executed
- **-f** or **--file** to run only the test files matching the given value. Can be repeated
- **-g** or **--grep** to run only the tests whose title matches the given pattern
- **-l** or **--list** to print the list of the test files and exit
- **--no-bail** to run every test even if one fails. By default the run stops at the first failure
- **-t** or **--timeout** to change the timeout of a test or a hook, in milliseconds. Default **4000**. Raise it when the hooks that load the SQL datasets are slowed down by a loaded machine: mocha's own default is 2000ms, which leaves no margin and makes a different module fail on each run

When you run your test, by default, the script never end so when you update your server files or sql files or test files, tests rerun automatically with new changes. With `-s`, the files are not watched: the tests run once and the process exits with the number of failures as exit code, which is what you want in a CI or when an agent runs the suite.

### Find where the time goes

Set the environment variable `HEARTH_TEST_STATS=1` to print a report at the end of the run:

```bash
HEARTH_TEST_STATS=1 ./hearthjs test -s --no-bail
```

The report gives the time spent in `datasets.clean`, in each inserted dataset, in the SQL queries, in the reads of SQL files, in the rendering of SQL templates and in the requests of the test HTTP client. It also gives the time of the mocha hooks by type, the 15 slowest files and the 15 slowest tests. The timers overlap (a clean contains queries), so do not add them up. Nothing is measured when the variable is not set.

### Run a single test file

`-f` filters the collected test files on their path, relative to the `server` directory. The match is a case insensitive substring, so all of these run `/server/api/blog/test/test.blog.js`:

```bash
./hearthjs test -s -f blog
./hearthjs test -s -f test.blog.js
./hearthjs test -s -f api/blog/test/test.blog.js
```

`-f` can be repeated to run several files, and combined with `-g` to keep only some tests of these files:

```bash
./hearthjs test -s -f test.blog.js -f api/discount
./hearthjs test -s -f test.blog.js -g "should create an article"
```

If no file matches, the command prints the available test files and exits with the code `1`. You can also list them without running anything:

```bash
./hearthjs test --list
```

*Note:* When you want to execute a request to your server, you can call the following function to get the `host` with the `port`.

```js
const hearthjs = require('hearthjs')

hearthjs.server.getEndpoint() // return http://localhost:3000/
```

So, even if you update your configuration, you don't have to update your port request for each test.

### Test files

Your tests files must be in a `test` directory in your `api` directories or in a `test` directory at the root of your `server` directory.
Moreover, they must be JS files starting by `test.`.

Example:  
*/server/api/myApi/test/test.myFile.js*  
*/server/api/otherApi/test/test.myFile2.js*  
*/server/test/test.myFile3.js*  

### HTTP Client

You can use the hearthjs http client to keep a session during multiple tests.

#### Create an client instance

```js
const hearthjs = require('hearthjs')

describe('Test', () => {
  let _user = new hearthjs.httpClient('email@email.com', 'password')

  before((done) => {
    _user.login(done)
  })

  after((done) => {
    _user.logout(done)
  })
})
```

By default, the `login` function call the `/login` route. Same thing for the `logout` function which call the `/logout` route. You can override them like this:

```js
const hearthjs = require('hearthjs')

let _user = new hearthjs.httpClient('email@email.com', 'password')

_user.login('/new-login-route', (err, response, body) => {})
_user.logout('/new-logout-route', (err, response, body) => {})
```

#### Headers

You can add a default header which will be added automatically to requests.

```js
describe('Test', () => {
  let _user = new hearthjs.httpClient('email@email.com', 'password')

  _user.headers = {
    // Write here the header that must be in all request
  }
})
```

#### Execute a request

You can execute simple HTTP request with the client. If you are connected, the client add the cookie to the request to execute an authenticated test.

You can execute `GET`, `POST`, `PUT` and `DELETE` requests.

```js
const hearthjs = require('hearthjs')

describe('Test', () => {
  let _user = new hearthjs.httpClient('email@email.com', 'password')

  before((done) => {
    _user.login(done)
  })

  after((done) => {
    _user.logout(done)
  })

  it('Should execute a get request', (done) => {
    _user.get('/my-route', (err, response, body) => {
      // The body is a valid JSON object
    })
  })

  it('Should execute a post request', (done) => {
    _user.post('/my-route', {
      data: ''
    }, (err, response, body) => {
      // Handle the response here
    })
  })
})
```

#### Execute a complex request

If you need to custom your request, you can make authenticated request easily.

You can get the complete URL with the `getCompleteUrl('/my-route')` and get the user cookie with `cookie` property.

```js
const hearthjs = require('hearthjs')
const request = require('request')

describe('Test', () => {
  let _user = new hearthjs.httpClient('email@email.com', 'password')

  before((done) => {
    _user.login(done)
  })

  after((done) => {
    _user.logout(done)
  })

  it('Should execute a complex request', (done) => {
    request.get({
      url: _user.getCompleteUrl('/my-route'),
      headers: {
        Cookie: _user.cookie
      }
    }, (err, response, body) => {
      // Handle response
    })
  })
})
```

### Datasets

When you test your API, it can be usefull to have datasets in database. You can add and clean them easily.

`datasets.insert` function take as first argument a list of datasets name.

**Your dataset file must be in server directory**

For example, if you have in your `server` directory two datasets named `dataset1.sql` and `dataset2.sql`, you can insert and clean them like this.

```js
const hearthjs = require('hearthjs')
const path = require('path')

describe('Test', () => {
  before((done) => {
    hearthjs.datasets.insert(['dataset1', 'dataset2'], done)
  })

  after((done) => {
    hearthjs.datasets.clean(done)
  })
})
```

**WARNING**

`datasets.clean` does not drop table your create in datasets, it juste delete the content of all tables.

#### How the tables are cleaned

The tables of the `public` schema are discovered at each call, there is nothing to configure. They are emptied with one `DELETE` per table, in a single transaction run with `session_replication_role = replica`: the foreign key checks are disabled during the clean, so the order of the tables does not matter. It is much faster than a `TRUNCATE` on a schema with many tables, because `TRUNCATE` recreates the files of every table and index, even the empty ones.

- It needs a superuser. If the database role is not allowed, `clean` falls back on `TRUNCATE ... CASCADE` automatically and prints one warning
- Your own triggers are not fired while the tables are cleaned
- To force the previous behaviour, set `hearthjs.datasets.cleanStrategy = 'truncate'` or the environment variable `HEARTH_DATASETS_CLEAN=truncate`
