Lab 31-A5 : Extorsion : traces de collecte et d'exfiltration [35 min]
===

## Objectifs
* Reproduire sur sa VM, avec des logiciels légitimes, les étapes de la **double extorsion** : regroupement des données, archivage chiffré (_7-Zip_), transfert (_rclone_)
* Retrouver ces actions dans le _Prefetch_, l'_AmCache_, le journal des USN, SRUM et les fichiers de configuration
* Identifier ce qui permet d'estimer **quoi**, **quand** et **combien** a été exfiltré

**Durée** : 35 minutes

Avant de chiffrer, la plupart des groupes de rançongiciels copient les données de la victime pour menacer de les publier. Ils utilisent pour cela des outils légitimes : archiveurs (_7-Zip_, _WinRAR_) et outils de synchronisation (_rclone_, _WinSCP_, clients de stockage en ligne). Ici, le transfert reste **local** : aucune donnée ne quitte la VM.

<details>
<summary>Précautions</summary>
<ul>
  <li>Travailler sur la VM jetable, après un <em>snapshot</em>, avec des fichiers de test sans valeur ;</li>
  <li>Télécharger <em>7-Zip</em> et <em>rclone</em> uniquement depuis leurs sites officiels (<a href="https://www.7-zip.org/">7-zip.org</a>, <a href="https://rclone.org/downloads/">rclone.org</a>) et vérifier leurs empreintes ;</li>
  <li>Ne configurer aucun stockage distant réel.</li>
</ul>
</details>

## Préparation
1. Noter l'heure de début du lab (UTC), puis créer un dossier de « données » de test.
    <details>
    <summary>Solution</summary>
    <pre>
    $debut = Get-Date ; $debut.ToUniversalTime()
    $src = "C:\Demo\LabExfil\Donnees" ; mkdir $src -Force
    1..200 | ForEach-Object { "Facture fictive numero $_ " * 200 | Set-Content "$src\facture_$_.txt" }
    mkdir C:\Demo\LabExfil\Sortie, C:\Demo\LabExfil\Destination -Force
    </pre>
    </details>
2. Installer _7-Zip_ (installateur MSI ou EXE), puis télécharger l'archive de _rclone_ pour _Windows_ et l'extraire dans `C:\Demo\LabExfil\Outils`.

## Archivage
1. Créer une archive chiffrée par mot de passe, en masquant aussi la liste des fichiers (`-mhe=on`). Le mot de passe est demandé de façon interactive.
    <details>
    <summary>Solution</summary>
    <pre>
    &amp; "C:\Program Files\7-Zip\7z.exe" a -p -mhe=on C:\Demo\LabExfil\Sortie\lot1.7z C:\Demo\LabExfil\Donnees\*
    </pre>
    </details>
2. Sans le mot de passe, que peut-on savoir de l'archive (taille, noms de fichiers) ? Comparer avec une archive créée sans `-mhe=on` (`7z l`).

## Transfert
1. Déclarer avec _rclone_ une « destination » de type `local`, puis y copier l'archive. Où la configuration est-elle enregistrée ?
    <details>
    <summary>Solution</summary>
    <pre>
    cd C:\Demo\LabExfil\Outils\rclone-*
    .\rclone.exe config create labdest local
    .\rclone.exe config file
    .\rclone.exe copy C:\Demo\LabExfil\Sortie labdest:C:\Demo\LabExfil\Destination -v --transfers 4
    </pre>
    Par défaut : <code>%APPDATA%\rclone\rclone.conf</code>. Dans un incident réel, ce fichier révèle le type de stockage (<code>mega</code>, <code>s3</code>, <code>sftp</code>, <code>ftp</code>...), l'adresse du serveur et parfois des identifiants (mots de passe « obscurcis », réversibles).
    </details>
2. Ouvrir `rclone.conf`. Que contiendrait-il pour un stockage en ligne ?

## Traces
1. Relever, sur le système en vie ou par une collecte ciblée, les artéfacts produits.
    <details>
    <summary>Solution</summary>
    <pre>
    kape.exe --tsource C: --tdest C:\Demo\LabExfil\Collecte --target 'Prefetch,Amcache,SRUM,RegistryHivesSystem,RcloneConf,$MFT,$J'
    </pre>
    La base SRUM n'est mise à jour que périodiquement (de l'ordre de l'heure) : refaire la collecte <code>SRUM</code> en fin de séance si nécessaire.
    </details>
2. **Exécution** : _Prefetch_ de `7Z.EXE` et de `RCLONE.EXE` ([Lab 31-14](Lab_31-14.md)). Quels fichiers et répertoires sont référencés ? Retrouve-t-on le chemin de l'archive et du dossier de données ?
    <details>
    <summary>Solution</summary>
    <pre>
    PECmd.exe -d C:\Demo\LabExfil\Collecte\C\Windows\Prefetch --csv C:\Demo\LabExfil --csvf prefetch.csv
    </pre>
    </details>
3. **Présence et provenance** : entrées _AmCache_ de `rclone.exe` et `7z.exe` ([Lab 31-19](Lab_31-19.md)). Comparer l'empreinte SHA-1 avec celle du fichier. L'archive de _rclone_ téléchargée portait-elle un flux `Zone.Identifier` ([Lab 31-12](Lab_31-12.md)) ? Avec quelle URL ?
    <details>
    <summary>Solution</summary>
    <pre>
    AmcacheParser.exe -f C:\Demo\LabExfil\Collecte\C\Windows\AppCompat\Programs\Amcache.hve --csv C:\Demo\LabExfil
    Get-FileHash -Algorithm SHA1 C:\Demo\LabExfil\Outils\rclone-*\rclone.exe
    Get-Content $env:USERPROFILE\Downloads\rclone-*.zip -Stream Zone.Identifier
    </pre>
    </details>
4. **Fichiers** : dans le journal des USN, retrouver la création de `lot1.7z` et de sa copie, puis la lecture des données. Les lectures apparaissent-elles dans le journal des USN ? Quelle est la taille de l'archive par rapport aux données d'origine ?
    <details>
    <summary>Astuce</summary>
    Le journal des USN n'enregistre que des modifications : une lecture (cas d'une copie de données vers l'extérieur) n'y laisse aucune trace. Le <em>Prefetch</em> du programme et la date d'accès de la MFT, quand elle est mise à jour, sont alors les seuls indices côté fichiers.
    </details>
5. **Réseau** : SRUM attribue les octets envoyés et reçus à chaque application ([Lab 31-16](Lab_31-16.md)). Retrouve-t-on `rclone.exe` dans la table _NetworkUsages_ ? Pourquoi ce transfert local n'y figure-t-il pas, alors qu'une exfiltration réelle y apparaîtrait ?
    <details>
    <summary>Solution</summary>
    <pre>
    SrumECmd.exe -f C:\Demo\LabExfil\Collecte\C\Windows\System32\SRU\SRUDB.dat -r C:\Demo\LabExfil\Collecte\C\Windows\System32\config\SOFTWARE --csv C:\Demo\LabExfil\SRUM
    </pre>
    La copie vers un répertoire local ne passe pas par une interface réseau. Lors d'un incident, la colonne <em>BytesSent</em> de <code>rclone.exe</code> (ou d'un exécutable renommé) donne un ordre de grandeur du volume exfiltré.
    </details>
6. Si _Sysmon_ est installé ([Lab 31-A1](Lab_31-A1.md)), retrouver les lignes de commande (Sysmon 1). Quels arguments (`copy`, `sync`, `--transfers`, `--max-age`, `--include`, nom de la destination) seraient recherchés par une règle de détection ? Que montre le champ _OriginalFileName_ si l'exécutable a été renommé ?

## Nettoyage
<pre>
Remove-Item C:\Demo\LabExfil -Recurse -Force
Remove-Item "$env:APPDATA\rclone" -Recurse -Force
</pre>
Désinstaller _7-Zip_ (Paramètres > Applications). Vérifier qu'il ne reste pas d'autre `rclone.conf` (`Get-ChildItem C:\Users -Recurse -Filter rclone.conf -ErrorAction SilentlyContinue`). À défaut, restaurer le _snapshot_.

## Analyse
1. Relier chaque étape à ATT&CK : [T1005](https://attack.mitre.org/techniques/T1005/) _Data from Local System_ et [T1039](https://attack.mitre.org/techniques/T1039/) _Data from Network Shared Drive_, [T1074.001](https://attack.mitre.org/techniques/T1074/001/) _Local Data Staging_, [T1560.001](https://attack.mitre.org/techniques/T1560/001/) _Archive via Utility_ (_Collection_, TA0009) ; [T1567.002](https://attack.mitre.org/techniques/T1567/002/) _Exfiltration to Cloud Storage_, [T1048](https://attack.mitre.org/techniques/T1048/) _Exfiltration Over Alternative Protocol_, [T1020](https://attack.mitre.org/techniques/T1020/) _Automated Exfiltration_ (_Exfiltration_, TA0010) ; [T1105](https://attack.mitre.org/techniques/T1105/) _Ingress Tool Transfer_ pour le téléchargement de l'outil.
2. Quels artéfacts répondent aux questions **quoi** (Prefetch, USN, ShellBags, archive restante), **quand** (Prefetch, USN, journaux) et **combien** (SRUM, journaux du pare-feu ou du proxy) ? Lesquels sont absents si l'archive a été supprimée après l'envoi ?
3. Pourquoi est-il difficile de prouver qu'il n'y a **pas** eu d'exfiltration ? Quelles sources extérieures au poste (proxy, pare-feu, journaux du fournisseur de stockage) faut-il demander ?
4. Pourquoi l'inventaire des logiciels autorisés est-il une bonne défense contre ces outils pourtant légitimes ?

---
<p style="text-align: center;">
    <span style="float: left;">
        <a href="Lab_31-A4.html">⬅️ Précédent</a>
    </span>
    <span style="float: right;">
        <a href="Lab_31-A6.html">Suivant ➡️</a>
    </span>
    <a href="../">🏠 Accueil du cours</a>
</p>
