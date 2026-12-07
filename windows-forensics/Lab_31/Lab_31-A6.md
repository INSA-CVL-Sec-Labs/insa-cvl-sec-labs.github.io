Lab 31-A6 : Outils de prise en main à distance (RMM) [35 min]
===

## Objectifs
* Installer et utiliser une fois un outil légitime de prise en main à distance (_RustDesk_ ou _AnyDesk_)
* Retrouver ses traces : service, exécution, fichiers de configuration et de journalisation de l'éditeur, règles de pare-feu, connexions réseau
* Comprendre pourquoi les attaquants détournent ces outils et comment les détecter

**Durée** : 35 minutes

Les outils de télémaintenance (_Remote Monitoring and Management_, RMM, et logiciels d'assistance à distance) sont signés, connus des antivirus comme légitimes et communiquent via les serveurs de l'éditeur, souvent autorisés par le pare-feu. Les groupes de rançongiciels et les escroqueries au faux support technique les utilisent pour garder un accès interactif et transférer des fichiers. Le projet [LOLRMM](https://lolrmm.io/) recense ces outils et leurs artéfacts.

<details>
<summary>Précautions</summary>
<ul>
  <li>Installer l'outil uniquement sur la VM jetable, après un <em>snapshot</em>, depuis le site officiel de l'éditeur (<a href="https://rustdesk.com/">rustdesk.com</a> ou <a href="https://anydesk.com/">anydesk.com</a>) ;</li>
  <li>Ne pas activer l'accès sans surveillance (<em>unattended access</em>) et ne communiquer l'identifiant de la VM à personne ;</li>
  <li>Pour la connexion de test, utiliser un second appareil qui vous appartient (machine hôte, seconde VM). Si le réseau bloque les serveurs de l'éditeur, réaliser le lab sans connexion : l'installation laisse déjà l'essentiel des traces ;</li>
  <li>Désinstaller l'outil à la fin du lab.</li>
</ul>
</details>

## Installation et utilisation
1. Noter l'heure de début (UTC) et relever l'état de référence des services, programmes au démarrage et connexions ([Lab 31-A1](Lab_31-A1.md)), si ce n'est déjà fait.
2. Installer l'outil (choisir l'installation, et non l'exécution « portable »). Noter l'identifiant affiché.
3. Depuis le second appareil, se connecter une fois à la VM, accepter la connexion sur la VM, ouvrir le bloc-notes à distance, transférer un petit fichier texte de test si l'outil le permet, puis fermer la session.

## Traces sur le système
1. **Service** : retrouver l'installation du service (7045 dans _System_ ; 4697 dans _Security_ si l'audit est actif). Quel est son nom, son binaire, son compte d'exécution et son type de démarrage ? Retrouver sa clé sous `HKLM\SYSTEM\CurrentControlSet\Services`.
    <details>
    <summary>Solution</summary>
    <pre>
    Get-WinEvent -FilterHashtable @{LogName='System'; Id=7045; StartTime=$debut} | Format-List TimeCreated,Message
    Get-CimInstance Win32_Service | Where-Object { $_.Name -match 'RustDesk|AnyDesk' } | Select-Object Name,PathName,StartMode,StartName
    </pre>
    D'après LOLRMM : service <code>RustDesk</code> (<code>"C:\Program Files\RustDesk\RustDesk.exe" --service</code>) ; service <code>AnyDesk</code> pour <em>AnyDesk</em>.
    </details>
2. **Démarrage automatique** : comparer `autorunsc` avec l'état de référence. Quelles entrées sont apparues (service, raccourci du dossier _Startup_, clé _Run_, tâche) ?
3. **Exécution** : retrouver l'installateur et l'outil dans le _Prefetch_ et l'_AmCache_ ([Lab 31-14](Lab_31-14.md), [Lab 31-19](Lab_31-19.md)). L'installateur téléchargé porte-t-il un `Zone.Identifier` ? Quel éditeur figure dans la signature ?
4. **Journaux et configuration de l'éditeur** : rechercher les répertoires créés par l'outil dans `C:\ProgramData`, `%APPDATA%` et les profils des comptes de service. Quels fichiers enregistrent la connexion (date, identifiant ou adresse IP distante, transfert de fichiers) ?
    <details>
    <summary>Astuce</summary>
    Rechercher les répertoires modifiés depuis le début du lab :
    <pre>
    Get-ChildItem C:\ProgramData, $env:APPDATA, $env:LOCALAPPDATA, C:\Windows\ServiceProfiles\LocalService\AppData\Roaming -Directory -ErrorAction SilentlyContinue | Where-Object LastWriteTime -gt $debut
    </pre>
    Les <em>targets</em> KAPE <code>RustDesk</code> et <code>AnyDesk</code> (répertoire <code>Targets\Apps</code>) listent les emplacements connus.
    </details>
    <details>
    <summary>Solution</summary>
    <ul>
      <li><em>RustDesk</em> : configuration dans <code>%APPDATA%\RustDesk\config\</code> (<code>RustDesk.toml</code>, <code>RustDesk2.toml</code>) ; journaux dans <code>%APPDATA%\RustDesk\log\</code> et, pour le service, dans <code>C:\Windows\ServiceProfiles\LocalService\AppData\Roaming\RustDesk\log\</code> (sous-répertoires <code>server</code>, <code>service</code>) ;</li>
      <li><em>AnyDesk</em> installé : <code>C:\ProgramData\AnyDesk\</code> (<code>ad_svc.trace</code>, <code>connection_trace.txt</code>, <code>system.conf</code>, <code>service.conf</code>) et <code>%APPDATA%\AnyDesk\</code> (<code>ad.trace</code>, <code>user.conf</code>, <code>file_transfer_trace.txt</code>) ; en mode portable, tout est dans <code>%APPDATA%\AnyDesk\</code>.</li>
    </ul>
    Les noms exacts varient selon les versions : vérifier sur votre VM.
    </details>
    Ouvrir ces fichiers : retrouve-t-on l'identifiant ou l'adresse IP du second appareil, l'heure de la session, le nom du fichier transféré ?
5. **Pare-feu** : l'installation a-t-elle ajouté des règles au pare-feu _Windows_ ? Retrouver leur création dans le journal `Microsoft-Windows-Windows Firewall With Advanced Security/Firewall`.
    <details>
    <summary>Solution</summary>
    <pre>
    Get-NetFirewallRule | Where-Object { $_.DisplayName -match 'RustDesk|AnyDesk' } | Select-Object DisplayName,Direction,Action,Enabled
    Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-Windows Firewall With Advanced Security/Firewall'; StartTime=$debut} | Format-Table TimeCreated,Id,Message -Wrap
    </pre>
    L'ajout de règle correspond à l'événement 2004 ou 2097 selon la version de <em>Windows</em>.
    </details>
6. **Réseau** : pendant que l'outil est lancé, lister ses connexions. Vers quels ports et quels serveurs (serveurs de l'éditeur, relais) ? Retrouver l'outil dans SRUM après la session ([Lab 31-16](Lab_31-16.md)).
    <details>
    <summary>Solution</summary>
    <pre>
    Get-NetTCPConnection | Where-Object { (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).Name -match 'rustdesk|anydesk' } | Select-Object LocalPort,RemoteAddress,RemotePort,State,OwningProcess
    Resolve-DnsName &lt;adresse&gt; -Type PTR -ErrorAction SilentlyContinue
    </pre>
    D'après LOLRMM : ports 21115 à 21119 et 443 pour <em>RustDesk</em> ; 80, 443, 6568 et 7070 pour <em>AnyDesk</em> (domaines <code>*.net.anydesk.com</code>).
    </details>
7. **Session** : la connexion a-t-elle créé une ouverture de session _Windows_ (4624) ? Pourquoi les journaux _TerminalServices_ ([Lab 31-5](Lab_31-5.md), [Lab 31-23](Lab_31-23.md)) ne montrent-ils rien, contrairement à une session RDP ?

## Désinstallation et nettoyage
1. Désinstaller l'outil (Paramètres > Applications). Quelles traces **subsistent** après la désinstallation (fichiers de journalisation, configuration dans les profils, _Prefetch_, _AmCache_, événement 7045, SRUM) ? Ce sont celles qu'un analyste retrouve lorsqu'un attaquant a désinstallé l'outil.
2. Supprimer les répertoires restants de l'éditeur, puis restaurer le _snapshot_ de la VM. Si _Sysmon_ a été installé au [Lab 31-A1](Lab_31-A1.md) et n'est plus utile : `sysmon64.exe -u`.

## Analyse
1. Relier l'usage malveillant de ces outils à ATT&CK : [T1219.002](https://attack.mitre.org/techniques/T1219/002/) _Remote Access Tools: Remote Desktop Software_ (_Command and Control_, TA0011), [T1133](https://attack.mitre.org/techniques/T1133/) _External Remote Services_ si l'outil est déjà déployé dans l'organisation, [T1543.003](https://attack.mitre.org/techniques/T1543/003/) pour le service, [T1105](https://attack.mitre.org/techniques/T1105/) pour les fichiers transférés.
2. Pourquoi ces outils sont-ils attractifs pour un attaquant (binaires signés, flux chiffrés vers des serveurs réputés, pas de logiciel malveillant à écrire, accès graphique, transfert de fichiers intégré) ?
3. Comment les détecter : inventaire des logiciels et liste blanche (un seul outil de télémaintenance autorisé), alerte sur les installations de services (7045) correspondant à la liste LOLRMM, résolutions DNS vers les domaines des éditeurs, blocage applicatif (_AppLocker_, _WDAC_) ? Quels faux positifs attendre dans une organisation qui utilise déjà l'un de ces outils ?
4. Comparer la version portable et la version installée : laquelle laisse le moins de traces, et lesquelles subsistent dans les deux cas ?

---
<p style="text-align: center;">
    <span style="float: left;">
        <a href="Lab_31-A5.html">⬅️ Précédent</a>
    </span>
    <a href="../">🏠 Accueil du cours</a>
</p>
