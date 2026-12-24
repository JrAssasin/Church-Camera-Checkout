/* ==================================================
   FREEDOM CAMERA CHECKOUT — CHRISTMAS THEME
   One self-contained file. It only decorates the page and never
   touches your data, and nothing in it can be tapped, so the app
   works exactly as usual underneath.

   TURN IT OFF:  admins can switch it off per device in Settings
                 (click the logo), or delete the <script> line for
                 this file in index.html.
   SEASON:       switches itself on Dec 1 and off after Dec 26.
                 Change the numbers below to adjust.
================================================== */

(function(){
  "use strict";

  /* ---------- settings you can change ---------- */
  var SEASON      = { startMonth: 11, startDay: 1, endMonth: 11, endDay: 26 };   // months start at 0, so 11 = December
  var CAP_START   = 5,  CAP_MAX   = 14;    // snow sitting on the cards (px) — it grows to this and stops
  var DRIFT_START = 8,  DRIFT_MAX = 30;    // snow bank along the bottom (px) — it grows to this and stops
  var GROW_EVERY  = 12000;                 // how often the snow grows a little (ms)
  var KEY         = "cc_xmas";             // saved choice on this device: "on" / "off"

  var calm = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* ==================================================
     ARTWORK (drawn as SVG so it stays sharp)
  ================================================== */

  var uid = 0;

  function reindeer(x, y, body, rudolph){
    var nose = rudolph
      ? '<circle cx="28.5" cy="-7.5" r="6" fill="#ff1744" opacity=".35" class="xmas-glow"/><circle cx="28.5" cy="-7.5" r="2.8" fill="#ff1744"/>'
      : '<circle cx="28.5" cy="-7.5" r="2" fill="#3e2723"/>';
    return '<g transform="translate(' + x + ',' + y + ')">' +
      // back legs, then body, then front legs
      '<g class="xmas-leg xmas-leg-b" transform="rotate(28 -9 5)"><line x1="-9" y1="5" x2="-9" y2="19" stroke="' + body + '" stroke-width="3.2" stroke-linecap="round"/><circle cx="-9" cy="19.5" r="1.8" fill="#3e2723"/></g>' +
      '<g class="xmas-leg xmas-leg-b" transform="rotate(18 -13 5)"><line x1="-13" y1="5" x2="-13" y2="19" stroke="' + body + '" stroke-width="3.2" stroke-linecap="round"/><circle cx="-13" cy="19.5" r="1.8" fill="#3e2723"/></g>' +
      '<ellipse cx="0" cy="0" rx="18" ry="8.5" fill="' + body + '"/>' +
      '<ellipse cx="2" cy="3" rx="12" ry="4" fill="#fff" opacity=".18"/>' +
      '<circle cx="-18" cy="-3" r="3.4" fill="#fff8e1"/>' +
      '<line x1="11" y1="-3" x2="18" y2="-10" stroke="' + body + '" stroke-width="9" stroke-linecap="round"/>' +
      '<g class="xmas-leg xmas-leg-f" transform="rotate(-30 10 5)"><line x1="10" y1="5" x2="10" y2="19" stroke="' + body + '" stroke-width="3.2" stroke-linecap="round"/><circle cx="10" cy="19.5" r="1.8" fill="#3e2723"/></g>' +
      '<g class="xmas-leg xmas-leg-f" transform="rotate(-18 5 5)"><line x1="5" y1="5" x2="5" y2="19" stroke="' + body + '" stroke-width="3.2" stroke-linecap="round"/><circle cx="5" cy="19.5" r="1.8" fill="#3e2723"/></g>' +
      // harness + bell
      '<path d="M-6 -7 Q2 3 8 -4" stroke="#c62828" stroke-width="2.2" fill="none"/>' +
      '<circle cx="13" cy="-1" r="2.2" fill="#ffd54f"/>' +
      // head
      '<circle cx="20" cy="-11" r="6.8" fill="' + body + '"/>' +
      '<ellipse cx="25.5" cy="-8" rx="4.6" ry="3.3" fill="#d7b38a"/>' +
      nose +
      '<circle cx="21.5" cy="-13" r="1.1" fill="#211"/>' +
      '<ellipse cx="15.5" cy="-16" rx="2" ry="4" fill="' + body + '" transform="rotate(-25 15.5 -16)"/>' +
      // antlers
      '<path d="M18 -17 L15 -29 M16 -23 L10.5 -27 M16.5 -26 L21 -30" stroke="#d9b36c" stroke-width="1.7" fill="none" stroke-linecap="round"/>' +
      '<path d="M22 -17 L23.5 -30 M22.6 -24 L28.5 -27" stroke="#d9b36c" stroke-width="1.7" fill="none" stroke-linecap="round"/>' +
      '</g>';
  }

  function santaSvg(){
    var browns = ["#8b5a2b", "#7a4a21", "#9a6a38", "#86552a"];
    var deer = "";
    for(var i = 0; i < 4; i++){
      deer += reindeer(205 + i * 62, 70 + (i % 2) * 3, browns[i], i === 3);
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 450 130" width="100%" height="100%" aria-hidden="true">' +
      // reins
      '<path d="M104 60 Q150 50 190 64 M190 64 L252 66 M252 66 L314 64 M314 64 L376 66" stroke="#6d4c41" stroke-width="1.3" fill="none"/>' +
      // reindeer
      deer +
      // sleigh runner + posts
      '<path d="M4 106 Q40 114 100 110 L124 110 Q144 108 142 86" stroke="#e0b84a" stroke-width="4" fill="none" stroke-linecap="round"/>' +
      '<path d="M32 96 V108 M92 96 V110" stroke="#e0b84a" stroke-width="3" stroke-linecap="round"/>' +
      // sack of presents
      '<ellipse cx="26" cy="58" rx="19" ry="16" fill="#8d6e63"/>' +
      '<path d="M18 44 Q26 38 34 44" stroke="#5d4037" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<rect x="40" y="52" width="13" height="13" rx="1.5" fill="#43a047"/><path d="M46.5 52 V65 M40 58.5 H53" stroke="#ffd54f" stroke-width="2"/>' +
      '<rect x="14" y="34" width="11" height="11" rx="1.5" fill="#1e88e5"/><path d="M19.5 34 V45 M14 39.5 H25" stroke="#fff" stroke-width="2"/>' +
      // sleigh body
      '<path d="M6 48 Q3 64 12 78 Q20 98 48 98 L104 98 Q128 98 138 74 Q128 70 112 70 L42 70 Q24 70 16 58 Q11 52 6 48 Z" fill="#c62828" stroke="#e0b84a" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<path d="M18 82 Q32 90 62 90 L114 90" stroke="#e0b84a" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
      // Santa
      '<rect x="58" y="46" width="30" height="32" rx="13" fill="#d32f2f"/>' +
      '<rect x="58" y="63" width="30" height="4.5" fill="#212121"/><rect x="68" y="62.2" width="7" height="6" rx="1" fill="#ffd54f"/>' +
      '<g class="xmas-wave"><line x1="63" y1="54" x2="53" y2="38" stroke="#d32f2f" stroke-width="6.5" stroke-linecap="round"/><circle cx="52" cy="35.5" r="4" fill="#212121"/></g>' +
      '<line x1="84" y1="55" x2="100" y2="59" stroke="#d32f2f" stroke-width="6.5" stroke-linecap="round"/><circle cx="103" cy="59.5" r="4" fill="#212121"/>' +
      '<circle cx="73" cy="37" r="9.5" fill="#ffcc99"/>' +
      '<path d="M63 38 Q64 55 73 55 Q82 55 83 38 Q78 45 73 45 Q68 45 63 38 Z" fill="#fff"/>' +
      '<ellipse cx="73" cy="42.5" rx="6" ry="2.6" fill="#fff"/>' +
      '<circle cx="73" cy="39.5" r="1.8" fill="#f4a29a"/>' +
      '<circle cx="69.3" cy="35" r="1.1" fill="#211"/><circle cx="76.7" cy="35" r="1.1" fill="#211"/>' +
      '<path d="M62 27 Q62 10 78 8 Q90 7 98 18 Q88 16 85 27 Z" fill="#d32f2f"/>' +
      '<rect x="61" y="23.5" width="26" height="7.5" rx="3.75" fill="#fff"/>' +
      '<circle cx="98" cy="18" r="4.6" fill="#fff"/>' +
      '</svg>';
  }

  function elfSvg(tunic, trim, waving, cane){
    var id = "xe" + (uid++);
    var arm = waving
      ? '<g class="xmas-wave2"><line x1="33" y1="43" x2="40" y2="29" stroke="' + tunic + '" stroke-width="4.5" stroke-linecap="round"/><circle cx="40.5" cy="27.5" r="3.2" fill="#ffd9b3"/></g>'
      : '<line x1="33" y1="43" x2="39" y2="52" stroke="' + tunic + '" stroke-width="4.5" stroke-linecap="round"/><circle cx="39.5" cy="53" r="3.2" fill="#ffd9b3"/>';
    var caneSvg = cane
      ? '<path d="M41 66 V50 Q41 44 46 44" stroke="url(#' + id + 'c)" stroke-width="3.6" fill="none" stroke-linecap="round"/>'
      : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 70" width="100%" height="100%" aria-hidden="true">' +
      '<defs>' +
        '<pattern id="' + id + 's" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="#c62828"/><rect x="3" width="3" height="6" fill="#fff"/></pattern>' +
        '<pattern id="' + id + 'c" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="#d32f2f"/><rect x="3" width="3" height="6" fill="#fff"/></pattern>' +
      '</defs>' +
      // legs + curled shoes
      '<rect x="15" y="57" width="6" height="8" fill="url(#' + id + 's)"/><rect x="24" y="57" width="6" height="8" fill="url(#' + id + 's)"/>' +
      '<ellipse cx="16" cy="66" rx="6" ry="2.8" fill="' + trim + '"/><ellipse cx="29" cy="66" rx="6" ry="2.8" fill="' + trim + '"/>' +
      '<circle cx="10" cy="63.5" r="1.9" fill="#ffd54f"/><circle cx="35" cy="63.5" r="1.9" fill="#ffd54f"/>' +
      // arms (behind the body)
      '<line x1="12" y1="43" x2="6" y2="52" stroke="' + tunic + '" stroke-width="4.5" stroke-linecap="round"/><circle cx="5.5" cy="53" r="3.2" fill="#ffd9b3"/>' +
      arm +
      // tunic
      '<path d="M12 41 L33 41 L36 59 L9 59 Z" fill="' + tunic + '"/>' +
      '<rect x="9" y="56" width="27" height="3.6" fill="#fff"/>' +
      '<rect x="10" y="49" width="25" height="3.6" fill="#212121"/><rect x="20.5" y="48.4" width="4" height="4.8" rx=".8" fill="#ffd54f"/>' +
      // ears + face
      '<path d="M13 32 L4 27 L13 37 Z" fill="#ffd9b3"/><path d="M32 32 L41 27 L32 37 Z" fill="#ffd9b3"/>' +
      '<circle cx="22.5" cy="32" r="10.5" fill="#ffd9b3"/>' +
      '<circle cx="18.6" cy="30.5" r="1.3" fill="#211"/><circle cx="26.4" cy="30.5" r="1.3" fill="#211"/>' +
      '<circle cx="16.5" cy="34.5" r="2" fill="#ff8a80" opacity=".6"/><circle cx="28.5" cy="34.5" r="2" fill="#ff8a80" opacity=".6"/>' +
      '<path d="M18.5 35 Q22.5 39.5 26.5 35" stroke="#b0453a" stroke-width="1.4" fill="none" stroke-linecap="round"/>' +
      // hat
      '<path d="M22.5 2 L34 24 L11 24 Z" fill="' + tunic + '"/>' +
      '<path d="M22.5 2 Q30 4 31 9" stroke="' + tunic + '" stroke-width="0" fill="none"/>' +
      '<rect x="10" y="21.5" width="25" height="5.5" rx="2.7" fill="' + trim + '"/>' +
      '<circle cx="22.5" cy="3" r="3.4" fill="#fff"/>' +
      caneSvg +
      '</svg>';
  }

  function hatSvg(){
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 56">' +
      '<path d="M8 40 Q10 10 32 6 Q46 4 56 22 Q46 20 44 40 Z" fill="#d32f2f"/>' +
      '<path d="M8 40 Q10 10 32 6" stroke="#ff6659" stroke-width="2" fill="none" opacity=".6"/>' +
      '<rect x="3" y="34" width="46" height="11" rx="5.5" fill="#fff"/>' +
      '<circle cx="55" cy="23" r="5.6" fill="#fff"/>' +
      '</svg>';
  }

  function caneSvg(rot, id){
    return '<g transform="rotate(' + rot + ')">' +
      '<path d="M0 0 V-46 Q0 -62 13 -62 Q26 -62 26 -49" stroke="#fff" stroke-width="12" fill="none" stroke-linecap="round" opacity=".0"/>' +
      '<path d="M0 0 V-46 Q0 -62 13 -62 Q26 -62 26 -49" stroke="url(#' + id + ')" stroke-width="9" fill="none" stroke-linecap="round"/>' +
      '</g>';
  }

  function canesSvg(){
    var id = "xcn" + (uid++);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 84" width="100%" height="100%" aria-hidden="true">' +
      '<defs><pattern id="' + id + '" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><rect width="6" height="12" fill="#d32f2f"/><rect x="6" width="6" height="12" fill="#fff"/></pattern></defs>' +
      '<g transform="translate(20 80)">' + caneSvg(-8, id) + '</g>' +
      '<g transform="translate(66 80)">' + caneSvg(5, id) + '</g>' +
      '<g transform="translate(114 80) scale(.78)">' + caneSvg(-4, id) + '</g>' +
      '</svg>';
  }

  // a scalloped strip of snow (sits on top of things)
  function capSvg(){
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 24" preserveAspectRatio="none">' +
      '<path d="M0 0H44V13C41 13 40.5 21 36.5 21C32.5 21 32.5 13.5 28.5 13.5C24 13.5 24 23 19 23C14.5 23 14.5 14 10.5 14C6.5 14 6.5 20 3 20C1.5 20 0.7 17 0 16Z" fill="#cfe4f6"/>' +
      '<path d="M0 0H44V10.5C41 10.5 40.5 18 36.5 18C32.5 18 32.5 11 28.5 11C24 11 24 20 19 20C14.5 20 14.5 11.5 10.5 11.5C6.5 11.5 6.5 17 3 17C1.5 17 0.7 14.5 0 13.5Z" fill="#ffffff"/>' +
      '</svg>';
  }

  // rolling hills of snow (sits along the bottom)
  function driftSvg(){
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 30" preserveAspectRatio="none">' +
      '<path d="M0 30 V16 Q14 2 30 10 Q44 17 60 8 Q78 -2 92 9 Q106 18 120 12 V30 Z" fill="#cfe4f6"/>' +
      '<path d="M0 30 V19 Q14 7 30 14 Q44 20 60 12 Q78 3 92 13 Q106 21 120 16 V30 Z" fill="#ffffff"/>' +
      '</svg>';
  }

  // string of lights: bulbs are split into two groups so they blink in turn
  function lightsSvg(group){
    var cols = ["#ff1744", "#ffd600", "#00e676", "#2979ff", "#ff1744", "#ffd600"];
    var xs   = [11, 22.5, 34, 56, 67.5, 79];
    var ys   = [6.6, 8.2, 6.6, 6.6, 8.2, 6.6];
    var bulbs = "";
    for(var i = 0; i < xs.length; i++){
      if(i % 2 !== group) continue;
      bulbs += '<circle cx="' + xs[i] + '" cy="' + (ys[i] + 4) + '" r="7" fill="' + cols[i] + '" opacity=".28"/>' +
               '<circle cx="' + xs[i] + '" cy="' + (ys[i] + 4) + '" r="3.4" fill="' + cols[i] + '"/>' +
               '<rect x="' + (xs[i] - 1.4) + '" y="' + (ys[i] - 1.6) + '" width="2.8" height="3.2" rx=".6" fill="#37474f"/>';
    }
    var wire = group === 0
      ? '<path d="M0 2 Q22.5 14 45 2 Q67.5 14 90 2" stroke="#37474f" stroke-width="1.5" fill="none"/>'
      : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 22" width="90" height="22">' + wire + bulbs + '</svg>';
  }

  var stripes = "repeating-linear-gradient(-45deg,#c8102e 0 8px,#ffffff 8px 16px)";
  function dataUrl(svg){ return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")'; }

  /* ==================================================
     STYLES (everything is scoped to body.xmas, so
     turning the theme off removes every effect)
  ================================================== */

  var FOOT = "clamp(40px,5vh,52px)";
  var SIDE = "clamp(72px,8vw,100px)";
  var TOP  = "clamp(48px,6vh,64px)";

  function css(){
    var cards = "body.xmas .camera-card, body.xmas .staff-card, body.xmas .log-card, body.xmas .log-file-card";
    var cardsAfter = "body.xmas .camera-card::after, body.xmas .staff-card::after, body.xmas .log-card::after, body.xmas .log-file-card::after";

    return [
      "body.xmas{ --xmas-cap:" + CAP_START + "px; --xmas-drift:" + DRIFT_START + "px; --xmas-stripes:" + stripes + "; }",

      /* candy cane stripes */
      "body.xmas .top-bar{ position:relative; }",
      "body.xmas .top-bar::before{ content:'\\1F384  Merry Christmas!  \\1F385'; margin-right:auto; color:#fff; font-family:Georgia,'Times New Roman',serif; font-style:italic; font-weight:700; font-size:clamp(.85rem,1.6vw,1.15rem); letter-spacing:.5px; white-space:nowrap; text-shadow:0 0 10px rgba(255,90,90,.6); }",
      "body.xmas .top-bar::after{ content:''; position:absolute; left:0; right:0; bottom:0; height:6px; background:var(--xmas-stripes); }",
      "body.xmas .sidebar::after{ content:''; position:absolute; top:0; bottom:0; right:0; width:6px; background:var(--xmas-stripes); }",
      "body.xmas .bottom-bar::before{ content:''; position:absolute; left:0; right:0; top:0; height:5px; background:var(--xmas-stripes); }",
      "@media (max-width:720px){ body.xmas .top-bar::before{ display:none; } }",

      /* snow sitting on the cards (grows, then stops at the maximum) */
      cards + "{ position:relative; }",
      cardsAfter + "{ content:''; position:absolute; left:0; right:0; top:0; height:var(--xmas-cap); background:" + dataUrl(capSvg()) + " repeat-x left top / 44px 100%; z-index:2; pointer-events:none; transition:height 1.2s ease; }",
      "body.xmas .camera-request-badge{ top:calc(var(--xmas-cap) + 4px); }",

      /* candy-cane bordered pop-ups with snow on top */
      "body.xmas .modal-content{ border:5px solid transparent; background:linear-gradient(#fff,#fff) padding-box, var(--xmas-stripes) border-box; }",
      "body.xmas .modal-content::before{ content:''; position:absolute; left:22px; right:22px; top:calc(-1 * var(--xmas-cap) - 5px); height:calc(var(--xmas-cap) + 8px); background:" + dataUrl(capSvg()) + " repeat-x left top / 44px 100%; pointer-events:none; transition:height 1.2s ease; }",

      /* snow bank */
      ".xmas-drift{ position:fixed; left:" + SIDE + "; right:0; bottom:" + FOOT + "; height:var(--xmas-drift,8px); background:" + dataUrl(driftSvg()) + " repeat-x left bottom / 120px 100%; z-index:146; pointer-events:none; transition:height 1.5s ease; filter:drop-shadow(0 -2px 3px rgba(110,150,200,.35)); }",

      /* lights */
      ".xmas-lights{ position:fixed; top:" + TOP + "; left:" + SIDE + "; right:0; height:22px; z-index:147; pointer-events:none; }",
      ".xmas-lights i{ position:absolute; inset:0; background-repeat:repeat-x; background-position:left top; background-size:90px 22px; }",
      ".xmas-lights .a{ background-image:" + dataUrl(lightsSvg(0)) + "; animation:xmas-blink 1.6s ease-in-out infinite; }",
      ".xmas-lights .b{ background-image:" + dataUrl(lightsSvg(1)) + "; animation:xmas-blink 1.6s ease-in-out .8s infinite; }",
      "@keyframes xmas-blink{ 0%,100%{opacity:1;} 50%{opacity:.25;} }",

      /* candy canes + elves + Santa */
      ".xmas-canes{ position:fixed; left:calc(" + SIDE + " + 10px); bottom:calc(" + FOOT + " + var(--xmas-drift,8px) - 14px); width:clamp(70px,8vw,104px); aspect-ratio:140/84; z-index:147; pointer-events:none; transition:bottom 1.5s ease; }",
      ".xmas-elf-wave{ position:fixed; right:12px; bottom:calc(" + FOOT + " + var(--xmas-drift,8px) - 12px); width:clamp(34px,4vw,50px); aspect-ratio:50/70; z-index:148; pointer-events:none; transition:bottom 1.5s ease; }",
      ".xmas-elf-run{ position:fixed; left:0; top:0; width:clamp(32px,3.6vw,46px); aspect-ratio:50/70; z-index:148; pointer-events:none; visibility:hidden; will-change:transform; }",
      ".xmas-santa{ position:fixed; left:0; top:0; z-index:150; pointer-events:none; visibility:hidden; will-change:transform; }",
      ".xmas-santa .flip{ width:100%; height:100%; }",
      ".xmas-bob{ width:100%; height:100%; animation:xmas-bob 1.1s ease-in-out infinite alternate; }",
      ".xmas-hop{ width:100%; height:100%; animation:xmas-hop .34s ease-in-out infinite alternate; }",
      "@keyframes xmas-bob{ from{ transform:translateY(-5px) rotate(-1.5deg); } to{ transform:translateY(6px) rotate(1.5deg); } }",
      "@keyframes xmas-hop{ from{ transform:translateY(0); } to{ transform:translateY(-7px); } }",
      ".xmas-leg{ transform-box:fill-box; transform-origin:50% 0; }",
      ".xmas-leg-f{ animation:xmas-gallop-f .45s ease-in-out infinite alternate; }",
      ".xmas-leg-b{ animation:xmas-gallop-b .45s ease-in-out infinite alternate; }",
      "@keyframes xmas-gallop-f{ from{ transform:rotate(-38deg); } to{ transform:rotate(-4deg); } }",
      "@keyframes xmas-gallop-b{ from{ transform:rotate(34deg); } to{ transform:rotate(4deg); } }",
      ".xmas-wave{ transform-box:fill-box; transform-origin:100% 100%; animation:xmas-wave .5s ease-in-out infinite alternate; }",
      ".xmas-wave2{ transform-box:fill-box; transform-origin:0% 100%; animation:xmas-wave2 .45s ease-in-out infinite alternate; }",
      "@keyframes xmas-wave{ from{ transform:rotate(-14deg); } to{ transform:rotate(12deg); } }",
      "@keyframes xmas-wave2{ from{ transform:rotate(-16deg); } to{ transform:rotate(14deg); } }",
      ".xmas-glow{ animation:xmas-pulse .7s ease-in-out infinite alternate; transform-box:fill-box; transform-origin:center; }",
      "@keyframes xmas-pulse{ from{ opacity:.15; transform:scale(.8); } to{ opacity:.6; transform:scale(1.25); } }",
      ".xmas-bubble{ position:absolute; top:-24px; padding:4px 11px; border-radius:14px; background:#fff; color:#c62828; font:700 13px/1.2 system-ui,sans-serif; white-space:nowrap; box-shadow:0 3px 10px rgba(0,0,0,.25); opacity:0; transform:translateY(6px) scale(.9); transition:opacity .25s, transform .25s; }",
      ".xmas-bubble.show{ opacity:1; transform:none; }",
      ".xmas-snow{ position:fixed; left:0; top:0; z-index:140; pointer-events:none; }",

      /* the hat on the logo */
      "body.xmas .sidebar-top{ position:relative; }",
      "body.xmas .sidebar-top::after{ content:''; position:absolute; top:4px; left:50%; width:clamp(30px,3.8vw,48px); aspect-ratio:60/56; margin-left:calc(clamp(44px,5.5vw,68px) * -.42); background:" + dataUrl(hatSvg()) + " no-repeat center / contain; transform:rotate(-10deg); pointer-events:none; }",

      /* the logo is clickable only for admins; keep it obvious */
      /* gentle on motion-sensitive people */
      "@media (prefers-reduced-motion: reduce){ .xmas-lights i, .xmas-bob, .xmas-hop, .xmas-leg, .xmas-wave, .xmas-wave2, .xmas-glow{ animation:none !important; } }"
    ].join("\n");
  }

  /* ==================================================
     ON / OFF
  ================================================== */

  function inSeason(){
    var d = new Date(), m = d.getMonth(), day = d.getDate();
    var after  = m > SEASON.startMonth || (m === SEASON.startMonth && day >= SEASON.startDay);
    var before = m < SEASON.endMonth   || (m === SEASON.endMonth   && day <= SEASON.endDay);
    return after && before;
  }

  function wanted(){
    try{
      var q = new URLSearchParams(location.search).get("xmas");
      if(q === "on" || q === "off") localStorage.setItem(KEY, q);
      var saved = localStorage.getItem(KEY);
      if(saved === "on")  return true;
      if(saved === "off") return false;
    } catch(e){}
    return inSeason();
  }

  var enabled = false;
  var root, snowCanvas, ctx, santaEl, santaFlip, bubbleEl, elfRun, elfRunInner;
  var timers = [], raf = 0, flakes = [], sparks = [];
  var W = 0, H = 0, dpr = 1;
  var cap = CAP_START, drift = DRIFT_START;
  var santaFlying = false;

  function later(fn, ms){ var t = setTimeout(fn, ms); timers.push(t); return t; }
  function every(fn, ms){ var t = setInterval(fn, ms); timers.push(t); return t; }

  function ensureStyle(){
    if(document.getElementById("xmas-style")) return;
    var st = document.createElement("style");
    st.id = "xmas-style";
    st.textContent = css();
    document.head.appendChild(st);
  }

  function buildLayers(){
    root = document.createElement("div");
    root.id = "xmas-root";
    root.setAttribute("aria-hidden", "true");

    root.innerHTML =
      '<canvas class="xmas-snow"></canvas>' +
      '<div class="xmas-lights"><i class="a"></i><i class="b"></i></div>' +
      '<div class="xmas-drift"></div>' +
      '<div class="xmas-canes">' + canesSvg() + '</div>' +
      '<div class="xmas-elf-wave">' + elfSvg("#2e7d32", "#c62828", true, false) + '</div>' +
      '<div class="xmas-elf-run"><div class="xmas-hop"></div></div>' +
      '<div class="xmas-santa"><div class="flip"><div class="xmas-bob">' + santaSvg() + '</div></div><div class="xmas-bubble">Ho ho ho!</div></div>';

    document.body.appendChild(root);

    snowCanvas  = root.querySelector(".xmas-snow");
    ctx         = snowCanvas.getContext ? snowCanvas.getContext("2d") : null;
    santaEl     = root.querySelector(".xmas-santa");
    santaFlip   = santaEl.querySelector(".flip");
    bubbleEl    = santaEl.querySelector(".xmas-bubble");
    elfRun      = root.querySelector(".xmas-elf-run");
    elfRunInner = elfRun.querySelector(".xmas-hop");
  }

  function start(){
    if(enabled) return;
    enabled = true;

    ensureStyle();
    document.body.classList.add("xmas");
    cap = CAP_START; drift = DRIFT_START;
    document.documentElement.style.setProperty("--xmas-cap",   cap + "px");
    document.documentElement.style.setProperty("--xmas-drift", drift + "px");
    buildLayers();

    // the splash screen says Merry Christmas too
    var title = document.getElementById("splashTitle");
    if(title && !title.querySelector(".xmas-hello")){
      title.insertAdjacentHTML("beforeend", '<div class="xmas-hello" style="font-size:.62em;font-weight:600;letter-spacing:1px;margin-top:8px;color:#ff9a9a">&#127876; Merry Christmas &#127876;</div>');
    }

    sizeSantaAndElves();
    resize();
    if(!calm && ctx){ seedSnow(); raf = requestAnimationFrame(frame); }

    // the snow slowly collects, then stops at the maximum
    every(function(){
      cap   = Math.min(CAP_MAX,   cap   + 0.5);
      drift = Math.min(DRIFT_MAX, drift + 1);
      document.documentElement.style.setProperty("--xmas-cap",   cap + "px");
      document.documentElement.style.setProperty("--xmas-drift", drift + "px");
    }, GROW_EVERY);

    if(!calm){
      later(flySanta, 6000);
      later(runElf, 14000);
    }

    // one friendly hello per visit
    later(function(){
      try{
        if(sessionStorage.getItem("cc_xmas_hello")) return;
        sessionStorage.setItem("cc_xmas_hello", "1");
      } catch(e){}
      if(typeof showToast === "function") showToast("Merry Christmas from Freedom! \uD83C\uDF84");
    }, 3600);
  }

  function stop(){
    if(!enabled) return;
    enabled = false;
    timers.forEach(function(t){ clearTimeout(t); clearInterval(t); });
    timers = [];
    cancelAnimationFrame(raf);
    raf = 0;
    if(santaEl && santaEl.getAnimations) santaEl.getAnimations().forEach(function(a){ a.cancel(); });
    if(elfRun  && elfRun.getAnimations)  elfRun.getAnimations().forEach(function(a){ a.cancel(); });
    document.body.classList.remove("xmas");
    if(root && root.parentNode) root.parentNode.removeChild(root);
    root = null;
    santaFlying = false;
    var hello = document.querySelector("#splashTitle .xmas-hello");
    if(hello) hello.remove();
  }

  function setWanted(on){
    try{ localStorage.setItem(KEY, on ? "on" : "off"); } catch(e){}
    if(on) start(); else stop();
  }

  /* ==================================================
     SNOWFALL (a light canvas drawing)
  ================================================== */

  function resize(){
    if(!snowCanvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth;
    H = window.innerHeight;
    snowCanvas.width  = Math.round(W * dpr);
    snowCanvas.height = Math.round(H * dpr);
    snowCanvas.style.width  = W + "px";
    snowCanvas.style.height = H + "px";
    if(ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sizeSantaAndElves();
  }

  function newFlake(fromTop){
    return {
      x: Math.random() * W,
      y: fromTop ? -10 : Math.random() * H,
      r: 1.2 + Math.random() * 2.8,
      v: 0.35 + Math.random() * 0.95,
      s: Math.random() * Math.PI * 2,
      ss: 0.006 + Math.random() * 0.012,
      d: (Math.random() - 0.5) * 0.3
    };
  }

  function seedSnow(){
    var n = Math.round(Math.min(110, Math.max(35, (W * H) / 16000)));
    flakes = [];
    for(var i = 0; i < n; i++) flakes.push(newFlake(false));
  }

  function groundY(){
    var foot = Math.min(52, Math.max(40, H * 0.05));
    return H - foot - drift + 8;
  }

  function frame(){
    if(!enabled || !ctx) return;
    ctx.clearRect(0, 0, W, H);

    var ground = groundY();

    ctx.fillStyle = "rgba(255,255,255,.92)";
    for(var i = 0; i < flakes.length; i++){
      var f = flakes[i];
      f.s += f.ss;
      f.y += f.v;
      f.x += Math.sin(f.s) * 0.5 + f.d;
      if(f.y > ground || f.x < -10 || f.x > W + 10){
        flakes[i] = newFlake(true);
        continue;
      }
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, 6.2832);
      ctx.fill();
    }

    // sparkle trail behind Santa's sleigh
    if(santaFlying && santaEl){
      var r = santaEl.getBoundingClientRect();
      var back = santaDir > 0 ? r.left + r.width * 0.08 : r.right - r.width * 0.08;
      if(Math.random() < 0.7){
        sparks.push({
          x: back + (Math.random() - 0.5) * 10,
          y: r.top + r.height * (0.45 + Math.random() * 0.45),
          vx: -santaDir * (0.2 + Math.random() * 0.7),
          vy: 0.25 + Math.random() * 0.5,
          life: 0,
          max: 40 + Math.random() * 30,
          size: 1.5 + Math.random() * 2.2,
          gold: Math.random() < 0.6
        });
      }
    }
    for(var j = sparks.length - 1; j >= 0; j--){
      var p = sparks[j];
      p.life++; p.x += p.vx; p.y += p.vy;
      if(p.life > p.max){ sparks.splice(j, 1); continue; }
      var a = 1 - p.life / p.max;
      ctx.fillStyle = p.gold ? "rgba(255,213,79," + a.toFixed(2) + ")" : "rgba(255,255,255," + a.toFixed(2) + ")";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + a * 0.6), 0, 6.2832);
      ctx.fill();
    }

    raf = requestAnimationFrame(frame);
  }

  /* ==================================================
     SANTA + ELVES
  ================================================== */

  var santaDir = 1;

  function sizeSantaAndElves(){
    if(!santaEl) return;
    var w = Math.round(Math.min(310, Math.max(190, window.innerWidth * 0.24)));
    santaEl.style.width  = w + "px";
    santaEl.style.height = Math.round(w * 130 / 450) + "px";
  }

  function flySanta(){
    if(!enabled || !santaEl) return;
    if(document.hidden){ later(flySanta, 8000); return; }

    var vw  = window.innerWidth;
    var sw  = santaEl.offsetWidth || 260;
    santaDir = Math.random() < 0.65 ? 1 : -1;
    var y   = Math.round(70 + Math.random() * Math.max(40, window.innerHeight * 0.22));
    var x0  = santaDir > 0 ? -sw - 10 : vw + 10;
    var x1  = santaDir > 0 ? vw + 10  : -sw - 10;
    var dur = Math.round((vw + sw + 20) / (vw < 700 ? 90 : 115) * 1000);

    santaFlip.style.transform = santaDir > 0 ? "none" : "scaleX(-1)";
    bubbleEl.style.left  = santaDir > 0 ? "6%"  : "auto";
    bubbleEl.style.right = santaDir > 0 ? "auto" : "6%";
    bubbleEl.textContent = Math.random() < 0.5 ? "Ho ho ho!" : "Merry Christmas!";
    santaEl.style.visibility = "visible";
    santaFlying = true;

    var anim = santaEl.animate(
      [{ transform: "translate3d(" + x0 + "px," + y + "px,0)" }, { transform: "translate3d(" + x1 + "px," + y + "px,0)" }],
      { duration: dur, easing: "linear", fill: "forwards" }
    );

    later(function(){ bubbleEl.classList.add("show"); },    dur * 0.30);
    later(function(){ bubbleEl.classList.remove("show"); }, dur * 0.30 + 1900);

    anim.onfinish = function(){
      santaFlying = false;
      santaEl.style.visibility = "hidden";
      anim.cancel();
      sparks = [];
      later(flySanta, 22000 + Math.random() * 22000);
    };
  }

  function runElf(){
    if(!enabled || !elfRun) return;
    if(document.hidden){ later(runElf, 8000); return; }

    var vw  = window.innerWidth;
    var ew  = elfRun.offsetWidth || 40;
    var dir = Math.random() < 0.5 ? 1 : -1;
    var foot = Math.min(52, Math.max(40, window.innerHeight * 0.05));
    var y   = Math.round(window.innerHeight - foot - drift - ew * 1.4 + 12);
    var x0  = dir > 0 ? -ew - 10 : vw + 10;
    var x1  = dir > 0 ? vw + 10  : -ew - 10;
    var dur = Math.round((vw + ew + 20) / 80 * 1000);

    var variants = [["#2e7d32", "#c62828"], ["#c62828", "#2e7d32"], ["#1565c0", "#c62828"]];
    var v = variants[Math.floor(Math.random() * variants.length)];
    elfRunInner.innerHTML = '<div style="width:100%;height:100%;transform:' + (dir > 0 ? "none" : "scaleX(-1)") + '">' + elfSvg(v[0], v[1], false, true) + '</div>';
    elfRun.style.visibility = "visible";

    var anim = elfRun.animate(
      [{ transform: "translate3d(" + x0 + "px," + y + "px,0)" }, { transform: "translate3d(" + x1 + "px," + y + "px,0)" }],
      { duration: dur, easing: "linear", fill: "forwards" }
    );
    anim.onfinish = function(){
      elfRun.style.visibility = "hidden";
      anim.cancel();
      later(runElf, 30000 + Math.random() * 30000);
    };
  }

  /* ==================================================
     ADMIN SWITCH (inside Settings — click the logo)
  ================================================== */

  function addSwitchToSettings(){
    var modal = document.getElementById("settingsModal");
    if(!modal || !window.MutationObserver) return;

    function inject(){
      if(modal.classList.contains("hidden")) return;
      var content = modal.querySelector(".modal-content");
      if(!content) return;

      var btn = content.querySelector("#xmasToggleBtn");
      if(!btn){
        var row = document.createElement("div");
        row.className = "settings-row";
        row.innerHTML =
          '<div><strong>Christmas theme</strong><div class="settings-sub" id="xmasToggleSub"></div></div>' +
          '<button type="button" id="xmasToggleBtn" class="settings-btn"></button>';
        var actions = content.querySelector(".modal-actions");
        content.insertBefore(row, actions || null);
        btn = row.querySelector("#xmasToggleBtn");
        btn.onclick = function(){ setWanted(!enabled); inject(); };
      }
      content.querySelector("#xmasToggleSub").textContent = enabled
        ? "Snow, Santa and lights are on (this device)"
        : "Off on this device";
      btn.textContent = enabled ? "Turn off" : "Turn on";
    }

    new MutationObserver(inject).observe(modal, { attributes: true, attributeFilter: ["class"] });
  }

  /* ==================================================
     START UP
  ================================================== */

  window.addEventListener("resize", function(){ if(enabled){ resize(); seedSnow(); } });

  document.addEventListener("visibilitychange", function(){
    if(!enabled || calm || !ctx) return;
    if(document.hidden){ cancelAnimationFrame(raf); raf = 0; }
    else if(!raf){ raf = requestAnimationFrame(frame); }
  });

  addSwitchToSettings();
  if(wanted()) start();

  // small hook for testing
  window.ChristmasTheme = { start: start, stop: stop, setWanted: setWanted, flySanta: flySanta, runElf: runElf, isOn: function(){ return enabled; }, art: { santa: santaSvg, elf: elfSvg, hat: hatSvg, canes: canesSvg, cap: capSvg, drift: driftSvg, lights: lightsSvg } };
})();
