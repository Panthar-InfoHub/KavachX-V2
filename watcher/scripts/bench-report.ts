// Phase 8, step 3: builds report.html — every test picture with each setting's answer, boxes to
// correct the "truth" (starts as the teacher's answer), and a live scoreboard per setting.
// Run on the laptop after copying the bench folder from the VM:
//   BENCH_DIR=~/kavach-bench node watcher/scripts/bench-report.ts   → open ~/kavach-bench/report.html
// Your corrections are kept in the browser (and can be downloaded as truth.json).
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { BENCH_DIR, CONFIGS, TEST_RULES, prefixToPath } from "./bench-config.ts";

type Row = { pic: string; ok: boolean; scene?: { description: string; people_count: number; rule_hits: { rule: number }[] }; costUsd?: number; ms?: number };

const pics = readdirSync(`${BENCH_DIR}/pics`).filter((f) => f.endsWith(".jpg")).sort();
const results: Record<string, Record<string, { d: string; p: number; r: number[]; c: number; ms: number }>> = {};
for (const cfg of CONFIGS) {
  const file = `${BENCH_DIR}/results/${cfg.name}.jsonl`;
  if (!existsSync(file)) continue;
  const byPic: (typeof results)[string] = {};
  for (const line of readFileSync(file, "utf8").trim().split("\n").filter(Boolean)) {
    const r = JSON.parse(line) as Row;
    if (!r.ok || !r.scene) continue;
    byPic[r.pic] = {
      d: r.scene.description,
      p: r.scene.people_count,
      r: [...new Set(r.scene.rule_hits.map((h) => h.rule))].sort(),
      c: r.costUsd ?? 0,
      ms: r.ms ?? 0,
    };
  }
  results[cfg.name] = byPic;
}

const data = {
  pics: pics.map((f) => {
    const [prefix, when] = f.replace(".jpg", "").split("__");
    return { f, path: prefixToPath(prefix), when: when.replace("_", " ").replace(/(\d{2})(\d{2})(\d{2})$/, "$1:$2:$3") };
  }),
  configs: CONFIGS.filter((c) => results[c.name]).map((c) => ({ name: c.name, label: c.label, teacher: !!c.teacher })),
  rules: TEST_RULES,
  results,
};

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Kavach AI benchmark</title>
<style>
body{font:14px/1.5 system-ui,sans-serif;margin:24px;background:#111;color:#eee}
h1{font-size:22px;margin:0 0 4px} p.note{color:#aaa;margin:4px 0 16px;max-width:900px}
table{border-collapse:collapse;margin:8px 0 24px} th,td{border:1px solid #333;padding:4px 8px;text-align:right}
th:first-child,td:first-child{text-align:left} th{background:#1d1d1d}
.best{color:#7ee787;font-weight:600}
.card{display:flex;gap:16px;border:1px solid #333;border-radius:8px;padding:12px;margin:12px 0;background:#181818}
.card img{width:352px;height:288px;object-fit:cover;border-radius:6px;cursor:zoom-in}
.card.done{border-color:#2f6f3f}
.ans td{text-align:left;vertical-align:top;font-size:13px} .ans td.n{text-align:right;white-space:nowrap}
.diff{background:#3a2a10}
label{display:block;margin:2px 0} input[type=number]{width:56px}
button{background:#5b5bd6;color:#fff;border:0;border-radius:6px;padding:6px 12px;cursor:pointer;margin-right:8px}
.tag{font-size:12px;color:#aaa}
</style></head><body>
<h1>Kavach AI benchmark</h1>
<p class="note">Each setting answered the same pictures. The <b>truth</b> starts as the teacher's answer (strong model, high detail).
Check the pictures where settings disagree (they are first, marked "differs"): fix the people count and the rule boxes if the teacher was wrong, then tick "Checked".
The scoreboard updates as you go. Your marks stay in this browser; use "Download truth.json" to keep a copy.</p>
<div><button id="dl">Download truth.json</button><span class="tag" id="progress"></span></div>
<h2>Scoreboard</h2><div id="score"></div>
<h2>Pictures</h2><div id="list"></div>
<script>
const D=${JSON.stringify(data)};
const KEY="kavach-bench-truth";
const truth=JSON.parse(localStorage.getItem(KEY)||"{}");
const T=D.configs.find(c=>c.teacher)?.name;
function t(pic){const own=truth[pic];if(own)return own;const r=T&&D.results[T][pic];return r?{p:r.p,r:r.r,checked:false}:{p:0,r:[],checked:false};}
function save(){localStorage.setItem(KEY,JSON.stringify(truth));score();}
function differs(pic){const a=D.configs.map(c=>D.results[c.name][pic]).filter(Boolean);return a.some(x=>x.p!==a[0].p||x.r.join()!==a[0].r.join());}
function score(){
  const rows=D.configs.map(c=>{let n=0,ex=0,one=0,inv=0,miss=0,tp=0,fp=0,fn=0,cost=0,ms=0;
    for(const {f,path} of D.pics){const a=D.results[c.name][f];if(!a)continue;const tr=t(f);n++;cost+=a.c;ms+=a.ms;
      if(a.p===tr.p)ex++;if(Math.abs(a.p-tr.p)<=1)one++;if(tr.p===0&&a.p>0)inv++;if(tr.p>0&&a.p===0)miss++;
      const R=(D.rules[path]||[]).map((_,i)=>i+1);for(const k of R){const s=a.r.includes(k),g=tr.r.includes(k);if(s&&g)tp++;else if(s)fp++;else if(g)fn++;}}
    const pct=x=>n?Math.round(100*x/n)+"%":"–";const cpp=n?cost/n:0;
    return {c,n,ex:pct(ex),one:pct(one),inv,miss,prec:tp+fp?Math.round(100*tp/(tp+fp))+"%":"–",rec:tp+fn?Math.round(100*tp/(tp+fn))+"%":"–",cpp,month:cpp*3000*30,ms:n?Math.round(ms/n):0};});
  const cheapest=Math.min(...rows.map(r=>r.cpp));
  document.getElementById("score").innerHTML="<table><tr><th>Setting</th><th>Pictures</th><th>People exact</th><th>People ±1</th><th>Invented people</th><th>Missed people</th><th>Rule precision</th><th>Rule recall</th><th>Cost / picture</th><th>≈ $ / camera / month*</th><th>Avg time</th></tr>"+
   rows.map(r=>"<tr><td>"+r.c.label+(r.c.teacher?" <span class=tag>(truth source)</span>":"")+"</td><td>"+r.n+"</td><td>"+r.ex+"</td><td>"+r.one+"</td><td>"+r.inv+"</td><td>"+r.miss+"</td><td>"+r.prec+"</td><td>"+r.rec+"</td><td"+(r.cpp===cheapest?" class=best":"")+">$"+r.cpp.toFixed(5)+"</td><td>$"+r.month.toFixed(0)+"</td><td>"+(r.ms/1000).toFixed(1)+" s</td></tr>").join("")+
   "</table><p class=note>* At ~3,000 pictures a day (1 every 10 s in busy hours, quiet nights skipped). Precision = alerts that were right; recall = real situations that were caught. Lower \\"invented\\" and \\"missed\\" is better.</p>";
  const checked=D.pics.filter(p=>t(p.f).checked).length,dif=D.pics.filter(p=>differs(p.f)).length;
  document.getElementById("progress").textContent=checked+" checked · "+dif+" pictures where settings disagree · "+D.pics.length+" pictures";
}
function render(){
  const order=[...D.pics].sort((a,b)=>Number(differs(b.f))-Number(differs(a.f)));
  document.getElementById("list").innerHTML=order.map(({f,path,when})=>{const tr=t(f);const rules=D.rules[path]||[];
    const ans=D.configs.map(c=>{const a=D.results[c.name][f];if(!a)return"";const off=a.p!==tr.p||a.r.join()!==tr.r.join();
      return "<tr"+(off?" class=diff":"")+"><td class=n>"+c.name+"</td><td class=n>"+a.p+" ppl</td><td class=n>"+(a.r.length?"rules "+a.r.join(","):"—")+"</td><td>"+a.d.replace(/</g,"&lt;")+"</td></tr>";}).join("");
    return "<div class='card"+(tr.checked?" done":"")+"' id='c-"+f+"'><a href='pics/"+f+"' target=_blank><img src='pics/"+f+"' loading=lazy></a><div style='flex:1'>"+
      "<div><b>"+path+"</b> · "+when+(differs(f)?" · <span style='color:#f0b35a'>differs</span>":"")+"</div>"+
      "<div style='margin:8px 0'>Truth: <input type=number min=0 value='"+tr.p+"' data-f='"+f+"' class=p> people "+
      rules.map((r,i)=>"<label><input type=checkbox class=r data-f='"+f+"' data-k='"+(i+1)+"'"+(tr.r.includes(i+1)?" checked":"")+"> "+(i+1)+". "+r+"</label>").join("")+
      "<label><input type=checkbox class=ck data-f='"+f+"'"+(tr.checked?" checked":"")+"> <b>Checked</b></label></div>"+
      "<table class=ans>"+ans+"</table></div></div>";}).join("");
}
document.addEventListener("change",e=>{const el=e.target,f=el.dataset.f;if(!f)return;const tr={...t(f)};
  if(el.classList.contains("p"))tr.p=Number(el.value)||0;
  if(el.classList.contains("r")){const k=Number(el.dataset.k);tr.r=el.checked?[...new Set([...tr.r,k])].sort():tr.r.filter(x=>x!==k);}
  if(el.classList.contains("ck"))tr.checked=el.checked;
  truth[f]=tr;save();document.getElementById("c-"+f).classList.toggle("done",!!tr.checked);});
document.getElementById("dl").onclick=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(truth,null,1)],{type:"application/json"}));a.download="truth.json";a.click();};
render();score();
</script></body></html>`;

writeFileSync(`${BENCH_DIR}/report.html`, html);
console.log(`Wrote ${BENCH_DIR}/report.html (${pics.length} pictures, ${data.configs.length} settings)`);
