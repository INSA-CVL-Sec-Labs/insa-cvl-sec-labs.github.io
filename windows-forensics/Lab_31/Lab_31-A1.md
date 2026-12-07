Lab 31-A1 : Chasse : méthodologie et état de référence [40 min]
===

## Objectifs
* Formuler une **hypothèse de chasse** à partir d'une technique MITRE ATT&CK
* Construire l'**état de référence** (_baseline_) de sa VM : programmes au démarrage, services, tâches, connexions
* Comparer deux états (avant / après l'installation d'un logiciel légitime)
* Découvrir le **_stacking_** (recherche des valeurs rares) et, en option, _Velociraptor_ en mode autonome

**Durée** : 40 minutes

Les labs avancés (A1 à A6) supposent les labs 31-1 à 31-29 réalisés. Ils restent des labs d'**observation** : les données d'attaque proviennent de jeux de données publics, ou bien vous observez sur **votre** VM les traces d'outils légitimes que vous installez et utilisez normalement.

<details>
<summary>Préparer une VM jetable</summary>
<ul>
  <li>Utiliser une VM <em>Windows</em> 10/11 dédiée aux labs, sans données personnelles ni comptes réels ;</li>
  <li>Prendre un <em>snapshot</em> au début de chaque lab avancé : les expériences installent des logiciels et des services ; la restauration du <em>snapshot</em> est le nettoyage le plus sûr ;</li>
  <li>Travailler dans un répertoire dédié, par exemple <code>C:\Demo\Chasse</code>.</li>
</ul>
</details>

## Hypothèse de chasse
La chasse (_threat hunting_) part d'une **hypothèse** vérifiable, et non d'une alerte. Elle s'appuie souvent sur une technique ATT&CK : la persistance par création d'un service ([T1543.003](https://attack.mitre.org/techniques/T1543/003/)), par tâche planifiée ([T1053.005](https://attack.mitre.org/techniques/T1053/005/)) ou par clé _Run_ ([T1547.001](https://attack.mitre.org/techniques/T1547/001/)).
1. Lire la page ATT&CK de [T1543.003](https://attack.mitre.org/techniques/T1543/003/), en particulier les sections _Detection_ et _Data Sources_. Quelles sources de données sont citées ? Lesquelles sont disponibles sur votre VM (labs [31-4](Lab_31-4.md), [31-5](Lab_31-5.md), [31-21](Lab_31-21.md)) ?
2. Rédiger l'hypothèse sous la forme : « Si [technique], alors on doit observer [trace] dans [source] ; on la distingue de l'activité légitime par [critère] ».
    <details>
    <summary>Solution</summary>
    « Si un attaquant a installé un service pour persister (T1543.003), alors on doit observer un événement 7045 dans le journal <em>System</em> et une clé sous <code>HKLM\SYSTEM\CurrentControlSet\Services</code> ; on le distingue d'un service légitime par un binaire non signé, un chemin inhabituel (<code>AppData</code>, <code>ProgramData</code>, <code>Temp</code>), une ligne de commande (<code>cmd /c</code>, <code>powershell -enc</code>) ou une date d'installation sans lien avec une opération d'administration connue. »
    </details>
3. Que faut-il connaître pour juger qu'une valeur est « inhabituelle » ? C'est le rôle de l'état de référence.

## État de référence
1. Depuis une invite **administrateur**, enregistrer les programmes lancés automatiquement (toutes catégories, empreintes et vérification des signatures).
    <details>
    <summary>Astuce</summary>
    <code>-a *</code> : toutes les catégories ; <code>-c</code> : CSV ; <code>-h</code> : empreintes ; <code>-s</code> : vérification des signatures (plus long). Le CSV produit est en UTF-16 : <em>Timeline Explorer</em> et <code>Import-Csv</code> le lisent sans difficulté.
    </details>
    <details>
    <summary>Solution</summary>
    <pre>
    autorunsc64.exe -accepteula -nobanner -a * -c -h -s > C:\Demo\Chasse\autoruns_avant.csv
    </pre>
    </details>
2. Compléter l'état de référence avec les services, les tâches planifiées, les programmes au démarrage et les connexions réseau (PowerShell administrateur).
    <details>
    <summary>Solution</summary>
    <pre>
    $d = "C:\Demo\Chasse"
    Get-CimInstance Win32_Service | Select-Object Name,DisplayName,State,StartMode,StartName,PathName | Export-Csv "$d\services_avant.csv" -NoTypeInformation
    Get-ScheduledTask | Select-Object TaskPath,TaskName,State,Author,@{n='Actions';e={($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join ' ; '}} | Export-Csv "$d\taches_avant.csv" -NoTypeInformation
    Get-CimInstance Win32_StartupCommand | Select-Object Name,Command,Location,User | Export-Csv "$d\demarrage_avant.csv" -NoTypeInformation
    Get-NetTCPConnection -State Listen,Established | Select-Object LocalAddress,LocalPort,RemoteAddress,RemotePort,State,OwningProcess,@{n='Processus';e={(Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).Path}} | Export-Csv "$d\connexions_avant.csv" -NoTypeInformation
    </pre>
    </details>
3. Ouvrir `autoruns_avant.csv` dans _Timeline Explorer_. Combien d'entrées ? Combien ne sont pas signées par Microsoft (colonne _Signer_) ? Lesquelles s'expliquent par les outils installés (outils de virtualisation, outils des labs) ?
4. Quels processus sont à l'écoute sur votre VM ? Savez-vous expliquer chacun d'eux ?

## Comparaison de deux états
1. Installer un logiciel légitime qui ajoute un service : _Sysmon_ (utile pour les labs suivants, avec une configuration de référence comme celle de SwiftOnSecurity ou _sysmon-modular_), ou un navigateur (_Firefox_, _Chrome_) qui installe un service et des tâches de mise à jour.
    <details>
    <summary>Solution</summary>
    <pre>
    sysmon64.exe -accepteula -i sysmonconfig-export.xml
    </pre>
    </details>
2. Refaire les mêmes relevés (`*_apres.csv`), puis comparer les deux états.
    <details>
    <summary>Astuce</summary>
    <code>Compare-Object</code> indique par <code>=&gt;</code> les lignes présentes uniquement dans le second jeu et par <code>&lt;=</code> celles présentes uniquement dans le premier.
    </details>
    <details>
    <summary>Solution</summary>
    <pre>
    $a = Import-Csv C:\Demo\Chasse\autoruns_avant.csv
    $b = Import-Csv C:\Demo\Chasse\autoruns_apres.csv
    Compare-Object $a $b -Property 'Entry Location','Entry','Image Path','Signer' | Format-Table -AutoSize
    Compare-Object (Import-Csv C:\Demo\Chasse\services_avant.csv) (Import-Csv C:\Demo\Chasse\services_apres.csv) -Property Name,PathName,StartMode
    </pre>
    </details>
3. Quelles entrées sont apparues (service, pilote, tâche, clé _Run_) ? Retrouver l'installation dans les journaux (7045 dans _System_) et dans le registre (clé du service). L'installation a-t-elle laissé d'autres différences, sans lien avec le logiciel (mises à jour, tâches de maintenance) ?
    <details>
    <summary>Solution</summary>
    <pre>
    Get-WinEvent -FilterHashtable @{LogName='System'; Id=7045} -MaxEvents 5 | Format-List TimeCreated,Message
    </pre>
    Pour <em>Sysmon</em> : un service <code>Sysmon64</code> et un pilote <code>SysmonDrv</code>.
    </details>

## _Stacking_
Le _stacking_ consiste à compter les occurrences d'une valeur (chemin, signataire, nom de service, ligne de commande) et à examiner d'abord les **plus rares** : sur un parc, un binaire présent sur 2 postes sur 2 000 mérite plus d'attention qu'un binaire présent partout.
1. Sur votre état de référence, compter les entrées par signataire, puis par répertoire de l'exécutable.
    <details>
    <summary>Solution</summary>
    <pre>
    $b = Import-Csv C:\Demo\Chasse\autoruns_apres.csv
    $b | Group-Object Signer | Sort-Object Count | Select-Object Count,Name
    $b | Where-Object { $_.'Image Path' } | Group-Object { Split-Path $_.'Image Path' } | Sort-Object Count | Select-Object Count,Name -First 20
    </pre>
    </details>
2. Les valeurs rares sont-elles suspectes sur votre VM ? Pourquoi le _stacking_ est-il bien plus efficace sur un parc entier que sur une seule machine ?

## Pour aller plus loin : _Velociraptor_ en mode autonome
_Velociraptor_ ([documentation](https://docs.velociraptor.app/)) est utilisé pour la chasse à l'échelle d'un parc (_hunts_). La commande `gui` lance localement un serveur et un client dans un même processus, pour l'apprentissage.
1. Lancer _Velociraptor_ en mode autonome depuis une invite administrateur.
    <details>
    <summary>Astuce</summary>
    Le navigateur s'ouvre sur l'interface (compte <code>admin</code>, mot de passe <code>password</code>, à réserver à une VM de test). Les données sont stockées par défaut dans un répertoire <code>gui_datastore</code> du répertoire temporaire ; l'option <code>--datastore</code> permet d'en choisir un autre.
    </details>
    <details>
    <summary>Solution</summary>
    <pre>
    velociraptor.exe gui --datastore C:\Demo\Chasse\velo
    </pre>
    </details>
2. Sélectionner le client (votre VM), puis lancer une collecte (_Collected Artifacts_ > _New Collection_) des artéfacts `Windows.Sysinternals.Autoruns`, `Windows.System.Services`, `Windows.System.TaskScheduler` et `Windows.Network.NetstatEnriched`. Retrouve-t-on les mêmes éléments qu'avec les commandes précédentes ?
3. Dans le _notebook_ de la collecte, modifier la requête VQL pour réaliser un _stacking_.
    <details>
    <summary>Solution</summary>
    <pre>
    SELECT Signer, count() AS Total
    FROM source(artifact="Windows.Sysinternals.Autoruns")
    GROUP BY Signer
    ORDER BY Total
    </pre>
    Les noms de colonnes dépendent de l'artéfact : afficher d'abord <code>SELECT * FROM source(...) LIMIT 5</code>.
    </details>
4. Sur un vrai parc, le même artéfact serait lancé sur tous les clients (_Hunt Manager_) et le _stacking_ porterait sur l'ensemble des réponses.

## Nettoyage
Désinstaller le logiciel installé s'il n'est pas utile aux labs suivants (conserver _Sysmon_ jusqu'au [Lab 31-A6](Lab_31-A6.md) : `sysmon64.exe -u` le désinstallera), fermer _Velociraptor_ et supprimer `C:\Demo\Chasse\velo`. Conserver les relevés `*_apres.csv` : ils servent de référence aux labs suivants. À défaut, restaurer le _snapshot_.

## Analyse
1. Pourquoi une chasse sans état de référence produit-elle surtout des faux positifs ?
2. Quelles techniques de persistance ([T1543.003](https://attack.mitre.org/techniques/T1543/003/), [T1053.005](https://attack.mitre.org/techniques/T1053/005/), [T1547.001](https://attack.mitre.org/techniques/T1547/001/), [T1546.003](https://attack.mitre.org/techniques/T1546/003/)) votre comparaison d'états permet-elle de détecter ? Laquelle échapperait à `autorunsc` ou à vos relevés ?
3. Un attaquant qui nomme son service comme un service légitime ([T1036.005](https://attack.mitre.org/techniques/T1036/005/)) échappe-t-il au _stacking_ sur le nom ? Sur quelles autres colonnes faire porter le _stacking_ (chemin, empreinte, signataire) ?
4. Le résultat d'une chasse est une détection, une absence de détection documentée, ou une amélioration de la journalisation : laquelle obtenez-vous ici ?

---
<p style="text-align: center;">
    <span style="float: left;">
        <a href="Lab_31-29.html">⬅️ Précédent</a>
    </span>
    <span style="float: right;">
        <a href="Lab_31-A2.html">Suivant ➡️</a>
    </span>
    <a href="../">🏠 Accueil du cours</a>
</p>
