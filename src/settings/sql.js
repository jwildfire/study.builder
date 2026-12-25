// The checks that sim.data runs on a study's tables before it simulates are
// SQL, and stand in its engine.json alone. This runs them where there is no
// database: the small part of SQL they are written in, over rows in memory.
// A word it does not know is an error, never a guess, and a test holds that
// every check of the copied sim.data can be read and says what DuckDB says.
//
// Each parsed expression is a function of a scope: `rows`, the row of each
// table by its alias; `outer`, the scope around it; and in a grouped query
// `group`, the scopes of the group. An unknown value is null, as in SQL.

const TOKENS = /\s+|--[^\n]*|('(?:[^']|'')*'|\d+(?:\.\d+)?|\w+|\|\||[<>!]=|<>|[-+*/(),.<>=])/y;
const SELECT_END = ['WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'UNION', 'CROSS', 'JOIN', 'ON'];
const DAY = 86_400_000;

function tokensOf(sql) {
  const found = [];
  TOKENS.lastIndex = 0;
  while (TOKENS.lastIndex < sql.length) {
    const at = TOKENS.lastIndex;
    const match = TOKENS.exec(sql);
    if (!match) throw new Error(`A check of sim.data cannot be read at: ${sql.slice(at, at + 40)}`);
    if (match[1]) found.push(match[1]);
  }
  return found;
}

const known = (values) => values.filter((value) => value !== null);
/** A function that knows nothing where one of what it is given is not known. */
const strict =
  (work) =>
  (...values) =>
    values.includes(null) ? null : work(...values);
const not = strict((a) => !a);
const both = (a, b) =>
  a === false || b === false ? false : a === null || b === null ? null : true;
const either = (a, b) => not(both(not(a), not(b)));

/** A date is a number of days, so that days are added to it as numbers. */
export const dayOf = (date) => Date.parse(date) / DAY;
function monthsAdded(day, months) {
  const from = new Date(day * DAY);
  const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months + 1, 0));
  to.setUTCDate(Math.min(from.getUTCDate(), to.getUTCDate()));
  return to / DAY;
}

const FUNCTIONS = {
  coalesce: (...values) => known(values)[0] ?? null,
  greatest: (...values) => (known(values).length ? Math.max(...known(values)) : null),
  least: (...values) => (known(values).length ? Math.min(...known(values)) : null),
  abs: strict(Math.abs),
  floor: strict(Math.floor),
  ceil: strict(Math.ceil),
  pow: strict(Math.pow),
  trim: strict((text) => text.replace(/^ +| +$/g, '')),
  to_months: strict((months) => ({ months }))
};
const OPERATORS = {
  '=': (a, b) => a === b,
  '<>': (a, b) => a !== b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '||': (a, b) => `${a}${b}`,
  '+': (a, b) => (b.months === undefined ? a + b : monthsAdded(a, b.months)),
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => (b === 0 ? null : a / b)
};
/** From the loosest to the tightest, after AND, OR and NOT. */
const LEVELS = [['=', '<>', '<', '<=', '>', '>='], ['||'], ['+', '-'], ['*', '/']];
const CASTS = {
  VARCHAR: String,
  INTEGER: Math.round,
  BIGINT: Math.round,
  DOUBLE: Number,
  DATE: (day) => day
};
const AGGREGATES = {
  count: (values) => values.length,
  max: (values) => (values.length ? Math.max(...values) : null),
  min: (values) => (values.length ? Math.min(...values) : null)
};
const order = (a, b) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1);

/**
 * Read one query.
 * @param {string} sql The query.
 * @param {Map<string, {names: string[], body: string}>} macros The macros it may call, by name.
 * @returns {(tables: Object<string, Object[]>) => Object[]} What gives its rows, of tables by name.
 */
export function queryOf(sql, macros) {
  let tables;
  const parse = (text, given = new Map()) => parser(tokensOf(text), given);
  const run = parse(sql).whole();
  return (now) => {
    tables = now;
    return run(null);
  };

  function parser(tokens, given) {
    let at = 0;
    // Whether an aggregate stands in the query that is being read.
    let isGrouped = false;
    const next = () => tokens[at++];
    const is = (...words) => words.every((word, more) => tokens[at + more]?.toUpperCase() === word);
    const take = (...words) => {
      if (!is(...words)) return false;
      at += words.length;
      return true;
    };
    const need = (...words) => {
      if (take(...words)) return;
      const near = tokens.slice(at, at + 5).join(' ');
      throw new Error(`A check of sim.data cannot be read: no ${words.join(' ')} at ${near}`);
    };
    const list = (one) => {
      const found = [one()];
      while (take(',')) found.push(one());
      return found;
    };
    const inside = (what) => {
      need('(');
      const found = what();
      need(')');
      return found;
    };
    const ended = (what) => {
      const found = what();
      if (at < tokens.length) need('END OF THE QUERY');
      return found;
    };

    function expression() {
      let left = conjunction();
      while (take('OR')) {
        const [a, b] = [left, conjunction()];
        left = (scope) => either(a(scope), b(scope));
      }
      return left;
    }
    function conjunction() {
      let left = negation();
      while (take('AND')) {
        const [a, b] = [left, negation()];
        // The right side is not looked at where the left one settles it.
        left = (scope) => {
          const first = a(scope);
          return first === false ? false : both(first, b(scope));
        };
      }
      return left;
    }
    function negation() {
      if (!take('NOT')) return level(0);
      const inner = negation();
      return (scope) => not(inner(scope));
    }
    function level(depth) {
      if (depth === LEVELS.length) return primary();
      let left = level(depth + 1);
      while (LEVELS[depth].includes(tokens[at])) {
        const work = strict(OPERATORS[next()]);
        const [a, b] = [left, level(depth + 1)];
        left = (scope) => work(a(scope), b(scope));
      }
      return depth ? left : tested(left);
    }
    /** What may stand behind a value: IS NULL, BETWEEN and IN. */
    function tested(value) {
      if (take('IS')) {
        const isNot = take('NOT');
        need('NULL');
        return (scope) => (value(scope) === null) !== isNot;
      }
      const isNot = is('NOT', 'BETWEEN') || is('NOT', 'IN') ? take('NOT') : false;
      const turned = (test) => (isNot ? (scope) => not(test(scope)) : test);
      if (take('BETWEEN')) {
        const low = level(1);
        need('AND');
        const high = level(1);
        const least = strict(OPERATORS['>=']);
        return turned((scope) => {
          const one = value(scope);
          return both(least(one, low(scope)), least(high(scope), one));
        });
      }
      if (!take('IN')) return value;
      const choices = inside(() => list(expression));
      return turned((scope) => {
        const one = value(scope);
        const all = choices.map((choice) => choice(scope));
        return one === null ? null : all.includes(one) || (all.includes(null) ? null : false);
      });
    }

    function primary() {
      const token = tokens[at];
      if (take('-')) {
        const inner = primary();
        return (scope) => strict((value) => -value)(inner(scope));
      }
      if (is('(', 'SELECT')) {
        const query = inside(whole);
        return (scope) => Object.values(query(scope)[0] ?? { none: null })[0];
      }
      if (token === '(') return inside(expression);
      if (take('EXISTS')) {
        const query = inside(whole);
        return (scope) => query(scope, true).length > 0;
      }
      if (take('CASE')) return chosen();
      if (take('CAST')) {
        return inside(() => {
          const value = expression();
          need('AS');
          const type = next();
          if (!Object.hasOwn(CASTS, type)) need('A KNOWN TYPE');
          const cast = strict(CASTS[type]);
          return (scope) => cast(value(scope));
        });
      }
      at += 1;
      if (/^'/.test(token)) return () => token.slice(1, -1).replaceAll("''", "'");
      if (/^\d/.test(token)) return () => Number(token);
      const constant = { null: null, true: true, false: false };
      if (Object.hasOwn(constant, token.toLowerCase())) return () => constant[token.toLowerCase()];
      if (is('(')) return called(token);
      if (take('.')) return cell(token, next());
      if (given.has(token)) return given.get(token);
      at -= 1;
      return need('A KNOWN NAME');
    }
    const cell = (alias, column) => (scope) => {
      for (let from = scope; from; from = from.outer) {
        if (Object.hasOwn(from.rows, alias)) return from.rows[alias][column] ?? null;
      }
      // A group without a row has no cells.
      return null;
    };
    function chosen() {
      const subject = is('WHEN') ? null : expression();
      const cases = [];
      while (take('WHEN')) {
        const when = expression();
        need('THEN');
        cases.push([when, expression()]);
      }
      const other = take('ELSE') ? expression() : () => null;
      need('END');
      return (scope) => {
        const value = subject ? subject(scope) : true;
        const found = cases.find(([when]) => value !== null && when(scope) === value);
        return (found ? found[1] : other)(scope);
      };
    }
    function called(name) {
      if (Object.hasOwn(AGGREGATES, name)) {
        isGrouped = true;
        const [isEach, value] = inside(() =>
          take('*') ? [true, () => 1] : [!take('DISTINCT'), expression()]
        );
        return ({ group }) => {
          const values = known(group.map(value));
          return AGGREGATES[name](isEach ? values : [...new Set(values)]);
        };
      }
      const values = inside(() => list(expression));
      if (name === 'lag') return before(values[0]);
      if (macros.has(name)) {
        const { names, body } = macros.get(name);
        return parse(body, new Map(names.map((one, index) => [one, values[index]]))).one();
      }
      if (!Object.hasOwn(FUNCTIONS, name)) need(`MEANING OF ${name}`);
      return (scope) => FUNCTIONS[name](...values.map((value) => value(scope)));
    }
    /** `lag(value) OVER (ORDER BY …)`: the value of the row before this one. */
    function before(value) {
      need('OVER');
      const by = inside(() => (need('ORDER', 'BY'), expression()));
      let peers;
      let sorted;
      return (scope) => {
        if (scope.peers !== peers) {
          peers = scope.peers;
          sorted = [...peers].sort((a, b) => order(by(a), by(b)));
        }
        const prior = sorted[sorted.indexOf(scope) - 1];
        return prior ? value(prior) : null;
      };
    }

    /** A SELECT, or several put together: the first names the columns of all. */
    function whole() {
      const first = select();
      const parts = [first];
      while (take('UNION', 'ALL')) parts.push(select(first.names));
      return (outer, isEnough) => parts.flatMap((part) => part.read(outer, isEnough));
    }
    function select(named) {
      const around = isGrouped;
      isGrouped = false;
      need('SELECT');
      const names = [];
      const items = list(() => {
        const column = tokens[at + 2];
        const value = expression();
        names.push(take('AS') ? next() : column);
        return value;
      });
      const join = take('FROM') ? from() : (outer) => [{ rows: {}, outer }];
      const where = take('WHERE') ? expression() : () => true;
      const groups = take('GROUP', 'BY') ? list(expression) : null;
      const having = take('HAVING') ? expression() : null;
      const isOne = !groups && (isGrouped || having);
      // The last to sort by first: a sort keeps what it finds the same in its order.
      const sorts = take('ORDER', 'BY') ? list(expression).reverse() : [];
      const most = take('LIMIT') ? Number(next()) : Infinity;
      isGrouped = around;
      const rowOf = (scope) =>
        Object.fromEntries(items.map((value, index) => [(named ?? names)[index], value(scope)]));
      const read = (outer, isEnough) => {
        let scopes = [];
        for (const scope of join(outer)) {
          if (where(scope) !== true) continue;
          scopes.push(scope);
          if (isEnough && !groups && !isOne) break;
        }
        for (const scope of scopes) scope.peers = scopes;
        if (groups) scopes = grouped(scopes, groups);
        else if (isOne) scopes = [{ rows: {}, outer, ...scopes[0], group: scopes }];
        if (having) scopes = scopes.filter((scope) => having(scope) === true);
        // By the number of a column is no order here: it is that of the sentences alone.
        for (const by of sorts) scopes = [...scopes].sort((a, b) => order(by(a), by(b)));
        return scopes.slice(0, most).map(rowOf);
      };
      return { names, read };
    }
    function grouped(scopes, by) {
      const found = new Map();
      for (const scope of scopes) {
        const key = JSON.stringify(by.map((value) => value(scope)));
        if (found.has(key)) found.get(key).push(scope);
        else found.set(key, [scope]);
      }
      return [...found.values()].map((group) => ({ ...group[0], group }));
    }

    /** The tables of a query: every row of one beside every row of the next, where they belong together. */
    function from() {
      const sources = [source()];
      while (true) {
        if (take('CROSS', 'JOIN') || take(',')) sources.push(source());
        else if (take('JOIN')) {
          const found = source();
          need('ON');
          sources.push({ ...found, on: expression() });
        } else break;
      }
      return function* scopesOf(outer, rows = {}, depth = 0) {
        if (depth === sources.length) {
          yield { rows, outer };
          return;
        }
        const { alias, read, on } = sources[depth];
        for (const row of read(outer)) {
          const beside = { ...rows, [alias]: row };
          if (on && on({ rows: beside, outer }) !== true) continue;
          yield* scopesOf(outer, beside, depth + 1);
        }
      };
    }
    function source() {
      if (is('(')) {
        const query = inside(whole);
        return { alias: next(), read: query };
      }
      const name = next();
      const hasAlias = /^\w+$/.test(tokens[at] ?? '') && !SELECT_END.some((word) => is(word));
      const read = () => {
        if (!Object.hasOwn(tables, name)) throw new Error(`There is no table ${name} to check.`);
        return tables[name];
      };
      return { alias: hasAlias ? next() : name, read };
    }

    return { whole: () => ended(whole), one: () => ended(expression) };
  }
}

/** The macros of sim.data, by name: what each is called with and what it stands for. */
export const macrosOf = (statements) =>
  new Map(
    statements.map((statement) => {
      const [, name, names, body] = /MACRO (\w+)\(([^)]*)\) AS\s+([^]*)$/.exec(statement);
      return [name, { names: names.split(/,\s*/), body }];
    })
  );
