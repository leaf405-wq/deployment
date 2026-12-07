import"./modulepreload-polyfill-B5Qt9EMX.js";const H=["S","H","D","C"],x=["A","2","3","4","5","6","7","8","9","10","J","Q","K"];function M(){const e=[];for(const t of H)for(const a of x)e.push({suit:t,rank:a});return e}function j(e,t=Math.random){const a=e.slice();for(let s=a.length-1;s>0;s--){const r=Math.floor(t()*(s+1)),o=a[s],c=a[r];!o||!c||(a[s]=c,a[r]=o)}return a}function d(e){let t=0,a=0;for(const s of e)s.rank==="A"?(a+=1,t+=11):s.rank==="J"||s.rank==="Q"||s.rank==="K"?t+=10:t+=Number(s.rank);for(;t>21&&a>0;)t-=10,a-=1;return{total:t,soft:a>0}}function y(e){const{total:t,soft:a}=d(e);return a?`${t} · A 作 11`:String(t)}function i(e){const t=e.pop();if(!t)throw new Error("牌堆空了");return t}function p(e){return e.length===2&&d(e).total===21}function g(e){const t=d(e.player).total,a=d(e.dealer).total,s=p(e.player),r=p(e.dealer);return e.phase="done",t>21?(e.outcome="dealer",e.message=`你 ${t} 点，超过 21，庄家赢`,e):s&&r?(e.outcome="push",e.message="双方都是黑杰克，平局",e):s?(e.outcome="player",e.message=`黑杰克。你 21 点，庄家 ${a} 点，你赢`,e):r?(e.outcome="dealer",e.message=`庄家黑杰克。庄家 21 点，你 ${t} 点，庄家赢`,e):a>21?(e.outcome="player",e.message=`庄家 ${a} 点，超过 21，你赢`,e):(t>a?(e.outcome="player",e.message=`你 ${t} 点，庄家 ${a} 点，你更接近 21`):a>t?(e.outcome="dealer",e.message=`你 ${t} 点，庄家 ${a} 点，庄家更接近 21`):(e.outcome="push",e.message=`双方都是 ${t} 点，平局`),e)}function N(e){const t=e.slice(),a=i(t),s=i(t),r=i(t),o=i(t),c={deck:t,player:[a,r],dealer:[s,o],phase:"player",outcome:null,message:"要牌，或停牌让庄家出牌"};return p(c.player)||p(c.dealer)?g(c):c}function $(e=Math.random){return N(j(M(),e))}function R(e){if(e.phase!=="player")return e;const t={...e,deck:e.deck.slice(),player:e.player.slice(),dealer:e.dealer.slice(),message:"可以继续要牌，或停牌"};t.player.push(i(t.deck));const a=d(t.player).total;return a>21?g(t):a===21?w(t):t}function P(e){return e.phase!=="player"?e:w({...e,deck:e.deck.slice(),player:e.player.slice(),dealer:e.dealer.slice()})}function w(e){for(;d(e.dealer).total<17;)e.dealer.push(i(e.deck));return g(e)}function b(e){if(e.phase==="done")return y(e.dealer);const t=e.dealer[0];return t?y([t]):"—"}const I={S:"♠",H:"♥",D:"♦",C:"♣"},K={S:"黑桃",H:"红桃",D:"方块",C:"梅花"},n=document.querySelector("#app");if(!n)throw new Error("#app missing");const U=location.pathname.endsWith("blackjack.html")?'<a class="home" href="/deployment/">贪吃蛇</a>':"";n.innerHTML=`
  <div class="room">
    <header class="mast">
      <div>
        <p class="eyebrow">你 vs 庄家 · NPC</p>
        <h1>廿一</h1>
      </div>
      ${U}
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
`;const B=n.querySelector("[data-wins]"),J=n.querySelector("[data-pushes]"),Q=n.querySelector("[data-losses]"),W=n.querySelector("[data-dealer-total]"),_=n.querySelector("[data-player-total]"),F=n.querySelector("[data-dealer]"),V=n.querySelector("[data-player]"),S=n.querySelector("[data-verdict]"),h=n.querySelector("[data-hit]"),q=n.querySelector("[data-stand]"),k=n.querySelector("[data-again]");let l=$(),T=0,C=0,D=0,m=!1;function X(e,t){const a=e.suit==="H"||e.suit==="D"?" red":"",s=I[e.suit];return`
    <article class="card${a}${t?" fresh":""}" aria-label="${K[e.suit]} ${e.rank}">
      <span class="corner">${e.rank}<br/>${s}</span>
      <span class="pip">${s}</span>
      <span class="corner flip">${e.rank}<br/>${s}</span>
    </article>
  `}function v(e,t,a){const s=t.map((r,o)=>{if(a&&o===1)return'<article class="card back" aria-label="庄家暗牌"><span>廿一</span></article>';const c=o===t.length-1;return X(r,c)});e.innerHTML=s.join("")}function u(){const e=l.phase==="player";_.textContent=y(l.player),W.textContent=e?`明牌 ${b(l)}`:b(l),v(V,l.player,!1),v(F,l.dealer,e),S.textContent=l.message,S.dataset.outcome=l.outcome??"",h.hidden=!e,q.hidden=!e,k.hidden=e,B.textContent=String(T),J.textContent=String(C),Q.textContent=String(D),e?h.focus():k.focus()}function f(){l.phase!=="done"||m||(m=!0,l.outcome==="player"?T+=1:l.outcome==="push"?C+=1:l.outcome==="dealer"&&(D+=1))}function E(){l=R(l),f(),u()}function A(){l=P(l),f(),u()}function L(){l=$(),m=!1,f(),u()}h.addEventListener("click",E);q.addEventListener("click",A);k.addEventListener("click",L);window.addEventListener("keydown",e=>{var a;const t=(a=e.target)==null?void 0:a.tagName;t==="INPUT"||t==="TEXTAREA"||(l.phase==="player"&&(e.key===" "||e.key==="Enter")?(e.preventDefault(),E()):l.phase==="player"&&(e.key==="s"||e.key==="S")?(e.preventDefault(),A()):l.phase==="done"&&(e.key==="Enter"||e.key===" ")&&(e.preventDefault(),L()))});f();u();
