/*
 * Prise de notes dans les labs.
 *
 * Ajoute une zone de réponse sous chaque question numérotée d'une page de lab.
 * Les réponses sont enregistrées dans le navigateur (localStorage), jamais
 * envoyées : rien ne quitte la machine de l'étudiant. Un export JSON (page ou
 * cours complet) permet de les conserver ou de les reprendre sur un autre
 * poste via l'import.
 */
(function () {
  "use strict";

  var FORMAT = "insa-cvl-sec-labs-notes";
  var VERSION = 1;
  var PREFIXE = FORMAT + ":v" + VERSION + ":";

  var contenu = document.querySelector(".markdown-body");
  if (!contenu) return;

  // Seules les pages de lab (« Lab 23-1 : ... ») sont concernées
  var titreLab = null;
  contenu.querySelectorAll("h1").forEach(function (h) {
    if (!titreLab && /^Lab\s/.test(h.textContent.trim())) titreLab = h;
  });
  if (!titreLab) return;

  var chemin = window.location.pathname;
  var cours = chemin.split("/").filter(Boolean)[0] || "";
  var cle = PREFIXE + chemin;

  // --- Stockage -------------------------------------------------------------

  var stockageOk = (function () {
    try {
      var t = PREFIXE + "test";
      localStorage.setItem(t, "1");
      localStorage.removeItem(t);
      return true;
    } catch (e) {
      return false;
    }
  })();

  function lire(k) {
    try {
      return JSON.parse(localStorage.getItem(k)) || null;
    } catch (e) {
      return null;
    }
  }

  function ecrire(k, valeur) {
    try {
      localStorage.setItem(k, JSON.stringify(valeur));
      return true;
    } catch (e) {
      return false;
    }
  }

  function maintenant() {
    return new Date().toISOString();
  }

  var dureeMatch = titreLab.textContent.match(/\[(\d+)\s*min\]/);
  var page = lire(cle) || {};
  page.path = chemin;
  page.url = window.location.origin + chemin;
  page.course = cours;
  page.title = titreLab.textContent.trim();
  page.duration_min = dureeMatch ? parseInt(dureeMatch[1], 10) : null;
  page.answers = page.answers || {};
  page.notes = page.notes || { text: "", updated: null };

  // --- Interface ------------------------------------------------------------

  var etat = document.createElement("span");
  etat.className = "notes-etat";

  function signaler(message, erreur) {
    etat.textContent = message;
    etat.classList.toggle("notes-erreur", !!erreur);
  }

  var enAttente = null;
  function enregistrer() {
    clearTimeout(enAttente);
    enAttente = setTimeout(function () {
      if (!stockageOk) return;
      if (ecrire(cle, page)) {
        signaler("Enregistré dans ce navigateur à " + new Date().toLocaleTimeString("fr-FR"));
      } else {
        signaler("Échec de l'enregistrement (stockage plein ?) : exportez vos réponses.", true);
      }
    }, 400);
  }

  function ajuster(zone) {
    zone.style.height = "auto";
    zone.style.height = zone.scrollHeight + 2 + "px";
  }

  function creerZone(valeur, libelle, surSaisie) {
    var bloc = document.createElement("div");
    bloc.className = "notes-bloc";
    var etiquette = document.createElement("label");
    etiquette.textContent = libelle;
    var zone = document.createElement("textarea");
    zone.className = "notes-zone";
    zone.rows = 3;
    zone.value = valeur || "";
    zone.placeholder = "Votre réponse, vos observations, les commandes utilisées...";
    zone.addEventListener("input", function () {
      ajuster(zone);
      surSaisie(zone.value);
      enregistrer();
    });
    etiquette.appendChild(zone);
    bloc.appendChild(etiquette);
    setTimeout(function () { ajuster(zone); }, 0);
    return { bloc: bloc, zone: zone };
  }

  // Texte d'une question, sans ses aides ni ses solutions
  function texteQuestion(li) {
    var copie = li.cloneNode(true);
    copie.querySelectorAll("details, .notes-bloc, ol, ul, pre").forEach(function (n) { n.remove(); });
    return copie.textContent.replace(/\s+/g, " ").trim();
  }

  // Questions : éléments des listes numérotées de premier niveau, rattachés à leur section
  var zones = {};
  var section = { id: "debut", titre: "" };
  Array.prototype.forEach.call(contenu.children, function (el) {
    if (el.tagName === "H2" || el.tagName === "H3") {
      section = { id: el.id || el.textContent.trim(), titre: el.textContent.trim() };
      return;
    }
    if (el.tagName !== "OL") return;
    var debut = parseInt(el.getAttribute("start") || "1", 10);
    Array.prototype.forEach.call(el.children, function (li, i) {
      if (li.tagName !== "LI") return;
      var numero = debut + i;
      var id = section.id + "/" + numero;
      var existante = page.answers[id] || {};
      var entree = {
        id: id,
        section: section.titre,
        number: numero,
        question: texteQuestion(li),
        answer: existante.answer || "",
        updated: existante.updated || null
      };
      page.answers[id] = entree;
      var z = creerZone(entree.answer, "Ma réponse", function (v) {
        entree.answer = v;
        entree.updated = maintenant();
      });
      zones[id] = z.zone;
      li.appendChild(z.bloc);
    });
  });

  // Notes libres en fin de page
  var titreNotes = document.createElement("h2");
  titreNotes.textContent = "Mes notes";
  var zNotes = creerZone(page.notes.text, "Notes libres sur ce lab", function (v) {
    page.notes.text = v;
    page.notes.updated = maintenant();
  });
  zones.__notes = zNotes.zone;
  // Avant la navigation « Précédent / Suivant » (dernier <hr>), qui doit rester en bas de page
  var hrs = contenu.querySelectorAll(":scope > hr");
  var navigation = hrs.length ? hrs[hrs.length - 1] : null;
  var apres = navigation && navigation.nextElementSibling;
  if (!apres || !apres.querySelector("a")) navigation = null;
  contenu.insertBefore(titreNotes, navigation);
  contenu.insertBefore(zNotes.bloc, navigation);

  // --- Export / import --------------------------------------------------------

  function pagesDuCours() {
    var pages = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k.indexOf(PREFIXE) !== 0) continue;
      var p = lire(k);
      if (p && p.course === cours) pages.push(p);
    }
    pages.sort(function (a, b) {
      return a.path.localeCompare(b.path, "fr", { numeric: true });
    });
    return pages;
  }

  function versExport(p) {
    var reponses = Object.keys(p.answers || {}).map(function (k) { return p.answers[k]; });
    reponses.sort(function (a, b) {
      return a.id.localeCompare(b.id, "fr", { numeric: true });
    });
    return {
      path: p.path,
      url: p.url,
      title: p.title,
      duration_min: p.duration_min,
      answers: reponses,
      notes: p.notes
    };
  }

  function telecharger(pages, portee) {
    var donnees = {
      format: FORMAT,
      version: VERSION,
      exported: maintenant(),
      site: window.location.origin,
      course: cours,
      scope: portee,
      user_agent: navigator.userAgent,
      pages: pages.map(versExport)
    };
    var d = new Date();
    var horo = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0") +
      "-" + String(d.getHours()).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0");
    var nom = "notes-" + cours + "-" +
      (portee === "page" ? chemin.split("/").pop().replace(/\.html$/, "") : "cours") + "-" + horo + ".json";
    var blob = new Blob([JSON.stringify(donnees, null, 2)], { type: "application/json" });
    var lien = document.createElement("a");
    lien.href = URL.createObjectURL(blob);
    lien.download = nom;
    document.body.appendChild(lien);
    lien.click();
    setTimeout(function () { URL.revokeObjectURL(lien.href); lien.remove(); }, 1000);
    signaler("Exporté : " + nom);
  }

  // Fusion : pour chaque réponse, la version la plus récente l'emporte
  function plusRecent(a, b) {
    return (a && a.updated ? a.updated : "") >= (b && b.updated ? b.updated : "");
  }

  function importer(fichier) {
    var lecteur = new FileReader();
    lecteur.onload = function () {
      var donnees;
      try {
        donnees = JSON.parse(lecteur.result);
      } catch (e) {
        signaler("Import impossible : fichier JSON invalide.", true);
        return;
      }
      if (!donnees || donnees.format !== FORMAT || !Array.isArray(donnees.pages)) {
        signaler("Import impossible : ce fichier n'est pas un export de notes des labs.", true);
        return;
      }
      var nbPages = 0, nbReponses = 0;
      donnees.pages.forEach(function (p) {
        if (!p || !p.path) return;
        var k = PREFIXE + p.path;
        var locale = lire(k) || { path: p.path, answers: {}, notes: { text: "", updated: null } };
        locale.url = locale.url || p.url;
        locale.title = locale.title || p.title;
        locale.course = locale.course || donnees.course;
        locale.duration_min = locale.duration_min || p.duration_min || null;
        locale.answers = locale.answers || {};
        (p.answers || []).forEach(function (r) {
          if (!r || !r.id) return;
          if (!locale.answers[r.id] || !plusRecent(locale.answers[r.id], r)) {
            locale.answers[r.id] = r;
            nbReponses++;
          }
        });
        if (p.notes && p.notes.text && !plusRecent(locale.notes, p.notes)) locale.notes = p.notes;
        if (ecrire(k, locale)) nbPages++;
      });
      // Rafraîchit la page en cours
      var maj = lire(cle);
      if (maj) {
        Object.keys(zones).forEach(function (id) {
          if (id === "__notes") {
            page.notes = maj.notes || page.notes;
            zones.__notes.value = page.notes.text || "";
          } else if (maj.answers[id]) {
            page.answers[id].answer = maj.answers[id].answer;
            page.answers[id].updated = maj.answers[id].updated;
            zones[id].value = maj.answers[id].answer || "";
          }
          ajuster(zones[id]);
        });
      }
      signaler("Import terminé : " + nbPages + " page(s), " + nbReponses + " réponse(s) mise(s) à jour.");
    };
    lecteur.readAsText(fichier);
  }

  function bouton(texte, action) {
    var b = document.createElement("button");
    b.type = "button";
    b.textContent = texte;
    b.addEventListener("click", action);
    return b;
  }

  var barre = document.createElement("div");
  barre.className = "notes-barre";
  var choix = document.createElement("input");
  choix.type = "file";
  choix.accept = "application/json,.json";
  choix.hidden = true;
  choix.addEventListener("change", function () {
    if (choix.files[0]) importer(choix.files[0]);
    choix.value = "";
  });

  barre.appendChild(bouton("Exporter cette page", function () {
    ecrire(cle, page);
    telecharger([page], "page");
  }));
  barre.appendChild(bouton("Exporter tout le cours", function () {
    ecrire(cle, page);
    telecharger(pagesDuCours(), "course");
  }));
  barre.appendChild(bouton("Importer", function () { choix.click(); }));
  barre.appendChild(bouton("Effacer cette page", function () {
    if (!window.confirm("Effacer toutes vos réponses de cette page ? Pensez à exporter avant.")) return;
    try { localStorage.removeItem(cle); } catch (e) { /* stockage indisponible */ }
    Object.keys(zones).forEach(function (id) {
      zones[id].value = "";
      ajuster(zones[id]);
      if (id === "__notes") page.notes = { text: "", updated: null };
      else { page.answers[id].answer = ""; page.answers[id].updated = null; }
    });
    signaler("Réponses de cette page effacées.");
  }));
  barre.appendChild(choix);
  barre.appendChild(etat);
  titreLab.insertAdjacentElement("afterend", barre);

  if (stockageOk) {
    signaler("Vos réponses sont enregistrées dans ce navigateur uniquement : exportez-les en fin de séance.");
  } else {
    signaler("Stockage du navigateur indisponible (navigation privée ?) : vos réponses ne seront pas conservées, exportez-les avant de quitter.", true);
  }
})();
