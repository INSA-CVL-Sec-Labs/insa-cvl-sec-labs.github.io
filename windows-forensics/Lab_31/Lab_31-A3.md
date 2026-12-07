Lab 31-A3 : Chasse en mémoire [40 min]
===

## Objectifs
* Croiser plusieurs sources d'information sur les processus (`windows.malware.psxview`, `windows.malware.hollowprocesses`)
* Trier les résultats de `windows.malware.malfind` entre faux positifs et injections
* Écrire une règle YARA simple et l'appliquer à la mémoire des processus (`windows.vadyarascan`)
* Contrôler les services (`windows.svcscan`, `windows.malware.svcdiff`) et l'intégrité d'ETW (`windows.etwpatch`)

**Durée** : 40 minutes (hors téléchargement)

Les résultats de _Volatility_ sont écrits en CSV (`-r csv`) dans `C:\Demo\Memoire` (à créer au préalable) pour être explorés dans _Timeline Explorer_.

Ce lab compare deux copies mémoire, analysées avec _Volatility 3_ (version 2.28 ou ultérieure, commande `vol -f <copie> <plugin>`, voir [Lab 31-2](Lab_31-2.md)) :
* **votre** copie, réalisée comme au [Lab 31-2](Lab_31-2.md) : vous savez ce qui y est légitime ;
* une copie **publique** issue d'un cas d'entraînement, contenant une compromission réelle jouée en laboratoire : le cas [_The Stolen Szechuan Sauce_](https://dfirmadness.com/the-stolen-szechuan-sauce/) de _DFIR Madness_ (mémoire d'un poste _Windows 10_ et d'un contrôleur de domaine _Windows Server 2012_). À défaut, utiliser une image de [MemLabs](https://github.com/stuxnet999/MemLabs) (P. Abhiram Kumar, images _Windows 7_).

<details>
<summary>Précautions</summary>
<ul>
  <li>Une copie mémoire d'un système compromis contient du code malveillant (inerte tant qu'il n'est pas extrait et exécuté) : la manipuler dans la VM d'analyse, et ne pas exécuter les fichiers extraits avec <code>--dump</code> ; l'antivirus peut réagir aux extractions ;</li>
  <li>Les auteurs des cas publics demandent de citer la source et d'utiliser leurs liens d'origine ;</li>
  <li>Le cas <em>Szechuan Sauce</em> est un exercice complet dont les réponses sont publiées : ce lab n'en utilise que la mémoire, pour comparer les <em>plugins</em> avec votre propre copie.</li>
</ul>
</details>

## Préparation
1. Réaliser une nouvelle copie de votre VM ([Lab 31-2](Lab_31-2.md)) après avoir ouvert le bloc-notes avec un texte que vous saurez rechercher, par exemple `INSA-CVL-CHASSE-31`. Ne pas enregistrer le fichier.
2. Télécharger la copie mémoire du poste de travail (_Desktop_) du cas public, la décompresser et vérifier son empreinte avec celle publiée par l'auteur.
    <details>
    <summary>Solution</summary>
    <pre>
    Get-FileHash -Algorithm MD5 C:\Demo\Public\&lt;copie&gt;.mem
    vol -f C:\Demo\Public\&lt;copie&gt;.mem windows.info
    </pre>
    </details>
3. Installer le module YARA utilisé par _Volatility 3_ (`pip install yara-x` ou `pip install yara-python` dans l'environnement virtuel de _Volatility_).

## Croiser les sources : _psxview_
1. Lancer `windows.malware.psxview` sur les deux copies.
    <details>
    <summary>Solution</summary>
    <pre>
    vol -r csv -f memdump.raw windows.malware.psxview > C:\Demo\Memoire\psxview_vm.csv
    vol -r csv -f &lt;copie_publique&gt; windows.malware.psxview > C:\Demo\Memoire\psxview_public.csv
    </pre>
    </details>
2. Que signifient les colonnes (_pslist_, _psscan_, _thrdscan_, _csrss_) ? Sur votre copie, quels processus n'apparaissent pas dans toutes les sources ? S'agit-il de processus terminés (colonne _Exit Time_) ?
    <details>
    <summary>Astuce</summary>
    <code>pslist</code> parcourt la liste chaînée des processus actifs ; <code>psscan</code> recherche les structures <code>_EPROCESS</code> dans toute la mémoire (y compris processus terminés) ; <code>thrdscan</code> retrouve les processus par leurs <em>threads</em> ; <code>csrss</code> par les <em>handles</em> détenus par <code>csrss.exe</code>. Un processus absent de <code>pslist</code> mais actif ailleurs peut avoir été retiré de la liste par un <em>rootkit</em> (DKOM).
    </details>
3. Même question sur la copie publique. Un écart s'explique-t-il par un processus terminé ou par une dissimulation ?

## Processus évidés et injections
1. Lancer `windows.malware.hollowprocesses` sur les deux copies. Que compare ce _plugin_ (chemin du fichier associé au VAD de l'image, protection) ? Remonte-t-il des processus ?
    <details>
    <summary>Solution</summary>
    <pre>
    vol -r csv -f memdump.raw windows.malware.hollowprocesses > C:\Demo\Memoire\hollowprocesses_vm.csv
    vol -r csv -f &lt;copie_publique&gt; windows.malware.hollowprocesses > C:\Demo\Memoire\hollowprocesses_public.csv
    </pre>
    </details>
2. Lancer `windows.malware.malfind` sur les deux copies (sortie CSV pour comparer). Combien de zones sont remontées sur chacune ? Quels processus de votre copie sont des faux positifs connus ([Lab 31-27](Lab_31-27.md)) ?
    <details>
    <summary>Solution</summary>
    <pre>
    vol -r csv -f memdump.raw windows.malware.malfind > C:\Demo\Memoire\malfind_vm.csv
    vol -r csv -f &lt;copie_publique&gt; windows.malware.malfind > C:\Demo\Memoire\malfind_public.csv
    </pre>
    </details>
3. Sur la copie publique, établir pour chaque zone une grille de tri : nom et parent du processus attendus ([Lab 31-3](Lab_31-3.md)) ? Protection `PAGE_EXECUTE_READWRITE` ? En-tête `MZ` ou code exécutable dès le début ? Processus qui n'a aucune raison de compiler du code à la volée ? Quelles zones retenir ?
4. Pour un processus retenu, vérifier ses modules (`windows.malware.ldrmodules --pid`), sa ligne de commande (`windows.cmdline`) et ses connexions (`windows.netscan`, [Lab 31-28](Lab_31-28.md)). Les éléments se confirment-ils mutuellement ?

## YARA : rechercher un indicateur dans la mémoire des processus
1. Écrire une règle YARA qui recherche votre chaîne, en ASCII et en UTF-16 (`wide`), sans tenir compte de la casse.
    <details>
    <summary>Solution</summary>
    Fichier <code>C:\Demo\lab31.yar</code> :
    <pre>
    rule Lab31_Chaine_Test
    {
        meta:
            description = "Chaine saisie dans le bloc-notes avant la capture"
        strings:
            $s = "INSA-CVL-CHASSE-31" ascii wide nocase
        condition:
            $s
    }
    </pre>
    </details>
2. Appliquer la règle à la mémoire de tous les processus de votre copie, puis au seul bloc-notes. Dans quels processus la chaîne apparaît-elle ? Pourquoi éventuellement ailleurs que dans `notepad.exe` (`ctfmon`, `TextInputHost`, presse-papiers) ?
    <details>
    <summary>Solution</summary>
    <pre>
    vol -f memdump.raw windows.vadyarascan --yara-file C:\Demo\lab31.yar
    vol -f memdump.raw windows.vadyarascan --yara-file C:\Demo\lab31.yar --pid &lt;pid_notepad&gt;
    </pre>
    Pour une recherche ponctuelle : <code>--yara-string</code> ; <code>windows.vadregexscan --pattern</code> recherche une expression régulière.
    </details>
3. Sur la copie publique, appliquer une règle construite à partir d'un indicateur relevé à l'étape précédente (adresse IP distante vue par `windows.netscan`, nom de fichier vu par `windows.cmdline`). Dans quels autres processus l'indicateur apparaît-il ? Qu'apporte ce résultat pour délimiter la compromission ?
4. Pourquoi une règle fondée sur une seule chaîne produit-elle des faux positifs, et des faux négatifs si le code est chiffré ou compressé en mémoire ?

## Services et ETW
1. Lister les services présents en mémoire (`windows.svcscan`) sur les deux copies. Sur la copie publique, rechercher les services dont le binaire est hors de `C:\Windows\System32` ou `C:\Program Files`, ou dont le nom est inhabituel ; comparer avec l'état de référence de votre VM ([Lab 31-A1](Lab_31-A1.md)).
    <details>
    <summary>Solution</summary>
    <pre>
    vol -r csv -f &lt;copie_publique&gt; windows.svcscan > C:\Demo\Memoire\svcscan_public.csv
    vol -r csv -f memdump.raw windows.malware.svcdiff > C:\Demo\Memoire\svcdiff_vm.csv
    </pre>
    <code>windows.malware.svcdiff</code> compare la liste chaînée des services et un balayage de la mémoire (<em>Windows 10</em> 15063 et ultérieurs, 64 bits) : un service présent dans le balayage mais absent de la liste a pu être dissimulé.
    </details>
2. Lancer `windows.etwpatch` sur les deux copies. Quelles fonctions sont contrôlées (`EtwEventWrite`, `NtTraceEvent`...) ? Que signifierait une première instruction `RET` ou `JMP` ? Quelles sources de télémétrie seraient alors aveuglées (journaux .NET, PowerShell, EDR) ?
    <details>
    <summary>Solution</summary>
    <pre>
    vol -r csv -f memdump.raw windows.etwpatch > C:\Demo\Memoire\etwpatch_vm.csv
    vol -r csv -f &lt;copie_publique&gt; windows.etwpatch > C:\Demo\Memoire\etwpatch_public.csv
    </pre>
    </details>

## Nettoyage
Supprimer les fichiers éventuellement extraits (`--dump`) et les sorties CSV. Conserver ou supprimer la copie publique selon la suite du cours ; supprimer votre propre copie mémoire en fin de module (elle contient vos secrets de session).

## Analyse
1. Relier chaque _plugin_ à la technique ATT&CK qu'il aide à détecter : [T1055](https://attack.mitre.org/techniques/T1055/) _Process Injection_, [T1055.012](https://attack.mitre.org/techniques/T1055/012/) _Process Hollowing_, [T1620](https://attack.mitre.org/techniques/T1620/) _Reflective Code Loading_, [T1014](https://attack.mitre.org/techniques/T1014/) _Rootkit_, [T1543.003](https://attack.mitre.org/techniques/T1543/003/) _Windows Service_, [T1685](https://attack.mitre.org/techniques/T1685/) _Disable or Modify Tools_ (tactique _Defense Impairment_, TA0112 ; anciennement T1562.001 / T1562.006 dans les versions antérieures d'ATT&CK).
2. Combien des remontées de votre copie étaient des faux positifs ? Qu'est-ce qui distingue une injection confirmée d'une remontée isolée (convergence de plusieurs indices) ?
3. Quelles traces de la compromission la mémoire révèle-t-elle qui seraient absentes du disque, et inversement ?

---
<p style="text-align: center;">
    <span style="float: left;">
        <a href="Lab_31-A2.html">⬅️ Précédent</a>
    </span>
    <span style="float: right;">
        <a href="Lab_31-A4.html">Suivant ➡️</a>
    </span>
    <a href="../">🏠 Accueil du cours</a>
</p>
