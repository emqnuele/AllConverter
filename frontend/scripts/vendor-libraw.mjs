// Copies libraw-wasm's emscripten module into src/engine/workers/libraw and rewrites the two places where its
// embind glue builds functions from strings: the site's content security policy has no 'unsafe-eval', so they
// become closures doing the same work (what emscripten emits itself with -sDYNAMIC_EXECUTION=0).
// Run with: node scripts/vendor-libraw.mjs path/to/libraw-wasm/dist
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const dist = process.argv[2];
if (!dist) throw new Error("usage: node scripts/vendor-libraw.mjs <libraw-wasm/dist>");
const out = new URL("../src/engine/workers/libraw/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });

let js = readFileSync(join(dist, "libraw.js"), "utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
console.log("libraw.js", sha(js));

// 1. craftInvokerFunction: function NAME(e,r,t,n){var i=vt(e),...; return new Function(_,c)}
const invoker = /function (\w+)\((\w),(\w),(\w),(\w)\)\{var (\w)=(\w+)\(\2\),(\w)=\2\.length-2,[^]*?new Function\(_,\w\)\}/;
const m1 = invoker.exec(js);
if (!m1) throw new Error("invoker generator not found");
const [, fname, e, r, t, , i, needsDtors] = m1;
js = js.replace(
  invoker,
  `function ${fname}(${e},${r},${t},n){var ${i}=${needsDtors}(${e}),o=${e}.length-2;` +
    `return function(humanName,throwBindingError,invoker,fn,runDestructors,fromRetWire,toClassParamWire,...wires){` +
    `var toArg=wires.slice(0,o),dtors=wires.slice(o);` +
    `return function(...args){var d=${i}?[]:null,w=[fn];if(${r})w.push(toClassParamWire(d,this));` +
    `for(var u=0;u<o;++u)w.push(toArg[u](d,args[u]));var rv=invoker(...w);` +
    `if(${i})runDestructors(d);else{var k=0;for(var u=${r}?1:2;u<${e}.length;++u)if(${e}[u].destructorFunction!==null)dtors[k++](w[u===1?1:(${r}?u:u-1)])}` +
    `if(${t})return fromRetWire(rv)}}}`,
);

// 2. emval method callers: new Function(Object.keys(u),v)(...Object.values(u))
const caller = /(\w)=(\w)\.map\(\((\w),(\w)\)=>\{var \$=`argFromPtr\$\{\4\}`;return u\[\$\]=\3,`\$\{\$\}\(args\$\{\4\?"\+"\+\4\*(\w):""\}\)`\}\),v;switch\((\w)\)\{[^]*?case 1:u\.getStringOrSymbol=(\w+),[^]*?(\w)\.isVoid\|\|\(u\.toReturnWire=(\w),u\.emval_returnValue=(\w+),[^]*?var _=new Function\(Object\.keys\(u\),v\)\(\.\.\.Object\.values\(u\)\)/;
const m2 = caller.exec(js);
if (!m2) throw new Error("method caller generator not found");
const [, list, readers, , , stride, kind, pr, ret, toWire, returnValue] = m2;
js = js.replace(
  caller,
  `${list}=0;var _=function(handle,methodName,destructorsRef,args){var a=${readers}.map((h,w)=>h(args+w*${stride})),v;` +
    `switch(${kind}){case 0:v=u.toValue(handle)(...a);break;case 2:v=new (u.toValue(handle))(...a);break;case 3:v=a[a.length-1];break;case 1:v=u.toValue(handle)[${pr}(methodName)](...a);break}` +
    `return ${ret}.isVoid?void 0:${returnValue}(${toWire},destructorsRef,v)}`,
);
if (js.includes("new Function")) throw new Error("a string-built function is left");
writeFileSync(join(out, "libraw.js"), js);
copyFileSync(join(dist, "libraw.wasm"), join(out, "libraw.wasm"));
console.log("libraw.wasm", sha(readFileSync(join(dist, "libraw.wasm"))));
