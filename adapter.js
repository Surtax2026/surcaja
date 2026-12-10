/* SurCaja web: adaptador Firebase que entrega a la app la misma interfaz que usaba dentro de Claude
   (claude.use("db" | "user" | "downloads")), más inicio de sesión y roles. */
(function(){
  "use strict";
  var cfg = window.SURCAJA_FIREBASE;
  firebase.initializeApp(cfg);
  var auth = firebase.auth(), fs = firebase.firestore();
  /* Redes móviles o con proxy: detecta solo si conviene "long polling" para no quedarse pegado conectando */
  try { fs.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) {}
  try { fs.enablePersistence({ synchronizeTabs: true }).catch(function(){}); } catch (e) {}
  var perfil = null, listo, resolver;
  listo = new Promise(function(r){ resolver = r; });

  var css = document.createElement("style");
  css.textContent = "#sx-login{position:fixed;inset:0;z-index:50;background:var(--bg,#f5f3f7);display:flex;align-items:center;justify-content:center;padding:16px}"+
    "#sx-login .box{background:var(--surface,#fff);border:1px solid var(--line,#ddd);border-radius:16px;padding:24px;width:100%;max-width:380px;display:grid;gap:12px;font:16px/1.5 system-ui,sans-serif;color:var(--ink,#222)}"+
    "#sx-login h1{margin:0;font-size:26px}#sx-login p{margin:0;color:var(--muted,#666);font-size:15px}"+
    "#sx-login label{display:grid;gap:4px;font-size:14px;font-weight:600}#sx-login input{font-size:17px;padding:11px 12px;border:1px solid var(--line,#ccc);border-radius:10px;background:var(--bg,#fff);color:var(--ink,#222)}"+
    "#sx-login button{font:700 16px system-ui,sans-serif;border:0;border-radius:10px;padding:12px;cursor:pointer;background:var(--plum,#5b2a6e);color:#fff}"+
    "#sx-login button.sec{background:transparent;color:var(--plum,#5b2a6e);border:1px solid var(--line,#ccc)}#sx-login .msg{min-height:20px;color:#a3312f;font-size:14px}"+
    "#sx-salir{position:fixed;right:max(12px,env(safe-area-inset-right,0px));bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:40;font:600 13px system-ui,sans-serif;border:1px solid var(--line,#ccc);background:var(--surface,#fff);color:var(--muted,#555);border-radius:999px;padding:6px 12px;cursor:pointer}";
  document.head.appendChild(css);

  function pantalla(html){
    var d = document.getElementById("sx-login");
    if(!d){ d = document.createElement("div"); d.id = "sx-login"; document.body.appendChild(d); }
    d.innerHTML = '<div class="box">'+html+'</div>'; d.hidden = false; return d;
  }
  function ocultar(){ var d = document.getElementById("sx-login"); if(d) d.hidden = true; }
  function msg(t){ var m = document.querySelector("#sx-login .msg"); if(m) m.textContent = t; }
  function errTxt(e){
    var c = e && e.code || "";
    if(/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return "Correo o clave incorrectos.";
    if(/email-already-in-use/.test(c)) return "Ese correo ya tiene cuenta: usa Ingresar.";
    if(/weak-password/.test(c)) return "La clave debe tener al menos 6 caracteres.";
    if(/invalid-email/.test(c)) return "Revisa el correo.";
    if(/missing-password/.test(c)) return "Escribe una clave (mínimo 6 caracteres).";
    if(/missing-email/.test(c)) return "Escribe tu correo.";
    if(/too-many-requests/.test(c)) return "Demasiados intentos. Espera unos minutos y vuelve a intentar.";
    if(/network/.test(c)) return "Sin conexión a internet.";
    return "No se pudo completar ("+(c||"error")+"). Intenta de nuevo.";
  }
  function login(){
    var d = pantalla('<h1>SurCaja</h1><p>Ingresa con tu correo y tu clave.</p>'+
      '<label for="sx-mail">Correo<input id="sx-mail" type="email" autocomplete="username" inputmode="email"></label>'+
      '<label for="sx-pass">Clave<input id="sx-pass" type="password" autocomplete="current-password"></label>'+
      '<div class="msg" role="alert"></div><button type="button" id="sx-in">Ingresar</button>'+
      '<button type="button" class="sec" id="sx-new">Crear mi cuenta</button><button type="button" class="sec" id="sx-olv">Olvidé mi clave</button>');
    var mail = function(){ return d.querySelector("#sx-mail").value.trim(); }, pass = function(){ return d.querySelector("#sx-pass").value; };
    d.querySelector("#sx-in").onclick = function(){ msg(""); auth.signInWithEmailAndPassword(mail(), pass()).catch(function(e){ msg(errTxt(e)); }); };
    d.querySelector("#sx-new").onclick = function(){ msg(""); auth.createUserWithEmailAndPassword(mail(), pass()).catch(function(e){ msg(errTxt(e)); }); };
    d.querySelector("#sx-olv").onclick = function(){ if(!mail()){ msg("Escribe tu correo primero."); return; }
      auth.sendPasswordResetEmail(mail()).then(function(){ msg("Si ese correo tiene cuenta en SurCaja, te llegará un correo para cambiar la clave (revisa también no deseado). Si aún no tienes cuenta, usa Crear mi cuenta."); }).catch(function(e){ msg(errTxt(e)); }); };
    d.querySelector("#sx-pass").onkeydown = function(ev){ if(ev.key === "Enter") d.querySelector("#sx-in").click(); };
  }
  function pendiente(email){
    var d = pantalla('<h1>Cuenta creada</h1><p>Tu cuenta <b>'+String(email).replace(/[<>&]/g,"")+'</b> está lista. Pídele a la administradora del salón que te habilite y vuelve a entrar.</p>'+
      '<button type="button" id="sx-re">Ya me habilitaron</button><button type="button" class="sec" id="sx-out">Salir</button>');
    d.querySelector("#sx-re").onclick = function(){ location.reload(); };
    d.querySelector("#sx-out").onclick = function(){ auth.signOut(); };
  }
  auth.onAuthStateChanged(function(u){
    if(!u){ perfil = null; login(); return; }
    var ref = fs.collection("usuarios").doc(u.uid);
    var tLento = setTimeout(function(){ if(perfil) return;
      var d = pantalla('<h1>SurCaja</h1><p>La conexión está lenta y SurCaja sigue intentando cargar tu cuenta.</p>'+
        '<button type="button" id="sx-re2">Volver a intentar</button><button type="button" class="sec" id="sx-cache">Limpiar memoria y entrar</button>'+
        '<p style="font-size:13px">"Limpiar memoria" no borra ningún registro: solo vuelve a descargar los datos.</p>');
      d.querySelector("#sx-re2").onclick = function(){ location.reload(); };
      d.querySelector("#sx-cache").onclick = function(){ fs.terminate().then(function(){ return fs.clearPersistence(); }).catch(function(){}).then(function(){ location.reload(); }); };
    }, 8000);
    /* Primero la copia guardada en el equipo (instantánea); si no hay, al servidor */
    ref.get({ source: "cache" }).then(function(s){ return s.exists ? s : ref.get(); }, function(){ return ref.get(); }).then(function(s){
      if(s.exists) return s.data();
      // Las reglas solo aceptan rol admin para los correos autorizados; si lo rechazan, queda pendiente.
      var base = { email: (u.email||"").toLowerCase(), creado: new Date().toISOString() };
      var adm = Object.assign({ rol: "admin" }, base), pen = Object.assign({ rol: "pendiente" }, base);
      return ref.set(adm).then(function(){ return adm; }, function(){ return ref.set(pen).then(function(){ return pen; }); });
    }).then(function(p){
      if(!p || p.rol === "pendiente" || !p.rol){ pendiente(u.email); return; }
      perfil = Object.assign({ uid: u.uid }, p); ocultar();
      if(!document.getElementById("sx-salir")){ var b = document.createElement("button"); b.id = "sx-salir"; b.type = "button";
        b.textContent = "Salir ("+(u.email||"")+")"; b.onclick = function(){ auth.signOut().then(function(){ location.reload(); }); }; document.body.appendChild(b); }
      clearTimeout(tLento); resolver();
      if(perfil.rol!=="pendiente") ref.get({ source: "server" }).then(function(s2){ if(s2.exists){ var n = s2.data(); if(n.rol !== perfil.rol || n.profId !== perfil.profId) location.reload(); } }).catch(function(){});
    }).catch(function(e){ clearTimeout(tLento); console.warn(e); pantalla('<h1>SurCaja</h1><p>No se pudo cargar tu cuenta. Revisa tu conexión y recarga.</p>'); });
  });

  var user = {
    canEdit: function(){ return Promise.resolve(!!perfil && perfil.rol === "admin"); },
    isOwner: function(){ return !!perfil && perfil.rol === "admin"; },
    rol: function(){ return perfil ? perfil.rol : null; },
    profId: function(){ return perfil && perfil.rol === "profesional" ? (perfil.profId || null) : null; },
    id: function(){ return Promise.resolve(perfil ? perfil.uid : null); },
    me: function(){ return Promise.resolve({ id: perfil && perfil.uid, name: perfil && perfil.email }); }
  };
  var downloads = { save: function(o){
    var data = o.data, blob = data instanceof Blob ? data : new Blob([data], { type: typeof data === "string" ? "text/html;charset=utf-8" : "application/octet-stream" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = o.filename || "archivo"; document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1500); return Promise.resolve();
  } };
  window.claude = { use: function(n){ return listo.then(function(){ return ({ db: fs, user: user, downloads: downloads })[n] || null; }); } };
  window.__sxAuth = auth; window.__sxFs = fs;
})();
/* Aviso de version nueva: compara version.txt al abrir y cada 2 minutos; si cambió, ofrece actualizar. */
(function(){
  var URLV = "version.txt", v0 = null, mostrado = false;
  function leer(){ return fetch(URLV + "?t=" + Date.now(), { cache: "no-store" }).then(function(r){ return r.ok ? r.text() : null; }).then(function(t){ return t ? t.trim() : null; }).catch(function(){ return null; }); }
  function aviso(){
    if (mostrado || !document.body) return; mostrado = true;
    var b = document.createElement("button"); b.type = "button"; b.id = "sx-actualizar";
    b.setAttribute("aria-label", "Hay una versi\u00f3n nueva de SurCaja. Toca para actualizar");
    b.innerHTML = '<span style="font-size:18px;line-height:1">&#x21bb;</span><span><b style="display:block">Hay una versi&oacute;n nueva</b>Toca para actualizar</span>';
    b.style.cssText = "position:fixed;left:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:9999;display:flex;gap:10px;align-items:center;text-align:left;" +
      "background:#06213C;color:#fff;border:0;border-radius:12px;padding:10px 16px;font:14px/1.3 system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:pointer";
    b.onclick = function(){ location.reload(); };
    document.body.appendChild(b);
  }
  function revisar(){ leer().then(function(v){ if (!v) return; if (v0 === null) { v0 = v; return; } if (v !== v0) aviso(); }); }
  revisar(); setInterval(revisar, 120000);
  document.addEventListener("visibilitychange", function(){ if (!document.hidden) revisar(); });
})();
