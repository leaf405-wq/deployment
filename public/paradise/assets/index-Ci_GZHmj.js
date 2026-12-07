(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const a of document.querySelectorAll('link[rel="modulepreload"]'))r(a);new MutationObserver(a=>{for(const s of a)if(s.type==="childList")for(const o of s.addedNodes)o.tagName==="LINK"&&o.rel==="modulepreload"&&r(o)}).observe(document,{childList:!0,subtree:!0});function n(a){const s={};return a.integrity&&(s.integrity=a.integrity),a.referrerPolicy&&(s.referrerPolicy=a.referrerPolicy),a.crossOrigin==="use-credentials"?s.credentials="include":a.crossOrigin==="anonymous"?s.credentials="omit":s.credentials="same-origin",s}function r(a){if(a.ep)return;a.ep=!0;const s=n(a);fetch(a.href,s)}})();const $e="paradise-chips",p=10,V=1e3,G=new Set;function xe(){const e=sessionStorage.getItem($e);if(e===null)return V;const t=Number(e);return Number.isFinite(t)&&t>=0?Math.floor(t):V}let E=xe();function I(){return E}function ke(e){E=Math.max(0,Math.floor(e)),sessionStorage.setItem($e,String(E));for(const t of G)t()}function z(e){ke(E+e)}function we(e){return G.add(e),()=>G.delete(e)}function B(){return E>=p}function Se(){ke(E+V)}const Ne=["S","H","D","C"],Re=["A","2","3","4","5","6","7","8","9","10","J","Q","K"];function C(){const e=[];for(const t of Ne)for(const n of Re)e.push({suit:t,rank:n});return e}function x(e,t=Math.random){const n=e.slice();for(let r=n.length-1;r>0;r--){const a=Math.floor(t()*(r+1)),s=n[r],o=n[a];!s||!o||(n[r]=o,n[a]=s)}return n}function T(e){let t=0,n=0;for(const r of e)r.rank==="A"?(n+=1,t+=11):r.rank==="J"||r.rank==="Q"||r.rank==="K"?t+=10:t+=Number(r.rank);for(;t>21&&n>0;)t-=10,n-=1;return{total:t,soft:n>0}}function J(e){const{total:t,soft:n}=T(e);return n?`${t} · A 作 11`:String(t)}function L(e){const t=e.pop();if(!t)throw new Error("牌堆空了");return t}function K(e){return e.length===2&&T(e).total===21}function X(e){const t=T(e.player).total,n=T(e.dealer).total,r=K(e.player),a=K(e.dealer);return e.phase="done",t>21?(e.outcome="dealer",e.message=`你 ${t} 点，超过 21，庄家赢`,e):r&&a?(e.outcome="push",e.message="双方都是黑杰克，平局",e):r?(e.outcome="player",e.message=`黑杰克。你 21 点，庄家 ${n} 点，你赢`,e):a?(e.outcome="dealer",e.message=`庄家黑杰克。庄家 21 点，你 ${t} 点，庄家赢`,e):n>21?(e.outcome="player",e.message=`庄家 ${n} 点，超过 21，你赢`,e):(t>n?(e.outcome="player",e.message=`你 ${t} 点，庄家 ${n} 点，你更接近 21`):n>t?(e.outcome="dealer",e.message=`你 ${t} 点，庄家 ${n} 点，庄家更接近 21`):(e.outcome="push",e.message=`双方都是 ${t} 点，平局`),e)}function je(e){const t=e.slice(),n=L(t),r=L(t),a=L(t),s=L(t),o={deck:t,player:[n,a],dealer:[r,s],phase:"player",outcome:null,message:"要牌，或停牌让庄家出牌"};return K(o.player)||K(o.dealer)?X(o):o}function le(e=Math.random){return je(x(C(),e))}function qe(e){if(e.phase!=="player")return e;const t={...e,deck:e.deck.slice(),player:e.player.slice(),dealer:e.dealer.slice(),message:"可以继续要牌，或停牌"};t.player.push(L(t.deck));const n=T(t.player).total;return n>21?X(t):n===21?Me(t):t}function De(e){return e.phase!=="player"?e:Me({...e,deck:e.deck.slice(),player:e.player.slice(),dealer:e.dealer.slice()})}function Me(e){for(;T(e.dealer).total<17;)e.dealer.push(L(e.deck));return X(e)}function de(e){if(e.phase==="done")return J(e.dealer);const t=e.dealer[0];return t?J([t]):"—"}const Ie={S:"♠",H:"♥",D:"♦",C:"♣"},Be={S:"黑桃",H:"红桃",D:"方块",C:"梅花"};function Ke(e){e.innerHTML=`
    <div class="room">
      <header class="mast">
        <div>
          <p class="eyebrow">纸牌 · 你 vs 庄家</p>
          <h1>二十一点</h1>
        </div>
        <button type="button" class="ghost tiny" data-back>返回乐园</button>
        <dl class="score">
          <div><dt>你</dt><dd data-wins>0</dd></div>
          <div><dt>平</dt><dd data-pushes>0</dd></div>
          <div><dt>庄家</dt><dd data-losses>0</dd></div>
        </dl>
      </header>

      <section class="table" aria-label="21 点牌桌">
        <div class="hand">
          <div class="hand-label"><span>庄家</span><strong data-dealer-total>—</strong></div>
          <div class="cards" data-dealer></div>
        </div>
        <p class="verdict" data-verdict role="status"></p>
        <div class="hand player">
          <div class="hand-label"><span>你</span><strong data-player-total>0</strong></div>
          <div class="cards" data-player></div>
        </div>
      </section>

      <div class="actions">
        <button type="button" class="primary" data-hit>要牌 <kbd>空格</kbd></button>
        <button type="button" class="ghost" data-stand>停牌 <kbd>S</kbd></button>
        <button type="button" class="primary" data-again hidden>再来一局 <kbd>回车</kbd></button>
      </div>
      <p class="rule">比谁更接近 21，超过 21 这局判负。庄家不到 17 必须要牌，到 17 停牌。起手两张凑成 21 是黑杰克。</p>
    </div>
  `;const t=e.querySelector("[data-wins]"),n=e.querySelector("[data-pushes]"),r=e.querySelector("[data-losses]"),a=e.querySelector("[data-dealer-total]"),s=e.querySelector("[data-player-total]"),o=e.querySelector("[data-dealer]"),i=e.querySelector("[data-player]"),l=e.querySelector("[data-verdict]"),c=e.querySelector("[data-hit]"),f=e.querySelector("[data-stand]"),g=e.querySelector("[data-again]");let u=le(),ee=0,te=0,ne=0,_=!1;function Ce(d,k){const S=d.suit==="H"||d.suit==="D"?" red":"",H=Ie[d.suit];return`
      <article class="card${S}${k?" fresh":""}" aria-label="${Be[d.suit]} ${d.rank}">
        <span class="corner">${d.rank}<br/>${H}</span>
        <span class="pip">${H}</span>
        <span class="corner flip">${d.rank}<br/>${H}</span>
      </article>
    `}function re(d,k,S){d.innerHTML=k.map((H,ce)=>S&&ce===1?'<article class="card back" aria-label="庄家暗牌"><span>廿一</span></article>':Ce(H,ce===k.length-1)).join("")}function N(){const d=u.phase==="player";s.textContent=J(u.player),a.textContent=d?`明牌 ${de(u)}`:de(u),re(i,u.player,!1),re(o,u.dealer,d),l.textContent=u.message,l.dataset.outcome=u.outcome??"",c.hidden=!d,f.hidden=!d,g.hidden=d,t.textContent=String(ee),n.textContent=String(te),r.textContent=String(ne),d?c.focus():g.focus()}function R(){u.phase!=="done"||_||(_=!0,u.outcome==="player"?ee+=1:u.outcome==="push"?te+=1:u.outcome==="dealer"&&(ne+=1))}function ae(){u=qe(u),R(),N()}function se(){u=De(u),R(),N()}function oe(){u=le(),_=!1,R(),N()}function ie(d){var S;const k=(S=d.target)==null?void 0:S.tagName;k==="INPUT"||k==="TEXTAREA"||(u.phase==="player"&&(d.key===" "||d.key==="Enter")?(d.preventDefault(),ae()):u.phase==="player"&&(d.key==="s"||d.key==="S")?(d.preventDefault(),se()):u.phase==="done"&&(d.key==="Enter"||d.key===" ")&&(d.preventDefault(),oe()))}return c.addEventListener("click",ae),f.addEventListener("click",se),g.addEventListener("click",oe),e.querySelector("[data-back]").addEventListener("click",()=>{location.hash="#/"}),window.addEventListener("keydown",ie),R(),N(),()=>window.removeEventListener("keydown",ie)}const Pe=[{id:"cards",name:"纸牌",games:[{id:"baccarat",name:"百家乐",blurb:"闲、庄、和。最常见的一张台。"},{id:"dragon",name:"龙虎",blurb:"各发一张牌，点数大的赢。"},{id:"blackjack",name:"二十一点",blurb:"比谁更接近 21，超过即负。"},{id:"holdem",name:"德州扑克",blurb:"你和一位 NPC 打到河牌。"},{id:"goldflower",name:"炸金花",blurb:"另一张扑克桌，三张牌比大小。"}]},{id:"wheel",name:"轮盘与骰子",games:[{id:"roulette",name:"轮盘",blurb:"0 到 36。红黑、单双，或押一个号码。"},{id:"sicbo",name:"骰宝",blurb:"三颗骰子，押大、小、围骰或某个点数。"},{id:"fpc",name:"鱼虾蟹",blurb:"押鱼、虾、蟹、钱、葫芦、鸡。"}]},{id:"floor",name:"机台与竞猜",games:[{id:"slots",name:"老虎机",blurb:"三轴同时停下，图案相同就派彩。"},{id:"lottery",name:"彩票",blurb:"从 1 到 20 里选 4 个号码。"},{id:"sports",name:"体育投注",blurb:"虚构比赛，押主胜、平局或客胜。"}]}],_e={S:"♠",H:"♥",D:"♦",C:"♣"},Oe={S:"黑桃",H:"红桃",D:"方块",C:"梅花"};function Fe(e){const t=e.suit==="H"||e.suit==="D"?" red":"",n=_e[e.suit];return`
    <article class="card${t}" aria-label="${Oe[e.suit]} ${e.rank}">
      <span class="corner">${e.rank}<br/>${n}</span>
      <span class="pip">${n}</span>
      <span class="corner flip">${e.rank}<br/>${n}</span>
    </article>
  `}function v(e){return e.map(t=>Fe(t)).join("")}function Le(e){return e.rank==="A"?1:e.rank==="10"||e.rank==="J"||e.rank==="Q"||e.rank==="K"?0:Number(e.rank)}function j(e){return e.reduce((t,n)=>t+Le(n),0)%10}function M(e){const t=e.shift();if(!t)throw new Error("牌不够");return t}function Ue(e,t){return t===null?e<=5:e<=2?!0:e===3?t!==8:e===4?t!==0&&t!==1&&t!==8&&t!==9:e===5?t>=4&&t<=7:e===6?t===6||t===7:!1}function Ve(e){const t=e.slice(),n=M(t),r=M(t),a=[n,M(t)],s=[r,M(t)],o=j(a),i=j(s);if(!(o>=8||i>=8)){let g=null;if(o<=5){const u=M(t);a.push(u),g=Le(u)}Ue(i,g)&&s.push(M(t))}const c={player:j(a),banker:j(s)},f=c.player>c.banker?"player":c.banker>c.player?"banker":"tie";return{player:a,banker:s,point:c,result:f}}function Ge(e=Math.random){return Ve(x(C(),e))}function Je(e,t,n){return t==="tie"?n==="tie"?e*9:0:n==="tie"?e:t!==n?0:t==="banker"?e+Math.floor(e*.95):e*2}const Qe={A:1,2:2,3:3,4:4,5:5,6:6,7:7,8:8,9:9,10:10,J:11,Q:12,K:13};function ue(e){return Qe[e.rank]}function We(e,t){const n=ue(e),r=ue(t);return n>r?"dragon":r>n?"tiger":"tie"}function Ye(e=Math.random){const t=x(C(),e),n=t.pop(),r=t.pop();if(!n||!r)throw new Error("牌不够");return{dragon:n,tiger:r,result:We(n,r)}}function ze(e,t,n){return t==="tie"?n==="tie"?e*9:0:n==="tie"?Math.floor(e/2):t===n?e*2:0}const Q=["鱼","虾","蟹","钱","葫芦","鸡"];function Xe(e=Math.random){const t=()=>Q[Math.floor(e()*Q.length)];return[t(),t(),t()]}function Ze(e,t,n){const r=n.filter(a=>a===t).length;return r===0?0:e*(r+1)}const Ee=20,D=4;function et(e=Math.random){const t=Array.from({length:Ee},(r,a)=>a+1),n=[];for(let r=0;r<D;r+=1){const a=Math.floor(e()*t.length),s=t.splice(a,1)[0];s&&n.push(s)}return n.sort((r,a)=>r-a)}function tt(e,t){const n=new Set(t);return e.filter(r=>n.has(r)).length}function nt(e,t){return t>=4?e*21:t===3?e*6:t===2?e:0}const rt={A:14,K:13,Q:12,J:11,10:10,9:9,8:8,7:7,6:6,5:5,4:4,3:3,2:2};function P(e){return rt[e.rank]}function Z(e,t){const n=Math.max(e.length,t.length);for(let r=0;r<n;r+=1){const a=(e[r]??0)-(t[r]??0);if(a!==0)return a}return 0}function at(e){const t=[...new Set(e)].sort((n,r)=>r-n);return t.length!==5?0:t[0]-t[4]===4?t[0]:t.join(",")==="14,5,4,3,2"?5:0}function st(e){var l;const t=e.map(P).sort((c,f)=>f-c),n=e.every(c=>{var f;return c.suit===((f=e[0])==null?void 0:f.suit)}),r=new Map;for(const c of t)r.set(c,(r.get(c)??0)+1);const a=[...r.entries()].sort((c,f)=>f[1]-c[1]||f[0]-c[0]),s=at(t),o=a[0],i=a[1];if(!o||!i)return[0,...t];if(n&&s)return[8,s];if(o[1]===4)return[7,o[0],i[0]];if(o[1]===3&&i[1]===2)return[6,o[0],i[0]];if(n)return[5,...t];if(s)return[4,s];if(o[1]===3)return[3,o[0],...a.slice(1).map(c=>c[0])];if(o[1]===2&&i[1]===2){const c=((l=a[2])==null?void 0:l[0])??0;return[2,o[0],i[0],c]}return o[1]===2?[1,o[0],...a.slice(1).map(c=>c[0])]:[0,...t]}function ot(e){const t=[];for(let n=0;n<e.length;n+=1)for(let r=n+1;r<e.length;r+=1)for(let a=r+1;a<e.length;a+=1)for(let s=a+1;s<e.length;s+=1)for(let o=s+1;o<e.length;o+=1){const i=[e[n],e[r],e[a],e[s],e[o]].filter(l=>!!l);t.push(i)}return t}function W(e){return e.length<5?it(e):ot(e).reduce((t,n)=>{const r=st(n);return Z(r,t)>0?r:t},[0])}function it(e){const t=e.map(P).sort((n,r)=>r-n);return t.length===2&&t[0]===t[1]?[1,t[0]??0]:[0,...t]}const ct=["高牌","一对","两对","三条","顺子","同花","葫芦","四条","同花顺"];function A(e){return ct[e[0]??0]??"高牌"}function h(e){const t=e.pop();if(!t)throw new Error("牌不够");return t}const O=["preflop","flop","turn","river"];function lt(e,t=Math.random){const n=x(C(),t);return{deck:n,player:[h(n),h(n)],npc:[h(n),h(n)],board:[],street:"preflop",pot:e*2,playerIn:e,npcIn:e,winner:null,message:"翻牌前。可以过牌、下注，或弃牌。"}}function dt(e){const t=e.board.length===0?3:1;for(let n=0;n<t;n+=1)e.board.push(h(e.deck))}function ut(e){return e==="flop"?"翻牌":e==="turn"?"转牌":e==="river"?"河牌":"翻牌前"}function fe(e){const t=W([...e.player,...e.board]),n=W([...e.npc,...e.board]),r=Z(t,n);return e.street="done",r>0?(e.winner="player",e.message=`你的${A(t)}大过庄家的${A(n)}`):r<0?(e.winner="npc",e.message=`庄家的${A(n)}大过你的${A(t)}`):(e.winner="push",e.message=`双方都是${A(t)}，平分底池`),e}function Te(e){const t=O.indexOf(e.street);if(t>=O.length-1)return fe(e);const n=O[t+1];return n?(e.street=n,dt(e),e.message=`${ut(n)}已发出。可以过牌、下注，或弃牌。`,e):fe(e)}function ft(e){return e.street==="done"?e:{...e,street:"done",winner:"npc",message:"你弃牌，庄家赢下底池"}}function pt(e){if((W([...e.npc,...e.board])[0]??0)>=1)return!0;const n=e.npc.map(P).sort((r,a)=>a-r);return e.board.length===0&&(n[0]??0)>=12&&(n[1]??0)>=10}function ht(e){return e.street==="done"?e:Te({...e,deck:e.deck.slice(),player:e.player.slice(),npc:e.npc.slice(),board:e.board.slice()})}function mt(e,t){if(e.street==="done")return e;const n={...e,deck:e.deck.slice(),player:e.player.slice(),npc:e.npc.slice(),board:e.board.slice(),pot:e.pot+t,playerIn:e.playerIn+t};if(!pt(n))return n.street="done",n.winner="player",n.message="庄家弃牌，你赢下底池",n;n.pot+=t,n.npcIn+=t;const r=Te(n);return r.message=`庄家跟注。${r.message}`,r}function bt(e){return e.winner==="player"?e.pot:e.winner==="push"?e.playerIn:0}function gt(e){const[t,n,r]=[...e].sort((a,s)=>s-a);return t===void 0||n===void 0||r===void 0?0:t===14&&n===3&&r===2?3:t===n+1&&n===r+1?t:0}function q(e){const t=e.map(P).sort((o,i)=>i-o),n=e.every(o=>{var i;return o.suit===((i=e[0])==null?void 0:i.suit)}),r=t[0]===t[2],a=!r&&(t[0]===t[1]||t[1]===t[2]),s=gt(t);if(r)return[6,t[0]??0];if(s&&n)return[5,s];if(n)return[4,...t];if(s)return[3,s];if(a){const o=t[0]===t[1]?t[0]:t[1],i=t.find(l=>l!==o)??0;return[2,o??0,i]}return[1,...t]}const pe=["","散牌","对子","顺子","同花","同花顺","豹子"];function he(e=Math.random){const t=x(C(),e);return{player:[h(t),h(t),h(t)],npc:[h(t),h(t),h(t)],winner:null,message:"看过三张牌后，弃牌或开牌。"}}function yt(e){const t=Z(q(e.player),q(e.npc));return t>0?{...e,winner:"player",message:`你的${pe[q(e.player)[0]??1]}更大`}:t<0?{...e,winner:"npc",message:`庄家的${pe[q(e.npc)[0]??1]}更大`}:{...e,winner:"push",message:"牌力相同，退回筹码"}}const vt=new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);function $t(e=Math.random){return Math.floor(e()*37)}function Y(e){return e===0?"green":vt.has(e)?"red":"black"}function kt(e,t){return e.kind==="straight"?e.number===t:t===0?!1:e.side==="red"?Y(t)==="red":e.side==="black"?Y(t)==="black":e.side==="odd"?t%2===1:e.side==="even"?t%2===0:e.side==="low"?t>=1&&t<=18:t>=19&&t<=36}function wt(e,t,n){return kt(t,n)?t.kind==="straight"?e*36:e*2:0}function St(e=Math.random){const t=()=>1+Math.floor(e()*6);return[t(),t(),t()]}function Mt(e){return e[0]===e[1]&&e[1]===e[2]}function Lt(e,t,n){const r=n[0]+n[1]+n[2],a=Mt(n);if(t.kind==="big")return!a&&r>=11&&r<=17?e*2:0;if(t.kind==="small")return!a&&r>=4&&r<=10?e*2:0;if(t.kind==="triple")return a?e*31:0;const s=n.filter(o=>o===t.face).length;return s===0?0:e*(s+1)}const me=["7","BAR","樱桃","铃铛","星星"],Et={7:40,BAR:20,樱桃:12,铃铛:8,星星:5};function Tt(e=Math.random){const t=()=>me[Math.floor(e()*me.length)];return[t(),t(),t()]}function Ht(e,t){return t[0]===t[1]&&t[1]===t[2]?e*(Et[t[0]]??0):t.filter(r=>r==="7").length===2?e*3:0}const be=[{id:"river",home:"江心队",away:"北岸队",odds:{home:1.9,draw:3.3,away:1.9},weight:{home:.42,draw:.24,away:.34}},{id:"harbor",home:"云岭队",away:"海港队",odds:{home:2.4,draw:3.2,away:1.62},weight:{home:.28,draw:.26,away:.46}},{id:"oldtown",home:"旧城队",away:"新城队",odds:{home:1.72,draw:3.5,away:2.25},weight:{home:.5,draw:.24,away:.26}}];function At(e,t=Math.random){const n=t(),r=n<e.weight.home?"home":n<e.weight.home+e.weight.draw?"draw":"away",a=(i,l)=>i+Math.floor(t()*(l-i+1));let s=0,o=0;return r==="home"?(s=a(1,3),o=a(0,s-1)):r==="away"?(o=a(1,3),s=a(0,o-1)):(s=a(0,2),o=s),{side:r,score:`${s} : ${o}`}}function Ct(e,t,n,r){return n!==r?0:Math.round(e*t.odds[n])}function y(e,t,n,r){e.innerHTML=`
    <div class="room">
      <header class="mast">
        <div>
          <p class="eyebrow">${n}</p>
          <h1>${t}</h1>
        </div>
        <button type="button" class="ghost tiny" data-back>返回乐园</button>
        <dl class="score">
          <div><dt>筹码</dt><dd data-bank>${I()}</dd></div>
        </dl>
      </header>
      <section class="panel" data-stage></section>
      <p class="verdict" data-note role="status"></p>
      <div class="actions" data-actions></div>
      <p class="rule">${r} 每注 ${p} 点娱乐筹码，只在这局里计算。</p>
    </div>
  `;const a=e.querySelector("[data-bank]"),s=we(()=>{a.textContent=String(I())});return e.querySelector("[data-back]").addEventListener("click",()=>{location.hash="#/"}),{stage:e.querySelector("[data-stage]"),note:e.querySelector("[data-note]"),actions:e.querySelector("[data-actions]"),release:s}}function m(e){return B()?(z(-p),!0):(e.textContent="筹码不够。先领一笔新的娱乐筹码。",!1)}function $(e,t,n){t>0&&z(t);const r=t-p,a=r>0?`，赢得 ${r}`:r===0?"，不输不赢":`，输掉 ${p-t}`;e.textContent=`${n}${a}`}function b(e){if(B()||e.querySelector("[data-refill]"))return;const t=document.createElement("button");t.type="button",t.className="ghost",t.dataset.refill="1",t.textContent="再领 1000 筹码",t.addEventListener("click",()=>{Se(),t.remove()}),e.append(t)}const ge={player:"闲",banker:"庄",tie:"和"},ye={dragon:"龙",tiger:"虎",tie:"和"},F={red:"红",black:"黑",odd:"单",even:"双",low:"小",high:"大"};function w(e){return e.map(([t,n])=>`<button type="button" class="ghost" data-bet="${t}">${n}</button>`).join("")}function xt(e){const t=y(e,"百家乐","纸牌","闲 1 赔 1，庄赢抽 5%，和 1 赔 8。开和时，闲和庄的注退回。");return t.actions.innerHTML=w([["player","闲"],["banker","庄"],["tie","和"]]),t.actions.addEventListener("click",n=>{const r=n.target.dataset.bet;if(!r||!m(t.note))return;const a=Ge();t.stage.innerHTML=`
      <div class="hand-label"><span>闲 ${a.point.player}</span><span>庄 ${a.point.banker}</span></div>
      <div class="split">
        <div class="cards">${v(a.player)}</div>
        <div class="cards">${v(a.banker)}</div>
      </div>
    `,$(t.note,Je(p,r,a.result),`${ge[r]}，开出${ge[a.result]}`),b(t.actions)}),t.release}function Nt(e){const t=y(e,"龙虎","纸牌","只比两张牌的点数，A 最小，K 最大。龙虎 1 赔 1。开和时龙虎注退回一半，和注 1 赔 8。");return t.actions.innerHTML=w([["dragon","龙"],["tiger","虎"],["tie","和"]]),t.actions.addEventListener("click",n=>{const r=n.target.dataset.bet;if(!r||!m(t.note))return;const a=Ye();t.stage.innerHTML=`
      <div class="hand-label"><span>龙 ${a.dragon.rank}</span><span>虎 ${a.tiger.rank}</span></div>
      <div class="split">
        <div class="cards">${v([a.dragon])}</div>
        <div class="cards">${v([a.tiger])}</div>
      </div>
    `,$(t.note,ze(p,r,a.result),`${ye[r]}，开出${ye[a.result]}`),b(t.actions)}),t.release}function Rt(e){const t=y(e,"轮盘","轮盘与骰子","欧式单零。红黑、单双、大小 1 赔 1，押中单个号码 1 赔 35。0 吃掉红黑和大小。"),n=Object.keys(F).map(a=>[a,F[a]]);t.actions.innerHTML=`
    ${w(n)}
    <label class="number-bet">号码
      <input name="pocket" type="number" min="0" max="36" value="17" />
      <button type="button" class="primary" data-straight>押这个号码</button>
    </label>
  `;const r=t.actions.querySelector("[name=pocket]");return t.actions.addEventListener("click",a=>{const s=a.target,o=s.dataset.bet,i=s.dataset.straight!==void 0;if(!o&&!i)return;const l=Number(r.value);if(i&&(!Number.isInteger(l)||l<0||l>36)){t.note.textContent="号码要在 0 到 36 之间。";return}if(!m(t.note))return;const c=$t(),f=Y(c);t.stage.innerHTML=`<p class="pocket ${f}" aria-label="开出 ${c}">${c}</p>`;const g=i?{kind:"straight",number:l}:{kind:"even",side:o},u=i?`号码 ${l}`:F[o];$(t.note,wt(p,g,c),`${u}，开出 ${c}`),b(t.actions)}),t.release}function jt(e){const t=y(e,"骰宝","轮盘与骰子","三颗骰子。大是 11 到 17，小是 4 到 10，围骰通吃大小。围骰 1 赔 30。押中一个点数，出现几次就按几倍派彩。");return t.actions.innerHTML=`
    ${w([["big","大"],["small","小"],["triple","围骰"]])}
    ${[1,2,3,4,5,6].map(n=>`<button type="button" class="ghost" data-face="${n}">${n}</button>`).join("")}
  `,t.actions.addEventListener("click",n=>{const r=n.target,a=r.dataset.bet,s=Number(r.dataset.face);if(!a&&!r.dataset.face||!m(t.note))return;const o=St();t.stage.innerHTML=`<div class="dice">${o.map(c=>`<span class="die">${c}</span>`).join("")}</div>`;const i=r.dataset.face?{kind:"face",face:s}:{kind:a},l=i.kind==="face"?`点数 ${i.face}`:i.kind==="big"?"大":i.kind==="small"?"小":"围骰";$(t.note,Lt(p,i,o),`${l}，开出 ${o.join(" ")}`),b(t.actions)}),t.release}function qt(e){const t=y(e,"鱼虾蟹","轮盘与骰子","三颗图案骰。押中一个图案，出现一次 1 赔 1，两次 1 赔 2，三次 1 赔 3。");return t.actions.innerHTML=w(Q.map(n=>[n,n])),t.actions.addEventListener("click",n=>{const r=n.target.dataset.bet;if(!r||!m(t.note))return;const a=Xe();t.stage.innerHTML=`<div class="dice">${a.map(s=>`<span class="die word">${s}</span>`).join("")}</div>`,$(t.note,Ze(p,r,a),`${r}，开出 ${a.join(" ")}`),b(t.actions)}),t.release}function Dt(e){const t=y(e,"德州扑克","纸牌","你和庄家各下盲注。过牌免费进入下一条街，下注后再跟注或让庄家弃牌。牌力从高牌到同花顺。");let n=null;const r=()=>{if(!n){t.stage.innerHTML='<p class="wait">发牌后能看到自己的两张底牌。</p>',t.actions.innerHTML='<button type="button" class="primary" data-deal>发牌</button>';return}const a=n.street==="done";t.stage.innerHTML=`
      <div class="hand-label"><span>庄家</span><span>底池 ${n.pot}</span></div>
      <div class="cards">${a?v(n.npc):'<article class="card back"><span>庄</span></article><article class="card back"><span>庄</span></article>'}</div>
      <div class="cards board">${v(n.board)}</div>
      <div class="hand-label"><span>你</span></div>
      <div class="cards">${v(n.player)}</div>
    `,t.note.textContent=n.message,t.actions.innerHTML=a?'<button type="button" class="primary" data-deal>再来一手</button>':w([["fold","弃牌"],["check","过牌"],["bet","下注"]])};return t.actions.addEventListener("click",a=>{const s=a.target;if(s.dataset.deal!==void 0){if(!m(t.note))return;n=lt(p),r();return}const o=s.dataset.bet;if(!n||n.street==="done"||!o)return;if(o==="fold")n=ft(n);else if(o==="check")n=ht(n);else if(o==="bet"){if(!m(t.note))return;n=mt(n,p)}else return;const i=n.street==="done";if(i){const l=bt(n);l>0&&z(l);const c=l-n.playerIn;n={...n,message:`${n.message}${c>0?`，赢得 ${c}`:c===0?"，不输不赢":`，输掉 ${-c}`}`}}r(),i&&b(t.actions)}),r(),t.release}function It(e){const t=y(e,"炸金花","纸牌","豹子大于同花顺，然后是同花、顺子、对子、散牌。A23 是最小的顺子。");let n=he(),r=!1,a=!1;const s=()=>{t.stage.innerHTML=a?`
      <div class="hand-label"><span>庄家</span></div>
      <div class="cards">${r?v(n.npc):'<article class="card back"><span>金</span></article>'.repeat(3)}</div>
      <div class="hand-label"><span>你</span></div>
      <div class="cards">${v(n.player)}</div>
    `:'<p class="wait">发牌后看自己的三张牌。</p>',t.actions.innerHTML=!a||r?'<button type="button" class="primary" data-next>发牌</button>':w([["fold","弃牌"],["open","开牌"]])},o=()=>{m(t.note)&&(n=he(),r=!1,a=!0,t.note.textContent=n.message,s())};return t.actions.addEventListener("click",i=>{const l=i.target;if(l.dataset.next!==void 0){o();return}const c=l.dataset.bet;if(!a||r||!c)return;if(r=!0,c==="fold"){t.note.textContent="你弃牌，输掉本注",s(),b(t.actions);return}const f=yt(n),g=f.winner==="player"?p*2:f.winner==="push"?p:0;$(t.note,g,f.message),s(),b(t.actions)}),s(),t.release}function Bt(e){const t=y(e,"老虎机","机台与竞猜","三个一样：7 赔 40，BAR 赔 20，樱桃 12，铃铛 8，星星 5。两个 7 赔 2。");return t.actions.innerHTML='<button type="button" class="primary" data-spin>转动</button>',t.stage.innerHTML='<div class="reels"><span>7</span><span>BAR</span><span>樱桃</span></div>',t.actions.addEventListener("click",n=>{if(n.target.dataset.spin===void 0||!m(t.note))return;const r=Tt();t.stage.innerHTML=`<div class="reels">${r.map(a=>`<span>${a}</span>`).join("")}</div>`,$(t.note,Ht(p,r),r.join(" · ")),b(t.actions)}),t.release}function Kt(e){const t=y(e,"彩票","机台与竞猜","选 4 个号码。中 2 个退回本金，中 3 个 1 赔 5，中 4 个 1 赔 20。"),n=new Set,r=()=>{t.stage.innerHTML=`
      <div class="picks">
        ${Array.from({length:Ee},(a,s)=>s+1).map(a=>`<button type="button" class="pick${n.has(a)?" is-on":""}" data-num="${a}">${a}</button>`).join("")}
      </div>
    `,t.actions.innerHTML=`<button type="button" class="primary" data-draw ${n.size===D?"":"disabled"}>开奖</button>`};return e.addEventListener("click",a=>{const s=a.target,o=Number(s.dataset.num);if(s.dataset.num){n.has(o)?n.delete(o):n.size<D&&n.add(o),r();return}if(s.dataset.draw===void 0||n.size!==D||!m(t.note))return;const i=et(),l=tt([...n],i);t.note.textContent="",$(t.note,nt(p,l),`开出 ${i.join(" ")}，中了 ${l} 个`),b(t.actions)}),r(),t.release}function Pt(e){const t=y(e,"体育投注","机台与竞猜","三场虚构比赛。猜中后按赔率派彩，猜错输掉本注。");return t.stage.innerHTML=be.map(n=>`
      <article class="match">
        <strong>${n.home} 对 ${n.away}</strong>
        <div class="actions tight">
          <button type="button" class="ghost" data-match="${n.id}" data-side="home">主胜 ${n.odds.home}</button>
          <button type="button" class="ghost" data-match="${n.id}" data-side="draw">平 ${n.odds.draw}</button>
          <button type="button" class="ghost" data-match="${n.id}" data-side="away">客胜 ${n.odds.away}</button>
        </div>
      </article>
    `).join(""),t.stage.addEventListener("click",n=>{const r=n.target,a=r.dataset.match,s=r.dataset.side;if(!a||!s)return;const o=be.find(c=>c.id===a);if(!o||!m(t.note))return;const i=At(o),l=c=>c==="home"?"主胜":c==="away"?"客胜":"平局";$(t.note,Ct(p,o,s,i.side),`${o.home} ${i.score} ${o.away}。你押${l(s)}，赛果${l(i.side)}`),b(t.actions)}),t.release}const He=document.querySelector("#app");if(!He)throw new Error("#app missing");const U=He,_t={baccarat:xt,dragon:Nt,blackjack:Ke,holdem:Dt,goldflower:It,roulette:Rt,sicbo:jt,fpc:qt,slots:Bt,lottery:Kt,sports:Pt};function Ot(e){const t=location.pathname.endsWith("blackjack.html")?'<a class="home" href="/paradise/">贪吃蛇</a>':"";e.innerHTML=`
    <div class="room hall">
      <header class="mast">
        <div>
          <p class="eyebrow">娱乐筹码 · 同一张桌</p>
          <h1>游戏大乐园</h1>
        </div>
        ${t}
        <dl class="score">
          <div><dt>筹码</dt><dd data-bank>${I()}</dd></div>
        </dl>
      </header>
      <p class="rule hall-rule">选一个分类进桌。每注 ${p} 点娱乐筹码，不能兑换。二十一点沿用原来的牌桌。</p>
      <button type="button" class="ghost refill" data-refill ${B()?"hidden":""}>再领 1000 筹码</button>
      ${Pe.map(s=>`
          <section class="category" aria-label="${s.name}">
            <h2>${s.name}</h2>
            <div class="hall-grid">
              ${s.games.map(o=>`
                  <button type="button" class="tile" data-game="${o.id}">
                    <strong>${o.name}</strong>
                    <span>${o.blurb}</span>
                  </button>`).join("")}
            </div>
          </section>`).join("")}
    </div>
  `;const n=e.querySelector("[data-bank]"),r=e.querySelector("[data-refill]"),a=we(()=>{n.textContent=String(I()),r.hidden=B()});return e.addEventListener("click",s=>{var l;const o=s.target;if(o.dataset.refill!==void 0){Se();return}const i=(l=o.closest("[data-game]"))==null?void 0:l.dataset.game;i&&(location.hash=`#/${i}`)}),a}let ve=()=>{};function Ae(){ve();const e=location.hash.replace(/^#\/?/,"").split("/")[0]??"",t=_t[e];U.replaceChildren(),ve=t?t(U):Ot(U),t||(document.title="游戏大乐园")}window.addEventListener("hashchange",Ae);Ae();
