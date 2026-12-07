Lab 31-A2 : Chasse dans des journaux d'émulations publiques [40 min]
===

## Objectifs
* Exploiter des journaux _Windows_ et _Sysmon_ enregistrés pendant des émulations d'attaques publiées
* Retrouver les événements caractéristiques : accès à LSASS (Sysmon 10), installation de service (7045), souscription WMI (Sysmon 19 à 21), exécution de _LOLBins_ (Sysmon 1)
* Relier chaque observation à une technique MITRE ATT&CK

**Durée** : 40 minutes

Les journaux proviennent du projet [OTRF Security-Datasets](https://github.com/OTRF/Security-Datasets) (anciennement _Mordor_, documentation : [securitydatasets.com](https://securitydatasets.com/)) : des émulations de techniques ATT&CK ont été jouées dans un laboratoire (domaine `theshire.local`) et les journaux enregistrés. Aucune attaque n'est rejouée dans ce lab : vous analysez uniquement des enregistrements.

## Préparation
1. Parcourir l'arborescence `datasets/atomic/windows/` du dépôt. Comment les jeux de données sont-ils classés ? Que contient le répertoire `datasets/atomic/_metadata/` ?
    <details>
    <summary>Astuce</summary>
    Un répertoire par tactique ATT&CK (<code>credential_access</code>, <code>persistence</code>, <code>lateral_movement</code>, <code>defense_evasion</code>...), puis <code>host</code> (journaux) et <code>network</code> (captures réseau). Les fichiers YAML de <code>_metadata</code> décrivent chaque jeu : titre, technique ATT&CK, commande jouée (<code>adversary_view</code>), liens.
    </details>
2. Télécharger les quatre jeux de données suivants dans `C:\Demo\OTRF` (ou dans WSL), puis les décompresser. Chacun contient un fichier JSON avec un événement par ligne.

    | Jeu de données | Chemin dans `datasets/atomic/windows/` | Taille décompressée |
    |---|---|---|
    | _Lsass Memory Dump via Comsvcs.dll_ | `credential_access/host/psh_lsass_memory_dump_comsvcs.zip` | ~ 0,3 Mo |
    | _Mshta VBScript Execute PowerShell_ | `defense_evasion/host/cmd_mshta_vbscript_execute_psh.zip` | ~ 1,7 Mo |
    | _Empire Invoke PsExec_ | `lateral_movement/host/empire_psexec_dcerpc_tcp_svcctl.zip` | ~ 13 Mo |
    | _Empire Elevated WMI Eventing_ | `persistence/host/empire_wmi_local_event_subscriptions_elevated_user.zip` | ~ 190 Mo |

    <details>
    <summary>Solution</summary>
    <pre>
    $base = "https://raw.githubusercontent.com/OTRF/Security-Datasets/master/datasets/atomic/windows"
    $jeux = "credential_access/host/psh_lsass_memory_dump_comsvcs.zip",
            "defense_evasion/host/cmd_mshta_vbscript_execute_psh.zip",
            "lateral_movement/host/empire_psexec_dcerpc_tcp_svcctl.zip",
            "persistence/host/empire_wmi_local_event_subscriptions_elevated_user.zip"
    mkdir C:\Demo\OTRF ; cd C:\Demo\OTRF
    foreach ($j in $jeux) { $f = Split-Path $j -Leaf ; Invoke-WebRequest "$base/$j" -OutFile $f ; Expand-Archive $f -DestinationPath . }
    </pre>
    </details>
3. Afficher le premier événement d'un fichier. Quels champs reconnaît-on (_EventID_, _Channel_, _Hostname_, _Image_, _CommandLine_...) ? Contrairement à la sortie d'_EvtxECmd_ ([Lab 31-5](Lab_31-5.md)), les champs de l'événement sont « à plat ».
    <details>
    <summary>Astuce</summary>
    Sous PowerShell, chaque ligne se convertit avec <code>ConvertFrom-Json</code>. Pour les gros fichiers, filtrer d'abord les lignes avec <code>Select-String</code> (bien plus rapide), puis convertir. Sous WSL, <code>jq</code> lit directement un fichier contenant un objet JSON par ligne. Attention : la casse de <em>Channel</em> varie (<code>Security</code> / <code>security</code>).
    </details>
    <details>
    <summary>Solution</summary>
    <pre>
    Get-Content .\psh_lsass_memory_dump_comsvcs_*.json -TotalCount 1 | ConvertFrom-Json
    jq -s 'group_by(.Channel, .EventID) | map({c: .[0].Channel, id: .[0].EventID, n: length}) | sort_by(-.n)' psh_lsass_*.json
    </pre>
    </details>

## Accès à LSASS (Sysmon 10)
1. Dans le jeu _comsvcs_, rechercher les événements Sysmon 10 (_ProcessAccess_) dont la cible est `lsass.exe`. Quel processus source accède à LSASS ? Avec quels droits (_GrantedAccess_) ? Quelle DLL apparaît dans _CallTrace_ ?
    <details>
    <summary>Solution</summary>
    <pre>
    Get-Content .\psh_lsass_*.json | ConvertFrom-Json | Where-Object { $_.EventID -eq 10 -and $_.TargetImage -like '*lsass.exe' } | Select-Object SourceImage,GrantedAccess,CallTrace
    jq -c 'select(.EventID==10 and (.TargetImage|test("lsass";"i"))) | {SourceImage,GrantedAccess,CallTrace}' psh_lsass_*.json
    </pre>
    <code>rundll32.exe</code> avec les droits <code>0x1fffff</code> (tous les droits) puis <code>0x1410</code> ; <code>comsvcs.dll</code> figure dans la pile d'appels.
    </details>
2. Retrouver la création du processus correspondant (Sysmon 1) et le fichier écrit (Sysmon 11). Quel est le processus parent ? Où le fichier a-t-il été écrit ?
    <details>
    <summary>Solution</summary>
    <pre>
    Get-Content .\psh_lsass_*.json | ConvertFrom-Json | Where-Object { $_.Channel -like '*Sysmon*' -and $_.EventID -in 1,11 } | Select-Object EventID,Image,CommandLine,ParentImage,TargetFilename
    </pre>
    <code>rundll32.exe comsvcs.dll MiniDump &lt;pid de lsass&gt; ...\Temp\lsass-comsvcs.dmp full</code>, lancé par <code>powershell.exe</code>.
    </details>
3. Lire le fichier de métadonnées du jeu de données (`SDWIN-201018195009.yaml`) : à quelle technique ATT&CK correspond-il ? Pourquoi ne pas se limiter à rechercher le mot `comsvcs` dans les lignes de commande ?

## Exécution d'une _LOLBin_ (Sysmon 1)
1. Dans le jeu _mshta_, lister les créations de processus (Sysmon 1) avec leur parent. Reconstituer la généalogie ([Lab 31-3](Lab_31-3.md)).
    <details>
    <summary>Solution</summary>
    <pre>
    Get-Content .\cmd_mshta_*.json | ConvertFrom-Json | Where-Object { $_.Channel -like '*Sysmon*' -and $_.EventID -eq 1 } | Select-Object UtcTime,ParentImage,Image,CommandLine | Format-List
    </pre>
    <code>cmd.exe</code> → <code>mshta.exe vbscript:Execute(...)</code> → <code>powershell.exe</code>.
    </details>
2. Pourquoi `mshta.exe` lançant `powershell.exe` est-il un bon critère de détection ? Consulter la fiche de `Mshta.exe` sur le projet [LOLBAS](https://lolbas-project.github.io/).

## Installation de service à distance (7045)
1. Dans le jeu _PsExec_, rechercher les événements 7045 (_System_) et 4697 (_Security_). Sur quelle machine le service a-t-il été installé ? Quel est son nom et sa commande (_ImagePath_) ? Par quel compte ?
    <details>
    <summary>Solution</summary>
    <pre>
    Select-String -Path .\empire_psexec_*.json -Pattern '"EventID":(7045|4697),' | ForEach-Object { $_.Line | ConvertFrom-Json } | Select-Object Hostname,EventID,ServiceName,ImagePath,AccountName
    </pre>
    Service <code>Updater</code> sur <code>WORKSTATION6</code>, commande <code>%COMSPEC% /C start /b ...powershell -noP -sta -w 1 -enc ...</code>.
    </details>
2. Rechercher l'ouverture de session réseau (4624, _logon type_ 3) qui précède l'installation sur la machine cible. Depuis quelle adresse ? Quel processus le service lance-t-il (Sysmon 1, parent `services.exe`) ?
    <details>
    <summary>Solution</summary>
    <pre>
    Select-String -Path .\empire_psexec_*.json -Pattern '"EventID":4624,' | ForEach-Object { $_.Line | ConvertFrom-Json } | Where-Object LogonType -eq 3 | Select-Object Hostname,TargetUserName,IpAddress,AuthenticationPackageName
    Get-Content .\empire_psexec_*.json | ConvertFrom-Json | Where-Object { $_.EventID -eq 1 -and $_.ParentImage -like '*services.exe' } | Select-Object Hostname,Image,CommandLine
    </pre>
    </details>
3. Que signifie l'option `-enc` ? Décoder le début de la commande (Base64, UTF-16LE) sans l'exécuter. Comparer avec le service `PSEXESVC` installé par l'outil _PsExec_ de _Sysinternals_ (cours, journaux).
    <details>
    <summary>Solution</summary>
    <pre>
    [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String("SQBmACgAJABQAFMAVgBFAHIA"))
    </pre>
    </details>

## Souscription d'événements WMI (Sysmon 19 à 21)
1. Dans le jeu _WMI Eventing_ (volumineux : filtrer d'abord les lignes), rechercher les événements Sysmon 19 (_EventFilter_), 20 (_EventConsumer_) et 21 (_FilterToConsumerBinding_). Quel est le nom de la souscription, la requête WQL du filtre et la commande du consommateur ?
    <details>
    <summary>Solution</summary>
    <pre>
    Select-String -Path .\empire_wmi_*.json -Pattern '"EventID":(19|20|21),' | ForEach-Object { $_.Line | ConvertFrom-Json } | Where-Object Channel -like '*Sysmon*' | Select-Object EventID,Operation,User,Name,Query,Type,Destination,Consumer,Filter | Format-List
    jq -c 'select((.Channel|test("Sysmon")) and (.EventID==19 or .EventID==20 or .EventID==21)) | {EventID,Name,Query,Destination,Consumer,Filter}' empire_wmi_*.json
    </pre>
    Souscription <code>Updater</code> : filtre sur <code>Win32_PerfFormattedData_PerfOS_System</code> (temps de fonctionnement), consommateur <em>CommandLine</em> lançant <code>powershell.exe -NonI -W hidden -enc ...</code>.
    </details>
2. Retrouver la même souscription dans le journal `Microsoft-Windows-WMI-Activity/Operational` (événement 5861). Quel événement verriez-vous sur votre VM sans _Sysmon_ ? Comparer avec le [Lab 31-22](Lab_31-22.md).
3. Quel processus exécute la commande du consommateur (Sysmon 1, parent `WmiPrvSE.exe`) ? Sous quel compte ?

## _Stacking_ sur un jeu de données
1. Dans le jeu _WMI Eventing_, compter les créations de processus (Sysmon 1) par exécutable, puis par couple parent / enfant. Quelles valeurs rares ressortent ?
    <details>
    <summary>Solution</summary>
    <pre>
    Select-String -Path .\empire_wmi_*.json -Pattern '"EventID":1,' | ForEach-Object { $_.Line | ConvertFrom-Json } | Where-Object Channel -like '*Sysmon*' | Group-Object ParentImage,Image | Sort-Object Count | Select-Object Count,Name -First 15
    </pre>
    </details>
2. Les valeurs rares sont-elles toutes malveillantes (processus de l'agent _Azure_, `logman.exe`, `wevtutil.exe`...) ? Comment documenter un faux positif ?

## Nettoyage
Supprimer `C:\Demo\OTRF` à la fin du lab. Les jeux de données ne contiennent que des journaux, pas de binaire malveillant ; certains antivirus peuvent toutefois signaler les lignes de commande encodées qu'ils contiennent.

## Analyse
1. Compléter le tableau suivant :

    | Observation | Source | Technique ATT&CK | Tactique |
    |---|---|---|---|
    | `rundll32` accède à LSASS | Sysmon 10, 1, 11 | ? | ? |
    | `mshta` lance `powershell` | Sysmon 1 | ? | ? |
    | service `Updater` installé à distance | 7045, 4697, 4624 | ? | ? |
    | souscription WMI `Updater` | Sysmon 19-21, WMI-Activity 5861 | ? | ? |
    <details>
    <summary>Solution</summary>
    <ul>
      <li><a href="https://attack.mitre.org/techniques/T1003/001/">T1003.001</a> <em>OS Credential Dumping: LSASS Memory</em> (<em>Credential Access</em>, TA0006), via <a href="https://attack.mitre.org/techniques/T1218/011/">T1218.011</a> <em>Rundll32</em> ;</li>
      <li><a href="https://attack.mitre.org/techniques/T1218/005/">T1218.005</a> <em>System Binary Proxy Execution: Mshta</em> (<em>Stealth</em>, TA0005, anciennement <em>Defense Evasion</em>), puis <a href="https://attack.mitre.org/techniques/T1059/001/">T1059.001</a> <em>PowerShell</em> (<em>Execution</em>) ;</li>
      <li><a href="https://attack.mitre.org/techniques/T1021/002/">T1021.002</a> <em>SMB/Windows Admin Shares</em> (<em>Lateral Movement</em>, TA0008), <a href="https://attack.mitre.org/techniques/T1543/003/">T1543.003</a> <em>Windows Service</em> et <a href="https://attack.mitre.org/techniques/T1569/002/">T1569.002</a> <em>Service Execution</em> ;</li>
      <li><a href="https://attack.mitre.org/techniques/T1546/003/">T1546.003</a> <em>WMI Event Subscription</em> (<em>Persistence</em>, TA0003 ; <em>Privilege Escalation</em>, TA0004).</li>
    </ul>
    Les commandes encodées relèvent aussi de <a href="https://attack.mitre.org/techniques/T1027/">T1027</a> <em>Obfuscated Files or Information</em>.
    </details>
2. Lesquelles de ces détections seraient possibles sur votre VM **sans** _Sysmon_ et avec l'audit par défaut ([Lab 31-5](Lab_31-5.md)) ?
3. Quelles limites présentent ces jeux de données pour évaluer une règle de détection (environnement de laboratoire, peu de bruit, durée courte) ?

---
<p style="text-align: center;">
    <span style="float: left;">
        <a href="Lab_31-A1.html">⬅️ Précédent</a>
    </span>
    <span style="float: right;">
        <a href="Lab_31-A3.html">Suivant ➡️</a>
    </span>
    <a href="../">🏠 Accueil du cours</a>
</p>
