// Emscripten's embind glue builds each bound function's wrapper with new Function, which the site's content
// security policy (no 'unsafe-eval') refuses. This rewrites that one spot in the listed packages into a closure that
// does the same work as the generated code, the way emscripten itself does with -sDYNAMIC_EXECUTION=0.
import type { Plugin } from "vite";

const PACKAGES = ["/woff2-encoder/dist/"];

// new_(Function, names).apply(null, values), with new_ written out inline by the minifier
const NEW_FUNCTION = /\(function\((\w+),(\w+)\)\{if\(!\(\1 instanceof Function\)\)throw TypeError\(`new_ called[^]*?\}\)\(Function,(\w+)\)\.apply\(null,(\w+)\)/g;

// the names list is throwBindingError, invoker, fn, runDestructors, retType, classParam, argType0.., argNWired_dtor.., body
const INVOKER = `function __embindInvoker(names, values) {
  var body = names[names.length - 1], v = {};
  for (var i = 0; i < names.length - 1; i++) v[names[i]] = values[i];
  var argc = names.filter(function (n) { return /^argType\\d+$/.test(n); }).length;
  var dtors = names.filter(function (n) { return /_dtor$/.test(n); });
  var stack = body.indexOf("var destructors = [];") >= 0, method = body.indexOf("var thisWired") >= 0, returns = body.indexOf("var ret = ") >= 0;
  return function () {
    if (arguments.length !== argc) v.throwBindingError("function called with " + arguments.length + " arguments, expected " + argc);
    var d = stack ? [] : null, wires = [], thisWired, wired = [];
    if (method) wires.push(thisWired = v.classParam.toWireType(d, this));
    for (var a = 0; a < argc; a++) wires.push(wired[a] = v["argType" + a].toWireType(d, arguments[a]));
    var rv = v.invoker.apply(null, [v.fn].concat(wires));
    if (stack) v.runDestructors(d);
    else for (var k = 0; k < dtors.length; k++) { var w = dtors[k].slice(0, -5); v[dtors[k]](w === "thisWired" ? thisWired : wired[+w.slice(3, -5)]); }
    if (returns) return v.retType.fromWireType(rv);
  };
}
`;

export function noStringEval(): Plugin {
  return {
    name: "allconverter:no-string-eval",
    enforce: "pre",
    transform(code, id) {
      if (!PACKAGES.some((p) => id.includes(p))) return null;
      let hits = 0;
      const out = code.replace(NEW_FUNCTION, (_m, _a, _b, names, values) => {
        hits++;
        return `__embindInvoker(${names},${values})`;
      });
      if (!hits) this.error(`no embind invoker found in ${id}: the package changed, update plugins/noStringEval.ts`);
      return { code: INVOKER + out, map: null };
    },
  };
}
