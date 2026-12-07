/*
 * Prise de notes dans les labs.
 *
 * Page de lab : ajoute une zone de réponse sous chaque question numérotée et
 * une zone de notes libres. Accueil d'un cours : affiche la durée totale des
 * labs et propose l'export / l'import de toutes les notes du cours.
 *
 * Les réponses sont enregistrées dans le navigateur (localStorage), jamais
 * envoyées : rien ne quitte la machine de l'étudiant. L'export JSON permet de
 * les conserver ou de les reprendre sur un autre poste via l'import.
 */
(function () {
  "use strict";

  var FORMAT = "insa-cvl-sec-labs-notes";
  var VERSION = 1;
  var PREFIXE = FORMAT + ":v" + VERSION + ":";

  var contenu = document.querySelector(".markdown-body");
  if (!contenu) return;

  // Type de page et cours, fournis par _layouts/default.html
  var typePage = contenu.getAttribute("data-page");
  var cours = contenu.getAttribute("data-course") || window.location.pathname.split("/").filter(Boolean)[0] || "";
  if (typePage !== "lab" && typePage !== "accueil") return;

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

  function effacer(k) {
    try {
      localStorage.removeItem(k);
    } catch (e) { /* stockage indisponible */ }
  }

  function maintenant() {
    return new Date().toISOString();
  }

  function clesDuCours() {
    var cles = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k.indexOf(PREFIXE) !== 0) continue;
        var p = lire(k);
        if (p && p.course === cours) cles.push(k);
      }
    } catch (e) { /* stockage indisponible */ }
    return cles;
  }

  function pagesDuCours() {
    return clesDuCours().map(lire).filter(Boolean).sort(function (a, b) {
      return a.path.localeCompare(b.path, "fr", { numeric: true });
    });
  }

  function nbReponses(p) {
    return Object.keys((p && p.answers) || {}).filter(function (id) {
      return p.answers[id] && p.answers[id].answer && p.answers[id].answer.trim();
    }).length + (p && p.notes && p.notes.text && p.notes.text.trim() ? 1 : 0);
  }

  // --- Barre d'outils ---------------------------------------------------------

  var etat = document.createElement("span");
  etat.className = "notes-etat";

  function signaler(message, erreur) {
    etat.textContent = message;
    etat.classList.toggle("notes-erreur", !!erreur);
  }

  function bouton(texte, action) {
    var b = document.createElement("button");
    b.type = "button";
    b.textContent = texte;
    b.addEventListener("click", action);
    return b;
  }

  function barreOutils(boutons, apresImport) {
    var barre = document.createElement("div");
    barre.className = "notes-barre";
    var choix = document.createElement("input");
    choix.type = "file";
    choix.accept = "application/json,.json";
    choix.hidden = true;
    choix.addEventListener("change", function () {
      if (choix.files[0]) importer(choix.files[0], apresImport);
      choix.value = "";
    });
    boutons.forEach(function (b) {
      barre.appendChild(b === "importer" ? bouton("Importer", function () { choix.click(); }) : b);
    });
    barre.appendChild(choix);
    barre.appendChild(etat);
    return barre;
  }

  // --- Export / import --------------------------------------------------------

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

  function telecharger(pages, portee, nomPage) {
    if (!pages.length) {
      signaler("Aucune réponse enregistrée pour ce cours dans ce navigateur.", true);
      return;
    }
    var donnees = {
      format: FORMAT,
      version: VERSION,
      exported: maintenant(),
      site: window.location.origin,
      course: cours,
      course_title: contenu.getAttribute("data-course-title") || "",
      scope: portee,
      user_agent: navigator.userAgent,
      pages: pages.map(versExport)
    };
    var d = new Date();
    var horo = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0") +
      "-" + String(d.getHours()).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0");
    var nom = "notes-" + cours + "-" + (portee === "page" ? nomPage : "cours") + "-" + horo + ".json";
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

  function importer(fichier, apresImport) {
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
      var nbPages = 0, nbMaj = 0;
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
            nbMaj++;
          }
        });
        if (p.notes && p.notes.text && !plusRecent(locale.notes, p.notes)) locale.notes = p.notes;
        if (ecrire(k, locale)) nbPages++;
      });
      if (apresImport) apresImport();
      signaler("Import terminé : " + nbPages + " page(s), " + nbMaj + " réponse(s) mise(s) à jour.");
    };
    lecteur.readAsText(fichier);
  }

  function messageAccueil(texte) {
    if (stockageOk) signaler(texte);
    else signaler("Stockage du navigateur indisponible (navigation privée ?) : vos réponses ne seront pas conservées, exportez-les avant de quitter.", true);
  }

  // --- Durées -----------------------------------------------------------------

  function formaterDuree(min) {
    var h = Math.floor(min / 60), m = min % 60;
    if (!h) return m + " min";
    return h + " h" + (m ? " " + String(m).padStart(2, "0") : "");
  }

  function dureeDe(texte) {
    var m = texte.match(/\[(\d+)\s*min\]/);
    return m ? parseInt(m[1], 10) : 0;
  }

  // ===========================================================================
  // Accueil d'un cours
  // ===========================================================================

  function accueil() {
    var titre = contenu.querySelector("h1:not(.titre-cours)");
    var liens = [];
    var total = 0, optionnel = 0;

    // Sous-total par section (titres h2 suivis de leur liste de labs)
    Array.prototype.forEach.call(contenu.querySelectorAll("h2"), function (h2) {
      var somme = 0, el = h2.nextElementSibling;
      while (el && !/^H[12]$/.test(el.tagName)) {
        el.querySelectorAll("a").forEach(function (a) {
          var d = dureeDe(a.textContent);
          if (!d) return;
          somme += d;
          total += d;
          if (/optionnel/i.test(a.textContent)) optionnel += d;
          liens.push(a);
        });
        el = el.nextElementSibling;
      }
      if (somme) {
        var s = document.createElement("span");
        s.className = "duree-section";
        s.textContent = formaterDuree(somme);
        h2.appendChild(s);
      }
    });

    if (total && titre) {
      var p = document.createElement("p");
      p.className = "duree-totale";
      p.innerHTML = "<strong>Durée totale des labs : " + formaterDuree(total) + "</strong>" +
        (optionnel ? " (dont " + formaterDuree(optionnel) + " de labs optionnels)" : "");
      titre.insertAdjacentElement("afterend", p);
    }

    // Nombre de réponses déjà saisies pour chaque lab
    function marquer() {
      liens.forEach(function (a) {
        var ancien = a.parentNode.querySelector(".notes-compte");
        if (ancien) ancien.remove();
        var n = nbReponses(lire(PREFIXE + a.pathname));
        if (!n) return;
        var b = document.createElement("span");
        b.className = "notes-compte";
        b.textContent = "✎ " + n + (n > 1 ? " réponses" : " réponse");
        a.insertAdjacentElement("afterend", b);
      });
    }
    marquer();

    var barre = barreOutils([
      bouton("Exporter tout le cours", function () { telecharger(pagesDuCours(), "course"); }),
      "importer",
      bouton("Effacer tout le cours", function () {
        if (!window.confirm("Effacer toutes vos réponses de ce cours ? Pensez à exporter avant.")) return;
        clesDuCours().forEach(effacer);
        marquer();
        signaler("Réponses du cours effacées.");
      })
    ], marquer);
    var ancre = contenu.querySelector(".duree-totale") || titre;
    if (ancre) ancre.insertAdjacentElement("afterend", barre);
    else contenu.insertBefore(barre, contenu.firstChild);

    var pages = pagesDuCours();
    messageAccueil(pages.length
      ? "Réponses enregistrées dans ce navigateur pour " + pages.length + " lab(s) : exportez-les régulièrement."
      : "Vos réponses aux labs sont enregistrées dans ce navigateur uniquement : exportez-les en fin de séance.");
  }

  // ===========================================================================
  // Page de lab
  // ===========================================================================

  function lab() {
    var titreLab = null;
    contenu.querySelectorAll("h1").forEach(function (h) {
      if (!titreLab && /^Lab\s/.test(h.textContent.trim())) titreLab = h;
    });
    if (!titreLab) return;

    var chemin = window.location.pathname;
    var cle = PREFIXE + chemin;

    var page = lire(cle) || {};
    page.path = chemin;
    page.url = window.location.origin + chemin;
    page.course = cours;
    page.title = titreLab.textContent.trim();
    page.duration_min = dureeDe(page.title) || null;
    page.answers = page.answers || {};
    page.notes = page.notes || { text: "", updated: null };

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

    // Notes libres, avant la navigation de bas de page (dernier <hr> suivi de liens)
    var titreNotes = document.createElement("h2");
    titreNotes.textContent = "Mes notes";
    var zNotes = creerZone(page.notes.text, "Notes libres sur ce lab", function (v) {
      page.notes.text = v;
      page.notes.updated = maintenant();
    });
    zones.__notes = zNotes.zone;
    var hrs = contenu.querySelectorAll(":scope > hr");
    var navigation = hrs.length ? hrs[hrs.length - 1] : null;
    var apres = navigation && navigation.nextElementSibling;
    if (!apres || !apres.querySelector("a")) navigation = null;
    contenu.insertBefore(titreNotes, navigation);
    contenu.insertBefore(zNotes.bloc, navigation);

    // Après un import, recharge les réponses de la page en cours
    function rafraichir() {
      var maj = lire(cle);
      if (!maj) return;
      Object.keys(zones).forEach(function (id) {
        if (id === "__notes") {
          page.notes = maj.notes || page.notes;
          zones.__notes.value = page.notes.text || "";
        } else if (maj.answers && maj.answers[id]) {
          page.answers[id].answer = maj.answers[id].answer;
          page.answers[id].updated = maj.answers[id].updated;
          zones[id].value = maj.answers[id].answer || "";
        }
        ajuster(zones[id]);
      });
    }

    var barre = barreOutils([
      bouton("Exporter cette page", function () {
        ecrire(cle, page);
        telecharger([page], "page", chemin.split("/").pop().replace(/\.html$/, ""));
      }),
      bouton("Exporter tout le cours", function () {
        ecrire(cle, page);
        telecharger(pagesDuCours(), "course");
      }),
      "importer",
      bouton("Effacer cette page", function () {
        if (!window.confirm("Effacer toutes vos réponses de cette page ? Pensez à exporter avant.")) return;
        effacer(cle);
        Object.keys(zones).forEach(function (id) {
          zones[id].value = "";
          ajuster(zones[id]);
          if (id === "__notes") page.notes = { text: "", updated: null };
          else { page.answers[id].answer = ""; page.answers[id].updated = null; }
        });
        signaler("Réponses de cette page effacées.");
      })
    ], rafraichir);
    titreLab.insertAdjacentElement("afterend", barre);

    messageAccueil("Vos réponses sont enregistrées dans ce navigateur uniquement : exportez-les en fin de séance.");
  }

  if (typePage === "accueil") accueil();
  else lab();
})();
