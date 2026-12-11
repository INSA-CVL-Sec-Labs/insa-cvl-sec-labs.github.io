/*
 * Encadrés des blocs repliables, selon leur intitulé (<summary>) :
 * « Astuce », « Aide » en bleu ; « Solution » en vert ; les autres en gris.
 * Chaque bloc <pre> reçoit une icône pour copier son contenu.
 * Les labs « (optionnel) » sont grisés dans les listes.
 */
(function () {
  "use strict";

  document.querySelectorAll(".markdown-body details").forEach(function (d) {
    var resume = d.querySelector("summary");
    var intitule = resume ? resume.textContent.trim() : "";
    d.classList.add("encadre");
    if (/^solution/i.test(intitule)) d.classList.add("encadre-solution");
    else if (/^(astuce|aide|indice)/i.test(intitule)) d.classList.add("encadre-astuce");
  });

  // Labs optionnels grisés dans les listes (accueil des cours)
  document.querySelectorAll(".markdown-body li > a").forEach(function (a) {
    if (/\(optionnel\)/i.test(a.textContent)) a.parentNode.classList.add("lab-optionnel");
  });

  // --- Copie des blocs <pre> ---------------------------------------------------

  var ICONE_COPIER = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25Z"/><path fill="currentColor" d="M5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"/></svg>';
  var ICONE_COPIE = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"/></svg>';

  // Contenu du bloc, sans l'indentation commune due à la mise en page Markdown
  function texteBloc(pre) {
    var lignes = pre.textContent.replace(/ /g, " ").split("\n");
    while (lignes.length && !lignes[0].trim()) lignes.shift();
    while (lignes.length && !lignes[lignes.length - 1].trim()) lignes.pop();
    var retraits = lignes.filter(function (l) { return l.trim(); }).map(function (l) {
      return l.match(/^[ \t]*/)[0].length;
    });
    var retrait = retraits.length ? Math.min.apply(null, retraits) : 0;
    return lignes.map(function (l) { return l.slice(retrait).replace(/\s+$/, ""); }).join("\n");
  }

  function copier(texte) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(texte);
    return new Promise(function (ok, echec) {
      var zone = document.createElement("textarea");
      zone.value = texte;
      zone.style.position = "fixed";
      zone.style.opacity = "0";
      document.body.appendChild(zone);
      zone.select();
      try {
        if (document.execCommand("copy")) ok(); else echec();
      } catch (e) {
        echec(e);
      }
      zone.remove();
    });
  }

  document.querySelectorAll(".markdown-body pre").forEach(function (pre) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "bouton-copier";
    b.title = "Copier";
    b.setAttribute("aria-label", "Copier le contenu du bloc");
    b.innerHTML = ICONE_COPIER;
    var minuterie = null;
    b.addEventListener("click", function () {
      copier(texteBloc(pre)).then(function () {
        b.innerHTML = ICONE_COPIE;
        b.classList.add("copie");
        b.title = "Copié";
      }, function () {
        b.title = "Échec de la copie";
      });
      clearTimeout(minuterie);
      minuterie = setTimeout(function () {
        b.innerHTML = ICONE_COPIER;
        b.classList.remove("copie");
        b.title = "Copier";
      }, 1500);
    });
    pre.classList.add("avec-copie");
    pre.appendChild(b);
  });
})();
