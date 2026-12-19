// Exercise the self-contained viewer in Node without Chromium or network access.
const assert = require("node:assert/strict");
const {test} = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(__dirname+"/index.html","utf8").split("<script>")[1].split("</script>")[0];
function viewer(data=null){
  const nodes = new Map();
  function node(){
    const parts = new Map();
    return {style:{setProperty(){}},children:[],clientWidth:600,clientHeight:450,
      focus(){find("focused").current=this},
      append(child){this.children.push(child)},replaceChildren(){this.children=[]},
      set innerHTML(value){if(value.startsWith("<span"))this.children=[node(),node(),node(),node()]},
      setAttribute(key,value){this[key]=value},showModal(){this.open=true},close(){this.open=false},
      querySelector(key){if(!parts.has(key))parts.set(key,node());return parts.get(key)},
      getContext(){return new Proxy({},{get:(_,key)=>key==="measureText"?t=>({width:Array.from(t).length*36}):key==="setTransform"?()=>{this.paints=(this.paints||0)+1}:key==="fillText"?t=>find("printed").children.push(t):key==="createLinearGradient"||key==="createRadialGradient"?()=>({addColorStop(){}}):()=>{}})},
      toBlob(fn){fn(null)}
    };
  }
  const find=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
  find("history").textContent=JSON.stringify(data);
  const ctx={window:{},document:{createElement:node,getElementById:find,addEventListener(key,fn){find(key).fire=fn}},
    ResizeObserver:class{observe(){}},cancelAnimationFrame(){},performance:{now:()=>0},requestAnimationFrame(){}};
  vm.runInNewContext(source,ctx);
  find("inspect").report=ctx.reviewAt;
  find("inspect").read=code=>vm.runInContext(code,ctx);
  return find;
}
test("district navigation keeps focus and the same frame, and playback quiets both live regions",()=>{
  const page=viewer(),buttons=page("districts").children,frame=page("scrub").value;
  const press=(index,key)=>page("keydown").fire({key,target:buttons[index],preventDefault(){}});
  press(0,"ArrowDown");
  assert.equal(page("focused").current,buttons[1]);
  assert.equal(buttons[1]["aria-pressed"],true);
  assert.match(buttons[1]["aria-label"],/file touches/);
  press(1,"End");press(buttons.length-1,"ArrowDown");
  assert.equal(page("focused").current,buttons.at(-1));
  press(buttons.length-1,"Home");
  assert.equal(page("focused").current,buttons[0]);
  assert.equal(page("scrub").value,frame);
  page("keydown").fire({key:"End",target:page("scrub"),preventDefault(){assert.fail("native key intercepted")}});
  for(const mode of ["off","polite"]){
    page("play").onclick();
    for(const id of ["pair","snapshot"])assert.equal(page(id)["aria-live"],mode);
  }
});
test("Restore view recovers a cleared district, frame and metric and pauses playback",()=>{
  const page=viewer(),buttons=page("districts").children;
  buttons[1].onclick();page("goBack").onclick();page("churn").onclick();
  const frame=page("scrub").value,focus=page("concentration").textContent;
  page("keydown").fire({key:"Escape"});
  assert.equal(page("reset").textContent,"Restore view");
  page("hits").onclick();page("scrub").oninput({target:{value:0}});page("play").onclick();
  page("reset").onclick();
  assert.equal(page("play")["aria-label"],"Play timeline");
  assert.equal(page("scrub").value,frame);assert.equal(page("concentration").textContent,focus);
  assert.equal(page("churn")["aria-pressed"],true);assert.equal(page("focused").current,buttons[1]);
  page("reset").onclick();buttons[0].onclick();
  assert.equal(page("reset").textContent,"Show all");
  buttons[0].onclick();page("reset").onclick();
  assert.equal(page("focused").current,buttons[0]);
});
test("undo a district switch or a multi-event scrub in a single step",()=>{
  const page=viewer(),buttons=page("districts").children,scrub=page("scrub");
  buttons[1].onclick();page("goBack").onclick();
  const frame=scrub.value,stat=page("concentration").textContent;
  buttons[2].onclick();assert.equal(page("undoView").hidden,false);
  page("undoView").onclick();assert.equal(page("undoView").hidden,true);
  assert.equal(scrub.value,frame);assert.equal(page("concentration").textContent,stat);
  assert.equal(buttons[1]["aria-pressed"],true);
  for(const value of [3,2,1])scrub.oninput({target:{value}});
  scrub.onchange();page("undoView").onclick();
  assert.equal(scrub.value,frame);assert.equal(page("concentration").textContent,stat);
  page("keydown").fire({key:"ArrowDown",target:buttons[1],preventDefault(){}});
  page("undoView").onclick();assert.equal(page("focused").current,buttons[1]);
});
test("repeated views skip drawing while size, rotation, focus and timeline changes invalidate the right canvas",()=>{
  const page=viewer(),read=page("inspect").read,city=page("sky"),spark=page("spark");
  const original=read("bars"),picks=read("picks"),paints=city.paints,charts=spark.paints;
  read("update(); update(); histogram()");assert.equal(city.paints,paints);assert.equal(spark.paints,charts);
  page("save").onclick();read("update()");
  assert.equal(read("picks"),picks);assert.equal(city.paints,paints);
  page("districts").children[1].onclick();page("turn").onclick();
  assert.equal(city.paints,paints+2);assert.equal(spark.paints,charts);
  page("goBack").onclick();assert.equal(spark.paints,charts+1);assert.equal(read("bars"),original);
  read("window.devicePixelRatio=2;update()");assert.equal(city.paints,paints+4);
  city.clientWidth++;read("update()");assert.equal(city.paints,paints+5);
  city.oncontextrestored();assert.equal(city.paints,paints+6);
  page("churn").onclick();assert.notEqual(read("bars"),original);
  spark.clientWidth=8;read("histogram()");assert.equal(read("bars.length"),2);
});
test("per-frame district and churn summaries match independent tower totals for both metrics",()=>{
  const read=viewer()("inspect").read;
  assert.equal(read("states.every((s,t)=>summaries[t].churn===s[1].reduce((a,b)=>a+b,0)&&summaries[t].folders.every((vals,m)=>vals.every((v,i)=>v===s[m].slice(9*i,9*i+9).reduce((a,b)=>a+b,0))))"),true);
});
test("review distinguishes shared commits from ordinary frequency",()=>{
  const page=viewer();
  assert.equal(page("districts").children[0]["aria-pressed"],true);
  page("review").onclick();
  const first=page("suggestions").children[0];
  assert.equal(first.querySelector("strong").textContent,"engine");
  assert.match(first.querySelector("p").textContent,/112 of 338 commits .*189 of 600/);
  page("dismiss").onclick();
  page("scrub").oninput({target:{value:0}});
  page("review").onclick();
  assert.equal(page("suggestions").children.length,0);
});
test("sample guide advances with the timeline, can be dismissed, and stays out of reports",()=>{
  const page=viewer();
  assert.equal(page("quick").hidden,false);
  assert.equal(page("goBack")["aria-current"],"step");
  page("goBack").onclick();
  assert.equal(page("showExport")["aria-current"],"step");
  page("showExport").onclick();assert.equal(page("insights").open,true);
  page("dismiss").onclick();page("skip").onclick();
  assert.equal(page("quick").hidden,true);
  const report=viewer({title:"local",zones:[["x",["a"]]],frames:[["2026-01-01",1,1,[[0,1,1]],[],[1]]]});
  assert.equal(report("quick").hidden,true);assert.equal(report("snapshot").hidden,true);
});
test("single district stays readable and named reports flag disclosure",()=>{
  const page=viewer({named:true,title:"demo",zones:[["single",["a"]]],
    frames:[["2026-01-01",1,1,[[0,1,1]],[],[1]]]});
  page("review").onclick();
  assert.match(page("reviewScope").textContent,/No other/);
  assert.match(page("privacy").textContent,/folder names/);
});
test("demo provenance survives export and one shared commit differs from zero",()=>{
  const sample=viewer();
  assert.equal(sample("kind").textContent,"Synthetic sample");
  sample("review").onclick();sample("reviewPng").onclick();
  assert.ok(sample("printed").children.some(t=>t.includes("Synthetic sample")));
  assert.match(sample("inspect").report(0,0).lines[0],/Synthetic sample/);
  const local=viewer({title:"example",zones:[["x",["a"]],["y",["b"]]],frames:[
    ["2026-04-01",1,1,[[0,1,1]],[],[1,0]],
    ["2026-04-02",2,2,[[0,1,1],[9,1,1]],[[0,1,1]],[1,1]]
  ]});
  local("districts").children[0].onclick();
  assert.match(local("pair").textContent,/No repeated pair/);
  local("scrub").oninput({target:{value:0}});
  assert.match(local("pair").textContent,/No coupled folders/);
  const text=local("inspect").report(0,0).lines.join("\n");
  assert.match(text,/No coupled folders/);assert.doesNotMatch(text,/Synthetic sample/);
});
test("the inline comparison follows the playhead without counting future commits",()=>{
  const page=viewer({title:"demo",zones:[["web",["a"]],["engine",["b"]]],frames:[
    ["2026-01-01",1,1,[[0,1,0]],[],[1,0]],
    ["2026-01-02",3,2,[[0,2,1],[9,2,1]],[[0,1,2]],[2,2]]
  ]});
  page("districts").children[1].onclick();
  assert.equal(page("concentration").textContent,"engine · 2 of 3 commits");
  assert.equal(page("comparison").textContent,"web · 2 shared · 100% here vs 100% overall");
  assert.equal(page("sampleWarning").hidden,false);
  page("keydown").fire({key:"ArrowLeft",preventDefault(){}});
  assert.match(page("scrub")["aria-valuetext"],/1 of 3 commits/);
  assert.equal(page("concentration").textContent,"engine · Inactive · 0 of 1 commits");
  assert.equal(page("comparison").textContent,"");
  assert.equal(page("sampleWarning").hidden,true);
  page("keydown").fire({key:"ArrowRight",preventDefault(){}});
  assert.equal(page("sampleWarning").hidden,false);
  assert.equal(page("snapshot")["aria-live"],"polite");
  page("reset").onclick();assert.equal(page("snapshot").hidden,true);
});
test("the sparse history notice disappears at five selected-folder commits",()=>{
  const page=viewer({title:"tiny",zones:[["web",["a"]]],frames:[4,5].map((n,i)=>
    ["2026-01-01",n,1,[[0,i?1:4,0]],[],[i?1:4]])});
  page("districts").children[0].onclick();
  assert.equal(page("sampleWarning").hidden,true);
  page("keydown").fire({key:"ArrowLeft",preventDefault(){}});
  assert.equal(page("sampleWarning").hidden,false);
});
test("PNG and checklist use identical support, selected window and sparse warning",()=>{
  const page=viewer({title:"demo",zones:[["web",["a"]],["engine",["b"]]],frames:[
    ["2026-01-01",3,2,[[0,3,2],[9,2,0]],[[0,1,2]],[3,2]],
    ["2026-01-03",8,2,[[0,5,1]],[],[5,0]]
  ]});
  page("scrub").oninput({target:{value:0}});
  page("districts").children[0].onclick();page("review").onclick();
  page("printed").children=[];page("reviewPng").onclick();
  const report=page("inspect").report(0,0);
  for(const label of [report.through,report.warning,report.checklist[0]]){
    assert.ok(page("printed").children.includes(label));assert.ok(report.lines.join("\n").includes(label));
  }
  assert.match(report.through,/1–3/);assert.match(report.checklist[0],/2 of 3/);
  assert.doesNotMatch(report.lines.join("\n"),/2026-01-03/);
});

test("candidate: partner names and bridges follow a scrub in both directions",()=>{
 const v=viewer({title:"sample",zones:[["web",["a"]],["engine",["b"]],["docs",["c"]]],frames:[
 ["2026-01-01",1,1,[[0,1,1]],[],[1,0,0]],
 ["2026-01-02",2,3,[[0,1,1],[9,1,1],[18,1,1]],[[0,1,1],[0,2,1],[1,2,1]],[1,1,1]],
 ["2026-01-03",3,3,[[0,1,1],[9,1,1]],[[0,1,1]],[1,1,0]]]});
 v("districts").children[0].onclick();
 for(const value of [0,1,2,1,0]){
  v("scrub").oninput({target:{value}});
  assert.equal(v("comparison").textContent,["","Shared one commit each with engine, docs.","engine · 2 shared · 67% here vs 67% overall"][value]);
  const report=v("inspect").report(value,0);
  const notes=report.lines.join("\n");
  v("printed").children=[];v("review").onclick();v("reviewPng").onclick();
  const poster=v("printed").children.join("\n");
  for(const text of [notes,poster]){
    if(value===1){
      assert.ok(text.includes(v("comparison").textContent));
      assert.match(text,/bridge needs two shared commits/);
    }else assert.doesNotMatch(text,/Shared one commit each|docs/);
  }
  v("dismiss").onclick();
  assert.match(v("pair").textContent,[/No coupled folders/,/No repeated pair/,/engine \(2\)/][value]);
 }
});

test("long labels fit the poster while notes keep the whole path and singular wording",()=>{
  const label="folder-"+"🏙".repeat(70)+"-suffix";
  const page=viewer({title:"test",zones:[[label,["x"]]],frames:[
    ["2026-01-01",1,1,[[0,1,1]],[],[1]]
  ]});
  page("districts").children[0].onclick();
  const report=page("inspect").report(0,0);
  assert.match(report.warning,/only 1 commit in/);
  assert.match(page("concentration").textContent,/1 of 1 commit$/);
  assert.equal(page("commitUnit").textContent,"commit");
  assert.match(page("scrub")["aria-valuetext"],/1 of 1 commit$/);
  assert.ok(report.lines.includes("When "+label+" changes"));
  const short=page("districts").children[0].children[1].textContent;
  assert.equal(Array.from(short).length,24);
  assert.ok(short.startsWith("folder-")&&short.includes("…")&&short.endsWith("-suffix"));
  assert.ok(!short.includes("�"));
  page("review").onclick();page("reviewPng").onclick();
  assert.ok(page("printed").children.includes("When "+short+" changes"));
});
